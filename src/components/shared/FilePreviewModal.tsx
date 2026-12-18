import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  downloadAuthenticatedFile,
  fetchAuthenticatedFile,
  formatFileSize,
  getFileTypeLabel,
} from '../../lib/api.ts';

export interface PreviewFileTarget {
  url: string;
  name: string;
  mimeType?: string | null;
}

type ViewerMode = 'pdf' | 'image' | 'docx' | 'text' | 'unsupported';

function detectViewerMode(file: PreviewFileTarget, contentType: string): ViewerMode {
  const name = (file.name || '').toLowerCase();
  const url = (file.url || '').toLowerCase();
  const mime = (contentType || file.mimeType || '').toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/.test(`${name} ${url}`)) {
    return 'image';
  }
  if (mime === 'application/pdf' || /\.(pdf)(\?|$)/.test(`${name} ${url}`)) {
    return 'pdf';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.(docx)(\?|$)/.test(`${name} ${url}`)
  ) {
    return 'docx';
  }
  if (mime.startsWith('text/plain') || /\.(txt)(\?|$)/.test(`${name} ${url}`)) {
    return 'text';
  }
  return 'unsupported';
}

export const FilePreviewModal: React.FC<{
  file: PreviewFileTarget | null;
  subtitle?: string;
  onClose: () => void;
}> = ({ file, subtitle, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewerMode>('unsupported');
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [fileBytes, setFileBytes] = useState<number>(0);
  const [detectedMime, setDetectedMime] = useState<string>('');
  const [textContent, setTextContent] = useState<string>('');
  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1.2);
  const [renderingPdf, setRenderingPdf] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setObjectUrl(null);
    setTextContent('');
    setPdfBuffer(null);
    setNumPages(0);
    setZoom(1.2);

    (async () => {
      try {
        const { blob, contentType } = await fetchAuthenticatedFile(file.url, controller.signal);
        if (controller.signal.aborted) return;

        setFileBytes(blob.size);
        setDetectedMime(contentType);
        const nextMode = detectViewerMode(file, contentType);
        setMode(nextMode);

        if (nextMode === 'image' || nextMode === 'pdf' || nextMode === 'text') {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }

        if (nextMode === 'pdf') {
          const buf = new Uint8Array(await blob.arrayBuffer());
          if (controller.signal.aborted) return;
          setPdfBuffer(buf);
        } else if (nextMode === 'docx') {
          const arrayBuffer = await blob.arrayBuffer();
          const mammothModule = await import('mammoth');
          const mammoth = (mammothModule as any).default ?? mammothModule;
          const result = await mammoth.extractRawText({ arrayBuffer });
          if (controller.signal.aborted) return;
          setTextContent(result?.value || '');
        } else if (nextMode === 'text') {
          const txt = await blob.text();
          if (controller.signal.aborted) return;
          setTextContent(txt);
        }

        setLoading(false);
      } catch (err: any) {
        if (controller.signal.aborted) return;
        setError(err?.message || 'Gagal membuka file.');
        setLoading(false);
      }
    })();

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file]);

  useEffect(() => {
    if (mode !== 'pdf' || !pdfBuffer || !canvasHostRef.current) return;
    let cancelled = false;
    const host = canvasHostRef.current;

    (async () => {
      setRenderingPdf(true);
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

        const loadingTask = pdfjsLib.getDocument({
          data: pdfBuffer.slice(),
          standardFontDataUrl: `${window.location.origin}/pdfjs/standard_fonts/`,
          useSystemFonts: true,
        });
        const pdf = await loadingTask.promise;
        if (cancelled) return;

        setNumPages(pdf.numPages);
        host.innerHTML = '';

        const containerWidth = Math.max(280, host.clientWidth - 32);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min(1.6, containerWidth / baseViewport.width);
          const scale = Math.max(0.6, fitScale * (zoom / 1.2));
          const viewport = page.getViewport({ scale });

          const pageCard = document.createElement('div');
          pageCard.className =
            'bg-white rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden mx-auto';
          pageCard.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.className = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          }

          pageCard.appendChild(canvas);
          host.appendChild(pageCard);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message || 'File PDF tidak dapat dirender di pratinjau. Silakan unduh untuk membukanya.'
          );
        }
      } finally {
        if (!cancelled) setRenderingPdf(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, pdfBuffer, zoom]);

  if (!file) return null;

  const typeLabel = getFileTypeLabel(file.name, detectedMime || file.mimeType);
  const sizeLabel = formatFileSize(fileBytes);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAuthenticatedFile(file.url, file.name);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
              <span>{subtitle || 'Pratinjau Dokumen'}</span>
              <span aria-hidden="true">·</span>
              <span>{typeLabel}</span>
              {sizeLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">{sizeLabel}</span>
                </>
              )}
              {mode === 'pdf' && numPages > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                    {numPages} halaman
                  </span>
                </>
              )}
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
              {file.name}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(mode === 'pdf' || mode === 'image') && !loading && !error && (
              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.2).toFixed(1))))}
                  aria-label="Perkecil tampilan"
                  className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 text-xs font-mono-num text-slate-600 dark:text-slate-300">
                  {Math.round((zoom / 1.2) * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
                  aria-label="Perbesar tampilan"
                  className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {objectUrl && (mode === 'pdf' || mode === 'image' || mode === 'text') && (
              <a
                href={objectUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Tab Baru</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{downloading ? 'Mengunduh...' : 'Unduh'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Viewer Body */}
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 overflow-y-auto p-4">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center text-sm text-slate-500 dark:text-slate-400 gap-2">
              <div className="h-7 w-7 rounded-full border-2 border-sky-600 border-t-transparent animate-spin" />
              <span>Memuat isi file...</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto gap-3 p-6">
              <AlertCircle className="h-10 w-10 text-amber-500" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{error}</div>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Unduh File</span>
              </button>
            </div>
          ) : mode === 'pdf' ? (
            <div className="space-y-4">
              {renderingPdf && numPages === 0 && (
                <div className="text-center text-xs text-slate-500 py-4">
                  Menyiapkan halaman PDF...
                </div>
              )}
              <div ref={canvasHostRef} className="space-y-4 w-full" />
            </div>
          ) : mode === 'image' && objectUrl ? (
            <div className="min-h-full flex items-center justify-center p-2">
              <img
                src={objectUrl}
                alt={file.name}
                style={{ transform: `scale(${zoom / 1.2})`, transformOrigin: 'center center' }}
                className="max-h-[74vh] max-w-full object-contain rounded-xl shadow-md transition-transform"
              />
            </div>
          ) : mode === 'docx' || mode === 'text' ? (
            <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xs space-y-3">
              {mode === 'docx' && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-2">
                  Pratinjau isi teks dokumen Word (.docx). Unduh file untuk melihat tabel atau tata letak lengkap.
                </div>
              )}
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {textContent.trim() || 'Dokumen tidak memiliki teks yang dapat ditampilkan.'}
              </pre>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto gap-3 p-6">
              <div className="h-14 w-14 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300 flex items-center justify-center">
                <FileText className="h-7 w-7" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{file.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {typeLabel}
                  {sizeLabel ? ` · ${sizeLabel}` : ''}
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Pratinjau langsung belum didukung untuk format dokumen ini di browser. Silakan unduh file untuk membukanya dengan aplikasi di perangkat Anda.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Unduh Dokumen</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
