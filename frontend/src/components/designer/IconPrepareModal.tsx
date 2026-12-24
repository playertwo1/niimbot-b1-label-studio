import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  detectSourceHasAlpha,
  processSampledIconForB1,
  sampleIconForB1,
  type IconB1ProcessingOptions,
  type NormalizedIconCrop,
  type ProcessedIconB1Raster,
} from '../../lib/icon-b1'
import type { NodeConfig } from './LabelCanvas'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

type ImageNode = Extract<NodeConfig, { type: 'image' }>

interface IconPrepareModalProps {
  node: ImageNode
  onApply: (preparation: ImageNode['b1Preparation']) => void
  onClose: () => void
}

const DEFAULT_PREPARATION: IconB1ProcessingOptions = {
  crop: { x: 0, y: 0, width: 1, height: 1 },
  objectWidth: 1,
  objectHeight: 1,
  threshold: 128,
  thickening: 0,
}

async function loadOriginalPixels(src: string): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; hasAlpha: boolean }> {
  const image = new window.Image()
  image.crossOrigin = 'anonymous'
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('Não foi possível abrir a imagem original.'))
    image.src = src
  })
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('A imagem original não tem dimensões válidas.')
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('O navegador não conseguiu preparar o canvas da imagem.')
  context.drawImage(image, 0, 0)
  try {
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data
    return {
      rgba,
      width: canvas.width,
      height: canvas.height,
      hasAlpha: detectSourceHasAlpha(rgba, canvas.width, canvas.height),
    }
  } catch {
    throw new Error('O PNG original não pôde ser lido pelo navegador. Importe uma cópia local da imagem.')
  }
}

function PreviewCanvas({ raster, label }: { raster: ProcessedIconB1Raster; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(2)
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    canvas.width = raster.width
    canvas.height = raster.height
    context.putImageData(new ImageData(new Uint8ClampedArray(raster.rgba), raster.width, raster.height), 0, 0)
  }, [raster])

  const safeInset = Math.min(16, Math.floor((Math.min(raster.width, raster.height) - 1) / 2))
  return (
    <div className="flex min-h-0 flex-col gap-2 rounded border border-white/10 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-700">
        <span>
          {raster.width} × {raster.height} px · zoom {zoom}×
        </span>
        <div className="flex gap-1" role="group" aria-label="Zoom da prévia em pixels">
          {[1, 2, 4].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={zoom === value}
              onClick={() => setZoom(value)}
              className={`rounded border px-2 py-1 ${zoom === value ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-100'}`}
            >
              {value}×
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-[300px] max-w-full overflow-auto rounded bg-[#f5f5f5]">
        <div className="relative" style={{ width: raster.width * zoom, height: raster.height * zoom }}>
          <canvas
            ref={canvasRef}
            aria-label={label}
            className="absolute inset-0"
            style={{
              width: raster.width * zoom,
              height: raster.height * zoom,
              imageRendering: 'pixelated',
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-blue-600" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border border-dashed border-red-500"
            style={{ inset: safeInset * zoom }}
          />
        </div>
      </div>
      <span className="text-[10px] text-gray-600">
        Guia azul: limite do objeto. Guia vermelha: margem segura de 16 px (2 mm) conforme o contrato B1; ambas são overlays e não entram no
        raster.
      </span>
      {safeInset < 16 && (
        <span role="status" className="text-[10px] text-amber-700">
          A imagem é pequena demais para mostrar a margem segura completa de 16 px por lado.
        </span>
      )}
    </div>
  )
}

function OriginalCropPreview({ src, width, height, crop }: { src: string; width: number; height: number; crop: NormalizedIconCrop }) {
  return (
    <div className="flex min-h-0 flex-col items-center justify-center gap-2 rounded border border-white/10 bg-[#111] p-3">
      <div
        className="relative max-h-[220px] max-w-full overflow-hidden"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100%, ${Math.min(520, (220 * width) / height)}px)`,
          maxHeight: 220,
        }}
      >
        <img
          src={src}
          alt="Imagem original com área de recorte"
          className="h-full w-full object-fill"
          style={{ imageRendering: 'pixelated' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute border-2 border-blue-400 bg-blue-400/10 shadow-[0_0_0_999px_rgba(0,0,0,.52)]"
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.width * 100}%`,
            height: `${crop.height * 100}%`,
          }}
        />
      </div>
      <span className="text-[11px] text-gray-400">Original · ajuste a moldura do recorte abaixo</span>
    </div>
  )
}

export function IconPrepareModal({ node, onApply, onClose }: IconPrepareModalProps) {
  const { dialogRef } = useDialogAccessibility<HTMLElement>({ onClose })
  const [source, setSource] = useState<{
    rgba: Uint8ClampedArray
    width: number
    height: number
    hasAlpha: boolean
  } | null>(null)
  const [loadError, setLoadError] = useState('')
  const [preparation, setPreparation] = useState<IconB1ProcessingOptions>(() => ({
    crop: { ...(node.b1Preparation?.crop ?? DEFAULT_PREPARATION.crop) },
    objectWidth: Math.max(1, Math.round(node.width)),
    objectHeight: Math.max(1, Math.round(node.height)),
    threshold: node.b1Preparation?.threshold ?? DEFAULT_PREPARATION.threshold,
    thickening: node.b1Preparation?.thickening ?? DEFAULT_PREPARATION.thickening,
  }))

  useEffect(() => {
    let active = true
    setSource(null)
    setLoadError('')
    void loadOriginalPixels(node.src)
      .then((pixels) => {
        if (active) setSource(pixels)
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Não foi possível abrir a imagem original.')
      })
    return () => {
      active = false
    }
  }, [node.src])

  const sampled = useMemo(() => {
    if (!source) return null
    try {
      return {
        result: sampleIconForB1(source.rgba, source.width, source.height, {
          crop: preparation.crop,
          objectWidth: preparation.objectWidth,
          objectHeight: preparation.objectHeight,
          sourceHasAlpha: source.hasAlpha,
        }),
        error: '',
      }
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : 'Não foi possível preparar o PNG.',
      }
    }
  }, [source, preparation.crop, preparation.objectWidth, preparation.objectHeight])

  const raster = useMemo(() => {
    if (!sampled) return null
    if (!sampled.result) return { result: null, error: sampled.error }
    try {
      return {
        result: processSampledIconForB1(sampled.result, {
          threshold: preparation.threshold,
          thickening: preparation.thickening,
        }),
        error: '',
      }
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : 'Não foi possível preparar o PNG.',
      }
    }
  }, [sampled, preparation.threshold, preparation.thickening])

  const updateCrop = (key: 'x' | 'y' | 'width' | 'height', percent: number) => {
    const value = Math.max(0, Math.min(100, percent)) / 100
    setPreparation((current) => {
      const crop = { ...current.crop }
      const minSize = 0.02
      if (key === 'x') {
        crop.x = Math.min(value, 1 - crop.width)
        crop.width = Math.max(minSize, Math.min(crop.width, 1 - crop.x))
      } else if (key === 'y') {
        crop.y = Math.min(value, 1 - crop.height)
        crop.height = Math.max(minSize, Math.min(crop.height, 1 - crop.y))
      } else if (key === 'width') {
        crop.width = Math.max(minSize, Math.min(value, 1 - crop.x))
      } else {
        crop.height = Math.max(minSize, Math.min(value, 1 - crop.y))
      }
      return { ...current, crop }
    })
  }

  const reset = () =>
    setPreparation({
      ...DEFAULT_PREPARATION,
      objectWidth: Math.max(1, Math.round(node.width)),
      objectHeight: Math.max(1, Math.round(node.height)),
      crop: { ...DEFAULT_PREPARATION.crop },
    })

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="icon-prepare-title"
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#1a1a1a] shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#262626] px-4 py-3">
          <div>
            <h2 id="icon-prepare-title" className="text-sm font-semibold text-white">
              Preparar imagem para B1
            </h2>
            <p className="mt-1 text-[11px] text-gray-400">O original será preservado. O preview usa processamento 1-bit sem dithering.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancelar e fechar"
            className="flex h-8 w-8 items-center justify-center rounded text-xl text-gray-400 hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {loadError && (
            <p role="alert" className="rounded border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
              {loadError}
            </p>
          )}
          {!source && !loadError && (
            <p role="status" className="py-8 text-center text-sm text-gray-400">
              Carregando imagem original…
            </p>
          )}

          {source && raster?.result && (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-gray-200">Original e recorte</h3>
                  <OriginalCropPreview src={node.src} width={source.width} height={source.height} crop={preparation.crop} />
                </div>
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-gray-200">Resultado B1 no tamanho do objeto</h3>
                  <PreviewCanvas raster={raster.result} label="Resultado B1 em preto e branco no tamanho final do objeto" />
                </div>
              </div>

              <section className="grid gap-4 rounded border border-white/10 bg-[#222] p-3 md:grid-cols-2" aria-label="Ajustes do recorte">
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Esquerda ({Math.round(preparation.crop.x * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={Math.round((1 - preparation.crop.width) * 100)}
                    value={Math.round(preparation.crop.x * 100)}
                    onChange={(event) => updateCrop('x', Number(event.target.value))}
                    aria-label="Início horizontal do recorte"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Topo ({Math.round(preparation.crop.y * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={Math.round((1 - preparation.crop.height) * 100)}
                    value={Math.round(preparation.crop.y * 100)}
                    onChange={(event) => updateCrop('y', Number(event.target.value))}
                    aria-label="Início vertical do recorte"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Largura do recorte ({Math.round(preparation.crop.width * 100)}%)
                  <input
                    type="range"
                    min={2}
                    max={Math.round((1 - preparation.crop.x) * 100)}
                    value={Math.round(preparation.crop.width * 100)}
                    onChange={(event) => updateCrop('width', Number(event.target.value))}
                    aria-label="Largura do recorte"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Altura do recorte ({Math.round(preparation.crop.height * 100)}%)
                  <input
                    type="range"
                    min={2}
                    max={Math.round((1 - preparation.crop.y) * 100)}
                    value={Math.round(preparation.crop.height * 100)}
                    onChange={(event) => updateCrop('height', Number(event.target.value))}
                    aria-label="Altura do recorte"
                  />
                </label>
              </section>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <p className="flex flex-col gap-1 text-xs text-gray-300">
                  <span>Tamanho final do objeto</span>
                  <span className="rounded border border-white/10 bg-[#111] px-2 py-1.5 text-gray-200">
                    {Math.round(node.width)} × {Math.round(node.height)} px
                  </span>
                </p>
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Limiar ({preparation.threshold})
                  <input
                    type="range"
                    min={0}
                    max={255}
                    step={1}
                    value={preparation.threshold}
                    onChange={(event) =>
                      setPreparation((current) => ({
                        ...current,
                        threshold: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-300">
                  Engrossamento (pontos)
                  <select
                    value={preparation.thickening}
                    onChange={(event) =>
                      setPreparation((current) => ({
                        ...current,
                        thickening: Number(event.target.value) as 0 | 1 | 2,
                      }))
                    }
                    className="rounded border border-control bg-[#111] px-2 py-1.5 text-white focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
                  >
                    <option value={0}>0 — sem engrossar</option>
                    <option value={1}>1 ponto</option>
                    <option value={2}>2 pontos</option>
                  </select>
                </label>
              </div>
              <p className="text-[11px] text-ink-muted">
                A imagem mantém a proporção dentro do tamanho final do objeto; nenhum ajuste estica o desenho.
              </p>

              <section aria-label="Diagnósticos do processamento" className="space-y-1">
                {!raster.result.diagnostics.hasInk && (
                  <p role="status" className="text-xs text-amber-200">
                    O resultado não contém pixels pretos. Ajuste o limiar ou o recorte.
                  </p>
                )}
                {raster.result.diagnostics.inkTouchesCropEdge && (
                  <p role="status" className="text-xs text-amber-200">
                    O desenho encosta na borda do recorte; pode estar cortado.
                  </p>
                )}
                {raster.result.diagnostics.inkTouchesOutputEdge && (
                  <p role="status" className="text-xs text-amber-200">
                    O desenho encosta na borda do tamanho final do objeto.
                  </p>
                )}
                {raster.result.diagnostics.closedVoids > 0 && (
                  <p role="status" className="text-xs text-amber-200">
                    O engrossamento fechou {raster.result.diagnostics.closedVoids} vazio(s) interno(s).
                  </p>
                )}
                {raster.result.diagnostics.reducedVoidPixels > 0 && (
                  <p role="status" className="text-xs text-amber-200">
                    O engrossamento reduziu {raster.result.diagnostics.reducedVoidPixels} pixels de espaços internos.
                  </p>
                )}
                {raster.result.diagnostics.hasInk &&
                  !raster.result.diagnostics.inkTouchesCropEdge &&
                  !raster.result.diagnostics.inkTouchesOutputEdge &&
                  raster.result.diagnostics.closedVoids === 0 &&
                  raster.result.diagnostics.reducedVoidPixels === 0 && (
                    <p role="status" className="text-xs text-green-300">
                      Sem alertas de tinta, recorte ou espaços internos; revise a prévia em pontos ampliados.
                    </p>
                  )}
              </section>
            </>
          )}
          {raster?.error && (
            <p role="alert" className="rounded border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
              {raster.error}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#222] px-4 py-3">
          <button
            type="button"
            onClick={reset}
            disabled={!source}
            className="rounded border border-control px-3 py-2 text-xs text-gray-200 hover:bg-white/10 disabled:opacity-40"
          >
            Restaurar parâmetros iniciais
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-control px-4 py-2 text-xs text-gray-200 hover:bg-white/10"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!raster?.result}
              onClick={() =>
                raster?.result &&
                onApply({
                  crop: { ...preparation.crop },
                  threshold: preparation.threshold,
                  thickening: preparation.thickening,
                })
              }
              className="rounded bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              Aplicar preparação
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body
  )
}
