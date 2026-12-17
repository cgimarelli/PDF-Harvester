import React from 'react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
  Download,
  Eye,
  FileArchive,
  Sliders,
  Check,
  ChevronDown,
  Layers,
} from 'lucide-react';
import { QueueItem, ScrapedPDFItem } from '../types';
import { triggerBrowserDownload } from '../services/downloadManager';

interface QueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queue: QueueItem[];
  isQueueRunning: boolean;
  onStartQueue: () => void;
  onPauseQueue: () => void;
  onClearCompleted: () => void;
  onClearAll: () => void;
  onRemoveItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onExportZip: () => void;
  isZipping: boolean;
  zipProgress: { percent: number; currentFile: string };
  concurrency: number;
  setConcurrency: (c: number) => void;
  autoSaveIndividual: boolean;
  setAutoSaveIndividual: (val: boolean) => void;
  onPreview: (item: ScrapedPDFItem) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  isOpen,
  onClose,
  queue,
  isQueueRunning,
  onStartQueue,
  onPauseQueue,
  onClearCompleted,
  onClearAll,
  onRemoveItem,
  onRetryItem,
  onExportZip,
  isZipping,
  zipProgress,
  concurrency,
  setConcurrency,
  autoSaveIndividual,
  setAutoSaveIndividual,
  onPreview,
}) => {
  if (!isOpen) return null;

  const completedCount = queue.filter(q => q.status === 'completed').length;
  const downloadingCount = queue.filter(q => q.status === 'downloading').length;
  const queuedCount = queue.filter(q => q.status === 'queued').length;
  const errorCount = queue.filter(q => q.status === 'error').length;

  const totalLoaded = queue.reduce((acc, q) => acc + (q.loadedBytes || 0), 0);
  const totalKnownBytes = queue.reduce((acc, q) => acc + (q.totalBytes || q.item.fileSizeBytes || 0), 0);
  const overallPercent = queue.length > 0 ? Math.round((completedCount / queue.length) * 100) : 0;

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-xl bg-zinc-950/95 backdrop-blur-xl border-l border-zinc-800 shadow-2xl flex flex-col">
      {/* Top Header */}
      <div className="p-4 sm:p-5 border-b border-zinc-800 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-zinc-100">Download Queue</h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-800 text-zinc-300">
                {queue.length} files
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              {completedCount} completed · {downloadingCount} active · {queuedCount} waiting
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-2 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Aggregate Progress Bar */}
      {queue.length > 0 && (
        <div className="px-5 py-3 bg-zinc-900/60 border-b border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-300 mb-1.5 font-medium">
            <span>Overall Batch Progress: {overallPercent}%</span>
            <span>{formatBytes(totalLoaded)} {totalKnownBytes > 0 ? `/ ${formatBytes(totalKnownBytes)}` : ''}</span>
          </div>
          <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Primary Queue Controls Toolbar */}
      <div className="p-3 sm:px-5 bg-zinc-900/40 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2">
          {isQueueRunning ? (
            <button
              onClick={onPauseQueue}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold transition cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Queue</span>
            </button>
          ) : (
            <button
              onClick={onStartQueue}
              disabled={queue.length === 0 || (queuedCount === 0 && errorCount === 0)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold transition cursor-pointer disabled:opacity-40 shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Queue</span>
            </button>
          )}

          {completedCount > 0 && (
            <button
              onClick={onExportZip}
              disabled={isZipping}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition cursor-pointer disabled:opacity-50 shadow-sm shadow-indigo-500/20"
              title="Download all completed PDFs as a single ZIP archive"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>{isZipping ? `Archiving (${zipProgress.percent}%)...` : `Export ZIP (${completedCount})`}</span>
            </button>
          )}
        </div>

        <div className="flex items-center space-x-2">
          {completedCount > 0 && (
            <button
              onClick={onClearCompleted}
              className="text-zinc-400 hover:text-zinc-200 px-2 py-1 rounded hover:bg-zinc-800 transition cursor-pointer text-xs"
              title="Clear finished downloads"
            >
              Clear Finished
            </button>
          )}

          {queue.length > 0 && (
            <button
              onClick={onClearAll}
              className="text-rose-400/80 hover:text-rose-300 px-2 py-1 rounded hover:bg-rose-500/10 transition cursor-pointer text-xs"
              title="Clear all items in queue"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Queue Settings Sub-bar */}
      <div className="px-5 py-2.5 bg-zinc-950/80 border-b border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
        {/* Concurrency Selector */}
        <div className="flex items-center space-x-2">
          <Sliders className="w-3.5 h-3.5 text-zinc-500" />
          <span>Parallel Workers:</span>
          <div className="flex items-center space-x-1">
            {[1, 2, 3, 4].map(num => (
              <button
                key={num}
                type="button"
                onClick={() => setConcurrency(num)}
                className={`w-6 h-6 rounded flex items-center justify-center font-semibold text-xs cursor-pointer ${
                  concurrency === num
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>

        {/* Auto-save toggle */}
        <label className="flex items-center space-x-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoSaveIndividual}
            onChange={e => setAutoSaveIndividual(e.target.checked)}
            className="rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/40 accent-emerald-500"
          />
          <span>Auto-save to disk</span>
        </label>
      </div>

      {/* Queue Items List */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
        {queue.length === 0 ? (
          <div className="text-center py-20 px-4 text-zinc-500">
            <Download className="w-12 h-12 mx-auto mb-3 opacity-30 text-zinc-400" />
            <p className="text-sm font-medium text-zinc-400">Your download queue is empty</p>
            <p className="text-xs text-zinc-600 mt-1 max-w-xs mx-auto">
              Search any topic or scrape a URL, then click &ldquo;Queue PDF&rdquo; or &ldquo;Queue Selected&rdquo; to batch download.
            </p>
          </div>
        ) : (
          queue.map(q => {
            const isCompleted = q.status === 'completed';
            const isDownloading = q.status === 'downloading';
            const isError = q.status === 'error';
            const isQueued = q.status === 'queued';

            return (
              <div
                key={q.id}
                className="bg-zinc-900/90 border border-zinc-800/90 rounded-xl p-3.5 space-y-2.5 transition hover:border-zinc-700"
              >
                {/* Title & Status Icon */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start space-x-2.5 flex-1 min-w-0">
                    <div className="mt-0.5 shrink-0">
                      {isCompleted && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      {isDownloading && <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />}
                      {isError && <AlertCircle className="w-4 h-4 text-rose-400" />}
                      {isQueued && <Clock className="w-4 h-4 text-zinc-500" />}
                      {q.status === 'paused' && <Pause className="w-4 h-4 text-zinc-400" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-semibold text-zinc-200 truncate" title={q.item.title}>
                        {q.item.title}
                      </h4>
                      <div className="flex items-center space-x-2 text-[11px] text-zinc-400 mt-0.5">
                        <span className="text-emerald-400/90 font-medium">{q.item.source}</span>
                        <span>·</span>
                        <span>
                          {q.loadedBytes > 0 ? formatBytes(q.loadedBytes) : ''}{' '}
                          {q.totalBytes > 0 ? `/ ${formatBytes(q.totalBytes)}` : q.item.formattedSize || ''}
                        </span>
                        {isDownloading && (
                          <>
                            <span>·</span>
                            <span className="text-amber-400 font-semibold">{q.progressPercent}%</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions for this item */}
                  <div className="flex items-center space-x-1 shrink-0">
                    {/* Preview */}
                    <button
                      type="button"
                      onClick={() => onPreview(q.item)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
                      title="Preview PDF"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>

                    {/* Direct save if blob ready */}
                    {isCompleted && q.blob && (
                      <button
                        type="button"
                        onClick={() => triggerBrowserDownload(q.blob!, q.item.title)}
                        className="p-1.5 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 transition cursor-pointer"
                        title="Save to disk now"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Retry if error */}
                    {isError && (
                      <button
                        type="button"
                        onClick={() => onRetryItem(q.id)}
                        className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 transition cursor-pointer"
                        title="Retry download"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Remove */}
                    <button
                      type="button"
                      onClick={() => onRemoveItem(q.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 transition cursor-pointer"
                      title="Remove from queue"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      isCompleted
                        ? 'bg-emerald-500'
                        : isError
                        ? 'bg-rose-500'
                        : isDownloading
                        ? 'bg-amber-400'
                        : 'bg-zinc-600'
                    }`}
                    style={{ width: `${isCompleted ? 100 : q.progressPercent}%` }}
                  />
                </div>

                {/* Error message */}
                {isError && q.error && (
                  <p className="text-[11px] text-rose-400/90 truncate">
                    Failed: {q.error}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer info */}
      <div className="p-3 bg-zinc-950 border-t border-zinc-800/80 text-center text-xs text-zinc-500">
        <span>Files stream through the Harvester proxy to resolve CORS and calculate byte progress.</span>
      </div>
    </div>
  );
};
