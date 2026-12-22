import type { LabelDisplayOrientation } from '../types/label'

export interface RenderedRowBitmap {
  bitmap: Uint8Array
  w: number
  h: number
}

export const MAX_HTML_BATCH_CONCURRENCY = 3

export type BatchEditorMode = 'canvas' | 'html'

export function canPrintBatchReview(options: {
  printerConnected: boolean
  batchRowsReady: boolean
  batchPreparing: boolean
  batchError: string | null
  printing: boolean
}): boolean {
  return (
    options.printerConnected &&
    options.batchRowsReady &&
    !options.batchPreparing &&
    !options.batchError &&
    !options.printing
  )
}

export function resolveBatchRenderConcurrency(
  mode: BatchEditorMode,
  requestedConcurrency?: number
): number {
  if (mode === 'canvas') return 1
  const fallback = MAX_HTML_BATCH_CONCURRENCY
  const candidate = requestedConcurrency ?? fallback
  if (!Number.isFinite(candidate)) return fallback
  return Math.max(1, Math.min(MAX_HTML_BATCH_CONCURRENCY, Math.floor(candidate)))
}

export type SerialLockRunner = <T>(task: () => Promise<T>) => Promise<T>

/**
 * Serializes asynchronous tasks on a shared resource (such as the Konva stage)
 * so concurrent callers never interleave temporary mutations or visibility changes.
 */
export function createSerialLock(): SerialLockRunner {
  let tail: Promise<void> = Promise.resolve()
  return function runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = tail.then(task, task)
    tail = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }
}

export interface PrepareBatchRowsOptions {
  indices: readonly number[]
  getRowVars: (index: number) => Record<string, string>
  renderRow: (vars: Record<string, string>) => Promise<RenderedRowBitmap>
  concurrency: number
  isCancelled: () => boolean
  onRowRendered: (index: number, entry: RenderedRowBitmap) => void
  onError: (error: unknown, index: number) => void
}

/**
 * Prepares missing batch row bitmaps with bounded concurrency.
 * Stops claiming new rows as soon as cancelled or an error occurs,
 * and settles cleanly without unhandled rejections.
 */
export async function prepareBatchRows({
  indices,
  getRowVars,
  renderRow,
  concurrency,
  isCancelled,
  onRowRendered,
  onError,
}: PrepareBatchRowsOptions): Promise<void> {
  if (indices.length === 0) return

  const workerCount = Math.min(Math.max(1, Math.floor(concurrency) || 1), indices.length)
  let nextCursor = 0
  let stopped = false

  const runWorker = async () => {
    while (!stopped && !isCancelled()) {
      const pos = nextCursor++
      if (pos >= indices.length) return
      const index = indices[pos]
      try {
        const rendered = await renderRow({ ...getRowVars(index) })
        const bitmap = new Uint8Array(rendered.bitmap)
        if (rendered.w <= 0 || rendered.h <= 0 || bitmap.length !== rendered.w * rendered.h) {
          throw new Error(`Row ${index + 1} preview is invalid`)
        }
        if (stopped || isCancelled()) return
        onRowRendered(index, {
          bitmap,
          w: rendered.w,
          h: rendered.h,
        })
      } catch (error) {
        if (!stopped && !isCancelled()) {
          stopped = true
          onError(error, index)
        }
        return
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
}

export interface DirectRowRendererTemplate {
  id: string
  html: string | null
  label_profile: string
  display_orientation?: LabelDisplayOrientation
}

export interface RenderRowOptions {
  referenceDate?: Date
}

export interface DirectRowRendererDeps {
  getSelectedTemplate: () => DirectRowRendererTemplate | null
  getSelectedTemplateId: () => string | null
  getEditorMode: () => BatchEditorMode
  getRenderEpoch: () => number
  renderCanvasVariables: (
    vars: Record<string, string>,
    options?: RenderRowOptions,
  ) => Promise<RenderedRowBitmap>
  renderHtml: (
    html: string,
    w: number,
    h: number,
    vars: Record<string, string>,
    referenceDate?: Date,
  ) => Promise<{ bitmap: Uint8Array; width: number; height: number }>
  getDefaultHtml: (profileId: string) => string
  getCanvasSize: (
    profileId: string,
    displayOrientation: LabelDisplayOrientation
  ) => { w: number; h: number }
}

/**
 * Dispatches row preview rendering directly to the active mode's headless renderer
 * without mutating root editor state or triggering editor typing debounces.
 */
export function createDirectRowRenderer(
  deps: DirectRowRendererDeps
): (vars: Record<string, string>, options?: RenderRowOptions) => Promise<RenderedRowBitmap> {
  return async (vars: Record<string, string>, options?: RenderRowOptions): Promise<RenderedRowBitmap> => {
    const templateId = deps.getSelectedTemplateId()
    const template = deps.getSelectedTemplate()
    if (!templateId || !template || template.id !== templateId) {
      throw new Error('Select a template before rendering a print preview')
    }

    const requestedValues = { ...vars }
    const renderEpoch = deps.getRenderEpoch()
    const mode = deps.getEditorMode()

    const assertRequestCurrent = () => {
      if (renderEpoch !== deps.getRenderEpoch()) {
        throw new Error('The print preview request was cancelled')
      }
      if (deps.getSelectedTemplateId() !== templateId) {
        throw new Error('The selected template changed before the preview was rendered')
      }
    }

    assertRequestCurrent()

    let rendered: RenderedRowBitmap
    if (mode === 'html') {
      const html = template.html ?? deps.getDefaultHtml(template.label_profile)
      const { w, h } = deps.getCanvasSize(
        template.label_profile,
        template.display_orientation ?? 'landscape'
      )
      const result = await deps.renderHtml(html, w, h, requestedValues, options?.referenceDate)
      rendered = {
        bitmap: new Uint8Array(result.bitmap),
        w: result.width,
        h: result.height,
      }
    } else {
      const result = await deps.renderCanvasVariables(requestedValues, options)
      rendered = {
        bitmap: new Uint8Array(result.bitmap),
        w: result.w,
        h: result.h,
      }
    }

    assertRequestCurrent()
    return rendered
  }
}
