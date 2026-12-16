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

export interface NodeRefRegistry<TNode> {
  getRefCallback: (id: string) => (node: TNode | null) => void
  prune: (activeIds: Iterable<string>) => void
  clear: () => void
  getCallbackCount: () => number
}

/**
 * Caches per-node ref callbacks so React shapes keep stable ref callback
 * identities across renders (e.g. pan/zoom frames) and evicts callbacks
 * when node IDs leave the active node list.
 */
export function createNodeRefRegistry<TNode>(
  nodeMap: Map<string, TNode>
): NodeRefRegistry<TNode> {
  const callbacks = new Map<string, (node: TNode | null) => void>()

  return {
    getRefCallback(id: string) {
      let callback = callbacks.get(id)
      if (!callback) {
        callback = (node: TNode | null) => {
          if (node) nodeMap.set(id, node)
          else nodeMap.delete(id)
        }
        callbacks.set(id, callback)
      }
      return callback
    },
    prune(activeIds: Iterable<string>) {
      const activeSet = activeIds instanceof Set ? activeIds : new Set(activeIds)
      for (const id of callbacks.keys()) {
        if (!activeSet.has(id)) {
          callbacks.delete(id)
        }
      }
    },
    clear() {
      callbacks.clear()
    },
    getCallbackCount() {
      return callbacks.size
    },
  }
}

export type CanvasRenderChangeReason = 'nodes' | 'variables' | 'layout'

export interface CanvasRenderControllerOptions {
  nodeDebounceMs?: number
  variableDebounceMs?: number
  layoutDebounceMs?: number
  getFontsReady?: () => Promise<unknown> | undefined
  onEmitCanvasChange?: () => void
  renderBitmap: () => Promise<void> | void
}

export interface CanvasRenderController {
  mount: () => void
  dispose: () => void
  scheduleInitial: () => void
  scheduleChange: (options: {
    reason: CanvasRenderChangeReason
    emitCanvasChange?: boolean
  }) => void
  getGeneration: () => number
}

/**
 * Unified lifecycle controller for LabelCanvas bitmap renders.
 * Runs one initial render pass after mount once fonts are ready, and coalesces
 * subsequent node, variable, profile, or orientation updates into a single
 * debounced renderBitmap invocation.
 */
export function createCanvasRenderController(
  options: CanvasRenderControllerOptions
): CanvasRenderController {
  const nodeDebounceMs = options.nodeDebounceMs ?? 300
  const variableDebounceMs = options.variableDebounceMs ?? 150
  const layoutDebounceMs = options.layoutDebounceMs ?? 50

  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let mounted = false
  let generation = 0
  let pendingCanvasChange = false

  const clearPendingTimer = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  const delayForReason = (reason: CanvasRenderChangeReason): number => {
    if (reason === 'nodes') return nodeDebounceMs
    if (reason === 'variables') return variableDebounceMs
    return layoutDebounceMs
  }

  const scheduleInitial = () => {
    clearPendingTimer()
    pendingCanvasChange = false
    if (!mounted) return
    const renderGen = ++generation
    const fontsReady = options.getFontsReady?.()
    const readyPromise = fontsReady ? Promise.resolve(fontsReady).catch(() => undefined) : Promise.resolve()
    void readyPromise.then(() => {
      if (!mounted || renderGen !== generation) return
      options.onEmitCanvasChange?.()
      void options.renderBitmap()
    })
  }

  return {
    mount() {
      mounted = true
      scheduleInitial()
    },
    dispose() {
      mounted = false
      generation += 1
      pendingCanvasChange = false
      clearPendingTimer()
    },
    scheduleInitial,
    scheduleChange({ reason, emitCanvasChange }) {
      if (!mounted) return
      clearPendingTimer()
      if (emitCanvasChange) {
        pendingCanvasChange = true
      }
      const renderGen = ++generation
      const delayMs = delayForReason(reason)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        if (!mounted || renderGen !== generation) return
        if (pendingCanvasChange) {
          pendingCanvasChange = false
          options.onEmitCanvasChange?.()
        }
        void options.renderBitmap()
      }, delayMs)
    },
    getGeneration() {
      return generation
    },
  }
}
