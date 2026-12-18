import type { PrintOptions, PrintProgress } from './printer-client'

export interface ReviewedLabelBitmap {
  templateId: string
  bitmap: Uint8Array
  width: number
  height: number
  variables?: Record<string, string>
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

function createPrintCancelledError(completedRows?: number): Error & {
  code: 'PRINT_CANCELLED'
  details?: { completedRows?: number }
} {
  const err = new Error('Print cancelled') as Error & {
    code: 'PRINT_CANCELLED'
    details?: { completedRows?: number }
  }
  err.name = 'PrinterClientError'
  err.code = 'PRINT_CANCELLED'
  if (typeof completedRows === 'number') {
    err.details = { completedRows }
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
  let completedRows = 0
  for (let rowIndex = 0; rowIndex < frozenRows.length; rowIndex++) {
    if (control?.signal?.aborted) {
      throw createPrintCancelledError(completedRows)
    }
    const reviewed = frozenRows[rowIndex]
    const rowNumber = rowIndex + 1
    control?.onRowProgress?.({
      rowIndex,
      rowNumber,
      totalRows: frozenRows.length,
      completedRows,
      progress: {
        phase: 'sending',
        percent: 0,
        page: 1,
        totalPages: 1,
      },
    })
    const rowOptions = { ...options, quantity: 1 }
    if (control) {
      await send(reviewed, rowOptions, {
        signal: control.signal,
        onProgress: (progress) => {
          control.onRowProgress?.({
            rowIndex,
            rowNumber,
            totalRows: frozenRows.length,
            completedRows,
            progress,
          })
        },
      })
    } else {
      await send(reviewed, rowOptions)
    }
    completedRows += 1
  }
  return completedRows
}
