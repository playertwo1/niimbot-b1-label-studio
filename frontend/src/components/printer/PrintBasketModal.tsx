import { useState, useRef, useEffect, useMemo, type ReactNode } from 'react'
import type { BasketItem } from '../../types/print-basket'
import {
  getBasketSummary,
  reorderBasketItems,
  removeBasketItem,
  updateBasketItemQuantity,
  updateBasketItemDensity,
  executeBasketPrint,
} from '../../lib/print-basket'
import { bitmapToImageData, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from '../../lib/label-renderer'
import { getEffectivePrintDirection, getProfileById, type LabelDisplayOrientation } from '../../types/label'
import type { PrinterStatus } from '../../lib/printer-client'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { PrinterPanel } from './PrinterPanel'

interface PrintBasketModalProps {
  items: BasketItem[]
  printerStatus: PrinterStatus
  connecting?: boolean
  onConnectBLE?: () => Promise<void>
  onConnectSerial?: () => Promise<void>
  printerConnectionError?: string | null
  onDismissPrinterConnectionError?: () => void
  onUpdateItems: (items: BasketItem[]) => void
  onPrintItem: (item: BasketItem) => Promise<void>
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

function ConfirmOverlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-60 p-4"
    >
      <span id={titleId} className="sr-only">Confirmar impressão da cesta</span>
      {children}
    </div>
  )
}

export function PrintBasketModal({
  items,
  printerStatus,
  connecting = false,
  onConnectBLE,
  onConnectSerial,
  printerConnectionError = null,
  onDismissPrinterConnectionError,
  onUpdateItems,
  onPrintItem,
  onClose,
}: PrintBasketModalProps) {
  const [isExecuting, setIsExecuting] = useState(false)
  const [executionError, setExecutionError] = useState<string | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)

  const summary = useMemo(() => getBasketSummary(items), [items])
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose, canClose: !isExecuting })

  const isPrinterReady = printerStatus.connected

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

  const handleClearAll = () => {
    if (isExecuting) return
    if (confirm('Deseja limpar todos os modelos da cesta de impressão?')) {
      onUpdateItems([])
    }
  }

  const handleConfirmPrint = async () => {
    setShowConfirm(false)
    if (isExecuting || items.length === 0) return
    setIsExecuting(true)
    setExecutionError(null)

    try {
      const result = await executeBasketPrint({
        items,
        sendLabelFn: onPrintItem,
        onProgress: (updated) => onUpdateItems(updated),
      })

      if (result.stopped && result.failedItem) {
        setExecutionError(
          `Envio interrompido na etiqueta "${result.failedItem.templateName}": ${result.failedItem.errorMessage}. As etiquetas seguintes não foram enviadas.`
        )
      }
    } catch (err) {
      setExecutionError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsExecuting(false)
    }
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="basket-modal-title"
      className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-[#222] border border-white/10 rounded-lg max-w-3xl w-full flex flex-col max-h-[90vh] shadow-2xl overflow-hidden text-gray-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#1c1c1c]">
          <div className="flex items-center gap-2">
            <span className="text-xl">🧺</span>
            <div>
              <h2 id="basket-modal-title" className="text-sm font-semibold text-white">
                Cesta com Vários Modelos (E13)
              </h2>
              <p className="text-[11px] text-gray-400">
                Agrupe e imprima diferentes etiquetas no mesmo rolo com aprovação explícita.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExecuting}
            className="text-gray-400 hover:text-white text-lg font-bold p-1 rounded transition-colors disabled:opacity-30"
            title="Fechar"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Inline printer connection bar when disconnected or reporting a connection error */}
        {(!isPrinterReady || Boolean(printerConnectionError)) && (
          <div className="px-5 pt-4 shrink-0">
            <PrinterPanel
              variant="inline"
              status={printerStatus}
              connecting={connecting}
              disabled={isExecuting}
              onConnectBLE={onConnectBLE ?? (async () => {})}
              onConnectSerial={onConnectSerial ?? (async () => {})}
              connectionError={printerConnectionError}
              onDismissError={onDismissPrinterConnectionError}
            />
          </div>
        )}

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
            <div className="text-center py-12 text-gray-400 space-y-2">
              <span className="text-4xl block">🧺</span>
              <p className="text-sm font-medium text-gray-300">A cesta de impressão está vazia.</p>
              <p className="text-xs text-gray-500 max-w-sm mx-auto">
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
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {item.templateName}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-300 font-mono">
                            {item.labelProfile}
                          </span>
                          {/* Status Badge */}
                          {item.status === 'completed' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-900/50 text-green-300 font-medium">
                              ✓ Impresso
                            </span>
                          )}
                          {item.status === 'sending' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-300 font-medium animate-pulse">
                              ⏳ Enviando…
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-900/60 text-red-200 font-medium">
                              ✕ Falhou
                            </span>
                          )}
                          {item.status === 'pending' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 text-gray-400 font-medium">
                              Pendente
                            </span>
                          )}
                        </div>

                        {/* Variables summary */}
                        {varEntries.length > 0 ? (
                          <p className="text-[11px] text-gray-400 truncate max-w-md">
                            {varEntries.map(([k, v]) => `${k}: "${v}"`).join(' · ')}
                          </p>
                        ) : (
                          <p className="text-[11px] text-gray-500 italic">Sem variáveis</p>
                        )}

                        {item.errorMessage && (
                          <p className="text-[10px] text-red-300 font-mono">
                            {item.errorMessage}
                          </p>
                        )}

                        {item.preflightWarnings.length > 0 && (
                          <p className="text-[10px] text-amber-300">
                            ⚠️ {item.preflightWarnings.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Controls: Density, Quantity, Move, Remove */}
                    <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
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
                        <button
                          type="button"
                          disabled={isExecuting || item.status === 'completed' || item.quantity <= 1}
                          onClick={() => handleQuantityChange(item.id, item.quantity - 1)}
                          className="w-6 h-6 rounded bg-[#242424] border border-white/20 text-xs text-gray-300 hover:text-white flex items-center justify-center disabled:opacity-30"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          disabled={isExecuting || item.status === 'completed'}
                          min={1}
                          max={1000}
                          value={item.quantity}
                          onChange={(e) => handleQuantityChange(item.id, Number(e.target.value))}
                          className="w-12 text-center bg-[#242424] border border-white/20 rounded py-0.5 text-xs text-white font-mono"
                        />
                        <button
                          type="button"
                          disabled={isExecuting || item.status === 'completed' || item.quantity >= 1000}
                          onClick={() => handleQuantityChange(item.id, item.quantity + 1)}
                          className="w-6 h-6 rounded bg-[#242424] border border-white/20 text-xs text-gray-300 hover:text-white flex items-center justify-center disabled:opacity-30"
                        >
                          +
                        </button>
                        <span className="text-[10px] text-gray-400">un</span>
                      </div>

                      {/* Reorder Buttons */}
                      <div className="flex flex-col gap-0.5">
                        <button
                          type="button"
                          disabled={isExecuting || index === 0}
                          onClick={() => handleMoveUp(index)}
                          className="px-1.5 py-0.2 text-[10px] rounded bg-[#242424] border border-white/10 text-gray-300 hover:text-white disabled:opacity-20"
                          title="Mover para cima"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          disabled={isExecuting || index === items.length - 1}
                          onClick={() => handleMoveDown(index)}
                          className="px-1.5 py-0.2 text-[10px] rounded bg-[#242424] border border-white/10 text-gray-300 hover:text-white disabled:opacity-20"
                          title="Mover para baixo"
                        >
                          ▼
                        </button>
                      </div>

                      {/* Remove Button */}
                      <button
                        type="button"
                        disabled={isExecuting}
                        onClick={() => handleRemove(item.id)}
                        className="p-1 rounded text-gray-400 hover:text-red-400 transition-colors disabled:opacity-30"
                        title="Remover da cesta"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Summary & Actions */}
        <div className="border-t border-white/10 bg-[#1c1c1c] p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-gray-400">
            <span>
              Modelos: <strong className="text-white">{summary.itemCount}</strong>
            </span>
            <span>·</span>
            <span>
              Total de etiquetas: <strong className="text-white">{summary.totalLabels}</strong>
            </span>
            {summary.profileId && (
              <>
                <span>·</span>
                <span className="font-mono text-gray-300">
                  Perfil: {summary.profileId} ({summary.displayOrientation})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleClearAll}
                className="px-3 py-1.5 rounded border border-white/10 text-xs text-gray-400 hover:text-red-300 hover:bg-white/5 transition-colors disabled:opacity-30"
              >
                Limpar Cesta
              </button>
            )}
            <button
              type="button"
              disabled={isExecuting}
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-white/15 text-xs text-gray-300 hover:text-white transition-colors disabled:opacity-30"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={isExecuting || items.length === 0 || !isPrinterReady}
              onClick={() => setShowConfirm(true)}
              className="px-4 py-1.5 rounded bg-green-700 hover:bg-green-600 text-xs font-semibold text-white shadow-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {isExecuting ? (
                <>
                  <span className="animate-spin text-sm">⏳</span>
                  <span>Imprimindo cesta…</span>
                </>
              ) : (
                <>
                  <span>🖨️</span>
                  <span>Imprimir Cesta ({summary.totalLabels} etiquetas)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Confirmation Modal */}
        {showConfirm && (
          <ConfirmOverlay onClose={() => setShowConfirm(false)}>
            <div className="bg-[#262626] border border-white/20 rounded-lg max-w-md w-full p-5 space-y-4 shadow-2xl text-gray-200">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>⚠️</span> Confirmar Impressão da Cesta
              </h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                Você está prestes a enviar{' '}
                <strong className="text-white">{summary.totalLabels} etiqueta(s)</strong> divididas em{' '}
                <strong className="text-white">{summary.itemCount} modelo(s)</strong> sequencialmente
                para a impressora NIIMBOT B1.
              </p>
              <p className="text-[11px] text-gray-400">
                Certifique-se de que o rolo carregado corresponde ao perfil{' '}
                <strong className="text-white">{summary.profileId}</strong>. Falhas de comunicação
                interrompem o lote sem reenvio automático.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  className="px-3 py-1.5 rounded border border-white/15 text-xs text-gray-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPrint}
                  className="px-4 py-1.5 rounded bg-green-700 hover:bg-green-600 text-xs font-semibold text-white shadow"
                >
                  Confirmar e Imprimir
                </button>
              </div>
            </div>
          </ConfirmOverlay>
        )}
      </div>
    </div>
  )
}
