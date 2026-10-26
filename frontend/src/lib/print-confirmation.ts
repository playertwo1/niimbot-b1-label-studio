import type { PrintOptions } from './printer-client'

export interface ReviewedLabelBitmap {
  templateId: string
  bitmap: Uint8Array
  width: number
  height: number
  variables?: Record<string, string>
}

export type ReviewedPrintSender = (
  reviewed: ReviewedLabelBitmap,
  options: PrintOptions
) => Promise<void>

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
  send: ReviewedPrintSender
): Promise<boolean> {
  if (!reviewed) return false
  await send(freezeReviewedLabel(reviewed), { ...options })
  return true
}

/** Validates the whole reviewed selection before sending any row, then sends once per approved row. */
export async function dispatchReviewedBatch(
  reviewedRows: readonly ReviewedLabelBitmap[],
  options: PrintOptions,
  send: ReviewedPrintSender
): Promise<number> {
  if (reviewedRows.length === 0) throw new Error('Select at least one reviewed row')
  const frozenRows = reviewedRows.map(freezeReviewedLabel)
  for (const reviewed of frozenRows) {
    await send(reviewed, { ...options, quantity: 1 })
  }
  return frozenRows.length
}
