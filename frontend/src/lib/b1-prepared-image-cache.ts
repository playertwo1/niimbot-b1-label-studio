import type { NormalizedIconCrop, ProcessedIconB1Raster } from './icon-b1'

export const DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT = 32

export interface B1PreparedImageKeyInput {
  src: string
  width: number
  height: number
  b1Preparation: {
    crop: NormalizedIconCrop
    threshold: number
    thickening: 0 | 1 | 2
  }
}

export function buildB1PreparedImageCacheKey(node: B1PreparedImageKeyInput): string {
  const width = Math.max(1, Math.round(node.width))
  const height = Math.max(1, Math.round(node.height))
  const { crop, threshold, thickening } = node.b1Preparation
  return JSON.stringify([
    node.src,
    width,
    height,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    threshold,
    thickening,
  ])
}

export interface B1PreparedImageCacheOptions<TCanvas = HTMLCanvasElement> {
  maxEntries?: number
  createCanvas: (node: B1PreparedImageKeyInput) => Promise<TCanvas>
}

export interface B1PreparedImageCache<TCanvas = HTMLCanvasElement> {
  getOrCreate: (node: B1PreparedImageKeyInput) => Promise<TCanvas>
  clear: () => void
  has: (node: B1PreparedImageKeyInput) => boolean
  size: () => number
}

/**
 * Bounded LRU cache for B1-prepared icon canvases.
 * Deduplicates concurrent in-flight builds, skips caching errors, and evicts
 * least-recently-used entries once maxEntries is exceeded.
 */
export function createB1PreparedImageCache<TCanvas = HTMLCanvasElement>(
  options: B1PreparedImageCacheOptions<TCanvas>
): B1PreparedImageCache<TCanvas> {
  const maxEntries = Math.max(
    1,
    Math.floor(options.maxEntries ?? DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT)
  )
  const cache = new Map<string, TCanvas>()
  const inFlight = new Map<string, Promise<TCanvas>>()
  let generation = 0

  const touch = (key: string, value: TCanvas): TCanvas => {
    cache.delete(key)
    cache.set(key, value)
    return value
  }

  return {
    getOrCreate(node: B1PreparedImageKeyInput): Promise<TCanvas> {
      const key = buildB1PreparedImageCacheKey(node)
      const cached = cache.get(key)
      if (cached !== undefined) {
        return Promise.resolve(touch(key, cached))
      }
      const pending = inFlight.get(key)
      if (pending) {
        return pending
      }
      const requestGeneration = generation
      const promise = options
        .createCanvas(node)
        .then((canvas) => {
          if (inFlight.get(key) === promise) {
            inFlight.delete(key)
          }
          if (requestGeneration === generation) {
            cache.delete(key)
            cache.set(key, canvas)
            while (cache.size > maxEntries) {
              const oldestKey = cache.keys().next().value
              if (oldestKey === undefined) break
              cache.delete(oldestKey)
            }
          }
          return canvas
        })
        .catch((error) => {
          if (inFlight.get(key) === promise) {
            inFlight.delete(key)
          }
          throw error
        })
      inFlight.set(key, promise)
      return promise
    },
    clear() {
      generation += 1
      cache.clear()
      inFlight.clear()
    },
    has(node: B1PreparedImageKeyInput): boolean {
      return cache.has(buildB1PreparedImageCacheKey(node))
    },
    size(): number {
      return cache.size
    },
  }
}

export interface B1PreparedCanvasDeps {
  loadImage: (src: string) => Promise<{ naturalWidth: number; naturalHeight: number }>
  createCanvasElement: () => HTMLCanvasElement
  processIcon: (
    src: Uint8Array | Uint8ClampedArray,
    srcW: number,
    srcH: number,
    options: {
      crop: NormalizedIconCrop
      objectWidth: number
      objectHeight: number
      threshold: number
      thickening: 0 | 1 | 2
    }
  ) => ProcessedIconB1Raster
  createImageData?: (data: Uint8ClampedArray, width: number, height: number) => ImageData
}

/**
 * Renders a B1-prepared icon directly into an HTMLCanvasElement suitable for
 * Konva.Image.image(...) without PNG data-URL encoding or re-decoding.
 */
export async function renderB1PreparedCanvas(
  node: B1PreparedImageKeyInput,
  deps: B1PreparedCanvasDeps
): Promise<HTMLCanvasElement> {
  const original = await deps.loadImage(node.src)
  const sourceCanvas = deps.createCanvasElement()
  sourceCanvas.width = original.naturalWidth
  sourceCanvas.height = original.naturalHeight
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true })
  if (!sourceContext) {
    throw new Error('Não foi possível ler a imagem original para a prévia B1.')
  }
  sourceContext.drawImage(original as unknown as CanvasImageSource, 0, 0)
  const pixels = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height)
  const settings = node.b1Preparation
  const raster = deps.processIcon(pixels.data, sourceCanvas.width, sourceCanvas.height, {
    crop: settings.crop,
    objectWidth: Math.max(1, Math.round(node.width)),
    objectHeight: Math.max(1, Math.round(node.height)),
    threshold: settings.threshold,
    thickening: settings.thickening,
  })
  const outputCanvas = deps.createCanvasElement()
  outputCanvas.width = raster.width
  outputCanvas.height = raster.height
  const outputContext = outputCanvas.getContext('2d')
  if (!outputContext) {
    throw new Error('Não foi possível montar a imagem processada para a prévia B1.')
  }
  const makeImageData =
    deps.createImageData ??
    ((data: Uint8ClampedArray, width: number, height: number) =>
      new ImageData(new Uint8ClampedArray(data), width, height))
  outputContext.putImageData(
    makeImageData(raster.rgba, raster.width, raster.height),
    0,
    0
  )
  return outputCanvas
}
