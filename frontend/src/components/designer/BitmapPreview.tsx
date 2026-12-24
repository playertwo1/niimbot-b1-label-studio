import { useEffect, useRef, useState, useCallback, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon from '@mdi/react'
import { mdiDownload } from '@mdi/js'
import type { LabelProfile, LabelDisplayOrientation, LabelCornerStyle } from '../../types/label'
import { getEffectivePrintDirection } from '../../types/label'
import { bitmapToImageData, prepareB1PrintBitmap, resolveB1CalibrationOffsets, type B1PrepareOptions } from '../../lib/label-renderer'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { PanelSectionHeading } from '../ui/PanelSectionHeading'

interface BitmapPreviewProps {
  bitmap: Uint8Array | null
  width: number
  height: number
  labelProfile: LabelProfile
  displayOrientation?: LabelDisplayOrientation
  printCount?: number
  activePrintRow?: number
  cornerStyle?: LabelCornerStyle
  prepareOptions?: B1PrepareOptions
  onExportPng?: () => void | Promise<void>
}

const MAX_W = 240
const MAX_H = 300

function drawBitmap(
  canvas: HTMLCanvasElement,
  bitmap: Uint8Array,
  width: number,
  height: number,
  displayW: number,
  displayH: number,
) {
  canvas.width = width
  canvas.height = height
  canvas.style.width = `${displayW}px`
  canvas.style.height = `${displayH}px`
  const ctx = canvas.getContext('2d')!
  ctx.putImageData(bitmapToImageData(bitmap, width, height), 0, 0)
}

function ZoomDialog({
  onClose,
  onExportPng,
  canExportPng,
  children,
}: {
  onClose: () => void
  onExportPng?: () => void | Promise<void>
  canExportPng?: boolean
  children: ReactNode
}) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  return createPortal(
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 cursor-zoom-out"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex flex-col items-center gap-3 max-w-[92vw] max-h-[92vh] cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <h3 id={titleId} className="text-xs font-semibold text-gray-200">
            Prévia ampliada do bitmap
          </h3>
          <div className="flex items-center gap-2">
            {onExportPng && (
              <button
                type="button"
                onClick={onExportPng}
                disabled={!canExportPng}
                aria-label={ptBR.bitmapPreview.exportPngLabel}
                title={ptBR.bitmapPreview.exportPngTitle}
                className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-[#2a2a2a] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#3a3a3a] hover:text-white disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Icon path={mdiDownload} size={0.6} aria-hidden="true" />
                {ptBR.bitmapPreview.exportPng}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar prévia ampliada"
              className="rounded border border-white/20 bg-[#2a2a2a] px-2.5 py-1 text-xs text-gray-200 hover:bg-[#3a3a3a] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              Fechar ×
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}

export function BitmapPreview({
  bitmap,
  width,
  height,
  labelProfile,
  displayOrientation = 'landscape',
  printCount = 1,
  activePrintRow = 0,
  prepareOptions,
  onExportPng,
}: BitmapPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const modalCanvasRef = useRef<HTMLCanvasElement>(null)
  const [expanded, setExpanded] = useState(false)

  const offsetTransverseDots = prepareOptions?.offsetTransverseDots
  const offsetFeedDots = prepareOptions?.offsetFeedDots
  const printDirection = getEffectivePrintDirection(labelProfile, displayOrientation)
  const printBitmap = useMemo(
    () => bitmap
      ? prepareB1PrintBitmap({
          bitmap,
          width,
          height,
          printDirection,
          printHalf: 'both',
          calibration: resolveB1CalibrationOffsets({
            offsetTransverseDots,
            offsetFeedDots,
          }),
        })
      : null,
    [bitmap, width, height, printDirection, offsetTransverseDots, offsetFeedDots]
  )
  const previewWidth = printBitmap?.width ?? width
  const previewHeight = printBitmap?.height ?? height
  const scale = Math.min(MAX_W / previewWidth, MAX_H / previewHeight, 1)
  const displayW = Math.round(previewWidth * scale)
  const displayH = Math.round(previewHeight * scale)

  // Modal scale: fit within 90% of viewport
  const modalScale = Math.min((window.innerWidth * 0.85) / previewWidth, (window.innerHeight * 0.85) / previewHeight, 4)
  const modalW = Math.round(previewWidth * modalScale)
  const modalH = Math.round(previewHeight * modalScale)

  useEffect(() => {
    if (canvasRef.current && printBitmap) {
      drawBitmap(canvasRef.current, printBitmap.bitmap, printBitmap.width, printBitmap.height, displayW, displayH)
    }
  }, [printBitmap, displayW, displayH])

  useEffect(() => {
    if (expanded && modalCanvasRef.current && printBitmap) {
      drawBitmap(modalCanvasRef.current, printBitmap.bitmap, printBitmap.width, printBitmap.height, modalW, modalH)
    }
  }, [expanded, printBitmap, modalW, modalH])

  const toggle = useCallback(() => setExpanded((v) => !v), [])

  return (
    <>
      <div className="flex flex-col gap-2 p-4 bg-[#2a2a2a] border-t border-white/10">
        <div className="flex items-start justify-between gap-2">
          <PanelSectionHeading className="text-ink-primary">Prévia do Bitmap</PanelSectionHeading>
          <span className="text-[11px] text-ink-secondary text-right leading-tight">Saída exata enviada à impressora</span>
        </div>

        {!bitmap ? (
          <div
            className="flex items-center justify-center bg-[#1a1a1a] border border-white/10 text-ink-secondary text-xs mx-auto px-3 text-center"
            style={{ width: displayW, height: displayH, borderRadius: 4 }}
          >
            Renderize uma etiqueta para ver a prévia
          </div>
        ) : (
          <button
            type="button"
            className="block border border-white/10 cursor-zoom-in mx-auto p-0 bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            style={{ width: displayW, height: displayH, lineHeight: 0 }}
            onClick={toggle}
            aria-label="Expandir prévia do bitmap"
            title="Clique para expandir"
          >
            <canvas
              ref={canvasRef}
              width={displayW}
              height={displayH}
              style={{ imageRendering: 'pixelated', display: 'block' }}
            />
          </button>
        )}

        <p className="text-xs text-ink-secondary">
          {previewWidth}×{previewHeight}px · B1 · 203 DPI · {labelProfile.name}
          {printCount > 1 ? ` · ${printCount} etiquetas (linha ${activePrintRow + 1})` : ' · 1 etiqueta'}
        </p>

        {onExportPng && (
          <button
            type="button"
            onClick={onExportPng}
            disabled={!printBitmap}
            aria-label={ptBR.bitmapPreview.exportPngLabel}
            title={ptBR.bitmapPreview.exportPngTitle}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-white/15 bg-[#1f1f1f] px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-[#333333] hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Icon path={mdiDownload} size={0.65} aria-hidden="true" />
            {ptBR.bitmapPreview.exportPng}
          </button>
        )}
      </div>

      {expanded && (
        <ZoomDialog onClose={toggle} onExportPng={onExportPng} canExportPng={Boolean(printBitmap)}>
          <div
            className="border border-white/20 shadow-2xl"
            style={{ width: modalW, height: modalH, lineHeight: 0 }}
          >
            <canvas
              ref={modalCanvasRef}
              width={modalW}
              height={modalH}
              style={{ imageRendering: 'pixelated', display: 'block' }}
            />
          </div>
        </ZoomDialog>
      )}
    </>
  )
}
