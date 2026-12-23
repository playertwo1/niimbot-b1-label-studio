import { memo } from 'react'
import type { LabelPrintDirection, LabelProfile } from '../../types/label'
import { ptBR } from '../../i18n/pt-BR'
import { formatUiError } from '../../i18n/error-messages'

export function getPrintDialogRenderProfileKey(
  labelProfile: Pick<LabelProfile, 'id' | 'canvasSize'>,
  effectivePrintDirection: LabelPrintDirection,
): string {
  return `${labelProfile.id}:${labelProfile.canvasSize.w}x${labelProfile.canvasSize.h}:${effectivePrintDirection}`
}

export interface BatchRowSelectionListProps {
  rowSummaries: readonly string[]
  rowEffectiveCopies?: readonly number[]
  showCopyBadges?: boolean
  skipCopyBadgeLabel?: string
  selectedRowIndices: ReadonlySet<number>
  carouselIndex: number
  printing: boolean
  onSelectRow: (index: number) => void
  onToggleRow: (index: number) => void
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

export const BatchRowSelectionList = memo(function BatchRowSelectionList({
  rowSummaries,
  rowEffectiveCopies,
  showCopyBadges = false,
  skipCopyBadgeLabel = '0× · ignorar',
  selectedRowIndices,
  carouselIndex,
  printing,
  onSelectRow,
  onToggleRow,
}: BatchRowSelectionListProps) {
  return (
    <div className="flex flex-col gap-0.5 max-h-40 overflow-y-auto border border-white/10 rounded bg-[#1a1a1a]">
      {rowSummaries.map((summary, i) => {
        const isSelected = selectedRowIndices.has(i)
        const effectiveCopies = rowEffectiveCopies?.[i] ?? 1
        const isZeroCopy = effectiveCopies === 0
        const isDimmed = isZeroCopy && !isSelected
        return (
          <div
            key={i}
            className={`flex items-center gap-2 px-2 py-1 hover:bg-white/5 text-xs ${
              i === carouselIndex ? 'bg-white/5' : ''
            }`}
          >
            <input
              type="checkbox"
              aria-label={`Selecionar linha ${i + 1} para impressão`}
              checked={isSelected}
              onChange={() => onToggleRow(i)}
              disabled={printing}
              className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            />
            <button
              type="button"
              onClick={() => onSelectRow(i)}
              disabled={printing}
              aria-current={i === carouselIndex ? 'true' : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-0.5 text-left disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span className={`shrink-0 ${isDimmed ? 'text-ink-muted' : 'text-gray-400'}`}>Linha {i + 1}:</span>
              <span className={`truncate ${isDimmed ? 'text-ink-muted' : 'text-gray-300'}`}>{summary}</span>
            </button>
            {showCopyBadges && (
              <span
                className={`ml-1 shrink-0 rounded border px-1.5 py-0.5 text-[10px] tabular-nums ${
                  isZeroCopy
                    ? 'border-white/15 bg-[#252830] text-gray-400'
                    : 'border-blue-500/30 bg-blue-500/15 font-medium text-blue-300'
                }`}
              >
                {isZeroCopy ? skipCopyBadgeLabel : `${effectiveCopies}×`}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
})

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
