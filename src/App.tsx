import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Header } from './components/Header';
import { SearchSection } from './components/SearchSection';
import { ResultsList } from './components/ResultsList';
import { QueueDrawer } from './components/QueueDrawer';
import { PDFPreviewModal } from './components/PDFPreviewModal';
import { ScrapedPDFItem, QueueItem, SearchState } from './types';
import {
  searchPDFRepositories,
  scrapeWebpageForPDFs,
  getAiTopicSuggestions,
} from './services/api';
import {
  downloadItemBlob,
  createZipOfCompleted,
  triggerBrowserDownload,
} from './services/downloadManager';
import {
  DownloadCloud,
  AlertTriangle,
  FolderDown,
  BookOpen,
} from 'lucide-react';

export default function App() {
  // Search State: Real-world search query by default (e.g. Medicinal Plants Guide), arXiv disabled
  const [searchState, setSearchState] = useState<SearchState>({
    query: 'Medicinal Plants Guide',
    scope: 'all',
    customDomain: '',
    includeArxiv: false,
    mode: 'topic',
    targetUrl: '',
  });

  const [results, setResults] = useState<ScrapedPDFItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastExecutedQuery, setLastExecutedQuery] = useState('');
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Suggestions state
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);

  // Download Queue State
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isQueueRunning, setIsQueueRunning] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [concurrency, setConcurrency] = useState(2);
  const [autoSaveIndividual, setAutoSaveIndividual] = useState(false);

  // Zip Export State
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState({ percent: 0, currentFile: '' });

  // Preview Modal State
  const [previewItem, setPreviewItem] = useState<ScrapedPDFItem | null>(null);

  // Abort controllers for running downloads
  const activeAbortsRef = useRef<Map<string, AbortController>>(new Map());

  // Show temporary toast
  const triggerToast = (msg: string) => {
    setErrorToast(msg);
    setTimeout(() => setErrorToast(null), 6000);
  };

  // Perform PDF Search / Scrape
  const handlePerformSearch = useCallback(async (customQuery?: string, targetPage: number = 1) => {
    const q = (customQuery !== undefined ? customQuery : searchState.query).trim();

    if (searchState.mode === 'topic') {
      if (!q) return;
      setIsLoading(true);
      setErrorToast(null);

      try {
        const data = await searchPDFRepositories(
          q,
          searchState.scope,
          searchState.customDomain,
          searchState.includeArxiv,
          targetPage,
          30
        );
        setResults(data.items);
        setLastExecutedQuery(q);
        setCurrentPage(data.page || targetPage);
        setTotalPages(data.totalPages || 1);
        setTotalCount(data.totalCount || data.items.length);

        if (data.items.length === 0) {
          triggerToast(`No direct English PDFs found for "${q}". Try another keyword or check spelling.`);
        }
      } catch (err: any) {
        triggerToast(`Search failed: ${err.message || 'Check network connection'}`);
      } finally {
        setIsLoading(false);
      }
    } else {
      // Direct Web URL Scrape
      const url = searchState.targetUrl.trim();
      if (!url) return;
      setIsLoading(true);
      setErrorToast(null);

      try {
        const data = await scrapeWebpageForPDFs(url);
        setResults(data.items);
        setLastExecutedQuery(`Scraped: ${data.pageTitle || url}`);
        setCurrentPage(1);
        setTotalPages(1);
        setTotalCount(data.scrapedCount || data.items.length);
        if (data.items.length === 0) {
          triggerToast('No open PDF links detected on this webpage. Check the URL or try another page.');
        }
      } catch (err: any) {
        triggerToast(`Webpage scrape failed: ${err.message || 'URL unreachable'}`);
      } finally {
        setIsLoading(false);
      }
    }
  }, [searchState]);

  // Handle changing pagination page
  const handlePageChange = (newPage: number) => {
    if (newPage === currentPage || newPage < 1 || newPage > totalPages) return;
    setCurrentPage(newPage);
    handlePerformSearch(undefined, newPage);
    window.scrollTo({ top: 320, behavior: 'smooth' });
  };

  // Initial search on first mount
  useEffect(() => {
    handlePerformSearch();
  }, []);

  // Fetch topic suggestions
  const handleAiExpand = async () => {
    if (!searchState.query.trim()) return;
    setIsAiLoading(true);
    try {
      const suggestions = await getAiTopicSuggestions(searchState.query);
      setAiSuggestions(suggestions);
    } catch {
      triggerToast('Could not fetch suggestions at this time.');
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleSelectSuggestion = (topic: string) => {
    setSearchState(prev => ({ ...prev, query: topic }));
    setCurrentPage(1);
    handlePerformSearch(topic, 1);
  };

  // Add single item to queue
  const handleAddToQueue = (item: ScrapedPDFItem) => {
    setQueue(prev => {
      if (prev.some(q => q.id === item.id)) return prev;
      const newItem: QueueItem = {
        id: item.id,
        item,
        status: 'queued',
        progressPercent: 0,
        loadedBytes: 0,
        totalBytes: item.fileSizeBytes || 0,
        addedAt: Date.now(),
      };
      return [...prev, newItem];
    });
    setIsQueueOpen(true);
  };

  // Batch add multiple items to queue
  const handleBatchAddToQueue = (itemsToAdd: ScrapedPDFItem[]) => {
    setQueue(prev => {
      const existingIds = new Set(prev.map(q => q.id));
      const freshItems: QueueItem[] = itemsToAdd
        .filter(item => !existingIds.has(item.id))
        .map(item => ({
          id: item.id,
          item,
          status: 'queued',
          progressPercent: 0,
          loadedBytes: 0,
          totalBytes: item.fileSizeBytes || 0,
          addedAt: Date.now(),
        }));
      return [...prev, ...freshItems];
    });
    setIsQueueOpen(true);
  };

  // Remove single item from queue
  const handleRemoveFromQueue = (id: string) => {
    const controller = activeAbortsRef.current.get(id);
    if (controller) {
      controller.abort();
      activeAbortsRef.current.delete(id);
    }
    setQueue(prev => prev.filter(q => q.id !== id));
  };

  // Retry item
  const handleRetryItem = (id: string) => {
    setQueue(prev =>
      prev.map(q =>
        q.id === id
          ? { ...q, status: 'queued', progressPercent: 0, loadedBytes: 0, error: undefined }
          : q
      )
    );
    setIsQueueRunning(true);
  };

  // Clear completed downloads
  const handleClearCompleted = () => {
    setQueue(prev => prev.filter(q => q.status !== 'completed'));
  };

  // Clear all items
  const handleClearAll = () => {
    activeAbortsRef.current.forEach(c => c.abort());
    activeAbortsRef.current.clear();
    setQueue([]);
    setIsQueueRunning(false);
  };

  // Start / Resume queue
  const handleStartQueue = () => {
    setIsQueueRunning(true);
  };

  // Pause queue
  const handlePauseQueue = () => {
    setIsQueueRunning(false);
  };

  // Export all completed PDFs as ZIP
  const handleExportZip = async () => {
    const completedItems = queue.filter(q => q.status === 'completed' && q.blob);
    if (completedItems.length === 0) {
      triggerToast('No completed downloads ready to export. Please start the queue first.');
      return;
    }

    setIsZipping(true);
    setZipProgress({ percent: 0, currentFile: 'Initializing...' });

    try {
      const zipBlob = await createZipOfCompleted(completedItems, (percent, currentFile) => {
        setZipProgress({ percent, currentFile });
      });

      const zipFilename = `OpenPDF_${(lastExecutedQuery || 'documents')
        .replace(/[^a-zA-Z0-9]/g, '_')
        .slice(0, 30)}_${Date.now()}.zip`;

      triggerBrowserDownload(zipBlob, zipFilename);
    } catch (err: any) {
      triggerToast(`Failed to create ZIP: ${err.message}`);
    } finally {
      setIsZipping(false);
    }
  };

  // Download Worker Engine (Handles concurrency and chunk updates)
  useEffect(() => {
    if (!isQueueRunning) return;

    const activeCount = queue.filter(q => q.status === 'downloading').length;
    if (activeCount >= concurrency) return;

    const availableSlots = concurrency - activeCount;
    const queuedItems = queue.filter(q => q.status === 'queued').slice(0, availableSlots);

    if (queuedItems.length === 0) {
      if (activeCount === 0 && queue.length > 0) {
        setIsQueueRunning(false);
      }
      return;
    }

    queuedItems.forEach(qItem => {
      setQueue(prev =>
        prev.map(q => (q.id === qItem.id ? { ...q, status: 'downloading' } : q))
      );

      const abortController = new AbortController();
      activeAbortsRef.current.set(qItem.id, abortController);

      downloadItemBlob(
        qItem,
        (loaded, total, percent) => {
          setQueue(prev =>
            prev.map(q =>
              q.id === qItem.id
                ? {
                    ...q,
                    loadedBytes: loaded,
                    totalBytes: total > 0 ? total : q.totalBytes,
                    progressPercent: percent,
                  }
                : q
            )
          );
        },
        abortController.signal
      )
        .then(blob => {
          activeAbortsRef.current.delete(qItem.id);
          const blobUrl = URL.createObjectURL(blob);

          setQueue(prev =>
            prev.map(q =>
              q.id === qItem.id
                ? {
                    ...q,
                    status: 'completed',
                    progressPercent: 100,
                    blob,
                    blobUrl,
                    completedAt: Date.now(),
                  }
                : q
            )
          );

          if (autoSaveIndividual) {
            triggerBrowserDownload(blob, qItem.item.title);
          }
        })
        .catch(err => {
          activeAbortsRef.current.delete(qItem.id);
          if (err.name === 'AbortError' || err.message === 'Download aborted') {
            setQueue(prev =>
              prev.map(q => (q.id === qItem.id ? { ...q, status: 'paused' } : q))
            );
          } else {
            console.error('Download error for item:', qItem.item.title, err);
            setQueue(prev =>
              prev.map(q =>
                q.id === qItem.id
                  ? { ...q, status: 'error', error: err.message || 'Download error' }
                  : q
              )
            );
          }
        });
    });
  }, [queue, isQueueRunning, concurrency, autoSaveIndividual]);

  const queueMap = new Map<string, QueueItem>();
  queue.forEach(q => queueMap.set(q.id, q));

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Toast Alert */}
      {errorToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-rose-950/90 text-rose-200 border border-rose-800/80 px-4 py-2.5 rounded-xl text-xs font-medium shadow-xl flex items-center space-x-2 animate-bounce">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorToast}</span>
        </div>
      )}

      {/* Main Header */}
      <Header
        queue={queue}
        isQueueOpen={isQueueOpen}
        onToggleQueue={() => setIsQueueOpen(!isQueueOpen)}
        onExportZip={handleExportZip}
        isZipping={isZipping}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Hero Banner */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-emerald-950/30 via-zinc-900 to-indigo-950/30 p-4 sm:p-5 rounded-2xl border border-zinc-800/80">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center space-x-2">
              <span>Universal PDF Harvester & Download Queue</span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Search authentic, downloadable PDF books, patterns, manuals, and documents on any topic — from crafts and medicine to woodworking and science.
            </p>
          </div>

          <div className="flex items-center space-x-2 shrink-0 text-xs">
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              <BookOpen className="w-3.5 h-3.5 mr-1.5" />
              Real Public Books & Manuals
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium">
              <FolderDown className="w-3.5 h-3.5 mr-1.5" />
              Batch ZIP Export
            </span>
          </div>
        </div>

        {/* Search Section */}
        <SearchSection
          searchState={searchState}
          setSearchState={setSearchState}
          onSearch={() => {
            setCurrentPage(1);
            handlePerformSearch(undefined, 1);
          }}
          isLoading={isLoading}
          onAiExpand={handleAiExpand}
          aiSuggestions={aiSuggestions}
          onSelectSuggestion={handleSelectSuggestion}
          isAiLoading={isAiLoading}
        />

        {/* Results Section */}
        <ResultsList
          items={results}
          isLoading={isLoading}
          searchQuery={lastExecutedQuery}
          queue={queue}
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={30}
          onPageChange={handlePageChange}
          onAddToQueue={handleAddToQueue}
          onBatchAddToQueue={handleBatchAddToQueue}
          onPreview={item => setPreviewItem(item)}
        />
      </main>

      {/* Download Queue Slide-over Drawer */}
      <QueueDrawer
        isOpen={isQueueOpen}
        onClose={() => setIsQueueOpen(false)}
        queue={queue}
        isQueueRunning={isQueueRunning}
        onStartQueue={handleStartQueue}
        onPauseQueue={handlePauseQueue}
        onClearCompleted={handleClearCompleted}
        onClearAll={handleClearAll}
        onRemoveItem={handleRemoveFromQueue}
        onRetryItem={handleRetryItem}
        onExportZip={handleExportZip}
        isZipping={isZipping}
        zipProgress={zipProgress}
        concurrency={concurrency}
        setConcurrency={setConcurrency}
        autoSaveIndividual={autoSaveIndividual}
        setAutoSaveIndividual={setAutoSaveIndividual}
        onPreview={item => setPreviewItem(item)}
      />

      {/* PDF Preview Modal with PDF.js */}
      <PDFPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onAddToQueue={handleAddToQueue}
        queueEntry={previewItem ? queueMap.get(previewItem.id) : undefined}
      />
    </div>
  );
}
