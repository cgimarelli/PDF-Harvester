import React from 'react';
import { Download, FileText, Layers, Sparkles } from 'lucide-react';
import { QueueItem } from '../types';

interface HeaderProps {
  queue: QueueItem[];
  isQueueOpen: boolean;
  onToggleQueue: () => void;
  onExportZip: () => void;
  isZipping: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  queue,
  isQueueOpen,
  onToggleQueue,
  onExportZip,
  isZipping,
}) => {
  const completedCount = queue.filter(q => q.status === 'completed').length;
  const downloadingCount = queue.filter(q => q.status === 'downloading').length;

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/85 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div className="flex items-center space-x-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-emerald-500/20 ring-1 ring-white/20">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-lg text-white tracking-tight">OpenPDF</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                HARVESTER
              </span>
            </div>
            <p className="text-xs text-zinc-400 hidden sm:block">
              Scrape free open-source academic & public domain PDFs into a download queue
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-3">
          {completedCount > 0 && (
            <button
              onClick={onExportZip}
              disabled={isZipping}
              className="hidden md:inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-medium transition cursor-pointer disabled:opacity-50"
              title="Bundle all completed PDFs into a ZIP archive"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isZipping ? 'Bundling ZIP...' : `Download ZIP (${completedCount})`}</span>
            </button>
          )}

          {/* Queue toggle button */}
          <button
            onClick={onToggleQueue}
            className={`relative flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition border cursor-pointer ${
              isQueueOpen
                ? 'bg-emerald-500 text-zinc-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Download Queue</span>
            {queue.length > 0 && (
              <span
                className={`ml-1 px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                  downloadingCount > 0
                    ? 'bg-amber-400 text-zinc-950 animate-pulse'
                    : isQueueOpen
                    ? 'bg-zinc-950 text-white'
                    : 'bg-emerald-500 text-zinc-950'
                }`}
              >
                {queue.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
