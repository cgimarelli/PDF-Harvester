import JSZip from 'jszip';
import { QueueItem } from '../types';
import { getProxyPdfUrl } from './api';

export function sanitizeFilename(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, '_').slice(0, 100).trim() + '.pdf';
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Download single item using proxy with readable stream to track progress accurately
export async function downloadItemBlob(
  item: QueueItem,
  onProgress: (loaded: number, total: number, percent: number) => void,
  abortSignal?: AbortSignal
): Promise<Blob> {
  const proxyUrl = getProxyPdfUrl(item.item.pdfUrl, false, sanitizeFilename(item.item.title));

  const response = await fetch(proxyUrl, { signal: abortSignal });

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
    try {
      const errData = await response.json();
      if (errData.error) {
        errorMessage = errData.error;
      }
    } catch {}
    throw new Error(errorMessage);
  }

  // Double check content type
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Remote server served an HTML cookie wall instead of a PDF file.');
  }

  const contentLengthHeader = response.headers.get('content-length');
  const total = contentLengthHeader ? parseInt(contentLengthHeader, 10) : item.item.fileSizeBytes || 0;

  if (!response.body) {
    const blob = await response.blob();
    onProgress(blob.size, blob.size, 100);
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;

  while (true) {
    if (abortSignal?.aborted) {
      throw new Error('Download aborted');
    }

    const { done, value } = await reader.read();
    if (done) break;

    if (value) {
      chunks.push(value);
      loaded += value.length;
      const percent = total > 0 ? Math.min(Math.round((loaded / total) * 100), 99) : 50;
      onProgress(loaded, total, percent);
    }
  }

  const blob = new Blob(chunks, { type: 'application/pdf' });

  // Verify blob starts with %PDF-
  const sliceBuffer = await blob.slice(0, 10).text();
  if (!sliceBuffer.includes('%PDF-')) {
    throw new Error('The downloaded content is not a valid PDF file (missing %PDF- header).');
  }

  onProgress(blob.size, blob.size, 100);
  return blob;
}

// Create a combined ZIP file of all completed queue items
export async function createZipOfCompleted(
  completedItems: QueueItem[],
  onZipProgress?: (percent: number, currentFile: string) => void
): Promise<Blob> {
  const zip = new JSZip();
  const usedFilenames = new Set<string>();

  for (let i = 0; i < completedItems.length; i++) {
    const qItem = completedItems[i];
    if (!qItem.blob) continue;

    let baseName = sanitizeFilename(qItem.item.title || `doc_${i + 1}`);
    if (usedFilenames.has(baseName)) {
      baseName = `${i + 1}_${baseName}`;
    }
    usedFilenames.add(baseName);

    if (onZipProgress) {
      onZipProgress(Math.round(((i + 1) / completedItems.length) * 100), baseName);
    }

    zip.file(baseName, qItem.blob);
  }

  const manifestContent = [
    '# OpenPDF Harvester - Download Manifest',
    `Generated: ${new Date().toISOString()}`,
    `Total Documents: ${completedItems.length}`,
    '',
    '## Documents List & Sources:',
    ...completedItems.map((q, idx) => {
      const it = q.item;
      return [
        `### ${idx + 1}. ${it.title}`,
        `- Host Domain: ${it.domain || it.source}`,
        `- Direct PDF URL: ${it.pdfUrl}`,
        `- License / Type: ${it.license}`,
        it.abstract ? `- Summary: ${it.abstract}` : '',
        '',
      ].join('\n');
    }),
  ].join('\n');

  zip.file('OPEN_SOURCE_MANIFEST_AND_CITATIONS.md', manifestContent);

  return await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
