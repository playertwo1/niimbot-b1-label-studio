import type { BarcodeFormat } from './canvas-utils'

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
  throwOnError?: boolean
}

export async function applyDynamicImageSwap<TImage>({
  loadDataUrl,
  loadImage,
  applyImage,
  isMounted,
  onError,
  fallbackErrorMessage,
  throwOnError = false,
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
    if (throwOnError) {
      throw error instanceof Error ? error : new Error(fallbackErrorMessage)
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
  flushCanvasChange: () => boolean
  getGeneration: () => number
}

/**
 * Unified lifecycle controller for LabelCanvas bitmap renders.
 * Runs one initial render pass after mount once fonts are ready, coalesces
 * subsequent node, variable, profile, or orientation updates into a single
 * debounced canvas JSON emit + renderBitmap invocation, and exposes
 * flushCanvasChange() for explicit lifecycle boundaries.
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
      if (!mounted || renderGen !== generation) return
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
      const renderGen = ++generation
      if (emitCanvasChange) {
        pendingCanvasChange = true
      }
      const delayMs = delayForReason(reason)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        if (!mounted || renderGen !== generation) return
        if (pendingCanvasChange) {
          pendingCanvasChange = false
          options.onEmitCanvasChange?.()
          if (!mounted || renderGen !== generation) return
        }
        void options.renderBitmap()
      }, delayMs)
    },
    flushCanvasChange() {
      if (!mounted || !pendingCanvasChange) return false
      pendingCanvasChange = false
      options.onEmitCanvasChange?.()
      return true
    },
    getGeneration() {
      return generation
    },
  }
}

export interface NodeRegenerationControllerOptions {
  debounceMs?: number
  onError?: (nodeId: string, error: unknown) => void
}

export interface NodeRegenerationController<TResult = string> {
  mount: () => void
  dispose: () => void
  schedule: (
    nodeId: string,
    task: () => Promise<TResult>,
    onResolve: (result: TResult) => void,
    onError?: (error: unknown) => void
  ) => number
  cancel: (nodeId: string) => void
  prune: (activeIds: Iterable<string>) => void
  cancelAll: () => void
  getSequence: (nodeId: string) => number
  getPendingCount: () => number
}

interface NodeRegenerationEntry {
  seq: number
  timer: ReturnType<typeof setTimeout> | null
}

/**
 * Per-node debounced async regeneration controller with monotonic sequence guards.
 * Discards stale out-of-order resolutions, catches task errors so invalid inputs
 * never cause unhandled rejections, and cancels pending timers on node removal or unmount.
 */
export function createNodeRegenerationController<TResult = string>(
  options: NodeRegenerationControllerOptions = {}
): NodeRegenerationController<TResult> {
  const debounceMs = options.debounceMs ?? 120
  const entries = new Map<string, NodeRegenerationEntry>()
  let mounted = true

  const clearEntryTimer = (entry: NodeRegenerationEntry) => {
    if (entry.timer !== null) {
      clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  const cancel = (nodeId: string) => {
    const entry = entries.get(nodeId)
    if (!entry) return
    clearEntryTimer(entry)
    entry.seq += 1
    entries.delete(nodeId)
  }

  const cancelAll = () => {
    for (const entry of entries.values()) {
      clearEntryTimer(entry)
      entry.seq += 1
    }
    entries.clear()
  }

  return {
    mount() {
      mounted = true
    },
    dispose() {
      mounted = false
      cancelAll()
    },
    schedule(nodeId, task, onResolve, onError) {
      if (!mounted) return 0
      let entry = entries.get(nodeId)
      if (!entry) {
        entry = { seq: 0, timer: null }
        entries.set(nodeId, entry)
      }
      clearEntryTimer(entry)
      const seq = ++entry.seq

      const run = async () => {
        if (!mounted || entries.get(nodeId)?.seq !== seq) return
        try {
          const result = await task()
          if (!mounted || entries.get(nodeId)?.seq !== seq) return
          onResolve(result)
        } catch (error) {
          if (!mounted || entries.get(nodeId)?.seq !== seq) return
          onError?.(error)
          options.onError?.(nodeId, error)
        }
      }

      if (debounceMs > 0) {
        entry.timer = setTimeout(() => {
          if (entry) {
            entry.timer = null
          }
          void run()
        }, debounceMs)
      } else {
        void run()
      }

      return seq
    },
    cancel,
    prune(activeIds) {
      const activeSet = activeIds instanceof Set ? activeIds : new Set(activeIds)
      for (const nodeId of Array.from(entries.keys())) {
        if (!activeSet.has(nodeId)) {
          cancel(nodeId)
        }
      }
    },
    cancelAll,
    getSequence(nodeId) {
      return entries.get(nodeId)?.seq ?? 0
    },
    getPendingCount() {
      let count = 0
      for (const entry of entries.values()) {
        if (entry.timer !== null) count += 1
      }
      return count
    },
  }
}

export interface RegeneratableQrNodeLike {
  id: string
  type: 'qr'
  content: string
  width: number
  height: number
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
}

export interface RegeneratableBarcodeNodeLike {
  id: string
  type: 'barcode'
  content: string
  width: number
  height: number
  format?: BarcodeFormat
  displayValue?: boolean
  fontSize?: number
}

export type CodeNodeRegenerationSpec =
  | {
      type: 'qr'
      content: string
      width: number
      height: number
      errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
    }
  | {
      type: 'barcode'
      content: string
      width: number
      height: number
      format?: BarcodeFormat
      displayValue?: boolean
      fontSize?: number
    }

/**
 * Merges `patch` with the current node and returns fresh regeneration parameters
 * only when `content`, `errorCorrectionLevel`, `format`, `displayValue`, `fontSize`,
 * `width`, or `height` actually changed.
 */
export function getCodeNodeRegenerationSpec(
  node: { id: string; type: string },
  patch: Record<string, unknown>
): CodeNodeRegenerationSpec | null {
  if (node.type === 'qr') {
    const current = node as unknown as RegeneratableQrNodeLike
    const next = { ...current, ...patch } as RegeneratableQrNodeLike
    if (
      next.content === current.content &&
      next.errorCorrectionLevel === current.errorCorrectionLevel &&
      next.width === current.width &&
      next.height === current.height
    ) {
      return null
    }
    return {
      type: 'qr',
      content: next.content,
      width: next.width,
      height: next.height,
      errorCorrectionLevel: next.errorCorrectionLevel,
    }
  }

  if (node.type === 'barcode') {
    const current = node as unknown as RegeneratableBarcodeNodeLike
    const next = { ...current, ...patch } as RegeneratableBarcodeNodeLike
    const currentFormat = current.format ?? 'CODE128'
    const nextFormat = next.format ?? 'CODE128'
    const currentDisplayValue = current.displayValue ?? false
    const nextDisplayValue = next.displayValue ?? false
    const currentFontSize = current.fontSize ?? 12
    const nextFontSize = next.fontSize ?? 12
    if (
      next.content === current.content &&
      next.width === current.width &&
      next.height === current.height &&
      nextFormat === currentFormat &&
      nextDisplayValue === currentDisplayValue &&
      nextFontSize === currentFontSize
    ) {
      return null
    }
    return {
      type: 'barcode',
      content: next.content,
      width: next.width,
      height: next.height,
      ...(next.format !== undefined ? { format: next.format } : {}),
      ...(next.displayValue !== undefined ? { displayValue: next.displayValue } : {}),
      ...(next.fontSize !== undefined ? { fontSize: next.fontSize } : {}),
    }
  }

  return null
}

export interface AsyncSrcNodeLike {
  id: string
  type: string
  src?: string
}

export interface AsyncSrcHistoryTracker<TNode extends AsyncSrcNodeLike> {
  applyAsyncSrc: (prev: TNode[], id: string, src: string) => TNode[]
  consumeHistorySkip: (nodes: TNode[]) => boolean
  syncActiveHistorySnapshot: (snapshot: TNode[], nodes: readonly TNode[]) => TNode[]
  reset: (committedNodes: TNode[]) => void
}

/**
 * Tracks exact node array references produced solely by async QR/barcode `src`
 * updates so the history effect skips pushing a new undo entry only when no
 * user edit was batched in the same commit.
 */
export function createAsyncSrcHistoryTracker<TNode extends AsyncSrcNodeLike>(
  initialNodes: TNode[]
): AsyncSrcHistoryTracker<TNode> {
  let committedNodes: readonly TNode[] = initialNodes
  const asyncArrays = new Set<readonly TNode[]>()

  return {
    applyAsyncSrc(prev, id, src) {
      const index = prev.findIndex((n) => n.id === id)
      if (index === -1) return prev
      const current = prev[index]
      if ((current.type !== 'qr' && current.type !== 'barcode') || current.src === src) {
        return prev
      }
      const next = prev.slice()
      next[index] = { ...current, src }
      if (prev === committedNodes || asyncArrays.has(prev)) {
        asyncArrays.add(next)
      }
      return next
    },
    consumeHistorySkip(nodes) {
      const shouldSkip = asyncArrays.has(nodes)
      asyncArrays.clear()
      committedNodes = nodes
      return shouldSkip
    },
    syncActiveHistorySnapshot(snapshot, nodes) {
      const srcById = new Map<string, string>()
      for (const node of nodes) {
        if ((node.type === 'qr' || node.type === 'barcode') && typeof node.src === 'string') {
          srcById.set(node.id, node.src)
        }
      }
      let changed = false
      const updated = snapshot.map((node) => {
        if ((node.type === 'qr' || node.type === 'barcode') && srcById.has(node.id)) {
          const nextSrc = srcById.get(node.id)!
          if (node.src !== nextSrc) {
            changed = true
            return { ...node, src: nextSrc }
          }
        }
        return node
      })
      return changed ? updated : snapshot
    },
    reset(nextCommittedNodes) {
      asyncArrays.clear()
      committedNodes = nextCommittedNodes
    },
  }
}
