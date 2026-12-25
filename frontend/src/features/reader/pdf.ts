// pdf.js behind one door: loaded when a page of the reader is opened, never
// before. The «legacy» build runs in the browsers of older phones too.
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export type { PDFDocumentProxy, PDFPageProxy };

const load = () => import('pdfjs-dist/legacy/build/pdf.min.mjs');

/** Asks the server for the parts of the file it needs, not for all of it. */
export async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const lib = await load();
  lib.GlobalWorkerOptions.workerSrc = workerSrc;
  return lib.getDocument({
    url,
    disableAutoFetch: true,
    disableStream: true,
    rangeChunkSize: 256 * 1024,
    // Our CSP has no WebAssembly.
    useWasm: false,
    wasmUrl: '/pdfjs/',
    standardFontDataUrl: '/pdfjs/',
    enableXfa: false,
    maxImageSize: 64 * 1024 * 1024,
  });
}

export async function textLayerOf(page: PDFPageProxy, container: HTMLElement, scale: number) {
  const lib = await load();
  const layer = new lib.TextLayer({ textContentSource: await page.getTextContent(), container, viewport: page.getViewport({ scale }) });
  await layer.render();
  return layer;
}

export const isMissing = (e: unknown) => e instanceof Error && 'status' in e && (e.status === 404 || e.status === 403);
export const isCancelled = (e: unknown) => e instanceof Error && /Cancel|Abort/.test(e.name);
