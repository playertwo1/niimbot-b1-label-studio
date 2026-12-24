import type { DitherAlgorithm } from './label-renderer'
import { ptBR } from '../i18n/pt-BR'

export type PdfRotation = 0 | 90 | 180 | 270
export type PdfFitMode = 'fit' | 'fill' | 'free-crop'
export type PdfThermalContrastMode = 'text-barcode' | 'photo-halftone'

export interface NormalizedCropRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PdfCropProjection {
  sx: number
  sy: number
  sw: number
  sh: number
  dx: number
  dy: number
  dw: number
  dh: number
}

export interface PdfRasterizeOptions {
  targetWidth: number
  targetHeight: number
  rotation: PdfRotation
  fitMode: PdfFitMode
  contrastMode: PdfThermalContrastMode
  crop?: NormalizedCropRect
}

export interface PdfRasterizedResult {
  dataUrl: string
  width: number
  height: number
  ditherAlgorithm: DitherAlgorithm
  ditherThreshold: number
}

export type PdfImportErrorCode =
  | 'NOT_PDF'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'PASSWORD_PROTECTED'
  | 'INVALID_PDF'
  | 'NO_PAGES'
  | 'RENDER_FAILED'
  | 'UNKNOWN'

export class PdfImportError extends Error {
  readonly code: PdfImportErrorCode

  constructor(code: PdfImportErrorCode, message: string) {
    super(message)
    this.name = 'PdfImportError'
    this.code = code
  }
}

export class PdfImportAbortError extends Error {
  constructor(message = 'PDF import operation aborted') {
    super(message)
    this.name = 'AbortError'
  }
}

export function isPdfImportAbortError(error: unknown): boolean {
  if (error instanceof PdfImportAbortError) {
    return true
  }
  if (error && typeof error === 'object' && 'name' in error) {
    const name = (error as { name?: unknown }).name
    if (name === 'AbortError' || name === 'RenderingCancelledException') {
      return true
    }
  }
  return false
}

export const MAX_PDF_FILE_MB = 25
export const MAX_PDF_FILE_BYTES = MAX_PDF_FILE_MB * 1024 * 1024
export const MAX_PDF_RENDER_DIMENSION = 2048
export const MAX_PDF_OUTPUT_DIMENSION = 1600
export const MAX_PDF_RENDER_SCALE = 4
export const MIN_CROP_FRACTION = 0.08
export const DEFAULT_CROP_RECT: NormalizedCropRect = {
  x: 0.1,
  y: 0.1,
  width: 0.8,
  height: 0.8,
}

export function isPdfFile(file: Pick<File, 'name' | 'type'> | null | undefined): boolean {
  if (!file) return false
  const mime = (file.type || '').trim().toLowerCase()
  if (mime === 'application/pdf' || mime === 'application/x-pdf') {
    return true
  }
  const name = (file.name || '').trim().toLowerCase()
  return name.endsWith('.pdf')
}

export function validatePdfFile(file: Pick<File, 'name' | 'type' | 'size'>): void {
  if (!isPdfFile(file)) {
    throw new PdfImportError('NOT_PDF', ptBR.pdfImport.errors.notPdf)
  }
  if (file.size <= 0) {
    throw new PdfImportError('EMPTY_FILE', ptBR.pdfImport.errors.emptyFile)
  }
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new PdfImportError(
      'FILE_TOO_LARGE',
      ptBR.pdfImport.errors.fileTooLarge(MAX_PDF_FILE_MB),
    )
  }
}

export function nextPdfRotation(rotation: PdfRotation): PdfRotation {
  switch (rotation) {
    case 0:
      return 90
    case 90:
      return 180
    case 180:
      return 270
    case 270:
      return 0
  }
}

export function clampNormalizedCropRect(rect: NormalizedCropRect): NormalizedCropRect {
  const width = Math.min(1, Math.max(MIN_CROP_FRACTION, Number.isFinite(rect.width) ? rect.width : 1))
  const height = Math.min(1, Math.max(MIN_CROP_FRACTION, Number.isFinite(rect.height) ? rect.height : 1))
  const x = Math.min(1 - width, Math.max(0, Number.isFinite(rect.x) ? rect.x : 0))
  const y = Math.min(1 - height, Math.max(0, Number.isFinite(rect.y) ? rect.y : 0))
  return { x, y, width, height }
}

/**
 * Computes a safe PDF page render scale that produces crisp rasterization
 * for the target label dimensions (with supersampling for downscaling quality)
 * while capping the rendered page dimensions to prevent memory spikes on large
 * A4 or high-DPI PDFs.
 */
export function computeSafePdfRenderScale(
  pageWidthPt: number,
  pageHeightPt: number,
  targetWidth: number,
  targetHeight: number,
  maxDimension: number = MAX_PDF_RENDER_DIMENSION,
): number {
  const safePageW = Math.max(1, Number.isFinite(pageWidthPt) ? pageWidthPt : 1)
  const safePageH = Math.max(1, Number.isFinite(pageHeightPt) ? pageHeightPt : 1)
  const safeTargetW = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(targetWidth)))
  const safeTargetH = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(targetHeight)))
  const safeMaxDim = Math.max(64, Math.round(maxDimension))

  // Aim for 2x supersampling relative to target label dimensions so barcodes and
  // small shipping text remain crisp after fit/crop scaling.
  const desiredScale = Math.max(
    (safeTargetW * 2) / safePageW,
    (safeTargetH * 2) / safePageH,
    1.5,
  )
  const memoryCappedScale = Math.min(
    safeMaxDim / safePageW,
    safeMaxDim / safePageH,
    MAX_PDF_RENDER_SCALE,
  )

  return Math.max(0.25, Math.min(desiredScale, memoryCappedScale))
}

/**
 * Computes source (sx, sy, sw, sh) and destination (dx, dy, dw, dh) rectangles
 * for projecting a rendered PDF page onto the target label canvas dimensions.
 */
export function computePdfCropProjection(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fitMode: PdfFitMode,
  crop?: NormalizedCropRect,
): PdfCropProjection {
  const swFull = Math.max(1, sourceWidth)
  const shFull = Math.max(1, sourceHeight)
  const tw = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(targetWidth)))
  const th = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(targetHeight)))

  if (fitMode === 'free-crop') {
    const clamped = clampNormalizedCropRect(crop ?? DEFAULT_CROP_RECT)
    const sx = clamped.x * swFull
    const sy = clamped.y * shFull
    const sw = Math.max(1, clamped.width * swFull)
    const sh = Math.max(1, clamped.height * shFull)

    const scale = Math.min(tw / sw, th / sh)
    const dw = Math.max(1, Math.round(sw * scale))
    const dh = Math.max(1, Math.round(sh * scale))
    const dx = Math.round((tw - dw) / 2)
    const dy = Math.round((th - dh) / 2)
    return { sx, sy, sw, sh, dx, dy, dw, dh }
  }

  if (fitMode === 'fill') {
    const targetAspect = tw / th
    const sourceAspect = swFull / shFull
    if (sourceAspect > targetAspect) {
      // Source is wider than target: crop left/right symmetrically
      const sw = shFull * targetAspect
      const sx = (swFull - sw) / 2
      return { sx, sy: 0, sw, sh: shFull, dx: 0, dy: 0, dw: tw, dh: th }
    }
    // Source is taller than target: crop top/bottom symmetrically
    const sh = swFull / targetAspect
    const sy = (shFull - sh) / 2
    return { sx: 0, sy, sw: swFull, sh, dx: 0, dy: 0, dw: tw, dh: th }
  }

  // 'fit' mode: contain the full rotated page inside target dimensions, centered
  const scale = Math.min(tw / swFull, th / shFull)
  const dw = Math.max(1, Math.round(swFull * scale))
  const dh = Math.max(1, Math.round(shFull * scale))
  const dx = Math.round((tw - dw) / 2)
  const dy = Math.round((th - dh) / 2)
  return { sx: 0, sy: 0, sw: swFull, sh: shFull, dx, dy, dw, dh }
}

/**
 * Applies thermal contrast processing directly to an RGBA buffer in-place.
 * - 'text-barcode': sharp luminance threshold (high-contrast monochrome) for
 *   legible barcodes and text at 203 DPI.
 * - 'photo-halftone': Floyd-Steinberg error diffusion dithering for smooth
 *   halftone reproduction on a 1-bit thermal printhead.
 */
export function applyThermalContrast(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mode: PdfThermalContrastMode,
  threshold: number = 176,
): Uint8ClampedArray {
  const pixelCount = width * height
  if (rgba.length < pixelCount * 4 || width <= 0 || height <= 0) {
    return rgba
  }

  const gray = new Float32Array(pixelCount)
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4
    const alpha = rgba[idx + 3] / 255
    // Composite against pure white paper background
    const r = rgba[idx] * alpha + 255 * (1 - alpha)
    const g = rgba[idx + 1] * alpha + 255 * (1 - alpha)
    const b = rgba[idx + 2] * alpha + 255 * (1 - alpha)
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b
  }

  if (mode === 'text-barcode') {
    for (let i = 0; i < pixelCount; i++) {
      const value = gray[i] < threshold ? 0 : 255
      const idx = i * 4
      rgba[idx] = value
      rgba[idx + 1] = value
      rgba[idx + 2] = value
      rgba[idx + 3] = 255
    }
    return rgba
  }

  // 'photo-halftone': Floyd-Steinberg dithering with midpoint threshold
  const halftoneThreshold = 128
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const oldVal = gray[i]
      const newVal = oldVal < halftoneThreshold ? 0 : 255
      gray[i] = newVal
      const err = oldVal - newVal
      if (x + 1 < width) gray[i + 1] += (err * 7) / 16
      if (y + 1 < height) {
        if (x > 0) gray[(y + 1) * width + (x - 1)] += (err * 3) / 16
        gray[(y + 1) * width + x] += (err * 5) / 16
        if (x + 1 < width) gray[(y + 1) * width + (x + 1)] += err / 16
      }
    }
  }

  for (let i = 0; i < pixelCount; i++) {
    const value = gray[i] < 128 ? 0 : 255
    const idx = i * 4
    rgba[idx] = value
    rgba[idx + 1] = value
    rgba[idx + 2] = value
    rgba[idx + 3] = 255
  }
  return rgba
}

export function classifyPdfImportError(error: unknown): PdfImportError {
  if (error instanceof PdfImportError) {
    return error
  }

  const name =
    error && typeof error === 'object' && 'name' in error && typeof error.name === 'string'
      ? error.name
      : ''
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : ''

  const combined = `${name} ${message}`.toLowerCase()

  if (
    name === 'PasswordException' ||
    combined.includes('password') ||
    combined.includes('encrypted')
  ) {
    return new PdfImportError('PASSWORD_PROTECTED', ptBR.pdfImport.errors.passwordProtected)
  }

  if (
    name === 'InvalidPDFException' ||
    name === 'MissingPDFException' ||
    name === 'FormatError' ||
    combined.includes('invalid pdf') ||
    combined.includes('corrupt') ||
    combined.includes('xref') ||
    combined.includes('not a pdf')
  ) {
    return new PdfImportError('INVALID_PDF', ptBR.pdfImport.errors.invalidPdf)
  }

  if (combined.includes('no pages') || combined.includes('0 pages')) {
    return new PdfImportError('NO_PAGES', ptBR.pdfImport.errors.noPages)
  }

  return new PdfImportError('UNKNOWN', ptBR.pdfImport.errors.unknown)
}

export interface LoadedPdfPage {
  getViewport: (params: { scale: number; rotation?: number }) => { width: number; height: number }
  render: (params: {
    canvas: HTMLCanvasElement
    canvasContext: CanvasRenderingContext2D
    viewport: { width: number; height: number }
  }) => { promise: Promise<void>; cancel: () => void }
  cleanup?: () => void
}

export interface LoadedPdfDocument {
  numPages: number
  getPage: (pageNumber: number) => Promise<LoadedPdfPage>
  destroy: () => Promise<void>
}

export interface PdfJsLoadingTask {
  promise: Promise<{
    numPages: number
    getPage: (pageNumber: number) => Promise<unknown>
  }>
  destroy: () => Promise<void>
}

export interface PdfJsLoaderModule {
  getDocument: (params: { data: Uint8Array; useSystemFonts: boolean }) => PdfJsLoadingTask
}

export interface LoadPdfDocumentOptions {
  signal?: AbortSignal
  loadPdfJs?: () => Promise<PdfJsLoaderModule>
}

export interface RenderPdfPageOptions {
  signal?: AbortSignal
  createCanvas?: () => HTMLCanvasElement
}

function isAbortSignalLike(value: unknown): value is AbortSignal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'aborted' in value &&
    typeof (value as AbortSignal).addEventListener === 'function' &&
    typeof (value as AbortSignal).removeEventListener === 'function'
  )
}

function invokeSafeAsyncCleanup(cleanupFn: () => Promise<void> | void): Promise<void> {
  try {
    return Promise.resolve(cleanupFn()).catch(() => {})
  } catch {
    return Promise.resolve()
  }
}

let workerConfigured = false

async function loadPdfJs(): Promise<PdfJsLoaderModule> {
  const pdfjs = await import('pdfjs-dist')
  if (!workerConfigured) {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
    workerConfigured = true
  }
  return pdfjs as unknown as PdfJsLoaderModule
}

/**
 * Lazily loads pdfjs-dist and parses the provided PDF ArrayBuffer entirely in the browser.
 * Supports AbortSignal cancellation and always destroys failed, empty, or aborted loading tasks.
 */
export async function loadPdfDocumentFromBytes(
  bytes: ArrayBuffer,
  signalOrOptions?: AbortSignal | LoadPdfDocumentOptions,
): Promise<LoadedPdfDocument> {
  const options: LoadPdfDocumentOptions = isAbortSignalLike(signalOrOptions)
    ? { signal: signalOrOptions }
    : (signalOrOptions ?? {})
  const signal = options.signal
  const pdfJsLoader = options.loadPdfJs ?? loadPdfJs

  if (signal?.aborted) {
    throw new PdfImportAbortError()
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new PdfImportError('EMPTY_FILE', ptBR.pdfImport.errors.emptyFile)
  }

  let loadingTask: PdfJsLoadingTask | null = null
  let destroyPromise: Promise<void> | null = null
  let onAbort: (() => void) | null = null

  const safeDestroyLoadingTask = (): Promise<void> => {
    if (!loadingTask) return Promise.resolve()
    if (!destroyPromise) {
      const task = loadingTask
      destroyPromise = invokeSafeAsyncCleanup(() => task.destroy())
    }
    return destroyPromise
  }

  try {
    const pdfjs = await pdfJsLoader()
    if (signal?.aborted) {
      throw new PdfImportAbortError()
    }

    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
    })

    if (signal?.aborted) {
      await safeDestroyLoadingTask()
      throw new PdfImportAbortError()
    }

    let doc: { numPages: number; getPage: (pageNumber: number) => Promise<unknown> }
    if (signal) {
      let rejectOnAbort: ((reason: unknown) => void) | null = null
      const abortPromise = new Promise<never>((_, reject) => {
        rejectOnAbort = reject
      })
      onAbort = () => {
        void safeDestroyLoadingTask()
        rejectOnAbort?.(new PdfImportAbortError())
      }
      signal.addEventListener('abort', onAbort, { once: true })

      // Prevent unhandled rejection if abort wins the race before loadingTask.promise rejects.
      void loadingTask.promise.catch(() => {})
      doc = await Promise.race([loadingTask.promise, abortPromise])
    } else {
      doc = await loadingTask.promise
    }

    if (signal?.aborted) {
      await safeDestroyLoadingTask()
      throw new PdfImportAbortError()
    }

    if (!doc || doc.numPages < 1) {
      await safeDestroyLoadingTask()
      throw new PdfImportError('NO_PAGES', ptBR.pdfImport.errors.noPages)
    }

    return {
      numPages: doc.numPages,
      getPage: (pageNumber: number) => doc.getPage(pageNumber) as unknown as Promise<LoadedPdfPage>,
      destroy: () => safeDestroyLoadingTask(),
    }
  } catch (error) {
    await safeDestroyLoadingTask()
    if (signal?.aborted || isPdfImportAbortError(error)) {
      throw error instanceof PdfImportAbortError ? error : new PdfImportAbortError()
    }
    throw classifyPdfImportError(error)
  } finally {
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

/**
 * Renders a PDF page to an offscreen canvas with the requested rotation and safe scale cap.
 * Supports AbortSignal cancellation and invokes renderTask.cancel() + page.cleanup?.() on abort.
 */
export async function renderPdfPageToCanvas(
  doc: LoadedPdfDocument,
  pageNumber: number,
  rotation: PdfRotation,
  targetWidth: number,
  targetHeight: number,
  signalOrOptions?: AbortSignal | RenderPdfPageOptions,
): Promise<HTMLCanvasElement> {
  const options: RenderPdfPageOptions = isAbortSignalLike(signalOrOptions)
    ? { signal: signalOrOptions }
    : (signalOrOptions ?? {})
  const signal = options.signal
  const createCanvas = options.createCanvas ?? (() => document.createElement('canvas'))

  if (signal?.aborted) {
    throw new PdfImportAbortError()
  }

  const safePageNumber = Math.min(doc.numPages, Math.max(1, Math.round(pageNumber)))
  let page: LoadedPdfPage | null = null
  let renderTask: { promise: Promise<void>; cancel: () => void } | null = null
  let cleanedUp = false
  let cancelled = false
  let onAbort: (() => void) | null = null

  const safeCleanupPage = () => {
    if (!page || cleanedUp) return
    cleanedUp = true
    try {
      page.cleanup?.()
    } catch {
      // Never allow page cleanup errors to propagate
    }
  }

  const safeCancelRenderTask = () => {
    if (!renderTask || cancelled) return
    cancelled = true
    try {
      renderTask.cancel()
    } catch {
      // Never allow renderTask.cancel() errors to mask abort or propagate
    }
  }

  try {
    let rejectOnAbort: ((reason: unknown) => void) | null = null
    const abortPromise = signal
      ? new Promise<never>((_, reject) => {
          rejectOnAbort = reject
        })
      : null

    if (signal) {
      onAbort = () => {
        safeCancelRenderTask()
        safeCleanupPage()
        rejectOnAbort?.(new PdfImportAbortError())
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    const pagePromise = doc.getPage(safePageNumber)
    if (abortPromise) {
      void pagePromise.catch(() => {})
      page = await Promise.race([pagePromise, abortPromise])
    } else {
      page = await pagePromise
    }

    if (signal?.aborted) {
      safeCleanupPage()
      throw new PdfImportAbortError()
    }

    const baseViewport = page.getViewport({ scale: 1, rotation })
    const scale = computeSafePdfRenderScale(
      baseViewport.width,
      baseViewport.height,
      targetWidth,
      targetHeight,
    )
    const viewport = page.getViewport({ scale, rotation })
    const canvas = createCanvas()
    canvas.width = Math.max(1, Math.min(MAX_PDF_RENDER_DIMENSION, Math.round(viewport.width)))
    canvas.height = Math.max(1, Math.min(MAX_PDF_RENDER_DIMENSION, Math.round(viewport.height)))

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      safeCleanupPage()
      throw new PdfImportError('RENDER_FAILED', ptBR.pdfImport.errors.renderFailed)
    }

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    })

    if (signal?.aborted) {
      safeCancelRenderTask()
      safeCleanupPage()
      throw new PdfImportAbortError()
    }

    if (abortPromise) {
      void renderTask.promise.catch(() => {})
      await Promise.race([renderTask.promise, abortPromise])
    } else {
      await renderTask.promise
    }

    if (signal?.aborted) {
      safeCleanupPage()
      throw new PdfImportAbortError()
    }

    safeCleanupPage()
    return canvas
  } catch (error) {
    safeCleanupPage()
    if (signal?.aborted || isPdfImportAbortError(error)) {
      safeCancelRenderTask()
      throw error instanceof PdfImportAbortError ? error : new PdfImportAbortError()
    }
    if (error instanceof PdfImportError) {
      throw error
    }
    throw new PdfImportError('RENDER_FAILED', ptBR.pdfImport.errors.renderFailed)
  } finally {
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

/**
 * Projects a rendered PDF page canvas onto the active label dimensions, applies
 * the selected thermal contrast mode, and returns a PNG data URL ready to be
 * inserted as a standard `image` node in LabelCanvas.
 */
export function rasterizeRenderedPdfCanvasForLabel(
  sourceCanvas: HTMLCanvasElement,
  options: Omit<PdfRasterizeOptions, 'rotation'>,
): PdfRasterizedResult {
  const width = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(options.targetWidth)))
  const height = Math.max(1, Math.min(MAX_PDF_OUTPUT_DIMENSION, Math.round(options.targetHeight)))

  const outCanvas = document.createElement('canvas')
  outCanvas.width = width
  outCanvas.height = height

  const ctx = outCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new PdfImportError('RENDER_FAILED', ptBR.pdfImport.errors.renderFailed)
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  const proj = computePdfCropProjection(
    sourceCanvas.width,
    sourceCanvas.height,
    width,
    height,
    options.fitMode,
    options.crop,
  )

  ctx.drawImage(
    sourceCanvas,
    proj.sx,
    proj.sy,
    proj.sw,
    proj.sh,
    proj.dx,
    proj.dy,
    proj.dw,
    proj.dh,
  )

  const imageData = ctx.getImageData(0, 0, width, height)
  applyThermalContrast(imageData.data, width, height, options.contrastMode)
  ctx.putImageData(imageData, 0, 0)

  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    width,
    height,
    ditherAlgorithm: options.contrastMode === 'photo-halftone' ? 'floyd-steinberg' : 'threshold',
    ditherThreshold: 128,
  }
}
