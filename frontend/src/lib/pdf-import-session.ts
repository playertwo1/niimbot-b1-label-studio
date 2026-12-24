import { ptBR } from '../i18n/pt-BR'
import {
  classifyPdfImportError,
  isPdfImportAbortError,
  loadPdfDocumentFromBytes,
  PdfImportError,
  renderPdfPageToCanvas,
  validatePdfFile,
  type LoadedPdfDocument,
  type PdfRotation,
} from './pdf-import'

export interface PdfFileInput {
  name: string
  type: string
  size: number
  arrayBuffer: () => Promise<ArrayBuffer>
}

export interface PdfRenderRequest {
  pageNumber: number
  rotation: PdfRotation
  targetWidth: number
  targetHeight: number
}

export interface PdfImportSessionCallbacks<TCanvas = HTMLCanvasElement> {
  onLoadStart?: (fileName: string) => void
  onLoadSuccess?: (info: { numPages: number; docVersion: number }) => void
  onLoadError?: (message: string, error: PdfImportError) => void
  onLoadSettled?: () => void
  onRenderStart?: () => void
  onRenderSuccess?: (canvas: TCanvas) => void
  onRenderError?: (message: string, error: PdfImportError) => void
  onRenderSettled?: () => void
}

export interface PdfImportSessionDependencies<TCanvas = HTMLCanvasElement> {
  validateFile?: (file: Pick<PdfFileInput, 'name' | 'type' | 'size'>) => void
  loadDocument?: (bytes: ArrayBuffer, signal?: AbortSignal) => Promise<LoadedPdfDocument>
  renderPage?: (
    doc: LoadedPdfDocument,
    pageNumber: number,
    rotation: PdfRotation,
    targetWidth: number,
    targetHeight: number,
    signal?: AbortSignal,
  ) => Promise<TCanvas>
}

export interface PdfImportSessionControllerOptions<TCanvas = HTMLCanvasElement> {
  callbacks?: PdfImportSessionCallbacks<TCanvas>
  dependencies?: PdfImportSessionDependencies<TCanvas>
}

export interface PdfImportSessionController<TCanvas = HTMLCanvasElement> {
  loadFile: (file: PdfFileInput) => Promise<boolean>
  renderPage: (request: PdfRenderRequest) => Promise<TCanvas | null>
  cancelRender: () => void
  dispose: () => void
  hasDocument: () => boolean
  isDisposed: () => boolean
  getLoadSequence: () => number
  getRenderSequence: () => number
  getDocVersion: () => number
}

function safeDestroyDocument(doc: LoadedPdfDocument | null): void {
  if (!doc) return
  try {
    void Promise.resolve(doc.destroy()).catch(() => {})
  } catch {
    // Ignore synchronous destroy errors so cleanup never throws
  }
}

function safeAbort(controller: AbortController | null): void {
  if (!controller || controller.signal.aborted) return
  try {
    controller.abort()
  } catch {
    // Ignore abort listener failures so cancellation never throws
  }
}

/**
 * Pure, framework-agnostic controller for managing the lifecycle of a PDF import
 * session: active PDF.js document ownership, monotonic load/render sequence
 * guards, AbortController cancellation, and safe disposal.
 */
export function createPdfImportSessionController<TCanvas = HTMLCanvasElement>(
  options: PdfImportSessionControllerOptions<TCanvas> = {},
): PdfImportSessionController<TCanvas> {
  const callbacks = options.callbacks ?? {}
  const validateFile = options.dependencies?.validateFile ?? validatePdfFile
  const loadDocument =
    options.dependencies?.loadDocument ??
    ((bytes: ArrayBuffer, signal?: AbortSignal) => loadPdfDocumentFromBytes(bytes, signal))
  const renderPageFn =
    options.dependencies?.renderPage ??
    ((
      doc: LoadedPdfDocument,
      pageNumber: number,
      rotation: PdfRotation,
      targetWidth: number,
      targetHeight: number,
      signal?: AbortSignal,
    ) =>
      renderPdfPageToCanvas(
        doc,
        pageNumber,
        rotation,
        targetWidth,
        targetHeight,
        signal,
      ) as unknown as Promise<TCanvas>)

  let activeDoc: LoadedPdfDocument | null = null
  let loadSeq = 0
  let renderSeq = 0
  let docVersion = 0
  let loadAbortController: AbortController | null = null
  let renderAbortController: AbortController | null = null
  let disposed = false

  const abortActiveRender = () => {
    renderSeq += 1
    const controller = renderAbortController
    renderAbortController = null
    safeAbort(controller)
  }

  const abortActiveLoad = () => {
    loadSeq += 1
    const controller = loadAbortController
    loadAbortController = null
    safeAbort(controller)
  }

  return {
    async loadFile(file: PdfFileInput): Promise<boolean> {
      if (disposed) {
        return false
      }

      abortActiveRender()
      abortActiveLoad()
      const myLoadSeq = loadSeq

      const previousDoc = activeDoc
      activeDoc = null
      safeDestroyDocument(previousDoc)

      callbacks.onLoadStart?.(file.name)

      let controller: AbortController | null = null
      try {
        validateFile(file)

        controller = new AbortController()
        loadAbortController = controller

        const bytes = await file.arrayBuffer()
        if (disposed || myLoadSeq !== loadSeq || controller.signal.aborted) {
          return false
        }

        const loadedDoc = await loadDocument(bytes, controller.signal)
        if (disposed || myLoadSeq !== loadSeq || controller.signal.aborted) {
          safeDestroyDocument(loadedDoc)
          return false
        }

        activeDoc = loadedDoc
        docVersion += 1
        callbacks.onLoadSuccess?.({
          numPages: loadedDoc.numPages,
          docVersion,
        })
        return true
      } catch (error) {
        if (
          disposed ||
          myLoadSeq !== loadSeq ||
          controller?.signal.aborted ||
          isPdfImportAbortError(error)
        ) {
          return false
        }
        const pdfError = classifyPdfImportError(error)
        callbacks.onLoadError?.(pdfError.message, pdfError)
        return false
      } finally {
        if (controller && loadAbortController === controller) {
          loadAbortController = null
        }
        if (!disposed && myLoadSeq === loadSeq) {
          callbacks.onLoadSettled?.()
        }
      }
    },

    async renderPage(request: PdfRenderRequest): Promise<TCanvas | null> {
      if (disposed) {
        return null
      }

      abortActiveRender()
      const doc = activeDoc
      if (!doc || doc.numPages < 1) {
        return null
      }

      const myRenderSeq = renderSeq
      const controller = new AbortController()
      renderAbortController = controller

      callbacks.onRenderStart?.()

      try {
        const canvas = await renderPageFn(
          doc,
          request.pageNumber,
          request.rotation,
          request.targetWidth,
          request.targetHeight,
          controller.signal,
        )
        if (
          disposed ||
          myRenderSeq !== renderSeq ||
          controller.signal.aborted ||
          activeDoc !== doc
        ) {
          return null
        }
        callbacks.onRenderSuccess?.(canvas)
        return canvas
      } catch (error) {
        if (
          disposed ||
          myRenderSeq !== renderSeq ||
          controller.signal.aborted ||
          isPdfImportAbortError(error)
        ) {
          return null
        }
        const pdfError =
          error instanceof PdfImportError
            ? error
            : new PdfImportError('RENDER_FAILED', ptBR.pdfImport.errors.renderFailed)
        callbacks.onRenderError?.(pdfError.message, pdfError)
        return null
      } finally {
        if (renderAbortController === controller) {
          renderAbortController = null
        }
        if (!disposed && myRenderSeq === renderSeq) {
          callbacks.onRenderSettled?.()
        }
      }
    },

    cancelRender() {
      abortActiveRender()
    },

    dispose() {
      if (disposed) {
        return
      }
      disposed = true
      abortActiveRender()
      abortActiveLoad()
      const doc = activeDoc
      activeDoc = null
      safeDestroyDocument(doc)
    },

    hasDocument() {
      return activeDoc !== null && activeDoc.numPages > 0
    },

    isDisposed() {
      return disposed
    },

    getLoadSequence() {
      return loadSeq
    },

    getRenderSequence() {
      return renderSeq
    },

    getDocVersion() {
      return docVersion
    },
  }
}
