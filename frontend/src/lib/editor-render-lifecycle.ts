export interface LoadableImageLike {
  onload: ((...args: never[]) => unknown) | null
  onerror: ((...args: never[]) => unknown) | null
  src: string
}

export function loadImageElement<TImage extends LoadableImageLike = HTMLImageElement>(
  src: string,
  createImage: () => TImage = () => new window.Image() as unknown as TImage,
  errorMessage = 'Não foi possível carregar a imagem para a prévia.'
): Promise<TImage> {
  return new Promise<TImage>((resolve, reject) => {
    const img = createImage()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(errorMessage))
    img.src = src
  })
}

export interface DynamicImageSwapOptions<TImage> {
  loadDataUrl: () => Promise<string>
  loadImage: (dataUrl: string) => Promise<TImage>
  applyImage: (image: TImage) => void
  isMounted: () => boolean
  onError: (message: string) => void
  fallbackErrorMessage: string
}

export async function applyDynamicImageSwap<TImage>({
  loadDataUrl,
  loadImage,
  applyImage,
  isMounted,
  onError,
  fallbackErrorMessage,
}: DynamicImageSwapOptions<TImage>): Promise<boolean> {
  try {
    const dataUrl = await loadDataUrl()
    if (!isMounted()) return false
    const image = await loadImage(dataUrl)
    if (!isMounted()) return false
    applyImage(image)
    return true
  } catch (error) {
    if (isMounted()) {
      onError(error instanceof Error ? error.message : fallbackErrorMessage)
    }
    return false
  }
}

export interface HistoryCloneableNode {
  type: string
  points?: number[]
  b1Preparation?: {
    crop: { x: number; y: number; width: number; height: number }
    threshold: number
    thickening: 0 | 1 | 2
  }
  iconGeneration?: object
}

export function cloneNodesForHistory<T extends HistoryCloneableNode>(nodes: readonly T[]): T[] {
  return nodes.map((node) => {
    const cloned: T = { ...node }
    if (node.type === 'line' && Array.isArray(node.points)) {
      cloned.points = [...node.points]
    }
    if (node.type === 'image') {
      if (node.b1Preparation) {
        cloned.b1Preparation = {
          ...node.b1Preparation,
          crop: { ...node.b1Preparation.crop },
        }
      }
      if (node.iconGeneration) {
        cloned.iconGeneration = { ...node.iconGeneration }
      }
    }
    return cloned
  })
}

export interface HtmlRenderContext {
  templateId: string
  variableValues: Record<string, string>
}

export interface HtmlRenderResult {
  bitmap: Uint8Array
  width: number
  height: number
}

export interface HtmlRenderControllerOptions {
  debounceMs?: number
  getTemplateId: () => string
  getProfileId: () => string
  getVariableValues: () => Record<string, string>
  getCanvasSize: (profileId: string) => { w: number; h: number }
  renderHtml: (
    html: string,
    w: number,
    h: number,
    variableValues: Record<string, string>
  ) => Promise<HtmlRenderResult>
  onBitmapUpdate: (
    bitmap: Uint8Array,
    w: number,
    h: number,
    renderContext: HtmlRenderContext
  ) => void
  onRenderingChange: (rendering: boolean) => void
  onError?: (error: unknown) => void
}

export interface HtmlRenderController {
  mount: () => void
  dispose: () => void
  triggerRender: (value: string) => void
  getGeneration: () => number
}

export function createHtmlRenderController(
  options: HtmlRenderControllerOptions
): HtmlRenderController {
  const debounceMs = options.debounceMs ?? 600
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let mounted = true
  let generation = 0

  const clearPendingTimer = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  return {
    mount() {
      mounted = true
    },
    dispose() {
      mounted = false
      generation += 1
      clearPendingTimer()
    },
    triggerRender(value: string) {
      clearPendingTimer()
      if (!mounted) return
      const renderGen = ++generation
      debounceTimer = setTimeout(async () => {
        debounceTimer = null
        if (!mounted || renderGen !== generation) return
        const currentTemplateId = options.getTemplateId()
        const currentProfileId = options.getProfileId()
        const currentVars = { ...options.getVariableValues() }
        const { w, h } = options.getCanvasSize(currentProfileId)
        options.onRenderingChange(true)
        try {
          const result = await options.renderHtml(value, w, h, currentVars)
          if (!mounted || renderGen !== generation) return
          options.onBitmapUpdate(result.bitmap, result.width, result.height, {
            templateId: currentTemplateId,
            variableValues: currentVars,
          })
        } catch (error) {
          if (mounted && renderGen === generation) {
            options.onError?.(error)
          }
        } finally {
          if (mounted && renderGen === generation) {
            options.onRenderingChange(false)
          }
        }
      }, debounceMs)
    },
    getGeneration() {
      return generation
    },
  }
}
