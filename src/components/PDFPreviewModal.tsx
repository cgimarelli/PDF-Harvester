import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ExternalLink,
  Download,
  Plus,
  Check,
  Copy,
  BookOpen,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Globe,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { ScrapedPDFItem, QueueItem } from '../types';
import { getProxyPdfUrl } from '../services/api';

// Set worker source for PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

interface PDFPreviewModalProps {
  item: ScrapedPDFItem | null;
  onClose: () => void;
  onAddToQueue: (item: ScrapedPDFItem) => void;
  queueEntry?: QueueItem;
}

export const PDFPreviewModal: React.FC<PDFPreviewModalProps> = ({
  item,
  onClose,
  onAddToQueue,
  queueEntry,
}) => {
  const [citationFormat, setCitationFormat] = useState<'plain' | 'bibtex' | 'apa'>('apa');
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [showCitationMenu, setShowCitationMenu] = useState(false);

  // PDF.js rendering states
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.2);
  const [isLoadingPdf, setIsLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<{ message: string; isCookieWall: boolean } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<any>(null);

  // Load document whenever item changes
  useEffect(() => {
    if (!item) return;

    let isCancelled = false;
    setIsLoadingPdf(true);
    setPdfError(null);
    setPdfDoc(null);
    setPageNum(1);

    const loadPdf = async () => {
      try {
        const proxyUrl = getProxyPdfUrl(item.pdfUrl, false, item.title);
        const res = await fetch(proxyUrl);

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw {
            message: errData.error || `HTTP ${res.status}: Failed to retrieve PDF`,
            isCookieWall: !!errData.isCookieWall,
          };
        }

        const arrayBuffer = await res.arrayBuffer();
        if (isCancelled) return;

        // Verify PDF magic bytes
        const header = new Uint8Array(arrayBuffer.slice(0, 10));
        const headerStr = String.fromCharCode(...header);
        if (!headerStr.includes('%PDF-')) {
          throw {
            message: 'Target server returned a web page or cookie wall instead of PDF binary data.',
            isCookieWall: true,
          };
        }

        const loadingTask = pdfjsLib.getDocument({
          data: arrayBuffer,
          cMapUrl: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/cmaps/`,
          cMapPacked: true,
        });

        const doc = await loadingTask.promise;
        if (isCancelled) return;

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setIsLoadingPdf(false);
      } catch (err: any) {
        if (isCancelled) return;
        console.error('PDF.js loading failed:', err);
        setPdfError({
          message: err.message || 'Could not load PDF preview',
          isCookieWall: !!err.isCookieWall,
        });
        setIsLoadingPdf(false);
      }
    };

    loadPdf();

    return () => {
      isCancelled = true;
    };
  }, [item]);

  // Render current page to canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let isCancelled = false;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (isCancelled) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        // Cancel previous render task if active
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {}
        }

        const renderContext = {
          canvasContext: context,
          viewport,
        };

        const renderTask = page.render(renderContext);
        renderTaskRef.current = renderTask;
        await renderTask.promise;
      } catch (err: any) {
        if (err.name !== 'RenderingCancelledException') {
          console.error('Page rendering error:', err);
        }
      }
    };

    renderPage();

    return () => {
      isCancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, pageNum, scale]);

  if (!item) return null;

  const generateCitation = () => {
    const authorsStr = item.authors.join(', ');
    const yearStr = item.year || new Date().getFullYear();

    if (citationFormat === 'bibtex') {
      const citeKey = (item.authors[0]?.split(' ').pop() || 'paper').toLowerCase() + yearStr;
      return `@article{${citeKey},
  title={${item.title}},
  author={${authorsStr}},
  year={${yearStr}},
  url={${item.pdfUrl}},
  note={Retrieved from ${item.domain}}
}`;
    }

    if (citationFormat === 'apa') {
      return `${authorsStr} (${yearStr}). ${item.title}. [PDF Document]. Retrieved from ${item.pdfUrl}`;
    }

    return `"${item.title}" by ${authorsStr} (${yearStr}). Available at: ${item.pdfUrl}`;
  };

  const copyCitation = () => {
    navigator.clipboard.writeText(generateCitation());
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-zinc-950/85 backdrop-blur-md">
      <div className="relative w-full max-w-5xl h-[92vh] bg-zinc-900 border border-zinc-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header Bar */}
        <div className="px-4 py-3 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 truncate max-w-[150px]">
                {item.domain || item.source}
              </span>
              <span className="text-xs text-zinc-400 flex items-center space-x-1 truncate">
                <ShieldCheck className="w-3 h-3 text-zinc-500" />
                <span className="truncate">{item.license}</span>
              </span>
            </div>
            <h3 className="text-sm font-bold text-zinc-100 truncate mt-0.5" title={item.title}>
              {item.title}
            </h3>
            <p className="text-xs text-zinc-400 truncate">
              Source: {item.domain} {item.year ? `· ${item.year}` : ''}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex items-center space-x-2 shrink-0">
            {/* Citation button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCitationMenu(!showCitationMenu)}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center space-x-1 cursor-pointer transition"
                title="Citation Generator"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cite</span>
              </button>

              {showCitationMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-72 bg-zinc-950 border border-zinc-700 rounded-xl p-3 shadow-xl z-20 space-y-2">
                  <div className="flex justify-between items-center text-xs text-zinc-300 font-semibold border-b border-zinc-800 pb-1.5">
                    <span>Export Citation</span>
                    <div className="flex space-x-1">
                      {(['apa', 'bibtex', 'plain'] as const).map(fmt => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setCitationFormat(fmt)}
                          className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-mono cursor-pointer ${
                            citationFormat === fmt ? 'bg-emerald-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <pre className="text-[11px] bg-zinc-900 p-2 rounded text-zinc-300 whitespace-pre-wrap break-all max-h-36 overflow-y-auto font-mono">
                    {generateCitation()}
                  </pre>

                  <button
                    type="button"
                    onClick={copyCitation}
                    className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold flex items-center justify-center space-x-1 cursor-pointer transition"
                  >
                    {copiedCitation ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCitation ? 'Copied to Clipboard!' : 'Copy Citation'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Queue / In Queue status */}
            {queueEntry ? (
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-semibold flex items-center space-x-1">
                <Check className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">In Queue</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onAddToQueue(item)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold flex items-center space-x-1 cursor-pointer transition shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Queue</span>
              </button>
            )}

            {/* Direct download */}
            <a
              href={getProxyPdfUrl(item.pdfUrl, true, item.title)}
              download
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center space-x-1 transition"
              title="Download file directly"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save</span>
            </a>

            {/* Open original link */}
            <a
              href={item.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition"
              title="Open direct PDF link in new tab"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PDF Navigation & Zoom Toolbar (when doc loaded) */}
        {pdfDoc && (
          <div className="px-4 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-300">
            {/* Page navigation */}
            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum(p => Math.max(p - 1, 1))}
                className="p-1 rounded hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
                title="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono">
                Page {pageNum} of {numPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum(p => Math.min(p + 1, numPages))}
                className="p-1 rounded hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
                title="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setScale(s => Math.max(0.6, s - 0.2))}
                className="p-1 rounded hover:bg-zinc-800 transition cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-xs w-12 text-center">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                onClick={() => setScale(s => Math.min(2.5, s + 0.2))}
                className="p-1 rounded hover:bg-zinc-800 transition cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScale(1.0)}
                className="px-2 py-0.5 rounded bg-zinc-800 text-[11px] hover:bg-zinc-700 transition cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Viewport Content Area */}
        <div className="flex-1 bg-zinc-950 overflow-auto flex items-center justify-center p-4 relative">
          {isLoadingPdf && (
            <div className="flex flex-col items-center justify-center text-zinc-400 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
              <p className="text-sm font-medium">Fetching and rendering PDF pages via PDF.js...</p>
              <p className="text-xs text-zinc-500">Checking document integrity and stream headers</p>
            </div>
          )}

          {pdfError && (
            <div className="max-w-md p-6 bg-zinc-900 border border-zinc-800 rounded-2xl text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
                {pdfError.isCookieWall ? <Globe className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
              </div>

              <div>
                <h4 className="text-base font-bold text-zinc-100 mb-1">
                  {pdfError.isCookieWall
                    ? 'Cookie or Bot Check Detected'
                    : 'Preview Unavailable'}
                </h4>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {pdfError.isCookieWall
                    ? `The website (${item.domain}) protected this file behind an interactive cookie or verification wall. You can open it directly in a new browser tab to pass the check and access the PDF.`
                    : pdfError.message}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
                <a
                  href={item.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs flex items-center justify-center space-x-1.5 transition shadow-sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Direct Link in Browser</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setPdfError(null);
                    setIsLoadingPdf(true);
                    setPdfDoc(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs flex items-center justify-center space-x-1.5 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}

          {/* Real PDF Canvas Renderer */}
          {!isLoadingPdf && !pdfError && (
            <div className="shadow-2xl rounded-lg overflow-hidden border border-zinc-800 bg-white">
              <canvas ref={canvasRef} className="block max-w-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
