import path from 'path';
import * as cheerio from 'cheerio';

export interface ApiRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
  body?: any;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: any) => any;
  send: (body: any) => any;
  setHeader: (name: string, value: string) => any;
  redirect?: (status: number, url: string) => any;
  headersSent?: boolean;
}

export interface ScrapedPDFItem {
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

function getQueryParam(req: ApiRequest, key: string, fallback = ''): string {
  const val = req.query?.[key];
  if (Array.isArray(val)) return String(val[0] ?? fallback);
  if (val === undefined || val === null) return fallback;
  return String(val);
}

function getJsonBody(req: ApiRequest): Record<string, any> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString('utf8'));
    } catch {
      return {};
    }
  }
  return req.body;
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
export const NON_PDF_DOMAINS = [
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
export function isStrictPdfUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (NON_PDF_DOMAINS.some(b => host.includes(b))) return false;

    const lower = urlStr.toLowerCase();
    const hasPdfPattern =
      lower.endsWith('.pdf') ||
      lower.includes('.pdf?') ||
      lower.includes('.pdf/') ||
      lower.includes('/pdf/') ||
      lower.includes('format=pdf') ||
      lower.includes('download=pdf') ||
      lower.includes('pdf_download') ||
      lower.includes('download_pdf') ||
      (host.includes('osti.gov') && lower.includes('/servlets/purl/')) ||
      (host.includes('ntrs.nasa.gov') && lower.includes('/downloads/'));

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
export function isEnglishDocument(title: string, abstract?: string): boolean {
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
      siteFilter = ' (site:edu OR site:ac.uk OR site:arxiv.org OR site:zenodo.org OR site:biorxiv.org OR site:medrxiv.org OR site:escholarship.org OR site:scholarworks.calstate.edu)';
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
          const rawHref = $(el).find('a[data-matarget="algo"]').attr('href') || $(el).find('a').attr('href');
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
      } catch {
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

// Helper: Check if metadata text contains at least one meaningful query keyword
function matchesQueryKeywords(query: string, title: string, abstract?: string): boolean {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !['the', 'and', 'for', 'with', 'pdf', 'free', 'paper', 'papers', 'research', 'guide', 'handbook', 'study'].includes(w));
  if (words.length === 0) return true;
  const hay = `${title} ${abstract || ''}`.toLowerCase();
  return words.some(w => hay.includes(w));
}

// Helper: Strip HTML tags and collapse whitespace
function cleanSnippet(raw: unknown, maxLen: number = 320): string {
  if (!raw) return '';
  const text = Array.isArray(raw) ? raw.join(' ') : String(raw);
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

// 3. arXiv Search (Auto-enabled for Educational/Academic scope, or opt-in via checkbox)
async function searchArxiv(
  query: string,
  page: number = 1,
  maxResults: number = 10
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const formattedQuery = encodeURIComponent(cleanQuery);
    const startIndex = (page - 1) * maxResults;
    const url = `https://export.arxiv.org/api/query?search_query=all:${formattedQuery}&start=${startIndex}&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const xmlText = await res.text();
    const $ = cheerio.load(xmlText, { xmlMode: true });
    const totalFound = parseInt($('opensearch\\:totalResults, totalResults').first().text().trim() || '0', 10) || 0;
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
      const summary = $entry.find('summary').text().replace(/\s+/g, ' ').trim().slice(0, 320);

      if (!title || !isEnglishDocument(title, summary)) return;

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
        license: 'arXiv Open Access Preprint',
        category: 'Academic Preprint',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    });

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching arXiv:', err);
    return { items: [], totalFound: 0 };
  }
}

// 4. Zenodo Open Access Research Repository (publications with direct PDFs)
async function searchZenodo(
  query: string,
  page: number = 1,
  maxResults: number = 10
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const url = `https://zenodo.org/api/records?q=${encodeURIComponent(cleanQuery)}&type=publication&access_right=open&file_type=pdf&size=${maxResults}&page=${page}&sort=bestmatch`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'OpenPDFHarvester/1.0' },
    });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const data = await res.json();
    const hits: any[] = data?.hits?.hits || [];
    const totalFound = typeof data?.hits?.total === 'number'
      ? data.hits.total
      : data?.hits?.total?.value || 0;

    const items: ScrapedPDFItem[] = [];

    for (const rec of hits) {
      const meta = rec?.metadata || {};
      const title = cleanSnippet(meta.title, 260);
      if (!title) continue;

      // Filter strictly for English when language metadata is provided
      const langRaw = meta.language;
      if (langRaw) {
        const langStr = String(Array.isArray(langRaw) ? langRaw.join(' ') : langRaw).toLowerCase();
        if (langStr && !langStr.includes('eng') && langStr !== 'en') {
          continue;
        }
      }

      const files: any[] = Array.isArray(rec.files) ? rec.files : [];
      const pdfFile = files.find(f => f?.key && String(f.key).toLowerCase().endsWith('.pdf'));
      if (!pdfFile) continue;

      const abstract = cleanSnippet(meta.description, 320);
      if (!isEnglishDocument(title, abstract)) continue;

      const creators: string[] = Array.isArray(meta.creators)
        ? meta.creators.map((c: any) => c?.name).filter(Boolean).slice(0, 6)
        : [];
      const pubDate = meta.publication_date ? String(meta.publication_date) : '';
      const year = pubDate ? pubDate.slice(0, 4) : undefined;
      const pdfUrl = `https://zenodo.org/records/${rec.id}/files/${encodeURIComponent(pdfFile.key)}?download=1`;
      const sizeBytes = typeof pdfFile.size === 'number' ? pdfFile.size : undefined;
      const licenseId = meta.license?.id ? String(meta.license.id).toUpperCase() : 'Open Access';

      items.push({
        id: `zenodo-${rec.id}`,
        title,
        authors: creators.length > 0 ? creators : ['Zenodo Author'],
        year,
        source: 'zenodo.org',
        domain: 'zenodo.org',
        sourceUrl: rec.links?.self_html || `https://zenodo.org/records/${rec.id}`,
        pdfUrl,
        abstract: abstract || `Open access research publication hosted on Zenodo.`,
        license: `Zenodo (${licenseId})`,
        fileSizeBytes: sizeBytes,
        formattedSize: sizeBytes ? formatBytes(sizeBytes) : 'Direct PDF',
        category: 'Research Publication',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching Zenodo:', err);
    return { items: [], totalFound: 0 };
  }
}

// 5. ERIC (Education Resources Information Center - Peer-Reviewed & Full-Text PDFs)
async function searchERIC(
  query: string,
  page: number = 1,
  maxResults: number = 8
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const start = (page - 1) * maxResults;
    const searchExpr = `${cleanQuery} AND e_fulltextauth:1 AND language:English`;
    const url = `https://api.ies.ed.gov/eric/?search=${encodeURIComponent(searchExpr)}&format=json&rows=${maxResults}&start=${start}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const data = await res.json();
    const docs: any[] = data?.response?.docs || [];
    const totalFound = data?.response?.numFound || 0;
    const items: ScrapedPDFItem[] = [];

    for (const doc of docs) {
      if (!doc?.id || !doc?.title) continue;
      const title = cleanSnippet(doc.title, 260);
      const abstract = cleanSnippet(doc.description, 320);

      if (!isEnglishDocument(title, abstract)) continue;

      const authors = Array.isArray(doc.author) && doc.author.length > 0
        ? doc.author.slice(0, 6)
        : ['ERIC Author'];
      const year = doc.publicationdateyear ? String(doc.publicationdateyear) : undefined;
      const peerReviewed = doc.peerreviewed === 'T';

      items.push({
        id: `eric-${doc.id}`,
        title,
        authors,
        year,
        source: 'eric.ed.gov',
        domain: 'files.eric.ed.gov',
        sourceUrl: `https://eric.ed.gov/?id=${doc.id}`,
        pdfUrl: `https://files.eric.ed.gov/fulltext/${doc.id}.pdf`,
        abstract: abstract || 'Full-text research paper from the Education Resources Information Center.',
        license: peerReviewed ? 'ERIC Peer-Reviewed Open PDF' : 'ERIC Full-Text Open PDF',
        category: peerReviewed ? 'Peer-Reviewed Paper' : 'Academic Paper',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching ERIC:', err);
    return { items: [], totalFound: 0 };
  }
}

// 6. DOAJ (Directory of Open Access Journals - direct PDF journal links)
async function searchDOAJ(
  query: string,
  page: number = 1,
  maxFetch: number = 20
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const url = `https://doaj.org/api/search/articles/${encodeURIComponent(cleanQuery)}?pageSize=${maxFetch}&page=${page}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const data = await res.json();
    const results: any[] = data?.results || [];
    const totalFound = data?.total || 0;
    const items: ScrapedPDFItem[] = [];

    for (const r of results) {
      const bj = r?.bibjson;
      if (!bj?.title) continue;

      const langs: string[] = Array.isArray(bj.journal?.language) ? bj.journal.language : [];
      if (langs.length > 0 && !langs.some(l => l.toUpperCase() === 'EN' || l.toUpperCase() === 'ENG')) {
        continue;
      }

      const links: any[] = Array.isArray(bj.link) ? bj.link : [];
      const pdfLink = links.find(
        l =>
          l?.url &&
          (String(l.content_type || '').toLowerCase() === 'pdf' || isStrictPdfUrl(String(l.url)))
      );
      if (!pdfLink?.url || !isStrictPdfUrl(String(pdfLink.url))) continue;

      const title = cleanSnippet(bj.title, 260);
      const abstract = cleanSnippet(bj.abstract, 320);
      if (!isEnglishDocument(title, abstract)) continue;

      const authors = Array.isArray(bj.author)
        ? bj.author.map((a: any) => a?.name).filter(Boolean).slice(0, 6)
        : [];
      const domain = extractHostname(String(pdfLink.url));
      const journalTitle = bj.journal?.title ? String(bj.journal.title) : domain;

      items.push({
        id: `doaj-${r.id || items.length}-${page}`,
        title,
        authors: authors.length > 0 ? authors : [journalTitle],
        year: bj.year ? String(bj.year) : undefined,
        source: 'doaj.org',
        domain,
        sourceUrl: `https://doaj.org/article/${r.id}`,
        pdfUrl: String(pdfLink.url),
        abstract: abstract || `Open-access journal article published in ${journalTitle}.`,
        license: 'DOAJ Open Access Journal Article',
        category: 'Journal Article',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching DOAJ:', err);
    return { items: [], totalFound: 0 };
  }
}

// 7. NASA Technical Reports Server (NTRS) - Science, Engineering & Research PDFs
async function searchNTRS(
  query: string,
  page: number = 1,
  maxResults: number = 6
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const from = (page - 1) * maxResults;
    const url = `https://ntrs.nasa.gov/api/citations/search?q=${encodeURIComponent(cleanQuery)}&page%5Bsize%5D=${maxResults}&page%5Bfrom%5D=${from}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const data = await res.json();
    const results: any[] = data?.results || [];
    const totalFound = data?.stats?.total || 0;
    const items: ScrapedPDFItem[] = [];

    for (const r of results) {
      if (!r?.id || !r?.title) continue;
      const downloads: any[] = Array.isArray(r.downloads) ? r.downloads : [];
      const pdfRel = downloads.find(d => d?.links?.pdf)?.links?.pdf;
      if (!pdfRel) continue;

      const title = cleanSnippet(r.title, 260);
      const abstract = cleanSnippet(r.abstract, 320);
      if (!matchesQueryKeywords(cleanQuery, title, abstract)) continue;
      if (!isEnglishDocument(title, abstract)) continue;

      const authors: string[] = Array.isArray(r.authorAffiliations)
        ? r.authorAffiliations.map((a: any) => a?.meta?.author?.name).filter(Boolean).slice(0, 6)
        : [];
      const pdfUrl = pdfRel.startsWith('http') ? pdfRel : `https://ntrs.nasa.gov${pdfRel}`;
      const year = r.publicationDate ? String(r.publicationDate).slice(0, 4) : (r.created ? String(r.created).slice(0, 4) : undefined);

      items.push({
        id: `ntrs-${r.id}`,
        title,
        authors: authors.length > 0 ? authors : ['NASA Technical Reports'],
        year,
        source: 'ntrs.nasa.gov',
        domain: 'ntrs.nasa.gov',
        sourceUrl: `https://ntrs.nasa.gov/citations/${r.id}`,
        pdfUrl,
        abstract: abstract || 'Open-access scientific/technical paper from the NASA Technical Reports Server.',
        license: 'NASA Public Domain Technical Paper',
        category: 'Technical Report / Paper',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching NASA NTRS:', err);
    return { items: [], totalFound: 0 };
  }
}

// 8. OSTI.gov (US Dept. of Energy Scientific & Technical Research PDFs)
async function searchOSTI(
  query: string,
  page: number = 1,
  maxResults: number = 6
): Promise<{ items: ScrapedPDFItem[]; totalFound: number }> {
  try {
    const cleanQuery = query.trim();
    if (!cleanQuery) return { items: [], totalFound: 0 };

    const url = `https://www.osti.gov/api/v1/records?q=${encodeURIComponent(cleanQuery)}&has_fulltext=true&rows=${maxResults}&page=${page}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timeout);

    if (!res.ok) return { items: [], totalFound: 0 };

    const docs: any[] = await res.json();
    if (!Array.isArray(docs)) return { items: [], totalFound: 0 };

    const totalHeader = res.headers.get('X-Total-Count');
    const totalFound = totalHeader ? parseInt(totalHeader, 10) || docs.length : docs.length;
    const items: ScrapedPDFItem[] = [];

    for (const doc of docs) {
      if (!doc?.osti_id || !doc?.title) continue;
      if (doc.language && !String(doc.language).toLowerCase().includes('eng')) continue;

      const title = cleanSnippet(doc.title, 260);
      const abstract = cleanSnippet(doc.description, 320);
      if (!matchesQueryKeywords(cleanQuery, title, abstract)) continue;
      if (!isEnglishDocument(title, abstract)) continue;

      const links: any[] = Array.isArray(doc.links) ? doc.links : [];
      const fulltext = links.find(l => l?.rel === 'fulltext' && l?.href);
      const pdfUrl = fulltext?.href || `https://www.osti.gov/servlets/purl/${doc.osti_id}`;
      const authors = Array.isArray(doc.authors)
        ? doc.authors.slice(0, 6).map((a: any) => String(a).replace(/\s*\[.*?\]\s*/g, '').trim()).filter(Boolean)
        : [];
      const year = doc.publication_date ? String(doc.publication_date).slice(0, 4) : undefined;

      items.push({
        id: `osti-${doc.osti_id}`,
        title,
        authors: authors.length > 0 ? authors : ['OSTI Contributor'],
        year,
        source: 'osti.gov',
        domain: 'osti.gov',
        sourceUrl: `https://www.osti.gov/biblio/${doc.osti_id}`,
        pdfUrl,
        abstract: abstract || 'Full-text scientific/technical research paper from OSTI.gov.',
        license: 'OSTI Open Scientific Research',
        category: doc.product_type ? String(doc.product_type) : 'Research Report',
        formattedSize: 'Direct PDF',
        isVerifiedPdf: true,
      });
    }

    return { items, totalFound };
  } catch (err) {
    console.error('Error fetching OSTI:', err);
    return { items: [], totalFound: 0 };
  }
}

// Helper: Inspect buffer to check if it's a real PDF or a cookie / cloudflare wall
function checkPdfBytes(buffer: Buffer): { isPdf: boolean; isCookieWall: boolean; reason?: string } {
  const headerStr = buffer.subarray(0, 1024).toString('binary');
  if (headerStr.includes('%PDF-')) {
    return { isPdf: true, isCookieWall: false };
  }

  // Check if it's an HTML page / cookie check / bot wall
  const textSample = buffer.subarray(0, 2048).toString('utf8').toLowerCase();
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

// Handler: Search ALL sites on the web with pagination (30 results per page)
export async function handleSearch(req: ApiRequest, res: ApiResponse) {
  try {
    const q = getQueryParam(req, 'q').trim();
    const scope = getQueryParam(req, 'scope', 'all');
    const customDomain = getQueryParam(req, 'customDomain', '');
    const includeArxiv = getQueryParam(req, 'includeArxiv') === 'true'; // OFF by default for general topics!
    const page = Math.max(1, parseInt(getQueryParam(req, 'page', '1'), 10) || 1);
    const limit = Math.min(Math.max(1, parseInt(getQueryParam(req, 'limit', '30'), 10) || 30), 50);

    if (!q) {
      return res.status(400).json({ error: 'Search topic query is required' });
    }

    let combined: ScrapedPDFItem[] = [];
    let repoTotal = 0;

    if (scope === 'academic') {
      // Dedicated academic & research paper repository search (arXiv, Zenodo, ERIC, DOAJ, NASA NTRS, OSTI + academic web PDFs)
      const [arxivRes, zenodoRes, ericRes, doajRes, ntrsRes, ostiRes, webRes] = await Promise.all([
        searchArxiv(q, page, 8),
        searchZenodo(q, page, 10),
        searchERIC(q, page, 6),
        searchDOAJ(q, page, 20),
        searchNTRS(q, page, 5),
        searchOSTI(q, page, 5),
        searchWebPDFs(q, 'academic', customDomain, page, 8),
      ]);

      // Interleave results across repositories so every source is fairly represented on the page
      const buckets = [
        zenodoRes.items,
        arxivRes.items,
        doajRes.items,
        ericRes.items,
        ntrsRes.items,
        ostiRes.items,
        webRes,
      ];
      const maxLen = Math.max(...buckets.map(b => b.length));
      for (let i = 0; i < maxLen; i++) {
        for (const bucket of buckets) {
          if (bucket[i]) combined.push(bucket[i]);
        }
      }

      repoTotal =
        arxivRes.totalFound +
        zenodoRes.totalFound +
        ericRes.totalFound +
        doajRes.totalFound +
        ntrsRes.totalFound +
        ostiRes.totalFound;
    } else {
      const [webResults, iaResults] = await Promise.all([
        // 1. Live web search for verified direct English PDF links
        searchWebPDFs(q, scope, customDomain, page, 18),
        // 2. Internet Archive English digital books (Excluding CIA memos UNLESS explicitly searched)
        searchInternetArchive(q, page, 20),
      ]);

      combined = [...webResults, ...iaResults.items];
      repoTotal = iaResults.totalFound || 0;

      if (includeArxiv) {
        const arxivResults = await searchArxiv(q, page, 8);
        combined = [...combined, ...arxivResults.items];
        repoTotal += arxivResults.totalFound;
      }
    }

    // STRICT CHECK: Ensure every result is an English downloadable PDF link
    const validEnglishPdfs = combined.filter(item => {
      if (!isStrictPdfUrl(item.pdfUrl)) return false;
      if (!isEnglishDocument(item.title, item.abstract)) return false;
      return true;
    });

    // Sort by relevance to query terms in title (stable sort preserves interleaved repo diversity on ties)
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
    const estimatedTotal = Math.max(repoTotal, deduplicated.length * page);
    const totalPages = Math.max(1, Math.min(Math.ceil(estimatedTotal / limit), 20));

    return res.status(200).json({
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
    return res.status(500).json({ error: 'Failed to search PDF repositories', details: err?.message });
  }
}

// Handler: Direct Web Page URL Scraper
export async function handleScrapeUrl(req: ApiRequest, res: ApiResponse) {
  try {
    const body = getJsonBody(req);
    let { targetUrl } = body;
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
      const filename = path.posix.basename(parsedBase.pathname) || 'document.pdf';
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

      return res.status(200).json({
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
              anchorText: anchorText || path.posix.basename(new URL(absoluteUrl).pathname),
              surrounding: parentText.slice(0, 200),
            });
          }
        } catch {}
      }
    });

    const verifiedItems: ScrapedPDFItem[] = candidates.slice(0, 35).map((c, idx) => {
      const urlObj = new URL(c.url);
      const fileName = path.posix.basename(urlObj.pathname);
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

    return res.status(200).json({
      pageTitle,
      targetUrl,
      scrapedCount: verifiedItems.length,
      items: verifiedItems,
    });
  } catch (err: any) {
    console.error('Error in /api/scrape-url:', err);
    return res.status(500).json({ error: 'Failed to scrape webpage', details: err?.message });
  }
}

// Handler: Proxy PDF streaming with automatic filename resolution & COOKIE-CHECK BLOCKER
export async function handleProxyPdf(req: ApiRequest, res: ApiResponse) {
  try {
    let pdfUrl = getQueryParam(req, 'url').trim();
    const download = getQueryParam(req, 'download') === 'true';
    const filename = getQueryParam(req, 'filename', 'document.pdf');

    if (!pdfUrl) {
      return res.status(400).send('URL query parameter is required');
    }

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

    // Vercel serverless responses have a 4.5 MB payload limit
    const isVercel = process.env.VERCEL === '1';
    if (isVercel && buffer.length > 4.3 * 1024 * 1024) {
      if (download && typeof res.redirect === 'function') {
        return res.redirect(302, pdfUrl);
      }
      return res.status(413).json({
        error: `This PDF (${formatBytes(buffer.length)}) exceeds Vercel's 4.5 MB serverless proxy limit. Use "Open Direct Link in Browser" to view or download it directly.`,
        targetUrl: pdfUrl,
        isTooLargeForProxy: true,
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

    return res.status(200).send(buffer);
  } catch (err: any) {
    console.error('Error in /api/proxy-pdf:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: `Proxy streaming failed: ${err?.message}` });
    }
  }
}

// Handler: Suggestions for popular search queries
export async function handleAiEnhance(req: ApiRequest, res: ApiResponse) {
  const body = getJsonBody(req);
  const { topic } = body;
  const t = topic || 'crafts';
  return res.status(200).json({
    available: true,
    suggestions: [
      `${t} printable info sheet`,
      `${t} field guide handbook`,
      `${t} identification guide`,
      `${t} reference manual`,
      `${t} free printable PDF`,
    ],
  });
}
