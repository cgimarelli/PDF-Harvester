import React, { useState, useMemo } from 'react';
import {
  Layers,
  ArrowUpDown,
  Filter,
  CheckSquare,
  Square,
  Grid,
  List,
  FileSearch,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  FileText,
} from 'lucide-react';
import { ScrapedPDFItem, QueueItem } from '../types';
import { PDFCard } from './PDFCard';

interface ResultsListProps {
  items: ScrapedPDFItem[];
  isLoading: boolean;
  searchQuery: string;
  queue: QueueItem[];
  currentPage?: number;
  totalPages?: number;
  totalCount?: number;
  pageSize?: number;
  onPageChange?: (newPage: number) => void;
  onAddToQueue: (item: ScrapedPDFItem) => void;
  onBatchAddToQueue: (items: ScrapedPDFItem[]) => void;
  onPreview: (item: ScrapedPDFItem) => void;
}

export const ResultsList: React.FC<ResultsListProps> = ({
  items,
  isLoading,
  searchQuery,
  queue,
  currentPage = 1,
  totalPages = 1,
  totalCount = 0,
  pageSize = 30,
  onPageChange,
  onAddToQueue,
  onBatchAddToQueue,
  onPreview,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'relevance' | 'title' | 'domain'>('relevance');
  const [domainFilter, setDomainFilter] = useState<string>('all');

  const queueMap = useMemo(() => {
    const map = new Map<string, QueueItem>();
    queue.forEach(q => map.set(q.id, q));
    return map;
  }, [queue]);

  // Extract distinct domains from current items for quick filter
  const availableDomains = useMemo(() => {
    const domains = new Set<string>();
    items.forEach(i => {
      if (i.domain) domains.add(i.domain);
    });
    return Array.from(domains).sort();
  }, [items]);

  // Filtered and sorted items
  const processedItems = useMemo(() => {
    let result = [...items];

    if (domainFilter !== 'all') {
      result = result.filter(item => item.domain === domainFilter);
    }

    if (sortBy === 'title') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'domain') {
      result.sort((a, b) => (a.domain || '').localeCompare(b.domain || ''));
    }

    return result;
  }, [items, domainFilter, sortBy]);

  // Generate smart pagination page numbers (must be called unconditionally before early returns)
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | string)[] = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    if (start > 2) {
      pages.push('...');
    }
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (end < totalPages - 1) {
      pages.push('...');
    }
    pages.push(totalPages);
    return pages;
  }, [currentPage, totalPages]);

  const allSelected = processedItems.length > 0 && processedItems.every(i => selectedIds.has(i.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(processedItems.map(i => i.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleQueueSelected = () => {
    const selectedItems = processedItems.filter(i => selectedIds.has(i.id));
    if (selectedItems.length > 0) {
      onBatchAddToQueue(selectedItems);
      setSelectedIds(new Set());
    }
  };

  const handleQueueAll = () => {
    if (processedItems.length > 0) {
      onBatchAddToQueue(processedItems);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="h-6 w-48 bg-zinc-800 rounded animate-pulse" />
          <div className="h-6 w-32 bg-zinc-800 rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map(n => (
            <div
              key={n}
              className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 space-y-3 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-4 w-20 bg-zinc-800 rounded" />
                <div className="h-4 w-16 bg-zinc-800 rounded" />
              </div>
              <div className="h-6 w-full bg-zinc-800 rounded" />
              <div className="h-4 w-3/4 bg-zinc-800 rounded" />
              <div className="h-16 w-full bg-zinc-950 rounded" />
              <div className="h-8 w-full bg-zinc-800 rounded pt-2" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="text-center py-16 px-4 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl">
        <div className="h-14 w-14 rounded-2xl bg-zinc-800/80 text-zinc-400 flex items-center justify-center mx-auto mb-4 border border-zinc-700/50">
          <FileSearch className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-semibold text-zinc-200 mb-1">
          {searchQuery ? `No PDFs found for "${searchQuery}"` : 'Universal Web PDF Search'}
        </h3>
        <p className="text-sm text-zinc-400 max-w-md mx-auto mb-6">
          Enter any topic above to search all websites across the web for free direct PDF downloads, or scrape any webpage directly.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="bg-zinc-900/80 border border-zinc-800/90 rounded-xl p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: Select all & Batch Queue */}
        <div className="flex items-center flex-wrap gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleSelectAll}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/60 transition cursor-pointer font-medium"
          >
            {allSelected ? <CheckSquare className="w-3.5 h-3.5 text-emerald-400" /> : <Square className="w-3.5 h-3.5" />}
            <span>Select All ({processedItems.length})</span>
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={handleQueueSelected}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold transition cursor-pointer shadow-sm shadow-emerald-500/20"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Queue Selected ({selectedIds.size})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleQueueAll}
            className="hidden sm:flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-zinc-800/60 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/40 transition cursor-pointer"
          >
            <span>Queue All ({processedItems.length})</span>
          </button>
        </div>

        {/* Right: Filters, Sort, View mode & Page Indicator */}
        <div className="flex items-center flex-wrap gap-2">
          {totalPages > 1 && (
            <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-md bg-zinc-800/80 text-zinc-300 border border-zinc-700/50 text-[11px] font-medium">
              Page {currentPage} of {totalPages}
            </span>
          )}

          {/* Domain Filter */}
          {availableDomains.length > 1 && (
            <div className="flex items-center space-x-1 bg-zinc-950/80 border border-zinc-800 rounded-lg px-2 py-1 text-zinc-300">
              <Filter className="w-3 h-3 text-zinc-500" />
              <select
                value={domainFilter}
                onChange={e => setDomainFilter(e.target.value)}
                className="bg-transparent text-xs text-zinc-300 focus:outline-none cursor-pointer max-w-[130px] truncate"
              >
                <option value="all" className="bg-zinc-900">All Websites ({items.length})</option>
                {availableDomains.map(d => (
                  <option key={d} value={d} className="bg-zinc-900 truncate">
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Sort By */}
          <div className="flex items-center space-x-1 bg-zinc-950/80 border border-zinc-800 rounded-lg px-2 py-1 text-zinc-300">
            <ArrowUpDown className="w-3 h-3 text-zinc-500" />
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs text-zinc-300 focus:outline-none cursor-pointer"
            >
              <option value="relevance" className="bg-zinc-900">Relevance</option>
              <option value="title" className="bg-zinc-900">Title (A-Z)</option>
              <option value="domain" className="bg-zinc-900">Website Domain</option>
            </select>
          </div>

          {/* Layout Grid / List */}
          <div className="hidden md:flex items-center bg-zinc-950/80 border border-zinc-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded cursor-pointer ${
                viewMode === 'grid' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Grid view"
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1 rounded cursor-pointer ${
                viewMode === 'list' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="List view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Results Grid / List */}
      <div
        className={
          viewMode === 'grid'
            ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
            : 'space-y-3'
        }
      >
        {processedItems.map(item => (
          <PDFCard
            key={item.id}
            item={item}
            isSelected={selectedIds.has(item.id)}
            onToggleSelect={() => toggleSelectOne(item.id)}
            onAddToQueue={onAddToQueue}
            queueEntry={queueMap.get(item.id)}
            onPreview={onPreview}
          />
        ))}
      </div>

      {/* Bottom Pagination Controls */}
      {totalPages > 1 && onPageChange && (
        <div className="mt-8 bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg shadow-black/20">
          {/* Summary Text */}
          <div className="flex items-center space-x-2 text-xs text-zinc-400">
            <FileText className="w-4 h-4 text-emerald-400" />
            <span>
              Showing Page <strong className="text-zinc-100">{currentPage}</strong> of{' '}
              <strong className="text-zinc-100">{totalPages}</strong> (
              <span className="text-emerald-400 font-medium">30 items/page</span>
              {totalCount > 0 && ` • ~${totalCount} total documents found`})
            </span>
          </div>

          {/* Pagination Navigation Buttons */}
          <div className="flex items-center space-x-1.5">
            {/* First Page */}
            <button
              type="button"
              onClick={() => onPageChange(1)}
              disabled={currentPage <= 1 || isLoading}
              className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
              title="First Page"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>

            {/* Previous Page */}
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1 || isLoading}
              className="flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer text-xs font-medium"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>

            {/* Page number buttons */}
            <div className="hidden sm:flex items-center space-x-1">
              {pageNumbers.map((p, idx) => {
                if (p === '...') {
                  return (
                    <span key={`dots-${idx}`} className="px-2 py-1 text-zinc-600 text-xs">
                      ...
                    </span>
                  );
                }

                const pageNum = Number(p);
                const isActive = pageNum === currentPage;

                return (
                  <button
                    key={`page-${pageNum}`}
                    type="button"
                    onClick={() => onPageChange(pageNum)}
                    disabled={isLoading}
                    className={`min-w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition cursor-pointer border ${
                      isActive
                        ? 'bg-emerald-500 text-zinc-950 border-emerald-400 shadow-sm shadow-emerald-500/20'
                        : 'bg-zinc-950/60 text-zinc-300 border-zinc-800 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            {/* Next Page */}
            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages || isLoading}
              className="flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer text-xs font-medium"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            {/* Last Page */}
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              disabled={currentPage >= totalPages || isLoading}
              className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
              title="Last Page"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
