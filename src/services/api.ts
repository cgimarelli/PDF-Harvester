import { ScrapedPDFItem, SearchScope, SearchResultsResponse } from '../types';

export async function searchPDFRepositories(
  query: string,
  scope: SearchScope = 'all',
  customDomain: string = '',
  includeArxiv: boolean = false,
  page: number = 1,
  limit: number = 30
): Promise<SearchResultsResponse> {
  const params = new URLSearchParams({
    q: query,
    scope,
    customDomain,
    includeArxiv: includeArxiv ? 'true' : 'false',
    page: page.toString(),
    limit: limit.toString(),
  });

  const res = await fetch(`/api/search?${params.toString()}`);
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `Search failed with status ${res.status}`);
  }

  return res.json();
}

export async function scrapeWebpageForPDFs(
  targetUrl: string
): Promise<{ pageTitle: string; targetUrl: string; scrapedCount: number; items: ScrapedPDFItem[] }> {
  const res = await fetch('/api/scrape-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetUrl }),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `Scraping failed with status ${res.status}`);
  }

  return res.json();
}

export function getProxyPdfUrl(pdfUrl: string, download: boolean = false, filename?: string): string {
  const params = new URLSearchParams({
    url: pdfUrl,
    download: download ? 'true' : 'false',
    filename: filename || 'document.pdf',
  });
  return `/api/proxy-pdf?${params.toString()}`;
}

export async function getAiTopicSuggestions(topic: string): Promise<string[]> {
  try {
    const res = await fetch('/api/ai-enhance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    });
    const data = await res.json();
    if (data.available && Array.isArray(data.suggestions)) {
      return data.suggestions;
    }
  } catch (err) {
    console.warn('Topic suggestions error:', err);
  }

  return [
    `${topic} beginner guide`,
    `${topic} handbook and manual`,
    `${topic} illustrated patterns`,
    `${topic} step by step tutorials`,
  ];
}
