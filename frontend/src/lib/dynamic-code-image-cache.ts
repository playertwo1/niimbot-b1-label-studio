export interface DynamicCodeImageKeyInput {
  type: 'qr' | 'barcode'
  content: string
  width: number
  height: number
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
  format?: string
  displayValue?: boolean
  fontSize?: number
}

export interface DynamicCodeImageCache<TImage = HTMLImageElement> {
  getOrCreate: (
    input: DynamicCodeImageKeyInput,
    loader: () => Promise<TImage>,
  ) => Promise<TImage>
  clear: () => void
  has: (input: DynamicCodeImageKeyInput) => boolean
  size: () => number
}

export const DEFAULT_DYNAMIC_CODE_IMAGE_CACHE_LIMIT = 64

export function buildDynamicCodeImageCacheKey(input: DynamicCodeImageKeyInput): string {
  const width = Math.round(input.width)
  const height = Math.round(input.height)
  if (input.type === 'qr') {
    return `qr|${width}x${height}|${input.errorCorrectionLevel ?? 'M'}|${input.content}`
  }
  return `barcode|${width}x${height}|${input.format ?? ''}|${input.displayValue ? '1' : '0'}|${input.fontSize ?? ''}|${input.content}`
}

/**
 * Bounded LRU cache for decoded dynamic QR/barcode images used during batch rendering.
 * Deduplicates concurrent in-flight loads, skips caching errors, and evicts
 * least-recently-used entries once maxEntries is exceeded.
 */
export function createDynamicCodeImageCache<TImage = HTMLImageElement>(
  maxEntriesInput: number = DEFAULT_DYNAMIC_CODE_IMAGE_CACHE_LIMIT,
): DynamicCodeImageCache<TImage> {
  const maxEntries = Math.max(1, Math.floor(maxEntriesInput))
  const cache = new Map<string, TImage>()
  const inFlight = new Map<string, Promise<TImage>>()
  let generation = 0

  const touch = (key: string, value: TImage): TImage => {
    cache.delete(key)
    cache.set(key, value)
    return value
  }

  return {
    getOrCreate(input: DynamicCodeImageKeyInput, loader: () => Promise<TImage>): Promise<TImage> {
      const key = buildDynamicCodeImageCacheKey(input)
      const cached = cache.get(key)
      if (cached !== undefined) {
        return Promise.resolve(touch(key, cached))
      }
      const pending = inFlight.get(key)
      if (pending) {
        return pending
      }
      const requestGeneration = generation
      const promise = loader()
        .then((image) => {
          if (inFlight.get(key) === promise) {
            inFlight.delete(key)
          }
          if (requestGeneration === generation) {
            cache.delete(key)
            cache.set(key, image)
            while (cache.size > maxEntries) {
              const oldestKey = cache.keys().next().value
              if (oldestKey === undefined) break
              cache.delete(oldestKey)
            }
          }
          return image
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
    has(input: DynamicCodeImageKeyInput): boolean {
      return cache.has(buildDynamicCodeImageCacheKey(input))
    },
    size(): number {
      return cache.size
    },
  }
}
