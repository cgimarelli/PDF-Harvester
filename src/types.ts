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

export type QueueItemStatus = 'idle' | 'queued' | 'downloading' | 'completed' | 'paused' | 'error';

export interface QueueItem {
  id: string;
  item: ScrapedPDFItem;
  status: QueueItemStatus;
  progressPercent: number;
  loadedBytes: number;
  totalBytes: number;
  blob?: Blob;
  blobUrl?: string;
  error?: string;
  addedAt: number;
  completedAt?: number;
}

export type SearchScope = 'all' | 'academic' | 'gov' | 'tech' | 'custom';

export interface SearchState {
  query: string;
  scope: SearchScope;
  customDomain: string;
  includeArxiv: boolean;
  mode: 'topic' | 'url';
  targetUrl: string;
}

export interface SearchResultsResponse {
  query: string;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasMore: boolean;
  items: ScrapedPDFItem[];
}
