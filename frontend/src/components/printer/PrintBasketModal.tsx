import { useState, useRef, useEffect, useMemo } from 'react'
import type { BasketItem } from '../../types/print-basket'
import {
  getBasketSummary,
  reorderBasketItems,
  removeBasketItem,
  clearCompletedBasketItems,
  resetBasketItemsForReprint,
  updateBasketItemQuantity,
  updateBasketItemDensity,
  executeBasketPrint,
  type BasketItemPrintProgress,
} from '../../lib/print-basket'
import type { ReviewedPrintExecutionControl } from '../../lib/print-confirmation'
import { bitmapToImageData, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from '../../lib/label-renderer'
import { getEffectivePrintDirection, getProfileById, type LabelDisplayOrientation } from '../../types/label'
import type { PrinterStatus, PrinterTelemetry } from '../../lib/printer-client'
import { usePrinterTelemetry } from '../../hooks/usePrinterTelemetry'
import { ptBR } from '../../i18n/pt-BR'
import { formatLabelProfileName, formatProfileSummary } from '../../i18n/formatters'
import { formatErrorMessage, formatUiError } from '../../i18n/error-messages'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { IconButton } from '../ui/IconButton'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { PrinterPanel } from './PrinterPanel'

interface PrintBasketModalProps {
  items: BasketItem[]
  printerStatus: PrinterStatus
  printerTelemetry?: PrinterTelemetry
  connecting?: boolean
  onConnectBLE?: () => Promise<void>
  onConnectSerial?: () => Promise<void>
  onDisconnect?: () => Promise<void>
  printerConnectionError?: string | null
  onDismissPrinterConnectionError?: () => void
  onUpdateItems: (items: BasketItem[]) => void
  onPrintItem: (item: BasketItem, control?: ReviewedPrintExecutionControl) => Promise<void>
  onClose: () => void
}

function BasketItemPreview({
  bitmap,
  width,
  height,
  labelProfile,
  displayOrientation,
  offsetTransverseDots,
  offsetFeedDots,
}: {
  bitmap: Uint8Array
  width: number
  height: number
  labelProfile: string
  displayOrientation: LabelDisplayOrientation
  offsetTransverseDots?: number
  offsetFeedDots?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || width <= 0 || height <= 0 || bitmap.length !== width * height) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const printDirection = getEffectivePrintDirection(getProfileById(labelProfile), displayOrientation)
    const prepared = prepareB1PrintBitmap({
      bitmap,
      width,
      height,
      printDirection,
      printHalf: 'both',
      calibration: resolveB1CalibrationOffsets({ offsetTransverseDots, offsetFeedDots }),
    })
    canvas.width = prepared.width
    canvas.height = prepared.height
    const imgData = bitmapToImageData(prepared.bitmap, prepared.width, prepared.height)
    ctx.putImageData(imgData, 0, 0)
  }, [bitmap, width, height, labelProfile, displayOrientation, offsetTransverseDots, offsetFeedDots])

  return (
    <div className="bg-white rounded p-1 shadow-sm flex items-center justify-center shrink-0 border border-white/20">
      <canvas
        ref={canvasRef}
        className="max-h-16 max-w-28 object-contain"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  )
}

export function PrintBasketModal({
  items,
  printerStatus,
  printerTelemetry: printerTelemetryProp,
  connecting = false,
  onConnectBLE,
  onConnectSerial,
  onDisconnect,
  printerConnectionError = null,
  onDismissPrinterConnectionError,
  onUpdateItems,
  onPrintItem,
  onClose,
}: PrintBasketModalProps) {
  const livePrinterTelemetry = usePrinterTelemetry()
  const printerTelemetry = printerTelemetryProp ?? livePrinterTelemetry
  const [isExecuting, setIsExecuting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [activeItemProgress, setActiveItemProgress] = useState<BasketItemPrintProgress | null>(null)
  const [cancelledNotice, setCancelledNotice] = useState<string | null>(null)
  const [executionError, setExecutionError] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<'print' | 'clear' | null>(null)
  const executingRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)

  const summary = useMemo(() => getBasketSummary(items), [items])
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose, canClose: !isExecuting })

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  const isPrinterReady = printerStatus.connected
  const isBatchCompleted = items.length > 0 && summary.remainingItemCount === 0
  const isResuming = summary.completedItemCount > 0 && summary.remainingItemCount > 0

  const handleMoveUp = (index: number) => {
    if (isExecuting) return
    onUpdateItems(reorderBasketItems(items, index, index - 1))
  }

  const handleMoveDown = (index: number) => {
    if (isExecuting) return
    onUpdateItems(reorderBasketItems(items, index, index + 1))
  }

  const handleRemove = (id: string) => {
    if (isExecuting) return
    onUpdateItems(removeBasketItem(items, id))
  }

  const handleQuantityChange = (id: string, qty: number) => {
    if (isExecuting) return
    onUpdateItems(updateBasketItemQuantity(items, id, qty))
  }

  const handleDensityChange = (id: string, density: number) => {
    if (isExecuting) return
    onUpdateItems(updateBasketItemDensity(items, id, density))
  }

  const handleClearCompleted = () => {
    if (isExecuting || summary.completedItemCount === 0) return
    const remaining = clearCompletedBasketItems(items)
    if (!remaining.some((item) => item.status === 'failed')) {
      setExecutionError(null)
    }
    setCancelledNotice(null)
    onUpdateItems(remaining)
  }

  const handleReprintAll = () => {
    if (isExecuting || summary.completedItemCount === 0) return
    setExecutionError(null)
    setCancelledNotice(null)
    onUpdateItems(resetBasketItemsForReprint(items))
  }

  const handleReprintItem = (id: string) => {
    if (isExecuting) return
    setExecutionError(null)
    setCancelledNotice(null)
    onUpdateItems(resetBasketItemsForReprint(items, [id]))
  }

  const handleClearAll = () => {
    if (isExecuting) return
    setConfirmAction('clear')
  }

  const handleConfirmClearAll = () => {
    setConfirmAction(null)
    if (isExecuting) return
    setExecutionError(null)
    setCancelledNotice(null)
    onUpdateItems([])
  }

  const handleCancelPrint = () => {
    if (!executingRef.current || cancelling) return
    setCancelling(true)
    abortControllerRef.current?.abort()
  }

  const handleConfirmPrint = async () => {
    setConfirmAction(null)
    if (executingRef.current || isExecuting || summary.remainingItemCount === 0) return
    executingRef.current = true
    const controller = new AbortController()
    abortControllerRef.current = controller
    const totalRunItems = summary.remainingItemCount
    setIsExecuting(true)
    setCancelling(false)
    setExecutionError(null)
    setCancelledNotice(null)
    setActiveItemProgress(null)

    try {
      const result = await executeBasketPrint({
        items,
        sendLabelFn: onPrintItem,
        signal: controller.signal,
        onProgress: (updated) => onUpdateItems(updated),
        onItemProgress: (progress) => setActiveItemProgress(progress),
      })

      if (result.cancelled) {
        setCancelledNotice(ptBR.printBasket.printCancelledNotice(result.sentItemCount, totalRunItems))
      } else if (result.stopped && result.failedItem) {
        const reason = formatErrorMessage(result.failedItem.errorMessage, ptBR.printDialog.printFailed)
        setExecutionError(ptBR.printBasket.interruptedError(result.failedItem.templateName, reason))
      }
    } catch (err) {
      setExecutionError(formatUiError(err, ptBR.printDialog.printFailed))
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
      }
      executingRef.current = false
      setIsExecuting(false)
      setCancelling(false)
      setActiveItemProgress(null)
    }
  }

  const activePercent = activeItemProgress?.progress.percent ?? 0
  const activePhaseLabel = cancelling
    ? ptBR.printDialog.cancellingStatus
    : activeItemProgress?.progress.phase === 'printing'
      ? ((activeItemProgress.progress.totalPages ?? activeItemProgress.item.quantity) > 1
          ? ptBR.printDialog.printingCopy(
              activeItemProgress.progress.page,
              activeItemProgress.progress.totalPages,
            )
          : ptBR.printDialog.printingLabel)
      : ptBR.printDialog.sendingData
  const activeItemLabel = activeItemProgress
    ? ptBR.printBasket.itemProgress(
        activeItemProgress.itemNumber,
        activeItemProgress.totalItems,
        activeItemProgress.item.templateName,
      )
    : null

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExecuting) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="basket-modal-title"
        className="bg-[#222] border border-white/10 rounded-lg max-w-3xl w-full flex flex-col max-h-[90vh] shadow-2xl overflow-hidden text-gray-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#1c1c1c]">
          <div className="flex items-center gap-2">
            <span className="text-xl">🧺</span>
            <div>
              <h2 id="basket-modal-title" className="text-sm font-semibold text-white">
                {ptBR.printBasket.title}
              </h2>
              <p className="text-[11px] text-ink-muted">
                {ptBR.printBasket.subtitle}
              </p>
            </div>
          </div>
          <IconButton
            onClick={onClose}
            disabled={isExecuting}
            className="text-ink-muted hover:text-white text-lg font-bold p-1 rounded disabled:opacity-30"
            title={ptBR.common.close}
            aria-label={ptBR.common.close}
          >
            ✕
          </IconButton>
        </div>

        {/* Inline printer status & connection controls */}
        <div className="px-5 pt-4 shrink-0">
          <PrinterPanel
            variant="inline"
            status={printerStatus}
            telemetry={printerTelemetry}
            connecting={connecting}
            disabled={isExecuting}
            onConnectBLE={onConnectBLE ?? (async () => {})}
            onConnectSerial={onConnectSerial ?? (async () => {})}
            onDisconnect={onDisconnect}
            connectionError={printerConnectionError}
            onDismissError={onDismissPrinterConnectionError}
          />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {executionError && (
            <div
              role="alert"
              className="p-3 bg-red-950/50 border border-red-500/50 rounded text-xs text-red-200 space-y-1"
            >
              <div className="font-semibold flex items-center gap-1.5">
                <span>⚠️</span>
                <span>Interrupção de envio</span>
              </div>
              <p>{executionError}</p>
            </div>
          )}

          {items.length === 0 ? (
            <div className="text-center py-12 text-ink-secondary space-y-2">
              <span className="text-4xl block">🧺</span>
              <p className="text-sm font-medium text-ink-primary">A cesta de impressão está vazia.</p>
              <p className="text-xs text-ink-muted max-w-sm mx-auto">
                Abra qualquer modelo no editor e clique no botão <strong>"+ Cesta"</strong> para
                adicionar um snapshot à fila de produção em lote.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item, index) => {
                const varEntries = Object.entries(item.variableValues)
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-lg border transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                      item.status === 'completed'
                        ? 'bg-green-950/20 border-green-500/30'
                        : item.status === 'failed'
                        ? 'bg-red-950/25 border-red-500/40'
                        : item.status === 'sending'
                        ? 'bg-blue-950/30 border-blue-500/40'
                        : 'bg-[#1a1a1a] border-white/10'
                    }`}
                  >
                    {/* Preview + Info */}
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <BasketItemPreview
                        bitmap={item.bitmap}
                        width={item.bitmapWidth}
                        height={item.bitmapHeight}
                        labelProfile={item.labelProfile}
                        displayOrientation={item.displayOrientation}
                        offsetTransverseDots={item.offsetTransverseDots}
                        offsetFeedDots={item.offsetFeedDots}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-white truncate max-w-[200px]">
                            {item.templateName}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-300 font-mono whitespace-nowrap shrink-0">
                            {formatLabelProfileName(item.labelProfile)}
                          </span>
                          {/* Status Badge */}
                          {item.status === 'completed' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-900/50 text-green-300 font-medium whitespace-nowrap shrink-0">
                              ✓ Impresso
                            </span>
                          )}
                          {item.status === 'sending' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-300 font-medium animate-pulse whitespace-nowrap shrink-0">
                              ⏳ Enviando…
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-900/60 text-red-200 font-medium whitespace-nowrap shrink-0">
                              ✕ Falhou
                            </span>
                          )}
                          {item.status === 'pending' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 text-gray-400 font-medium whitespace-nowrap shrink-0">
                              Pendente
                            </span>
                          )}
                        </div>

                        {/* Variables summary */}
                        {varEntries.length > 0 ? (
                          <p className="text-[11px] text-ink-secondary truncate max-w-md">
                            {varEntries.map(([k, v]) => `${k}: "${v}"`).join(' · ')}
                          </p>
                        ) : (
                          <p className="text-[11px] text-ink-muted italic">Sem variáveis</p>
                        )}

                        {item.errorMessage && (
                          <p className="text-[10px] text-red-300 font-mono">
                            {formatErrorMessage(item.errorMessage, ptBR.printDialog.printFailed)}
                          </p>
                        )}

                        {item.preflightWarnings.length > 0 && (
                          <p className="text-[10px] text-amber-300">
                            ⚠️ {item.preflightWarnings.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Controls: Density, Quantity, Move, Reprint, Remove */}
                    <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                      {/* Density */}
                      <label className="flex items-center gap-1 text-[11px] text-gray-400">
                        <span>Dens.:</span>
                        <select
                          disabled={isExecuting || item.status === 'completed'}
                          value={item.density}
                          onChange={(e) => handleDensityChange(item.id, Number(e.target.value))}
                          className="bg-[#242424] border border-white/20 rounded px-1.5 py-1 text-xs text-white"
                        >
                          {[1, 2, 3, 4, 5].map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* Quantity */}
                      <div className="flex items-center gap-1">
                        <IconButton
                          aria-label={`Diminuir quantidade de ${item.templateName}`}
                          disabled={isExecuting || item.status === 'completed' || item.quantity <= 1}
                          onClick={() => handleQuantityChange(item.id, item.quantity - 1)}
                          className="w-6 h-6 rounded bg-[#242424] border border-white/20 text-xs text-ink-secondary hover:text-white disabled:opacity-30"
                        >
                          -
                        </IconButton>
                        <input
                          type="number"
                          aria-label={`Quantidade de ${item.templateName}`}
                          disabled={isExecuting || item.status === 'completed'}
                          min={1}
                          max={1000}
                          value={item.quantity}
                          onChange={(e) => handleQuantityChange(item.id, Number(e.target.value))}
                          className="w-12 text-center bg-[#242424] border border-white/20 rounded py-0.5 text-xs text-white font-mono"
                        />
                        <IconButton
                          aria-label={`Aumentar quantidade de ${item.templateName}`}
                          disabled={isExecuting || item.status === 'completed' || item.quantity >= 1000}
                          onClick={() => handleQuantityChange(item.id, item.quantity + 1)}
                          className="w-6 h-6 rounded bg-[#242424] border border-white/20 text-xs text-ink-secondary hover:text-white disabled:opacity-30"
                        >
                          +
                        </IconButton>
                        <span className="text-[10px] text-ink-muted">un</span>
                      </div>

                      {/* Reorder Buttons */}
                      <div className="flex flex-col gap-0.5">
                        <IconButton
                          aria-label={`Mover ${item.templateName} para cima`}
                          title="Mover para cima"
                          disabled={isExecuting || index === 0}
                          onClick={() => handleMoveUp(index)}
                          className="px-1.5 py-0.2 text-[10px] rounded bg-[#242424] border border-white/10 text-ink-secondary hover:text-white disabled:opacity-20"
                        >
                          ▲
                        </IconButton>
                        <IconButton
                          aria-label={`Mover ${item.templateName} para baixo`}
                          title="Mover para baixo"
                          disabled={isExecuting || index === items.length - 1}
                          onClick={() => handleMoveDown(index)}
                          className="px-1.5 py-0.2 text-[10px] rounded bg-[#242424] border border-white/10 text-ink-secondary hover:text-white disabled:opacity-20"
                        >
                          ▼
                        </IconButton>
                      </div>

                      {/* Per-row Reprint Button for completed items */}
                      {item.status === 'completed' && (
                        <button
                          type="button"
                          aria-label={ptBR.printBasket.reprintItemAriaLabel(item.templateName)}
                          title={ptBR.printBasket.reprintItemTitle}
                          disabled={isExecuting}
                          onClick={() => handleReprintItem(item.id)}
                          className="px-2 py-1 rounded border border-green-500/40 bg-green-950/40 text-[11px] font-medium text-green-200 hover:bg-green-900/50 hover:text-white transition-colors disabled:opacity-30 whitespace-nowrap"
                        >
                          ↺ {ptBR.printBasket.reprintItem}
                        </button>
                      )}

                      {/* Remove Button */}
                      <IconButton
                        aria-label={`Remover ${item.templateName} da cesta`}
                        title="Remover da cesta"
                        disabled={isExecuting}
                        onClick={() => handleRemove(item.id)}
                        className="p-1 rounded text-ink-muted hover:text-red-400 disabled:opacity-30"
                      >
                        🗑️
                      </IconButton>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Summary & Actions */}
        <div className="border-t border-white/10 bg-[#1c1c1c] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
            {isBatchCompleted ? (
              <span className="text-green-300 font-medium">
                ✓ {ptBR.printBasket.batchCompletedLabel}:{' '}
                <strong className="text-white">
                  {ptBR.printBasket.formatModelCount(summary.completedItemCount)}
                </strong>{' '}
                ({ptBR.printBasket.formatLabelCount(summary.completedLabels)})
              </span>
            ) : isResuming ? (
              <>
                <span>
                  {ptBR.printBasket.remainingLabel}:{' '}
                  <strong className="text-white">
                    {ptBR.printBasket.formatModelCount(summary.remainingItemCount)}
                  </strong>{' '}
                  (<strong className="text-white">{ptBR.printBasket.formatLabelCount(summary.remainingLabels)}</strong>)
                </span>
                <span>·</span>
                <span className="text-green-300">
                  {ptBR.printBasket.completedLabel}: <strong>{summary.completedItemCount}</strong>
                </span>
                {summary.failedItemCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-red-300">
                      {ptBR.printBasket.failedLabel}: <strong>{summary.failedItemCount}</strong>
                    </span>
                  </>
                )}
              </>
            ) : (
              <>
                <span>
                  {ptBR.printBasket.modelsLabel}:{' '}
                  <strong className="text-white">{summary.remainingItemCount}</strong>
                </span>
                <span>·</span>
                <span>
                  {ptBR.printBasket.totalLabelsLabel}:{' '}
                  <strong className="text-white">{summary.remainingLabels}</strong>
                </span>
                {summary.failedItemCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-red-300">
                      {ptBR.printBasket.failedLabel}: <strong>{summary.failedItemCount}</strong>
                    </span>
                  </>
                )}
              </>
            )}
            {summary.profileId && (
              <>
                <span>·</span>
                <span className="font-mono text-gray-300">
                  {ptBR.printBasket.profileLabel}: {formatProfileSummary(summary.profileId, summary.displayOrientation)}
                </span>
              </>
            )}
          </div>

          {isExecuting && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col gap-1.5 rounded border border-white/10 bg-[#161616] px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate text-gray-200 font-medium">
                  {activeItemLabel ? `${activeItemLabel} · ${activePhaseLabel}` : activePhaseLabel}
                </span>
                <span className="shrink-0 tabular-nums text-gray-300 font-medium">
                  {activePercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={ptBR.printBasket.progressBarAriaLabel}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={activePercent}
                className="h-2 w-full overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    cancelling
                      ? 'bg-amber-500'
                      : activeItemProgress?.progress.phase === 'printing'
                        ? 'bg-emerald-500'
                        : 'bg-blue-500'
                  }`}
                  style={{ width: `${activePercent}%` }}
                />
              </div>
            </div>
          )}

          {cancelledNotice && !isExecuting && !executionError && (
            <div
              role="status"
              aria-live="polite"
              className="min-w-0 break-words px-3 py-2 rounded bg-slate-800/90 border border-white/15 text-gray-200 text-xs"
            >
              {cancelledNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {summary.completedItemCount > 0 && (
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleClearCompleted}
                className="px-3 py-1.5 rounded border border-green-500/30 bg-green-950/25 text-xs text-green-200 hover:bg-green-900/40 hover:text-white transition-colors disabled:opacity-30"
              >
                {ptBR.printBasket.clearCompleted}
              </button>
            )}
            {isBatchCompleted && (
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleReprintAll}
                className="px-3 py-1.5 rounded border border-blue-500/40 bg-blue-950/35 text-xs font-medium text-blue-200 hover:bg-blue-900/50 hover:text-white transition-colors disabled:opacity-30"
              >
                ↺ {ptBR.printBasket.reprintAll}
              </button>
            )}
            {items.length > 0 && (
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleClearAll}
                className="px-3 py-1.5 rounded border border-white/10 text-xs text-gray-400 hover:text-red-300 hover:bg-white/5 transition-colors disabled:opacity-30"
              >
                {ptBR.printBasket.clearAll}
              </button>
            )}
            {isExecuting ? (
              <button
                type="button"
                onClick={handleCancelPrint}
                disabled={cancelling}
                className="px-3 py-1.5 rounded bg-red-900/60 hover:bg-red-800/70 border border-red-500/40 text-xs text-red-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {cancelling ? ptBR.printDialog.cancelling : ptBR.common.cancel}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded border border-white/15 text-xs text-gray-300 hover:text-white transition-colors"
              >
                {ptBR.printBasket.close}
              </button>
            )}
            <button
              type="button"
              disabled={isExecuting || summary.remainingItemCount === 0 || !isPrinterReady}
              onClick={() => setConfirmAction('print')}
              className="px-4 py-1.5 rounded bg-green-700 hover:bg-green-600 text-xs font-semibold text-white shadow-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {isExecuting ? (
                <>
                  <span className="animate-spin text-sm">⏳</span>
                  <span>{cancelling ? ptBR.printDialog.cancelling : ptBR.printBasket.printing}</span>
                </>
              ) : isBatchCompleted ? (
                <>
                  <span>✓</span>
                  <span>{ptBR.printBasket.allPrintedButton}</span>
                </>
              ) : isResuming ? (
                <>
                  <span>🖨️</span>
                  <span>{ptBR.printBasket.resumeButton(summary.remainingLabels)}</span>
                </>
              ) : (
                <>
                  <span>🖨️</span>
                  <span>{ptBR.printBasket.printButton(summary.remainingLabels)}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Print Confirmation Dialog */}
        {confirmAction === 'print' && summary.remainingItemCount > 0 && (
          <ConfirmDialog
            title={isResuming ? ptBR.printBasket.confirmResumeTitle : ptBR.printBasket.confirmPrintTitle}
            confirmLabel={isResuming ? ptBR.printBasket.confirmResumeAction : ptBR.printBasket.confirmPrintAction}
            cancelLabel={ptBR.common.cancel}
            confirmVariant="success"
            canClose={!isExecuting}
            onCancel={() => setConfirmAction(null)}
            onConfirm={handleConfirmPrint}
          >
            <p>
              Você está prestes a enviar{' '}
              <strong className="text-white">
                {ptBR.printBasket.formatLabelCount(summary.remainingLabels)}
              </strong>{' '}
              divididas em{' '}
              <strong className="text-white">
                {ptBR.printBasket.formatModelCount(summary.remainingItemCount)}
              </strong>{' '}
              sequencialmente para a impressora NIIMBOT B1.
            </p>
            {isResuming && (
              <p className="text-[11px] text-green-300">
                {ptBR.printBasket.confirmSkippedCompletedNotice(
                  summary.completedItemCount,
                  summary.completedLabels,
                )}
              </p>
            )}
            <p className="text-[11px] text-ink-muted">
              Certifique-se de que o rolo carregado corresponde ao perfil{' '}
              <strong className="text-white">
                {summary.profileId ? formatLabelProfileName(summary.profileId) : ''}
              </strong>. Falhas de comunicação
              interrompem o lote sem reenvio automático.
            </p>
          </ConfirmDialog>
        )}

        {/* Clear Basket Confirmation Dialog */}
        {confirmAction === 'clear' && (
          <ConfirmDialog
            title={ptBR.printBasket.confirmClearTitle}
            confirmLabel={ptBR.printBasket.clearAll}
            cancelLabel={ptBR.common.cancel}
            confirmVariant="danger"
            canClose={!isExecuting}
            onCancel={() => setConfirmAction(null)}
            onConfirm={handleConfirmClearAll}
          >
            <p>{ptBR.printBasket.confirmClearMessage}</p>
          </ConfirmDialog>
        )}
      </div>
    </div>
  )
}
