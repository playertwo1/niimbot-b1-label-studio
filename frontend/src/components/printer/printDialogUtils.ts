import type { LabelPrintDirection, LabelProfile } from '../../types/label'
import { ptBR } from '../../i18n/pt-BR'
import { formatUiError } from '../../i18n/error-messages'

export function getPrintDialogRenderProfileKey(
  labelProfile: Pick<LabelProfile, 'id' | 'canvasSize'>,
  effectivePrintDirection: LabelPrintDirection
): string {
  return `${labelProfile.id}:${labelProfile.canvasSize.w}x${labelProfile.canvasSize.h}:${effectivePrintDirection}`
}

export interface ClearableCanvas {
  width: number
  height: number
  style: { width: string; height: string }
  getContext: (contextId: '2d') => { clearRect: (x: number, y: number, w: number, h: number) => void } | null
}

export function clearCarouselCanvas(canvas: ClearableCanvas): void {
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
  canvas.width = 0
  canvas.height = 0
  canvas.style.width = ''
  canvas.style.height = ''
}

export function isActiveCarouselLoading({
  activeCarouselEntry,
  carouselLoading,
  isSelectedRow,
  batchPreparing,
  batchError,
}: {
  activeCarouselEntry: unknown
  carouselLoading: boolean
  isSelectedRow: boolean
  batchPreparing: boolean
  batchError: string | null
}): boolean {
  return !activeCarouselEntry && (carouselLoading || (isSelectedRow && batchPreparing && !batchError))
}

export function canExpandBatchPreview(activeCarouselEntry: unknown): boolean {
  return Boolean(activeCarouselEntry)
}

export function getNextExpandedState({
  expanded,
  isBatchMode,
  activeCarouselEntry,
  reviewBitmap,
}: {
  expanded: boolean
  isBatchMode: boolean
  activeCarouselEntry: unknown
  reviewBitmap: unknown
}): boolean {
  if (expanded) return false
  return isBatchMode ? canExpandBatchPreview(activeCarouselEntry) : Boolean(reviewBitmap)
}

export function formatBatchRowError(error: unknown, rowIndex: number): string {
  const rowNumber = rowIndex + 1
  const fallback = ptBR.printDialog.batchRowRenderFailed(rowNumber)
  const reason = formatUiError(error, '')
  if (!reason) {
    return fallback
  }
  if (new RegExp(`\\blinha\\s+${rowNumber}\\b`, 'i').test(reason)) {
    return reason
  }
  return `Linha ${rowNumber}: ${reason}`
}
