import { useEffect, useRef, useState, useCallback, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { LabelProfile, LabelDisplayOrientation, LabelCornerStyle } from '../../types/label'
import { getEffectivePrintDirection } from '../../types/label'
import { bitmapToImageData, prepareB1PrintBitmap, resolveB1CalibrationOffsets, type B1PrepareOptions } from '../../lib/label-renderer'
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

function ZoomDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose })
  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Prévia ampliada do bitmap"
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 cursor-zoom-out focus:outline-none"
      onClick={onClose}
    >
      {children}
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
      </div>

      {expanded && (
        <ZoomDialog onClose={toggle}>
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
