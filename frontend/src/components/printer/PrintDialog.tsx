import { useState, useEffect, useRef, useCallback, useMemo, useId, memo, type RefObject } from 'react'
import type { Template } from '../../types/project'
import { isPrintCancelledError, type PrinterStatus, type PrinterTelemetry, type PrintOptions, type PrintProgress } from '../../lib/printer-client'
import { getConsumablesTypeLabel, resolveEffectiveLabelType } from '../../lib/printer-telemetry'
import type {
  ReviewedBatchExecutionControl,
  ReviewedBatchProgress,
  ReviewedPrintExecutionControl,
} from '../../lib/print-confirmation'
import type { B1LabelType, LabelProfile } from '../../types/label'
import type { MaterialConfig } from '../../types/material'
import { B1_SUPPORTED_LABEL_TYPES, getEffectivePrintDirection, normalizeB1LabelType } from '../../types/label'
import { bitmapToImageData, getB1PrepareOptionsFromMaterial, prepareB1PrintBitmap } from '../../lib/label-renderer'
import { MAX_HTML_BATCH_CONCURRENCY, canPrintBatchReview, prepareBatchRows, resolveBatchRenderConcurrency, type RenderedRowBitmap } from '../../lib/batch-render'
import { createPrintPreflightContext } from '../../lib/print-preflight'
import { resolveInitialPrintDensity } from '../../lib/remote-bitmap'
import { CSV_TIMES_COLUMN, computeEffectiveRowCopies, extractBatchRowCopies } from '../../lib/variable-csv'
import { ptBR } from '../../i18n/pt-BR'
import { formatDisplayOrientation } from '../../i18n/formatters'
import { formatErrorMessage, formatUiError } from '../../i18n/error-messages'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { ToggleButtonGroup } from '../ui/ToggleButtonGroup'
import { PrinterPanel } from './PrinterPanel'

interface PrintDialogProps {
  template: Template
  currentBitmap: Uint8Array | null
  bitmapWidth: number
  bitmapHeight: number
  printerStatus: PrinterStatus
  printerTelemetry?: PrinterTelemetry
  connecting?: boolean
  onConnectBLE?: () => Promise<void>
  onConnectSerial?: () => Promise<void>
  onDisconnect?: () => Promise<void>
  printerConnectionError?: string | null
  onDismissPrinterConnectionError?: () => void
  labelProfile: LabelProfile
  activeMaterial?: MaterialConfig | null
  printRows?: Record<string, string>[]
  initialDensity?: number
  initialVariableValues?: Record<string, string>
  onPrint: (
    variableValues: Record<string, string>,
    options: PrintOptions,
    reviewedContent: { templateId: string; bitmap: Uint8Array; width: number; height: number },
    control?: ReviewedPrintExecutionControl
  ) => Promise<void>
  onBatchPrint?: (
    rows: Array<{ templateId: string; variables: Record<string, string>; bitmap: Uint8Array; width: number; height: number; quantity?: number }>,
    options: PrintOptions,
    templateId: string,
    control?: ReviewedBatchExecutionControl
  ) => Promise<void>
  onRenderRow?: (vars: Record<string, string>) => Promise<{ bitmap: Uint8Array; w: number; h: number }>
  batchRenderConcurrency?: number
  cancelVariableValues?: Record<string, string>
  bitmapLocked?: boolean
  requestSource?: string
  onClose: () => void
  onCancelReview?: (variableValues: Record<string, string>) => void
  printError?: string | null
  onPrintError?: (err: string | null) => void
}

const CAROUSEL_MAX = 20
const noopAsync = async () => {}

function sameRenderedPrintProgress(a: PrintProgress | null, b: PrintProgress | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.phase === b.phase &&
    a.percent === b.percent &&
    a.page === b.page &&
    a.totalPages === b.totalPages
  )
}

function sameRenderedBatchProgress(a: ReviewedBatchProgress | null, b: ReviewedBatchProgress | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.rowNumber === b.rowNumber &&
    a.totalRows === b.totalRows &&
    a.rowQuantity === b.rowQuantity
  )
}

function formatBatchRowSummary(row: Record<string, string>): string {
  return Object.entries(row)
    .filter(([k]) => k !== CSV_TIMES_COLUMN)
    .map(([k, v]) => `${k}=${v.length > 20 ? v.slice(0, 20) + '…' : v}`)
    .join(', ')
}

interface BatchRowSelectionListProps {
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

const BatchRowSelectionList = memo(function BatchRowSelectionList({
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
              className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            />
            <button
              type="button"
              onClick={() => onSelectRow(i)}
              disabled={printing}
              aria-current={i === carouselIndex ? 'true' : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-0.5 text-left disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <span className={`shrink-0 ${isDimmed ? 'text-gray-500' : 'text-gray-400'}`}>Linha {i + 1}:</span>
              <span className={`truncate ${isDimmed ? 'text-gray-500' : 'text-gray-300'}`}>{summary}</span>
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

function sameVariableValues(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) =>
    key === rightKeys[index] && left[key] === right[key]
  )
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

function ExpandedBitmapDialog({
  canvasRef,
  onClose,
}: {
  canvasRef: RefObject<HTMLCanvasElement>
  onClose: () => void
}) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-[60] p-4 cursor-zoom-out"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex flex-col items-center gap-3 max-w-[92vw] max-h-[92vh] focus:outline-none cursor-default"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <h3 id={titleId} className="text-xs font-semibold text-gray-200">
            Prévia ampliada da etiqueta
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar prévia ampliada"
            className="rounded border border-white/20 bg-[#2a2a2a] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#3a3a3a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            Fechar ×
          </button>
        </div>
        <canvas ref={canvasRef} style={{ imageRendering: 'pixelated', display: 'block' }} />
      </div>
    </div>
  )
}

export function PrintDialog({
  template,
  currentBitmap,
  bitmapWidth,
  bitmapHeight,
  printerStatus,
  printerTelemetry,
  connecting = false,
  onConnectBLE,
  onConnectSerial,
  onDisconnect,
  printerConnectionError = null,
  onDismissPrinterConnectionError,
  labelProfile,
  activeMaterial,
  printRows,
  initialDensity,
  initialVariableValues,
  onPrint,
  onBatchPrint,
  onRenderRow,
  batchRenderConcurrency,
  cancelVariableValues,
  bitmapLocked = false,
  requestSource = 'Editor',
  onClose,
  onCancelReview,
  printError: externalPrintError,
  onPrintError,
}: PrintDialogProps) {
  const [variableValues, setVariableValues] = useState<Record<string, string>>(
    () => initialVariableValues ?? Object.fromEntries(template.variables.map((v) => [v.name, v.default]))
  )
  const [density, setDensity] = useState(() => resolveInitialPrintDensity(initialDensity, template.density))
  const [quantity, setQuantity] = useState(1)
  const [manualLabelType, setManualLabelType] = useState<number | null>(null)
  const [printing, setPrinting] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [printProgress, setPrintProgress] = useState<PrintProgress | null>(null)
  const [batchProgress, setBatchProgress] = useState<ReviewedBatchProgress | null>(null)
  const [printCancelledNotice, setPrintCancelledNotice] = useState<string | null>(null)
  const [internalPrintError, setInternalPrintError] = useState<string | null>(null)
  const [printHalf, setPrintHalf] = useState<'both' | 'top' | 'bottom'>('both')
  const [reviewBitmap, setReviewBitmap] = useState<Uint8Array | null>(() => currentBitmap ? new Uint8Array(currentBitmap) : null)
  const [reviewBitmapWidth, setReviewBitmapWidth] = useState(bitmapWidth)
  const [reviewBitmapHeight, setReviewBitmapHeight] = useState(bitmapHeight)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const printingRef = useRef(false)
  const printAbortControllerRef = useRef<AbortController | null>(null)
  const latestBatchProgressRef = useRef<ReviewedBatchProgress | null>(null)
  const progressRafIdRef = useRef<number | null>(null)
  const singleRenderRequestRef = useRef(0)
  const carouselRenderRequestRef = useRef(0)
  const reviewedVariablesRef = useRef<Record<string, string>>(initialVariableValues ?? {})

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const modalCanvasRef = useRef<HTMLCanvasElement>(null)
  const [expanded, setExpanded] = useState(false)

  const isBatchMode = printRows !== undefined && printRows.length > 0
  const activeOffsetX = activeMaterial?.offset_x_dots
  const activeOffsetY = activeMaterial?.offset_y_dots
  const prepareOptions = useMemo(
    () => getB1PrepareOptionsFromMaterial({ offset_x_dots: activeOffsetX, offset_y_dots: activeOffsetY }),
    [activeOffsetX, activeOffsetY]
  )
  const effectivePrintDirection = getEffectivePrintDirection(labelProfile, template.display_orientation)
  const preflightContext = useMemo(() => createPrintPreflightContext({
    canvasJson: template.canvas_json,
    printDirection: effectivePrintDirection,
    profileId: labelProfile.id,
    printHalf,
    ...prepareOptions,
  }), [
    template.canvas_json,
    effectivePrintDirection,
    labelProfile.id,
    printHalf,
    prepareOptions,
  ])
  const printPreflightWarnings = useMemo(() => {
    if (isBatchMode) return []
    return preflightContext.getWarnings({
      bitmap: reviewBitmap,
      bitmapWidth: reviewBitmapWidth,
      bitmapHeight: reviewBitmapHeight,
    })
  }, [
    isBatchMode,
    preflightContext,
    reviewBitmap,
    reviewBitmapWidth,
    reviewBitmapHeight,
  ])

  // Batch mode state
  const { rowCopies, hasTimesColumn, invalidTimesRows } = useMemo(
    () => extractBatchRowCopies(printRows ?? []),
    [printRows],
  )
  const [selectedRowIndices, setSelectedRowIndices] = useState<Set<number>>(
    () => {
      const initialCopies = extractBatchRowCopies(printRows ?? []).rowCopies
      return new Set((printRows ?? []).map((_, i) => i).filter((i) => (initialCopies[i] ?? 1) > 0))
    }
  )
  const [carouselIndex, setCarouselIndex] = useState(0)
  const carouselIndexRef = useRef(carouselIndex)
  carouselIndexRef.current = carouselIndex
  const [carouselBitmaps, setCarouselBitmaps] = useState<Map<number, RenderedRowBitmap>>(new Map())
  const batchReviewBitmapsRef = useRef<Map<number, RenderedRowBitmap>>(new Map())
  const [batchCommitVersion, setBatchCommitVersion] = useState(0)
  const [, setActiveCarouselPreviewVersion] = useState(0)
  const [carouselLoading, setCarouselLoading] = useState(false)
  const [batchPreparing, setBatchPreparing] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [carouselError, setCarouselError] = useState<string | null>(null)
  const [carouselRetryNonce, setCarouselRetryNonce] = useState(0)
  const carouselCanvasRef = useRef<HTMLCanvasElement>(null)
  const prevPrintRowsRef = useRef(printRows)

  useEffect(() => {
    if (prevPrintRowsRef.current === printRows) return
    prevPrintRowsRef.current = printRows
    const nextCopies = extractBatchRowCopies(printRows ?? []).rowCopies
    batchReviewBitmapsRef.current.clear()
    setCarouselBitmaps(new Map())
    setSelectedRowIndices(new Set((printRows ?? []).map((_, i) => i).filter((i) => (nextCopies[i] ?? 1) > 0)))
    setCarouselIndex(0)
    setBatchError(null)
    setCarouselError(null)
    setBatchCommitVersion((v) => v + 1)
  }, [printRows])

  const dismiss = useCallback(() => {
    if (printingRef.current) return
    onCancelReview?.({ ...(cancelVariableValues ?? initialVariableValues ?? {}) })
    onClose()
  }, [cancelVariableValues, initialVariableValues, onCancelReview, onClose])

  const handleCancelPrint = useCallback(() => {
    if (!printingRef.current || cancelling) return
    setCancelling(true)
    printAbortControllerRef.current?.abort()
  }, [cancelling])

  useEffect(() => {
    return () => {
      if (progressRafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(progressRafIdRef.current)
        progressRafIdRef.current = null
      }
      printAbortControllerRef.current?.abort()
    }
  }, [])

  // ESC cancels the review, but cannot interrupt a send that has already started.
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({
    onClose: dismiss,
    canClose: !printing,
  })

  useEffect(() => {
    if (isBatchMode || bitmapLocked || !onRenderRow) return
    const requestId = ++singleRenderRequestRef.current
    const values = { ...variableValues }
    setPreviewLoading(true)
    setPreviewError(null)
    setReviewBitmap(null)
    const timer = setTimeout(() => {
      onRenderRow(values).then((result) => {
        if (singleRenderRequestRef.current !== requestId) return
        const snapshot = new Uint8Array(result.bitmap)
        setReviewBitmap(snapshot)
        setReviewBitmapWidth(result.w)
        setReviewBitmapHeight(result.h)
        reviewedVariablesRef.current = values
        setPreviewLoading(false)
      }).catch((error: unknown) => {
        if (singleRenderRequestRef.current !== requestId) return
        setPreviewError(formatUiError(error, ptBR.printDialog.previewRenderFailed))
        setPreviewLoading(false)
      })
    }, 120)
    return () => clearTimeout(timer)
  }, [variableValues, isBatchMode, bitmapLocked, onRenderRow])

  function drawOnCanvas(
    canvas: HTMLCanvasElement,
    maxW: number,
    maxH: number,
    override?: { bitmap: Uint8Array; w: number; h: number }
  ) {
    const sourceBitmap = override?.bitmap ?? reviewBitmap
    const sourceWidth = override?.w ?? reviewBitmapWidth
    const sourceHeight = override?.h ?? reviewBitmapHeight
    if (!sourceBitmap || sourceWidth <= 0 || sourceHeight <= 0) return
    const prepared = prepareB1PrintBitmap({
      bitmap: sourceBitmap,
      width: sourceWidth,
      height: sourceHeight,
      printDirection: effectivePrintDirection,
      printHalf,
      calibration: prepareOptions,
    })
    const { bitmap: bmp, width: bw, height: bh } = prepared
    const parentWidth = canvas.parentElement?.clientWidth ?? maxW
    const availableWidth = parentWidth > 0 ? Math.min(maxW, parentWidth) : maxW
    const scale = Math.min(availableWidth / bw, maxH / bh, 4)
    const dw = Math.round(bw * scale)
    const dh = Math.round(bh * scale)
    canvas.width = bw
    canvas.height = bh
    canvas.style.width = `${dw}px`
    canvas.style.height = `${dh}px`
    canvas.style.maxWidth = '100%'
    canvas.style.marginInline = 'auto'
    const imageData = bitmapToImageData(bmp, bw, bh)
    const ctx = canvas.getContext('2d')!
    ctx.putImageData(imageData, 0, 0)
  }

  useEffect(() => {
    if (isBatchMode || !canvasRef.current) return
    const redraw = () => {
      if (canvasRef.current) drawOnCanvas(canvasRef.current, 440, 280)
    }
    redraw()
    window.addEventListener('resize', redraw)
    return () => window.removeEventListener('resize', redraw)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewBitmap, reviewBitmapWidth, reviewBitmapHeight, isBatchMode, prepareOptions, printHalf])

  useEffect(() => {
    if (!isBatchMode && expanded && modalCanvasRef.current) {
      drawOnCanvas(modalCanvasRef.current, window.innerWidth * 0.85, window.innerHeight * 0.85)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, reviewBitmap, reviewBitmapWidth, reviewBitmapHeight, isBatchMode, prepareOptions, printHalf])

  // Carousel: fetch bitmap for current index if not cached
  useEffect(() => {
    if (!isBatchMode || !onRenderRow || !printRows) return
    if (batchReviewBitmapsRef.current.has(carouselIndex) || carouselBitmaps.has(carouselIndex)) {
      carouselRenderRequestRef.current += 1
      setCarouselError(null)
      setCarouselLoading(false)
      return
    }
    if (selectedRowIndices.has(carouselIndex)) {
      carouselRenderRequestRef.current += 1
      setCarouselError(null)
      setCarouselLoading(false)
      return
    }
    const requestId = ++carouselRenderRequestRef.current
    setCarouselLoading(true)
    setCarouselError(null)
    onRenderRow(printRows[carouselIndex]).then((result) => {
      if (carouselRenderRequestRef.current !== requestId) return
      // Fix #4 - cap carouselBitmaps at CAROUSEL_MAX entries
      setCarouselBitmaps((prev) => {
        const next = new Map(prev)
        if (next.size >= CAROUSEL_MAX && !next.has(carouselIndex)) {
          const oldestKey = next.keys().next().value
          if (oldestKey !== undefined) next.delete(oldestKey)
        }
        return next.set(carouselIndex, result)
      })
      setCarouselError(null)
      setCarouselLoading(false)
    }).catch((error: unknown) => {
      if (carouselRenderRequestRef.current !== requestId) return
      setCarouselError(formatUiError(error, ptBR.printDialog.rowRenderFailed))
      setCarouselLoading(false)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carouselIndex, isBatchMode, selectedRowIndices, carouselRetryNonce])

  useEffect(() => {
    if (!isBatchMode || !printRows) return
    const selectedIndices = (printRows ?? []).map((_, index) => index).filter((index) => selectedRowIndices.has(index))
    const missingIndices = selectedIndices.filter((index) => !batchReviewBitmapsRef.current.has(index))
    if (missingIndices.length === 0) {
      setBatchPreparing(false)
      setBatchError(null)
      return
    }
    if (!onRenderRow) {
      setBatchPreparing(false)
      setBatchError(ptBR.printDialog.batchPreviewRequired)
      return
    }

    const effectiveConcurrency = batchRenderConcurrency !== undefined
      ? Math.max(1, Math.min(MAX_HTML_BATCH_CONCURRENCY, Math.floor(batchRenderConcurrency)))
      : resolveBatchRenderConcurrency(template.mode)
    let cancelled = false
    setBatchPreparing(true)
    setBatchError(null)
    const prepareSelectedRows = async () => {
      try {
        await prepareBatchRows({
          indices: missingIndices,
          getRowVars: (index) => printRows[index],
          renderRow: onRenderRow,
          concurrency: effectiveConcurrency,
          isCancelled: () => cancelled,
          onRowRendered: (index, entry) => {
            batchReviewBitmapsRef.current.set(index, entry)
            if (index === carouselIndexRef.current) {
              setCarouselError(null)
              setActiveCarouselPreviewVersion((v) => v + 1)
            }
          },
          onError: (error, index) => {
            setBatchError(formatBatchRowError(error, index))
          },
        })
      } finally {
        if (!cancelled) {
          setBatchCommitVersion((v) => v + 1)
          setBatchPreparing(false)
        }
      }
    }
    void prepareSelectedRows()
    return () => { cancelled = true }
  }, [isBatchMode, printRows, selectedRowIndices, onRenderRow, template.mode, batchRenderConcurrency])

  const activeCarouselEntry = isBatchMode
    ? (batchReviewBitmapsRef.current.get(carouselIndex) ?? carouselBitmaps.get(carouselIndex))
    : undefined
  const batchPreviewReady = canExpandBatchPreview(activeCarouselEntry)
  const activeCarouselLoading = isActiveCarouselLoading({
    activeCarouselEntry,
    carouselLoading,
    isSelectedRow: selectedRowIndices.has(carouselIndex),
    batchPreparing,
    batchError,
  })
  const toggle = useCallback(() => {
    setExpanded((v) =>
      getNextExpandedState({
        expanded: v,
        isBatchMode,
        activeCarouselEntry,
        reviewBitmap,
      })
    )
  }, [isBatchMode, activeCarouselEntry, reviewBitmap])

  // Draw carousel bitmap onto canvas
  useEffect(() => {
    if (!isBatchMode || !carouselCanvasRef.current) return
    if (!activeCarouselEntry) {
      clearCarouselCanvas(carouselCanvasRef.current)
      return
    }
    const redraw = () => {
      if (carouselCanvasRef.current) drawOnCanvas(carouselCanvasRef.current, 440, 280, activeCarouselEntry)
    }
    redraw()
    window.addEventListener('resize', redraw)
    return () => window.removeEventListener('resize', redraw)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCarouselEntry, isBatchMode, prepareOptions, printHalf])

  // Expanded modal: carousel bitmap
  useEffect(() => {
    if (!isBatchMode || !expanded) return
    if (!activeCarouselEntry) {
      setExpanded(false)
      return
    }
    if (!modalCanvasRef.current) return
    drawOnCanvas(modalCanvasRef.current, window.innerWidth * 0.85, window.innerHeight * 0.85, activeCarouselEntry)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, activeCarouselEntry, isBatchMode, prepareOptions, printHalf])

  const rowSummaries = useMemo(
    () => (printRows ?? []).map(formatBatchRowSummary),
    [printRows],
  )
  const rowEffectiveCopies = useMemo(
    () => (printRows ?? []).map((_, index) =>
      computeEffectiveRowCopies(rowCopies[index] ?? 1, quantity, selectedRowIndices.has(index))
    ),
    [printRows, rowCopies, quantity, selectedRowIndices],
  )
  const showCopyBadges = useMemo(
    () => rowCopies.some((copies) => copies !== 1) || quantity > 1,
    [rowCopies, quantity],
  )
  const selectedRows = useMemo(
    () => (printRows ?? []).map((row, index) => ({ row, index })).filter(({ index }) => selectedRowIndices.has(index)),
    [printRows, selectedRowIndices],
  )
  const totalBatchLabels = useMemo(
    () => selectedRows.reduce((sum, { index }) => sum + (rowEffectiveCopies[index] ?? 1), 0),
    [selectedRows, rowEffectiveCopies],
  )
  const batchPreflightWarnings = useMemo(() => {
    if (!isBatchMode) return []
    const warnings = new Set<string>()
    for (const { index } of selectedRows) {
      const rendered = batchReviewBitmapsRef.current.get(index)
      if (!rendered) continue
      preflightContext.getWarnings({
        bitmap: rendered.bitmap,
        bitmapWidth: rendered.w,
        bitmapHeight: rendered.h,
      }).forEach((warning) => warnings.add(warning))
    }
    return [...warnings]
  }, [isBatchMode, selectedRows, batchCommitVersion, preflightContext])
  const csvTimesWarnings = useMemo(
    () => (isBatchMode && invalidTimesRows.length > 0 ? [ptBR.printDialog.invalidTimesWarning(invalidTimesRows)] : []),
    [isBatchMode, invalidTimesRows],
  )
  const warningsToShow = isBatchMode
    ? [...csvTimesWarnings, ...batchPreflightWarnings]
    : printPreflightWarnings
  const singlePreviewMatches = bitmapLocked || !onRenderRow || sameVariableValues(reviewedVariablesRef.current, variableValues)
  const batchRowsReady = useMemo(
    () => selectedRows.length > 0 && selectedRows.every(({ index }) => batchReviewBitmapsRef.current.has(index)),
    [selectedRows, batchCommitVersion],
  )
  const canPrint = isBatchMode
    ? canPrintBatchReview({
      printerConnected: printerStatus.connected,
      batchRowsReady,
      batchPreparing,
      batchError,
      printing,
    })
    : printerStatus.connected && reviewBitmap !== null && singlePreviewMatches && !previewLoading && !previewError && !printing

  const handlePrint = async () => {
    if (!canPrint || printingRef.current) return
    printingRef.current = true
    const controller = new AbortController()
    printAbortControllerRef.current = controller
    latestBatchProgressRef.current = null
    setInternalPrintError(null)
    setPrintCancelledNotice(null)
    onPrintError?.(null)
    setPrinting(true)
    setPreparing(false)
    setCancelling(false)
    const frozenVariables = { ...variableValues }
    const rfidConsumablesType =
      printerStatus.connected && printerTelemetry?.rfid?.tagPresent
        ? printerTelemetry.rfid.consumablesType
        : undefined
    const effectiveLabelType = resolveEffectiveLabelType({
      manualOverride: manualLabelType,
      rfidConsumablesType,
      profileLabelType: normalizeB1LabelType(activeMaterial?.label_type ?? labelProfile.labelType),
    })
    const frozenOptions: PrintOptions = {
      density,
      quantity,
      labelType: effectiveLabelType,
      printHalf,
      printDirection: effectivePrintDirection,
      ...prepareOptions,
    }
    const initialPrintProgress: PrintProgress = {
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages: frozenOptions.quantity,
    }
    setPrintProgress(initialPrintProgress)
    setBatchProgress(null)

    let jobActive = true
    let lastAppliedPrintProgress: PrintProgress | null = initialPrintProgress
    let lastAppliedBatchProgress: ReviewedBatchProgress | null = null
    let pendingPrintProgress: PrintProgress | null = null
    let hasPendingPrintProgress = false
    let pendingBatchProgress: ReviewedBatchProgress | null = null
    let hasPendingBatchProgress = false

    const cancelPendingProgressFrame = () => {
      if (progressRafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(progressRafIdRef.current)
      }
      progressRafIdRef.current = null
      hasPendingPrintProgress = false
      pendingPrintProgress = null
      hasPendingBatchProgress = false
      pendingBatchProgress = null
    }

    const flushPendingProgress = () => {
      if (!jobActive) return
      if (hasPendingBatchProgress) {
        const nextBatch = pendingBatchProgress
        hasPendingBatchProgress = false
        pendingBatchProgress = null
        if (!sameRenderedBatchProgress(lastAppliedBatchProgress, nextBatch)) {
          lastAppliedBatchProgress = nextBatch
          setBatchProgress(nextBatch)
        }
      }
      if (hasPendingPrintProgress) {
        const nextPrint = pendingPrintProgress
        hasPendingPrintProgress = false
        pendingPrintProgress = null
        if (!sameRenderedPrintProgress(lastAppliedPrintProgress, nextPrint)) {
          lastAppliedPrintProgress = nextPrint
          setPrintProgress(nextPrint)
        }
      }
    }

    const scheduleProgressUpdate = (
      nextPrint: PrintProgress | undefined,
      nextBatch?: ReviewedBatchProgress,
    ) => {
      if (!jobActive) return
      if (nextBatch !== undefined) {
        pendingBatchProgress = nextBatch
        hasPendingBatchProgress = true
      }
      if (nextPrint !== undefined) {
        pendingPrintProgress = nextPrint
        hasPendingPrintProgress = true
      }

      const batchChanged =
        nextBatch !== undefined &&
        !sameRenderedBatchProgress(lastAppliedBatchProgress, nextBatch)
      const printNeedsImmediateFlush =
        nextPrint !== undefined &&
        (
          nextPrint.phase !== 'sending' ||
          lastAppliedPrintProgress?.phase !== nextPrint.phase ||
          nextPrint.percent === 0 ||
          nextPrint.percent === 100
        )

      if (batchChanged || printNeedsImmediateFlush || typeof requestAnimationFrame !== 'function') {
        if (progressRafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(progressRafIdRef.current)
          progressRafIdRef.current = null
        }
        flushPendingProgress()
        return
      }

      const hasRenderableBatchChange =
        hasPendingBatchProgress && !sameRenderedBatchProgress(lastAppliedBatchProgress, pendingBatchProgress)
      const hasRenderablePrintChange =
        hasPendingPrintProgress && !sameRenderedPrintProgress(lastAppliedPrintProgress, pendingPrintProgress)
      if (!hasRenderableBatchChange && !hasRenderablePrintChange) {
        return
      }

      if (progressRafIdRef.current === null) {
        progressRafIdRef.current = requestAnimationFrame(() => {
          progressRafIdRef.current = null
          flushPendingProgress()
        })
      }
    }

    try {
      if (isBatchMode) {
        if (!onBatchPrint) throw new Error(ptBR.printDialog.batchPrintUnavailable)
        setPreparing(true)
        const reviewedRows: Array<{
          templateId: string
          variables: Record<string, string>
          bitmap: Uint8Array
          width: number
          height: number
          quantity: number
        }> = []
        for (const { row, index } of selectedRows) {
          const rendered = batchReviewBitmapsRef.current.get(index)
          if (!rendered) throw new Error(ptBR.printDialog.batchRowMissingBitmap(index + 1))
          const rowBitmap = new Uint8Array(rendered.bitmap)
          if (rendered.w <= 0 || rendered.h <= 0 || rowBitmap.length !== rendered.w * rendered.h) {
            throw new Error(ptBR.printDialog.batchRowInvalidBitmap(index + 1))
          }
          reviewedRows.push({
            templateId: template.id,
            variables: { ...row },
            bitmap: rowBitmap,
            width: rendered.w,
            height: rendered.h,
            quantity: Math.max(1, rowEffectiveCopies[index] ?? quantity),
          })
        }
        setPreparing(false)
        await onBatchPrint(reviewedRows, frozenOptions, template.id, {
          signal: controller.signal,
          onRowProgress: (progress) => {
            latestBatchProgressRef.current = progress
            scheduleProgressUpdate(progress.progress, progress)
          },
        })
      } else {
        if (!reviewBitmap || !singlePreviewMatches) {
          throw new Error(ptBR.printDialog.previewNotReady)
        }
        const reviewedContent = {
          templateId: template.id,
          bitmap: new Uint8Array(reviewBitmap),
          width: reviewBitmapWidth,
          height: reviewBitmapHeight,
        }
        await onPrint(frozenVariables, frozenOptions, reviewedContent, {
          signal: controller.signal,
          onProgress: (progress) => {
            scheduleProgressUpdate(progress)
          },
        })
      }
      onClose()
    } catch (e) {
      if (isPrintCancelledError(e)) {
        const lastBatch = latestBatchProgressRef.current as ReviewedBatchProgress | null
        const details = (e as { details?: { completedLabels?: unknown; completedRows?: unknown; totalLabels?: unknown } })?.details
        const completedFromError =
          typeof details?.completedLabels === 'number'
            ? details.completedLabels
            : typeof details?.completedRows === 'number'
              ? details.completedRows
              : lastBatch?.completedLabels ?? lastBatch?.completedRows ?? 0
        const totalFromError =
          typeof details?.totalLabels === 'number'
            ? details.totalLabels
            : lastBatch?.totalLabels ?? totalBatchLabels
        const notice = isBatchMode
          ? ptBR.printDialog.batchPrintCancelled(completedFromError, totalFromError)
          : ptBR.printDialog.printCancelled
        setPrintCancelledNotice(notice)
      } else {
        const msg = formatUiError(e, ptBR.printDialog.printFailed)
        setInternalPrintError(msg)
        onPrintError?.(msg)
      }
    } finally {
      jobActive = false
      cancelPendingProgressFrame()
      if (printAbortControllerRef.current === controller) {
        printAbortControllerRef.current = null
      }
      printingRef.current = false
      setPrinting(false)
      setPreparing(false)
      setCancelling(false)
      setPrintProgress(null)
      setBatchProgress(null)
    }
  }

  const toggleRow = useCallback((i: number) => {
    setSelectedRowIndices((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i); else next.add(i)
      return next
    })
  }, [])

  const selectCarouselRow = useCallback((i: number) => {
    setCarouselIndex(i)
  }, [])

  const selectAll = useCallback(
    () => setSelectedRowIndices(new Set((printRows ?? []).map((_, i) => i).filter((i) => (rowCopies[i] ?? 1) > 0))),
    [printRows, rowCopies],
  )
  const selectNone = useCallback(() => setSelectedRowIndices(new Set()), [])
  const updateVariable = (name: string, value: string) => {
    setVariableValues((prev) => ({ ...prev, [name]: value }))
    if (onRenderRow && !bitmapLocked) {
      setReviewBitmap(null)
      setPreviewLoading(true)
      setPreviewError(null)
    }
  }

  const orientationLabel = formatDisplayOrientation(template.display_orientation)
  const retryPreview = () => {
    setPreviewError(null)
    setPreviewLoading(true)
    setReviewBitmap(null)
    setVariableValues((previous) => ({ ...previous }))
  }
  const retryCarouselPreview = () => {
    setCarouselError(null)
    setCarouselRetryNonce((previous) => previous + 1)
  }

  const formId = useId()
  const densityInputId = `${formId}-density`
  const labelTypeSelectId = `${formId}-label-type`
  const quantityInputId = `${formId}-quantity`

  const activePercent = printProgress?.percent ?? 0
  const activePhaseLabel = cancelling
    ? ptBR.printDialog.cancellingStatus
    : preparing
      ? 'Preparando revisão…'
      : printProgress?.phase === 'printing'
        ? ((printProgress.totalPages ?? (isBatchMode ? batchProgress?.rowQuantity ?? 1 : quantity)) > 1
            ? ptBR.printDialog.printingCopy(printProgress.page, printProgress.totalPages)
            : ptBR.printDialog.printingLabel)
        : ptBR.printDialog.sendingData
  const activeBatchRowLabel = isBatchMode && batchProgress
    ? ptBR.printDialog.batchRowProgress(batchProgress.rowNumber, batchProgress.totalRows)
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-2 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="min-w-0 w-full max-w-[480px] max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-x-hidden overflow-y-auto bg-[#2a2a2a] border border-white/10 rounded-lg shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/10">
          <h2 id={titleId} className="min-w-0 flex-1 break-words text-sm font-semibold">Revisão da impressão — {template.name}</h2>
          <button
            type="button"
            onClick={dismiss}
            disabled={printing}
            aria-label="Fechar revisão"
            className="text-gray-400 hover:text-white disabled:opacity-40 text-lg leading-none rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            ×
          </button>
        </div>

        {(externalPrintError ?? internalPrintError) && (
          <div
            role="alert"
            className="mx-4 mt-3 min-w-0 break-words px-3 py-2 rounded bg-red-900/60 border border-red-500/50 text-red-300 text-sm"
          >
            {formatErrorMessage(externalPrintError ?? internalPrintError, ptBR.printDialog.printFailed)}
          </div>
        )}

        <div className="min-w-0 p-4 sm:p-5 flex flex-col gap-5">
          {/* Printer status & inline connection bar */}
          <PrinterPanel
            variant="inline"
            status={printerStatus}
            telemetry={printerTelemetry}
            connecting={connecting}
            disabled={printing}
            onConnectBLE={onConnectBLE ?? noopAsync}
            onConnectSerial={onConnectSerial ?? noopAsync}
            onDisconnect={onDisconnect}
            connectionError={printerConnectionError}
            onDismissError={onDismissPrinterConnectionError}
          />

          <div aria-label="Resumo da etiqueta revisada" className="grid min-w-0 grid-cols-2 gap-1 rounded border border-white/10 bg-[#1e1e1e] px-3 py-2 text-xs text-gray-300">
            <span className="min-w-0 break-words">Perfil: <strong className="text-white">{labelProfile.name}</strong></span>
            <span className="min-w-0 break-words">Orientação: <strong className="text-white">{orientationLabel}</strong></span>
            <span className="min-w-0 break-words">Direção: <strong className="text-white">{effectivePrintDirection === 'top' ? 'Superior' : 'Lateral'}</strong></span>
            <span className="min-w-0 break-words">Origem: <strong className="text-white">{requestSource}</strong></span>
          </div>

          {previewLoading && !isBatchMode && (
            <div role="status" className="rounded border border-blue-500/30 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
              Atualizando a prévia para os valores exibidos…
            </div>
          )}
          {previewError && !isBatchMode && (
            <div role="alert" className="rounded border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              Não foi possível preparar a prévia: {previewError}
              <button type="button" onClick={retryPreview} className="ml-2 underline">Tentar novamente</button>
            </div>
          )}
          {batchPreparing && (
            <div role="status" className="rounded border border-blue-500/30 bg-blue-950/20 px-3 py-2 text-xs text-blue-200">
              Preparando a prévia de todas as linhas selecionadas. Nenhuma etiqueta será enviada até a confirmação.
            </div>
          )}
          {batchError && (
            <div role="alert" className="rounded border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              Não foi possível revisar todas as linhas: {batchError}
              <button type="button" onClick={() => setSelectedRowIndices((previous) => new Set(previous))} className="ml-2 underline">Tentar novamente</button>
            </div>
          )}
          {carouselError && isBatchMode && (
            <div role="alert" className="rounded border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              Não foi possível carregar a prévia da linha {carouselIndex + 1}: {carouselError}
              <button type="button" onClick={retryCarouselPreview} className="ml-2 underline">Tentar novamente</button>
            </div>
          )}

          {warningsToShow.length > 0 && (
            <div role="status" aria-label="Avisos antes de imprimir" className="flex flex-col gap-1 rounded border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
              <span className="font-semibold">Avisos antes de imprimir</span>
              <ul className="list-disc pl-4">
                {warningsToShow.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          )}

          {isBatchMode ? (
            <>
              {/* Carousel section */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-gray-400">
                  <button
                    type="button"
                    aria-label="Etiqueta anterior"
                    onClick={() => setCarouselIndex((i) => Math.max(0, i - 1))}
                    disabled={printing || carouselIndex === 0}
                    className="px-2 py-0.5 bg-[#1a1a1a] border border-white/10 rounded disabled:opacity-30 hover:bg-[#242424] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    ←
                  </button>
                  <span>Linha {carouselIndex + 1} de {printRows.length}</span>
                  <button
                    type="button"
                    aria-label="Próxima etiqueta"
                    onClick={() => setCarouselIndex((i) => Math.min(printRows.length - 1, i + 1))}
                    disabled={printing || carouselIndex === printRows.length - 1}
                    className="px-2 py-0.5 bg-[#1a1a1a] border border-white/10 rounded disabled:opacity-30 hover:bg-[#242424] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    →
                  </button>
                </div>
              <div className="flex w-full min-w-0 flex-col items-center gap-1">
                  <button
                    type="button"
                    disabled={!batchPreviewReady}
                    className={`relative block w-full max-w-full border border-white/10 p-0 bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      batchPreviewReady ? 'cursor-zoom-in' : 'cursor-default'
                    }`}
                    style={{
                      lineHeight: 0,
                      overflow: 'hidden',
                      minWidth: 80,
                      minHeight: 40,
                    }}
                    onClick={toggle}
                    aria-label={`Expandir prévia da linha ${carouselIndex + 1}`}
                    title={batchPreviewReady ? 'Clique para expandir' : undefined}
                  >
                    <canvas
                      ref={carouselCanvasRef}
                      style={{
                        imageRendering: 'pixelated',
                        display: batchPreviewReady ? 'block' : 'none',
                      }}
                    />
                    {activeCarouselLoading ? (
                      <div
                        role="status"
                        className="flex min-h-[40px] w-full items-center justify-center bg-black/50 py-4 text-xs leading-normal text-gray-300"
                      >
                        Gerando prévia…
                      </div>
                    ) : !batchPreviewReady ? (
                      <div className="flex min-h-[40px] w-full items-center justify-center py-4 text-xs leading-normal text-gray-500">
                        Prévia indisponível
                      </div>
                    ) : null}
                  </button>
                  <p className="text-xs text-gray-500">Linha {carouselIndex + 1}: confira o bitmap antes de imprimir.</p>
                </div>
              </div>

              {/* Row selection section */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-gray-400 uppercase tracking-wider">
                    Linhas ({selectedRows.length} de {printRows.length} selecionadas)
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={selectAll}
                      disabled={printing}
                      className="px-2 py-0.5 bg-[#1a1a1a] border border-white/10 rounded hover:bg-[#242424] text-gray-300"
                    >
                      Todas
                    </button>
                    <button
                      type="button"
                      onClick={selectNone}
                      disabled={printing}
                      className="px-2 py-0.5 bg-[#1a1a1a] border border-white/10 rounded hover:bg-[#242424] text-gray-300"
                    >
                      Nenhuma
                    </button>
                  </div>
                </div>
                <BatchRowSelectionList
                  rowSummaries={rowSummaries}
                  rowEffectiveCopies={rowEffectiveCopies}
                  showCopyBadges={showCopyBadges}
                  skipCopyBadgeLabel={ptBR.printDialog.skipCopyBadge}
                  selectedRowIndices={selectedRowIndices}
                  carouselIndex={carouselIndex}
                  printing={printing}
                  onSelectRow={selectCarouselRow}
                  onToggleRow={toggleRow}
                />
              </div>
            </>
          ) : (
            <>
              {/* Bitmap preview - single mode */}
              <div className="flex w-full min-w-0 flex-col gap-1 items-center">
                {reviewBitmap ? (
                  <button
                    type="button"
                    className="block w-full max-w-full border border-white/10 cursor-zoom-in p-0 bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    style={{
                      lineHeight: 0,
                      overflow: 'hidden',
                    }}
                    onClick={toggle}
                    aria-label="Expandir prévia da etiqueta"
                    title="Clique para expandir"
                  >
                    <canvas ref={canvasRef} style={{ imageRendering: 'pixelated', display: 'block' }} />
                  </button>
                ) : (
                  <div className="text-xs text-gray-500 py-4">{previewLoading ? 'Gerando prévia…' : 'Prévia indisponível'}</div>
                )}
                <p className="max-w-full break-words text-center text-xs text-gray-500">Esta é a imagem congelada para o envio confirmado.</p>
              </div>

              {/* Variables - only shown in single mode */}
              {template.variables.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Variáveis</span>
                  {template.variables.map((v, index) => {
                    const varInputId = `${formId}-var-${index}`
                    return (
                      <div key={v.name} className="flex items-center gap-3">
                        <label htmlFor={varInputId} className="text-xs text-gray-300 w-24 shrink-0">{v.name}</label>
                        <input
                          id={varInputId}
                          type="text"
                          name={v.name}
                          autoComplete="off"
                          value={variableValues[v.name] ?? ''}
                          onChange={(e) => updateVariable(v.name, e.target.value)}
                          disabled={bitmapLocked || printing}
                          className="flex-1 bg-[#1a1a1a] border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {expanded && (!isBatchMode || batchPreviewReady) && (
            <ExpandedBitmapDialog canvasRef={modalCanvasRef} onClose={toggle} />
          )}

          {/* Print options */}
          <div className="flex flex-col gap-3">
            {activeMaterial && (
              <div className="flex flex-col gap-1 p-2 bg-[#1a1a1a] border border-white/10 rounded text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Material configurado:</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${
                    activeMaterial.test_status === 'tested_ok'
                      ? 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40'
                      : activeMaterial.test_status === 'tested_failed'
                      ? 'text-red-300 border-red-500/40 bg-red-950/40'
                      : 'text-gray-400 border-gray-600/40 bg-gray-800/40'
                  }`}>
                    {activeMaterial.test_status === 'tested_ok' ? '✓ Aprovado em teste' : activeMaterial.test_status === 'tested_failed' ? '✕ Falhou em teste' : 'Não testado'}
                  </span>
                </div>
                <div className="text-white font-medium">{activeMaterial.name}</div>
                <div className="text-[11px] text-gray-400">
                  Deslocamento X: {activeMaterial.offset_x_dots > 0 ? `+${activeMaterial.offset_x_dots}` : activeMaterial.offset_x_dots} pt | Y: {activeMaterial.offset_y_dots > 0 ? `+${activeMaterial.offset_y_dots}` : activeMaterial.offset_y_dots} pt
                </div>
              </div>
            )}
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Opções</span>
            <div className="flex items-center gap-3">
              <label htmlFor={densityInputId} className="text-xs text-gray-300 w-28 shrink-0">Densidade ({density})</label>
              <input
                id={densityInputId}
                type="range"
                name="density"
                min={1}
                max={5}
                value={density}
                onChange={(e) => setDensity(Number(e.target.value))}
                disabled={printing}
                className="flex-1"
              />
            </div>
            {(() => {
              const rfidConsumablesType =
                printerStatus.connected && printerTelemetry?.rfid?.tagPresent
                  ? printerTelemetry.rfid.consumablesType
                  : undefined
              const selectedLabelType = resolveEffectiveLabelType({
                manualOverride: manualLabelType,
                rfidConsumablesType,
                profileLabelType: normalizeB1LabelType(activeMaterial?.label_type ?? labelProfile.labelType),
              })
              const isFromRfid =
                manualLabelType === null &&
                typeof rfidConsumablesType === 'number' &&
                rfidConsumablesType > 0
              const hasOption = (B1_SUPPORTED_LABEL_TYPES as readonly number[]).includes(selectedLabelType)
              return (
                <div className="flex items-center gap-3">
                  <label htmlFor={labelTypeSelectId} className="text-xs text-gray-300 w-28 shrink-0 flex items-center gap-1">
                    <span>{ptBR.mediaType.shortLabel}</span>
                    {isFromRfid && (
                      <span className="rounded bg-blue-900/60 border border-blue-500/40 px-1 py-0.2 text-[9px] font-semibold text-blue-200">
                        {ptBR.printDialog.labelTypeRfidBadge}
                      </span>
                    )}
                  </label>
                  <select
                    id={labelTypeSelectId}
                    name="labelType"
                    value={selectedLabelType}
                    onChange={(e) => setManualLabelType(Number(e.target.value))}
                    disabled={printing}
                    data-testid="print-dialog-label-type"
                    className="flex-1 bg-[#1a1a1a] border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                  >
                    {B1_SUPPORTED_LABEL_TYPES.map((typeValue: B1LabelType) => (
                      <option key={typeValue} value={typeValue}>
                        {ptBR.mediaType.options[typeValue]}
                      </option>
                    ))}
                    {!hasOption && (
                      <option value={selectedLabelType}>
                        {getConsumablesTypeLabel(selectedLabelType)}
                      </option>
                    )}
                  </select>
                </div>
              )
            })()}
            {(labelProfile.type === 'double' || labelProfile.type === 'cable') && (
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-300 w-28 shrink-0">Imprimir</span>
                <ToggleButtonGroup
                  ariaLabel="Metade da impressão"
                  value={printHalf}
                  disabled={printing}
                  onChange={(opt) => setPrintHalf(opt)}
                  className="flex gap-1"
                  buttonClassName="text-xs px-2.5 py-1 rounded border"
                  activeClassName="bg-blue-600 text-white border-blue-500"
                  inactiveClassName="bg-[#1a1a1a] text-ink-secondary border-white/20 hover:bg-[#242424] hover:text-white"
                  options={[
                    { value: 'both', label: 'Ambas' },
                    { value: 'top', label: 'Superior' },
                    { value: 'bottom', label: 'Inferior' },
                  ]}
                />
              </div>
            )}
            <div className="flex items-center gap-3">
              <label htmlFor={quantityInputId} className="text-xs text-gray-300 w-28 shrink-0">
                {isBatchMode ? ptBR.printDialog.copiesPerRow : 'Quantidade'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={quantityInputId}
                  type="number"
                  name="quantity"
                  autoComplete="off"
                  min={1}
                  max={99}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.min(99, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                  disabled={printing}
                  className="w-20 bg-[#1a1a1a] border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
                />
                {isBatchMode && hasTimesColumn && (
                  <span className="text-xs text-gray-400">{ptBR.printDialog.timesFromCsvHint}</span>
                )}
              </div>
            </div>
            {isBatchMode && (
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-300 w-28 shrink-0">Lote</span>
                <span className="text-xs text-blue-300">
                  {ptBR.printDialog.batchSummary(selectedRows.length, printRows.length, totalBatchLabels)}
                </span>
              </div>
            )}
          </div>

        </div>

        <div className="sticky bottom-0 z-10 bg-[#2a2a2a] border-t border-white/10">
          {printing && (
            <div
              role="status"
              aria-live="polite"
              className="mx-4 sm:mx-5 mt-3 flex flex-col gap-1.5 rounded border border-white/10 bg-[#1e1e1e] px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate text-gray-200 font-medium">
                  {activeBatchRowLabel ? `${activeBatchRowLabel} · ${activePhaseLabel}` : activePhaseLabel}
                </span>
                <span className="shrink-0 tabular-nums text-gray-300 font-medium">
                  {activePercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progresso da impressão"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={activePercent}
                className="h-2 w-full overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    cancelling ? 'bg-amber-500' : printProgress?.phase === 'printing' ? 'bg-emerald-500' : 'bg-blue-500'
                  }`}
                  style={{ width: `${activePercent}%` }}
                />
              </div>
            </div>
          )}

          {printCancelledNotice && !printing && !(externalPrintError ?? internalPrintError) && (
            <div
              role="status"
              aria-live="polite"
              className="mx-4 sm:mx-5 mt-3 min-w-0 break-words px-3 py-2 rounded bg-slate-800/90 border border-white/15 text-gray-200 text-xs"
            >
              {printCancelledNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3">
            <button
              type="button"
              onClick={printing ? handleCancelPrint : dismiss}
              disabled={printing && cancelling}
              className={`text-xs px-3 py-1.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                printing
                  ? 'bg-red-900/60 hover:bg-red-800/70 border border-red-500/40 text-red-100'
                  : 'bg-[#333] hover:bg-[#444]'
              }`}
            >
              {printing && cancelling ? ptBR.printDialog.cancelling : 'Cancelar'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={!canPrint}
              className="text-xs px-4 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors font-medium"
            >
              {printing
                ? cancelling
                  ? ptBR.printDialog.cancelling
                  : preparing
                    ? 'Preparando revisão…'
                    : `${activePercent}%`
                : isBatchMode
                  ? ptBR.printDialog.printBatchButton(totalBatchLabels)
                  : 'Imprimir'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
