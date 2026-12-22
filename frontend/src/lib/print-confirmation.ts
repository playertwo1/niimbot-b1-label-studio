import type { PrintOptions, PrintProgress } from './printer-client'
import { MAX_BATCH_ROW_COPIES } from './variable-csv'

export interface ReviewedLabelBitmap {
  templateId: string
  bitmap: Uint8Array
  width: number
  height: number
  variables?: Record<string, string>
  quantity?: number
}

export interface ReviewedPrintExecutionControl {
  signal?: AbortSignal
  onProgress?: (progress: PrintProgress) => void
}

export interface ReviewedBatchProgress {
  rowIndex: number
  rowNumber: number
  totalRows: number
  completedRows: number
  completedLabels: number
  totalLabels: number
  rowQuantity: number
  progress?: PrintProgress
}

export interface ReviewedBatchExecutionControl {
  signal?: AbortSignal
  onRowProgress?: (batchProgress: ReviewedBatchProgress) => void
}

export type ReviewedPrintSender = (
  reviewed: ReviewedLabelBitmap,
  options: PrintOptions,
  control?: ReviewedPrintExecutionControl
) => Promise<void>

export function resolveBatchRowQuantity(
  rowQuantity: number | undefined,
  fallbackQuantity: number | undefined,
): number {
  const raw = rowQuantity ?? fallbackQuantity ?? 1
  if (!Number.isFinite(raw)) {
    return 1
  }
  return Math.min(MAX_BATCH_ROW_COPIES, Math.max(1, Math.floor(raw)))
}

function createPrintCancelledError(
  completedRows?: number,
  completedLabels?: number,
  totalLabels?: number,
): Error & {
  code: 'PRINT_CANCELLED'
  details?: { completedRows?: number; completedLabels?: number; totalLabels?: number }
} {
  const err = new Error('Print cancelled') as Error & {
    code: 'PRINT_CANCELLED'
    details?: { completedRows?: number; completedLabels?: number; totalLabels?: number }
  }
  err.name = 'PrinterClientError'
  err.code = 'PRINT_CANCELLED'
  if (typeof completedRows === 'number') {
    err.details = {
      completedRows,
      ...(typeof completedLabels === 'number' ? { completedLabels } : {}),
      ...(typeof totalLabels === 'number' ? { totalLabels } : {}),
    }
  }
  return err
}

function freezeReviewedLabel(reviewed: ReviewedLabelBitmap): ReviewedLabelBitmap {
  if (!reviewed.templateId) throw new Error('The reviewed template is missing')
  if (reviewed.width <= 0 || reviewed.height <= 0 || reviewed.bitmap.length !== reviewed.width * reviewed.height) {
    throw new Error('The reviewed bitmap does not match its dimensions')
  }
  return {
    templateId: reviewed.templateId,
    bitmap: new Uint8Array(reviewed.bitmap),
    width: reviewed.width,
    height: reviewed.height,
    ...(reviewed.variables ? { variables: { ...reviewed.variables } } : {}),
    ...(reviewed.quantity !== undefined ? { quantity: reviewed.quantity } : {}),
  }
}

/** Copies the reviewed pixels/options before handing one explicit confirmation to the printer. */
export async function dispatchReviewedPrint(
  reviewed: ReviewedLabelBitmap | null,
  options: PrintOptions,
  send: ReviewedPrintSender,
  control?: ReviewedPrintExecutionControl
): Promise<boolean> {
  if (!reviewed) return false
  if (control?.signal?.aborted) {
    throw createPrintCancelledError()
  }
  const frozen = freezeReviewedLabel(reviewed)
  const clonedOptions = { ...options }
  if (control) {
    await send(frozen, clonedOptions, control)
  } else {
    await send(frozen, clonedOptions)
  }
  return true
}

/** Validates the whole reviewed selection before sending any row, then sends once per approved row. */
export async function dispatchReviewedBatch(
  reviewedRows: readonly ReviewedLabelBitmap[],
  options: PrintOptions,
  send: ReviewedPrintSender,
  control?: ReviewedBatchExecutionControl
): Promise<number> {
  if (reviewedRows.length === 0) throw new Error('Select at least one reviewed row')
  const frozenRows = reviewedRows.map(freezeReviewedLabel)
  const rowQuantities = frozenRows.map((row) => resolveBatchRowQuantity(row.quantity, options.quantity))
  const totalLabels = rowQuantities.reduce((sum, q) => sum + q, 0)
  let completedRows = 0
  let completedLabels = 0
  for (let rowIndex = 0; rowIndex < frozenRows.length; rowIndex++) {
    if (control?.signal?.aborted) {
      throw createPrintCancelledError(completedRows, completedLabels, totalLabels)
    }
    const reviewed = frozenRows[rowIndex]
    const rowQuantity = rowQuantities[rowIndex]
    const rowNumber = rowIndex + 1
    const initialRowProgress: PrintProgress = {
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages: rowQuantity,
    }
    let lastRowProgress: PrintProgress = initialRowProgress
    control?.onRowProgress?.({
      rowIndex,
      rowNumber,
      totalRows: frozenRows.length,
      completedRows,
      completedLabels,
      totalLabels,
      rowQuantity,
      progress: initialRowProgress,
    })
    const rowOptions: PrintOptions = { ...options, quantity: rowQuantity }
    if (control) {
      await send(reviewed, rowOptions, {
        signal: control.signal,
        onProgress: (progress) => {
          if (
            lastRowProgress.phase === progress.phase &&
            lastRowProgress.percent === progress.percent &&
            lastRowProgress.page === progress.page &&
            lastRowProgress.totalPages === progress.totalPages
          ) {
            return
          }
          lastRowProgress = progress
          control.onRowProgress?.({
            rowIndex,
            rowNumber,
            totalRows: frozenRows.length,
            completedRows,
            completedLabels,
            totalLabels,
            rowQuantity,
            progress,
          })
        },
      })
    } else {
      await send(reviewed, rowOptions)
    }
    completedRows += 1
    completedLabels += rowQuantity
  }
  return completedRows
}
