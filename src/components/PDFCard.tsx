import React, { useState } from 'react';
import {
  FileText,
  Download,
  Plus,
  Check,
  Eye,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Globe,
  HardDrive,
  ShieldCheck,
} from 'lucide-react';
import { ScrapedPDFItem, QueueItem } from '../types';
import { getProxyPdfUrl } from '../services/api';

interface PDFCardProps {
  item: ScrapedPDFItem;
  isSelected: boolean;
  onToggleSelect: () => void;
  onAddToQueue: (item: ScrapedPDFItem) => void;
  queueEntry?: QueueItem;
  onPreview: (item: ScrapedPDFItem) => void;
}

export const PDFCard: React.FC<PDFCardProps> = ({
  item,
  isSelected,
  onToggleSelect,
  onAddToQueue,
  queueEntry,
  onPreview,
}) => {
  const [isAbstractExpanded, setIsAbstractExpanded] = useState(false);

  return (
    <div
      className={`relative group bg-zinc-900/90 border rounded-2xl p-4 sm:p-5 transition-all duration-200 flex flex-col justify-between ${
        isSelected
          ? 'border-emerald-500/60 bg-emerald-950/15 shadow-md shadow-emerald-500/10'
          : 'border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900'
      }`}
    >
      <div>
        {/* Top Badges & Select Checkbox */}
        <div className="flex items-start justify-between gap-3 mb-2.5">
          <div className="flex items-center space-x-2.5 flex-1 min-w-0">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={onToggleSelect}
              className="h-4 w-4 rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-emerald-500/50 cursor-pointer accent-emerald-500"
            />
            <span
              className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 truncate max-w-[170px]"
              title={item.domain || item.source}
            >
              <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">{item.domain || item.source}</span>
            </span>
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] text-zinc-400 bg-zinc-800/80 border border-zinc-700/60 truncate max-w-[130px]"
              title={item.license}
            >
              <ShieldCheck className="w-3 h-3 mr-1 text-zinc-400 shrink-0" />
              <span className="truncate">{item.license}</span>
            </span>
          </div>

          {/* Size / Category */}
          <div className="text-[11px] text-zinc-400 flex items-center space-x-1 shrink-0 bg-zinc-950/60 px-2 py-0.5 rounded-md border border-zinc-800">
            <HardDrive className="w-3 h-3 text-zinc-500" />
            <span>{item.formattedSize || 'Direct PDF'}</span>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-base font-semibold text-zinc-100 group-hover:text-emerald-300 transition-colors line-clamp-2 leading-snug mb-1.5">
          {item.title}
        </h3>

        {/* Snippet / Context section */}
        {item.abstract && (
          <div className="text-xs text-zinc-400 bg-zinc-950/40 p-2.5 rounded-xl border border-zinc-800/60 mb-3 leading-relaxed">
            <p className={isAbstractExpanded ? '' : 'line-clamp-2'}>
              {item.abstract}
            </p>
            {item.abstract.length > 120 && (
              <div className="mt-1 flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => setIsAbstractExpanded(!isAbstractExpanded)}
                  className="text-emerald-400 hover:text-emerald-300 flex items-center space-x-0.5 font-medium cursor-pointer"
                >
                  <span>{isAbstractExpanded ? 'Show less' : 'Read more'}</span>
                  {isAbstractExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          {/* Preview Button - renders PDF.js canvas in modal */}
          <button
            type="button"
            onClick={() => onPreview(item)}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center space-x-1.5 transition cursor-pointer"
            title="Inspect and read PDF pages"
          >
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Preview PDF</span>
          </button>

          {/* Direct Download Link */}
          <a
            href={getProxyPdfUrl(item.pdfUrl, true, item.title)}
            download
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800/60 hover:bg-zinc-700/60 text-zinc-400 hover:text-zinc-200 text-xs font-medium flex items-center space-x-1 transition"
            title="Direct download now"
          >
            <Download className="w-3.5 h-3.5" />
          </a>

          {/* External Source Link */}
          <a
            href={item.pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition"
            title="Open direct file link in new tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Add to Queue Button */}
        {queueEntry ? (
          <div
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 ${
              queueEntry.status === 'completed'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : queueEntry.status === 'downloading'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {queueEntry.status === 'completed'
                ? 'Downloaded'
                : queueEntry.status === 'downloading'
                ? `${queueEntry.progressPercent}%`
                : 'In Queue'}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onAddToQueue(item)}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs flex items-center space-x-1.5 transition cursor-pointer shadow-sm shadow-emerald-500/10"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Queue PDF</span>
          </button>
        )}
      </div>
    </div>
  );
};
