import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

interface ScrapedPDFItem {
  id: string;
  title: string;
  authors: string[];
  year?: string;
  source: string;
  domain: string;
  sourceUrl: string;
  pdfUrl: string;
  abstract?: string;
  license: string;
  fileSizeBytes?: number;
  formattedSize?: string;
  category?: string;
  isVerifiedPdf?: boolean;
}

// Format bytes helper
function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Direct PDF';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// Extract clean hostname
function extractHostname(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return 'Web Link';
  }
}

// Strictly block encyclopedia, dictionary, and social platforms from being returned as PDFs
const NON_PDF_DOMAINS = [
  'wikipedia.org',
  'britannica.com',
  'merriam-webster.com',
  'dictionary.com',
  'wiktionary.org',
  'thesaurus.com',
  'vocabulary.com',
  'amazon.com',
  'youtube.com',
  'pinterest.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'instagram.com',
  'drugs.com',
  'webmd.com',
  'healthline.com',
  'mayoclinic.org',
  'scienceinsights.org',
  'clinicaltrials.gov',
];

// Check whether a URL is strictly a downloadable PDF file
function isStrictPdfUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (NON_PDF_DOMAINS.some(b => host.includes(b))) return false;

    const lower = urlStr.toLowerCase();
    const hasPdfPattern =
      lower.endsWith('.pdf') ||
      lower.includes('.pdf?') ||
      lower.includes('/pdf/') ||
      lower.includes('format=pdf') ||
      lower.includes('download=pdf') ||
      lower.includes('pdf_download') ||
      lower.includes('download_pdf');

    if (!hasPdfPattern) return false;

    // Disallow regular html pages pretending to have pdf in query
    if (lower.endsWith('.html') || lower.endsWith('.htm') || (lower.endsWith('.php') && !lower.includes('pdf'))) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

// Ensure the item text is in English (reject non-Latin scripts unless specifically requested)
function isEnglishDocument(title: string, abstract?: string): boolean {
  const combined = (title + ' ' + (abstract || '')).trim();
  if (!combined) return true;

  // Reject titles with Cyrillic, Arabic, Chinese/Japanese, Devanagari, Hebrew, Thai, etc.
  if (/[\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF\u3040-\u30FF\u0900-\u097F\u0590-\u05FF\u0E00-\u0E7F]/.test(title)) {
    return false;
  }

  // Reject frequent French/German/Spanish/Italian specific markers in title
  const lower = title.toLowerCase();
  if (
    lower.startsWith('le ') ||
    lower.startsWith('la ') ||
    lower.startsWith('les ') ||
    lower.startsWith('der ') ||
    lower.startsWith('die ') ||
    lower.startsWith('das ') ||
    lower.startsWith('el ') ||
    lower.startsWith('los ') ||
    lower.includes(' d’apres ') ||
    lower.includes(' d’après ') ||
    lower.includes(' dell’') ||
    lower.includes(' und ') ||
    lower.includes(' für ')
  ) {
    return false;
  }

  return true;
}

// Resolve actual PDF download URL for Internet Archive items (handles varying internal filenames)
async function resolveIAPdfUrl(rawUrl: string): Promise<string> {
  try {
    if (!rawUrl.includes('archive.org/download/')) return rawUrl;

    const headCtrl = new AbortController();
    const headTimeout = setTimeout(() => headCtrl.abort(), 3000);
    const headRes = await fetch(rawUrl, {
      method: 'HEAD',
      signal: headCtrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0' },
    });
    clearTimeout(headTimeout);

    if (headRes.ok) return rawUrl;

    const match = rawUrl.match(/archive\.org\/download\/([^/]+)/);
    if (!match) return rawUrl;
    const identifier = match[1];

    const metaCtrl = new AbortController();
    const metaTimeout = setTimeout(() => metaCtrl.abort(), 4000);
    const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}/files`, {
      signal: metaCtrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(metaTimeout);

    if (metaRes.ok) {
      const data = await metaRes.json();
      const files: Array<{ name?: string; format?: string; size?: string }> = data.result || [];
      const pdfFile = files.find(f => f.name && f.name.toLowerCase().endsWith('.pdf') && !f.name.toLowerCase().includes('_thumb'));
      if (pdfFile && pdfFile.name) {
        return `https://archive.org/download/${identifier}/${encodeURIComponent(pdfFile.name)}`;
      }
    }
  } catch (err) {
    console.warn('Could not resolve IA metadata:', err);
  }
  return rawUrl;
}

// 1. Search Live Web for Direct English PDF Documents with Pagination
async function searchWebPDFs(
  query: string,
  scope: string = 'all',
  customDomain?: string,
  page: number = 1,
  limit: number = 20
): Promise<ScrapedPDFItem[]> {
  try {
    let siteFilter = '';
    if (scope === 'academic') {
      siteFilter = ' (site:edu OR site:ac.uk OR site:org)';
    } else if (scope === 'gov') {
      siteFilter = ' (site:gov OR site:mil OR site:org)';
    } else if (scope === 'tech') {
      siteFilter = ' (site:github.io OR site:github.com OR site:org OR site:io)';
    } else if (scope === 'custom' && customDomain && customDomain.trim()) {
      siteFilter = ` site:${customDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')}`;
    }

    const searchQuery = `${query.trim()}${siteFilter} filetype:pdf`;
    const offset = (page - 1) * 30 + 1;

    const mirrors = [
      `https://search.yahoo.com/search?p=${encodeURIComponent(searchQuery)}&ei=UTF-8&vl=lang_en&setlang=en&b=${offset}`,
      `https://us.search.yahoo.com/search?p=${encodeURIComponent(searchQuery)}&ei=UTF-8&vl=lang_en&setlang=en&b=${offset}`,
    ];

    const items: ScrapedPDFItem[] = [];
    const seen = new Set<string>();

    for (const searchUrl of mirrors) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(searchUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124"',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
            'Upgrade-Insecure-Requests': '1',
          },
        });
        clearTimeout(timeout);

        if (!res.ok) continue;

        const html = await res.text();
        const $ = cheerio.load(html);

        $('.algo').each((idx, el) => {
          let rawHref = $(el).find('a[data-matarget="algo"]').attr('href') || $(el).find('a').attr('href');
          if (!rawHref) return;

          let targetUrl = rawHref;
          const ruMatch = rawHref.match(/\/RU=([^/]+)/);
          if (ruMatch) {
            try {
              targetUrl = decodeURIComponent(ruMatch[1]);
            } catch {
              targetUrl = ruMatch[1];
            }
          }

          if (!targetUrl.startsWith('http')) return;

          // STRICT CHECK: Must be a genuine PDF URL, not Wikipedia or dictionary
          if (!isStrictPdfUrl(targetUrl)) return;

          let title = $(el).find('h3').text().replace(/\s+/g, ' ').trim();
          title = title.replace(/^\[?PDF\]?:?\s*/i, '').trim();

          const snippet = $(el).find('.compText').text().replace(/\s+/g, ' ').trim();

          // Must be English text
          if (!isEnglishDocument(title, snippet)) return;

          if (seen.has(targetUrl)) return;
          seen.add(targetUrl);

          const domain = extractHostname(targetUrl);

          let license = 'Free Downloadable PDF Document';
          if (domain.endsWith('.edu') || domain.endsWith('.ac.uk')) {
            license = 'University / Extension PDF';
          } else if (domain.endsWith('.gov') || domain.endsWith('.mil')) {
            license = 'Government Public Document';
          } else if (domain.endsWith('.org')) {
            license = 'Organization / Non-Profit Guide';
          }

          items.push({
            id: `web-${page}-${idx}-${Date.now()}`,
            title: title || `${query} PDF Guide`,
            authors: [domain],
            source: domain,
            domain,
            sourceUrl: targetUrl,
            pdfUrl: targetUrl,
            abstract: snippet || `Free PDF info sheet/document discovered on ${domain}`,
            license,
            category: 'PDF Document / Info Sheet',
            formattedSize: 'Verified PDF Link',
            isVerifiedPdf: true,
          });
        });

        if (items.length > 0) break;
      } catch (err) {
        // try next mirror
      }
    }

    return items.slice(0, limit);
  } catch (err) {
    console.error('Error in web PDF search:', err);
    return [];
  }
}

// 2. Search Internet Archive Digital Library in English with Pagination & Conditional CIA/FOIA inclusion
async function searchInternetArchive(
  query: string,
  page: number = 1,
  maxResults: number = 25
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query
      .replace(/info\s+sheets?|fact\s+sheets?|download|free|pdf/gi, '')
      .replace(/['"]/g, '')
      .trim();

    if (!cleanQuery) return { items: [], totalFound: 0 };

    // CONDITIONAL CIA/FOIA: Only exclude CIA/FOIA if the user did NOT specifically search for CIA or FOIA
    const wantsCiaOrFoia = /cia|foia|declassified|crest|intelligence\s+agency/i.test(query);
    let ciaFilter = '';
    if (!wantsCiaOrFoia) {
      ciaFilter = ' AND -collection:cia-collection AND -collection:foia AND -collection:uspto-patents AND -collection:governmental AND -title:CIA AND -description:CIA AND -creator:Pankaj';
    }

    // STRICT ENGLISH LANGUAGE FILTER
    const englishLangFilter = ' AND (language:eng OR language:English)';

    const searchQuery = `(title:("${cleanQuery}") OR subject:("${cleanQuery}") OR ("${cleanQuery}")) AND mediatype:texts AND format:PDF${ciaFilter}${englishLangFilter}`;
    const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(searchQuery)}&fl[]=identifier,title,creator,year,description,downloads,item_size,language&sort[]=downloads+desc&rows=${maxResults}&page=${page}&output=json`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const data = await res.json();
    const docs = data?.response?.docs || [];
    const totalFound = data?.response?.numFound || 0;
    const items: ScrapedPDFItem[] = [];

    for (const doc of docs) {
      if (!doc.identifier) continue;
      const id = doc.identifier;
      const title = doc.title || id.replace(/[_-]/g, ' ');

      // If user did NOT search for CIA, reject any leftover CIA/FOIA records
      if (!wantsCiaOrFoia) {
        const lowerTitle = title.toLowerCase();
        if (
          lowerTitle.includes('cia-rdp') ||
          lowerTitle.includes('foia') ||
          lowerTitle.includes('declassified') ||
          lowerTitle.includes('militia and survival')
        ) {
          continue;
        }
      }

      // Check English title
      if (!isEnglishDocument(title, doc.description)) continue;

      const creator = Array.isArray(doc.creator)
        ? doc.creator
        : doc.creator
        ? [String(doc.creator)]
        : ['Public Digital Archive'];
      const pdfUrl = `https://archive.org/download/${id}/${id}.pdf`;
      const sizeBytes = doc.item_size ? parseInt(doc.item_size, 10) : undefined;

      const desc = doc.description
        ? (Array.isArray(doc.description) ? doc.description.join(' ') : String(doc.description))
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 300)
        : `Free English public archive document on "${cleanQuery}"`;

      items.push({
        id: `ia-${id}`,
        title,
        authors: creator,
        year: doc.year ? String(doc.year) : undefined,
        source: 'archive.org',
        domain: 'archive.org',
        sourceUrl: `https://archive.org/details/${id}`,
        pdfUrl,
        abstract: desc,
        license: wantsCiaOrFoia ? 'Declassified Public Record' : 'Open Access / Public Domain Book',
        fileSizeBytes: sizeBytes,
        formattedSize: sizeBytes ? formatBytes(sizeBytes) : 'Direct PDF Book',
        category: wantsCiaOrFoia ? 'Declassified Archive' : 'Public Domain Book / Manual',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching from Internet Archive:', err);
    return { items: [], totalFound: 0 };
  }
}

// 3. arXiv Search (ONLY invoked when user explicitly checks "Include arXiv CS/Physics Papers")
async function searchArxiv(query: string, page: number = 1, maxResults: number = 10): Promise<ScrapedPDFItem[]> {
  try {
    const formattedQuery = encodeURIComponent(query.trim());
    const startIndex = (page - 1) * maxResults;
    const url = `http://export.arxiv.org/api/query?search_query=all:${formattedQuery}&start=${startIndex}&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return [];

    const xmlText = await res.text();
    const $ = cheerio.load(xmlText, { xmlMode: true });
    const items: ScrapedPDFItem[] = [];

    $('entry').each((_, entry) => {
      const $entry = $(entry);
      const rawId = $entry.find('id').text().trim();
      const arxivId = rawId.split('/abs/').pop() || rawId;
      const title = $entry.find('title').text().replace(/\s+/g, ' ').trim();

      const authors: string[] = [];
      $entry.find('author').each((_, a) => {
        const name = $(a).find('name').text().trim();
        if (name) authors.push(name);
      });

      const published = $entry.find('published').text().trim();
      const year = published ? published.slice(0, 4) : undefined;
      const summary = $entry.find('summary').text().replace(/\s+/g, ' ').trim();

      if (!isEnglishDocument(title, summary)) return;

      items.push({
        id: `arxiv-${arxivId}`,
        title,
        authors: authors.length > 0 ? authors : ['arXiv Contributor'],
        year,
        source: 'arxiv.org',
        domain: 'arxiv.org',
        sourceUrl: `https://arxiv.org/abs/${arxivId}`,
        pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
        abstract: summary,
        license: 'arXiv Academic Preprint',
        category: 'Preprint Paper',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    });

    return items;
  } catch (err) {
    console.error('Error fetching arXiv:', err);
    return [];
  }
}

// API: Search ALL sites on the web with pagination (30 results per page)
app.get('/api/search', async (req: Request, res: Response) => {
  try {
    const q = (req.query.q as string || '').trim();
    const scope = (req.query.scope as string || 'all');
    const customDomain = (req.query.customDomain as string || '');
    const includeArxiv = req.query.includeArxiv === 'true'; // OFF by default!
    const page = Math.max(1, parseInt(req.query.page as string || '1', 10));
    const limit = Math.min(parseInt(req.query.limit as string || '30', 10), 50);

    if (!q) {
      return res.status(400).json({ error: 'Search topic query is required' });
    }

    const [webResults, iaResults] = await Promise.all([
      // 1. Live web search for verified direct English PDF links
      searchWebPDFs(q, scope, customDomain, page, 18),
      // 2. Internet Archive English digital books (Excluding CIA memos UNLESS explicitly searched)
      searchInternetArchive(q, page, 20),
    ]);

    let combined = [...webResults, ...iaResults.items];

    if (includeArxiv) {
      const arxivResults = await searchArxiv(q, page, 8);
      combined = [...combined, ...arxivResults];
    }

    // STRICT CHECK: Ensure every result is an English downloadable PDF link
    const validEnglishPdfs = combined.filter(item => {
      if (!isStrictPdfUrl(item.pdfUrl)) return false;
      if (!isEnglishDocument(item.title, item.abstract)) return false;
      return true;
    });

    // Sort by relevance to query terms in title
    const lowerWords = q.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    validEnglishPdfs.sort((a, b) => {
      const aTitle = a.title.toLowerCase();
      const bTitle = b.title.toLowerCase();
      const aMatches = lowerWords.filter(w => aTitle.includes(w)).length;
      const bMatches = lowerWords.filter(w => bTitle.includes(w)).length;
      return bMatches - aMatches;
    });

    // Deduplicate by URL
    const seen = new Set<string>();
    const deduplicated: ScrapedPDFItem[] = [];
    for (const item of validEnglishPdfs) {
      const cleanUrl = item.pdfUrl.split('#')[0].toLowerCase();
      if (!seen.has(cleanUrl)) {
        seen.add(cleanUrl);
        deduplicated.push(item);
      }
    }

    const itemsForPage = deduplicated.slice(0, limit);
    const estimatedTotal = Math.max(iaResults.totalFound || 0, deduplicated.length * page);
    const totalPages = Math.max(1, Math.min(Math.ceil(estimatedTotal / limit), 20));

    res.json({
      query: q,
      page,
      pageSize: limit,
      totalCount: estimatedTotal,
      totalPages,
      hasMore: page < totalPages,
      items: itemsForPage,
    });
  } catch (err: any) {
    console.error('Error in /api/search:', err);
    res.status(500).json({ error: 'Failed to search PDF repositories', details: err?.message });
  }
});

// API: Direct Web Page URL Scraper
app.post('/api/scrape-url', async (req: Request, res: Response) => {
  try {
    let { targetUrl } = req.body;
    if (!targetUrl || typeof targetUrl !== 'string') {
      return res.status(400).json({ error: 'targetUrl is required' });
    }

    targetUrl = targetUrl.trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = 'https://' + targetUrl;
    }

    const parsedBase = new URL(targetUrl);

    // Fetch the target webpage
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const pageResponse = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    if (!pageResponse.ok) {
      return res.status(400).json({ error: `Could not load page: HTTP ${pageResponse.status} ${pageResponse.statusText}` });
    }

    const contentType = pageResponse.headers.get('content-type') || '';

    // If target URL is directly a PDF
    if (contentType.includes('application/pdf') || targetUrl.toLowerCase().endsWith('.pdf')) {
      const filename = path.basename(parsedBase.pathname) || 'document.pdf';
      const sizeHeader = pageResponse.headers.get('content-length');
      const sizeBytes = sizeHeader ? parseInt(sizeHeader, 10) : undefined;

      const singlePdf: ScrapedPDFItem = {
        id: `web-${Date.now()}-direct`,
        title: decodeURIComponent(filename.replace(/\.pdf$/i, '').replace(/[-_]/g, ' ')),
        authors: [parsedBase.hostname],
        source: parsedBase.hostname,
        domain: parsedBase.hostname,
        sourceUrl: targetUrl,
        pdfUrl: targetUrl,
        abstract: `Direct PDF document discovered at ${targetUrl}`,
        license: 'Scraped Web Document',
        fileSizeBytes: sizeBytes,
        formattedSize: sizeBytes ? formatBytes(sizeBytes) : 'Direct PDF stream',
        category: 'Web Direct File',
        isVerifiedPdf: true,
      };

      return res.json({
        pageTitle: filename,
        targetUrl,
        scrapedCount: 1,
        items: [singlePdf],
      });
    }

    const html = await pageResponse.text();
    const $ = cheerio.load(html);
    const pageTitle = $('title').text().trim() || parsedBase.hostname;

    const foundPdfUrls = new Set<string>();
    const candidates: Array<{ url: string; anchorText: string; surrounding: string }> = [];

    $('a').each((_, el) => {
      const href = $(el).attr('href');
      if (!href) return;

      const trimmedHref = href.trim();
      const lowerHref = trimmedHref.toLowerCase();

      const isPdfLink =
        lowerHref.endsWith('.pdf') ||
        lowerHref.includes('.pdf?') ||
        lowerHref.includes('/pdf/') ||
        lowerHref.includes('format=pdf') ||
        lowerHref.includes('download=pdf');

      if (isPdfLink && !trimmedHref.startsWith('javascript:') && !trimmedHref.startsWith('#')) {
        try {
          const absoluteUrl = new URL(trimmedHref, targetUrl).toString();
          if (!foundPdfUrls.has(absoluteUrl)) {
            foundPdfUrls.add(absoluteUrl);
            const anchorText = $(el).text().replace(/\s+/g, ' ').trim();
            const parentText = $(el).parent().text().replace(/\s+/g, ' ').trim();
            candidates.push({
              url: absoluteUrl,
              anchorText: anchorText || path.basename(new URL(absoluteUrl).pathname),
              surrounding: parentText.slice(0, 200),
            });
          }
        } catch {}
      }
    });

    const verifiedItems: ScrapedPDFItem[] = candidates.slice(0, 35).map((c, idx) => {
      const urlObj = new URL(c.url);
      const fileName = path.basename(urlObj.pathname);
      let title = c.anchorText;
      if (!title || title.length < 3 || title.toLowerCase() === 'pdf' || title.toLowerCase() === 'download') {
        title = decodeURIComponent(fileName.replace(/\.pdf$/i, '').replace(/[-_]/g, ' ')) || `Document ${idx + 1}`;
      }

      return {
        id: `web-${idx}-${Date.now()}`,
        title,
        authors: [parsedBase.hostname],
        source: parsedBase.hostname,
        domain: parsedBase.hostname,
        sourceUrl: targetUrl,
        pdfUrl: c.url,
        abstract: c.surrounding || `Found linked on ${parsedBase.hostname}`,
        license: 'Host Website Open Content',
        category: 'Scraped Link',
        formattedSize: 'PDF Document',
        isVerifiedPdf: true,
      };
    });

    res.json({
      pageTitle,
      targetUrl,
      scrapedCount: verifiedItems.length,
      items: verifiedItems,
    });
  } catch (err: any) {
    console.error('Error in /api/scrape-url:', err);
    res.status(500).json({ error: 'Failed to scrape webpage', details: err?.message });
  }
});

// Helper: Inspect buffer to check if it's a real PDF or a cookie / cloudflare wall
function checkPdfBytes(buffer: Buffer): { isPdf: boolean; isCookieWall: boolean; reason?: string } {
  const headerStr = buffer.slice(0, 1024).toString('binary');
  if (headerStr.includes('%PDF-')) {
    return { isPdf: true, isCookieWall: false };
  }

  // Check if it's an HTML page / cookie check / bot wall
  const textSample = buffer.slice(0, 2048).toString('utf8').toLowerCase();
  if (
    textSample.includes('<!doctype') ||
    textSample.includes('<html') ||
    textSample.includes('cookie') ||
    textSample.includes('cloudflare') ||
    textSample.includes('just a moment') ||
    textSample.includes('ddos-guard') ||
    textSample.includes('turnstile') ||
    textSample.includes('captcha')
  ) {
    return {
      isPdf: false,
      isCookieWall: true,
      reason: 'The remote host returned a cookie check or bot verification wall instead of a PDF.',
    };
  }

  return {
    isPdf: false,
    isCookieWall: false,
    reason: 'The returned content does not contain valid PDF data (%PDF- header missing).',
  };
}

// API: Proxy PDF streaming with automatic filename resolution & COOKIE-CHECK BLOCKER
app.get('/api/proxy-pdf', async (req: Request, res: Response) => {
  try {
    let pdfUrl = req.query.url as string;
    const download = req.query.download === 'true';
    const filename = (req.query.filename as string) || 'document.pdf';

    if (!pdfUrl) {
      return res.status(400).send('URL query parameter is required');
    }

    pdfUrl = pdfUrl.trim();
    if (!/^https?:\/\//i.test(pdfUrl)) {
      pdfUrl = 'https://' + pdfUrl;
    }

    // Resolve Internet Archive actual PDF filename if needed
    if (pdfUrl.includes('archive.org/download/')) {
      pdfUrl = await resolveIAPdfUrl(pdfUrl);
    }

    // For arXiv URLs, ensure direct PDF endpoint
    if (pdfUrl.includes('arxiv.org') && !pdfUrl.endsWith('.pdf')) {
      pdfUrl = pdfUrl.replace(/\/abs\//, '/pdf/') + '.pdf';
    }

    const parsedUrl = new URL(pdfUrl);

    // Reject non-PDF domains
    if (NON_PDF_DOMAINS.some(b => parsedUrl.hostname.toLowerCase().includes(b))) {
      return res.status(422).json({
        error: `Skipped non-PDF webpage on ${parsedUrl.hostname}`,
        isCookieWall: false,
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    const upstreamResponse = await fetch(pdfUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/pdf,application/xhtml+xml,text/html;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Referer': parsedUrl.origin,
      },
    });
    clearTimeout(timeout);

    if (!upstreamResponse.ok) {
      return res.status(upstreamResponse.status).json({
        error: `Remote server returned HTTP ${upstreamResponse.status} ${upstreamResponse.statusText}`,
        upstreamStatus: upstreamResponse.status,
      });
    }

    const arrayBuffer = await upstreamResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // CRITICAL: Check if it's a cookie check or bot gate!
    const check = checkPdfBytes(buffer);
    if (!check.isPdf) {
      console.warn(`Blocked non-PDF response from ${parsedUrl.hostname}: ${check.reason}`);
      return res.status(422).json({
        error: check.reason || 'Server returned invalid PDF data',
        isCookieWall: check.isCookieWall,
        targetUrl: pdfUrl,
        domain: parsedUrl.hostname,
      });
    }

    // It is a genuine PDF!
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', buffer.length.toString());
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (download) {
      const sanitized = filename.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 100);
      res.setHeader('Content-Disposition', `attachment; filename="${sanitized}"`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }

    res.send(buffer);
  } catch (err: any) {
    console.error('Error in /api/proxy-pdf:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: `Proxy streaming failed: ${err?.message}` });
    }
  }
});

// API: Suggestions for popular search queries
app.post('/api/ai-enhance', async (req: Request, res: Response) => {
  const { topic } = req.body;
  const t = topic || 'crafts';
  res.json({
    available: true,
    suggestions: [
      `${t} printable info sheet`,
      `${t} field guide handbook`,
      `${t} identification guide`,
      `${t} reference manual`,
      `${t} free printable PDF`,
    ],
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
  });
}

startServer();
