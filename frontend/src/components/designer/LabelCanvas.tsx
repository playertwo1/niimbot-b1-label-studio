import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useCallback,
  useMemo,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import Icon from '@mdi/react'
import {
  mdiUndo,
  mdiRedo,
  mdiMagnifyMinusOutline,
  mdiMagnifyPlusOutline,
  mdiHandBackRightOutline,
  mdiFitToScreenOutline,
  mdiChevronLeft,
  mdiChevronRight,
  mdiChevronUp,
  mdiChevronDown,
} from '@mdi/js'
import {
  Stage,
  Layer,
  Text,
  Rect,
  Ellipse,
  Line,
  Image as KonvaImage,
  Transformer,
} from 'react-konva'
import Konva from 'konva'
import type { Template } from '../../types/project'
import { getCanvasDims, getEffectivePrintDirection } from '../../types/label'
import { insertBackground, insertFrame, isDecorationId } from '../../lib/decoration-layers'
import { suggestTextFit } from '../../lib/text-fit'
import type { LabelProfile, LabelDisplayOrientation } from '../../types/label'
import {
  applyVariables,
  clampBarcodeFontSize,
  DEFAULT_BARCODE_DISPLAY_VALUE,
  DEFAULT_BARCODE_FONT_SIZE,
  DEFAULT_BARCODE_FORMAT,
  generateQRDataURL,
  generateBarcodeDataURLAsync,
  hasTemplatePlaceholder,
  konvaStageToCanvas,
  normalizeBarcodeFormat,
  validateBarcodeContent,
  type BarcodeFormat,
} from '../../lib/canvas-utils'
import { canvasTo1BitBitmap } from '../../lib/label-renderer'
import type { DitherAlgorithm, ImageDitherRegion } from '../../lib/label-renderer'
import { rasterizeIconForB1 } from '../../lib/icon-b1'
import {
  createDynamicCodeImageCache,
  type DynamicCodeImageCache,
} from '../../lib/dynamic-code-image-cache'
import { hasPngSignature, type LabelCanvasNodeDraft } from '../../lib/label-compose'
import { shouldIgnoreGlobalShortcut } from '../ui/useDialogAccessibility'
import { attachIconGenerationMetadata } from '../../lib/icon-prompt'
import type { IconGenerationMetadata } from '../../lib/icon-prompt'
import {
  cloneNodesForHistory,
  createAsyncSrcHistoryTracker,
  createCanvasRenderController,
  createNodeRefRegistry,
  createNodeRegenerationController,
  getCodeNodeRegenerationSpec,
  loadImageElement,
  type AsyncSrcHistoryTracker,
  type CanvasRenderController,
  type NodeRefRegistry,
  type NodeRegenerationController,
} from '../../lib/editor-render-lifecycle'
import {
  createB1PreparedImageCache,
  DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT,
  renderB1PreparedCanvas,
  type B1PreparedImageCache,
} from '../../lib/b1-prepared-image-cache'
import { createSerialLock } from '../../lib/batch-render'
import { isPdfFile } from '../../lib/pdf-import'
import type { Tool } from './ToolSidebar'
import type { AlignDirection, DistributeDirection } from './AlignPanel'
import type { AlignDocDirection } from './DocAlignPanel'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { ptBR } from '../../i18n/pt-BR'
import {
  getInlineEditorBackground,
  VARIABLE_TEXT_HIGHLIGHT_COLOR,
} from '../../utils/canvasContrast'
import {
  computeCenteredCamera,
  computeFitCamera,
  createCameraFrameScheduler,
  panCamera,
  pinchCamera,
  screenToLabel,
  zoomCameraAtPoint,
  type CameraFrameScheduler,
  type CameraState,
} from '../../lib/canvas-camera'

const GENERAL_IMAGE_ACCEPT = '.png,.jpg,.jpeg,.svg,.pdf,image/*,application/pdf'
const MIN_ZOOM = 0.25
const MAX_ZOOM = 8
const ZOOM_BUTTON_STEP = 1.25
const PAN_STEP_PX = 48
const PAN_STEP_SHIFT_PX = 120

type PlacementTool = 'text' | 'rect' | 'circle' | 'line' | 'qr' | 'barcode'

function isPlacementTool(tool: Tool): tool is PlacementTool {
  return (
    tool === 'text' ||
    tool === 'rect' ||
    tool === 'circle' ||
    tool === 'line' ||
    tool === 'qr' ||
    tool === 'barcode'
  )
}

export interface ManualIconUploadOptions {
  source: 'chatgpt-manual'
  iconGeneration?: IconGenerationMetadata
}

export interface ImageB1Preparation {
  crop: { x: number; y: number; width: number; height: number }
  threshold: number
  thickening: 0 | 1 | 2
}

export const AUTO_FIT_MIN_FONT_SIZE_FLOOR = 8
export const DEFAULT_AUTO_FIT_MIN_FONT_SIZE = 12

export function clampAutoFitMinFontSize(value: unknown, maxFontSize: number): number {
  const safeMax = Number.isFinite(maxFontSize)
    ? Math.max(AUTO_FIT_MIN_FONT_SIZE_FLOOR, Math.floor(maxFontSize))
    : DEFAULT_AUTO_FIT_MIN_FONT_SIZE
  const raw =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.floor(value)
      : DEFAULT_AUTO_FIT_MIN_FONT_SIZE
  return Math.min(safeMax, Math.max(AUTO_FIT_MIN_FONT_SIZE_FLOOR, raw))
}

export type NodeConfig =
  | {
      id: string
      type: 'text'
      x: number
      y: number
      width: number
      rotation: number
      text: string
      fontSize: number
      fontStyle: string // 'normal' | 'bold' | 'italic' | 'bold italic'
      fontFamily: string
      align: string
      fill: string
      height?: number
      heightMode?: 'auto' | 'manual'
      verticalAlign?: string
      autoFit?: boolean
      minFontSize?: number
    }
  | {
      id: string
      type: 'rect'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      fill: string
      stroke: string
      strokeWidth: number
    }
  | {
      id: string
      type: 'circle'
      x: number
      y: number
      radiusX: number
      radiusY: number
      fill: string
      stroke: string
      strokeWidth: number
      draggable: true
      rotation: number
    }
  | {
      id: string
      type: 'line'
      x: number
      y: number
      points: number[]
      stroke: string
      strokeWidth: number
      draggable: true
      rotation: number
    }
  | {
      id: string
      type: 'image'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      src: string
      ditherAlgorithm?: DitherAlgorithm
      ditherThreshold?: number
      b1Preparation?: ImageB1Preparation
      iconGeneration?: IconGenerationMetadata
      compositionIcon?: true
    }
  | {
      id: string
      type: 'qr'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      content: string
      src: string
      errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
    }
  | {
      id: string
      type: 'barcode'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      content: string
      src: string
      format?: BarcodeFormat
      displayValue?: boolean
      fontSize?: number
    }

export interface LabelCanvasHandle {
  addText: () => void
  addRect: () => void
  addCircle: () => void
  addLine: () => void
  addQR: (content: string) => Promise<void>
  addBarcode: (content: string) => Promise<void>
  insertActiveToolAtCenter: () => boolean
  deleteSelected: () => void
  copySelected: () => void
  pasteSelected: () => void
  alignSelected: (direction: AlignDirection) => void
  distributeSelected: (direction: DistributeDirection) => void
  alignToDocument: (direction: AlignDocDirection) => void
  getSelectedObject: () => NodeConfig | NodeConfig[] | null
  getCanvas: () => Konva.Stage | null
  updateSelected: (patch: Record<string, unknown>) => void
  getNodes: () => NodeConfig[]
  getSelectedIds: () => string[]
  selectNode: (id: string, options?: { toggle?: boolean }) => void
  moveToFront: (id: string) => void
  moveToBack: (id: string) => void
  moveForward: (id: string) => void
  moveBackward: (id: string) => void
  reorderNodes: (fromIndex: number, toIndex: number) => void
  triggerImageUpload: (manualIconUpload?: ManualIconUploadOptions) => void
  addImage: (src: string, options?: { b1Preparation?: ImageB1Preparation; iconGeneration?: IconGenerationMetadata }) => void
  addFullSizeImage: (
    dataUrl: string,
    options: {
      width: number
      height: number
      ditherAlgorithm?: DitherAlgorithm
      ditherThreshold?: number
    }
  ) => string
  insertComposedNodes: (nodes: LabelCanvasNodeDraft[]) => Promise<void>
  addNodes: (newNodes: NodeConfig[]) => void
  insertDecoration: (kind: 'background' | 'frame', nodes: NodeConfig[]) => void
  undo: () => void
  redo: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  fitToView: () => void
  renderBitmapForVariables: (
    vars: Record<string, string>,
    options?: { referenceDate?: Date }
  ) => Promise<{ bitmap: Uint8Array; w: number; h: number }>
  flushCanvasChange: () => string | null
}

interface LabelCanvasProps {
  template: Template
  variableValues: Record<string, string>
  activeTool: Tool
  labelProfile: LabelProfile
  displayOrientation: LabelDisplayOrientation
  onCanvasChange: (json: string) => void
  onBitmapUpdate: (
    bitmap: Uint8Array,
    w: number,
    h: number,
    renderContext: { templateId: string; variableValues: Record<string, string> }
  ) => void
  onSelectionChange: (objs: NodeConfig[]) => void
  onNodesChange?: (nodes: NodeConfig[]) => void
  onToolUsed: () => void
  onImageImportError: (message: string) => void
  onPdfFileSelected?: (file: File) => void
  onHistoryStateChange?: (state: { canUndo: boolean; canRedo: boolean }) => void
}

function genId(): string {
  return crypto.randomUUID()
}

function loadCrossOriginImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const original = new window.Image()
    original.crossOrigin = 'anonymous'
    original.onload = () => resolve(original)
    original.onerror = () =>
      reject(new Error('A imagem original não pôde ser carregada para a prévia B1.'))
    original.src = src
  })
}

function createLabelB1PreparedImageCache(): B1PreparedImageCache<HTMLCanvasElement> {
  return createB1PreparedImageCache<HTMLCanvasElement>({
    maxEntries: DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT,
    createCanvas: (node) =>
      renderB1PreparedCanvas(node, {
        loadImage: loadCrossOriginImage,
        createCanvasElement: () => document.createElement('canvas'),
        processIcon: rasterizeIconForB1,
      }),
  })
}

interface CanvasData {
  version: 1
  nodes: NodeConfig[]
}

function normalizeParsedNode(node: NodeConfig): NodeConfig {
  if (node.type === 'text') {
    const autoFit = typeof node.autoFit === 'boolean' ? node.autoFit : false
    const minFontSize =
      node.minFontSize !== undefined
        ? clampAutoFitMinFontSize(node.minFontSize, node.fontSize)
        : undefined
    return {
      ...node,
      ...(autoFit ? { autoFit } : {}),
      ...(minFontSize !== undefined ? { minFontSize } : {}),
    }
  }
  if (node.type === 'barcode') {
    return {
      ...node,
      format: normalizeBarcodeFormat(node.format),
      displayValue:
        typeof node.displayValue === 'boolean'
          ? node.displayValue
          : DEFAULT_BARCODE_DISPLAY_VALUE,
      fontSize: clampBarcodeFontSize(node.fontSize),
    }
  }
  return node
}

function parseCanvasJson(json: string | null): NodeConfig[] {
  if (!json) return []
  try {
    const parsed = JSON.parse(json)
    if (Array.isArray(parsed)) {
      return parsed
        .filter(
          (n): n is NodeConfig =>
            n && typeof n === 'object' && typeof n.id === 'string' && typeof n.type === 'string'
        )
        .map(normalizeParsedNode)
    }
    if (parsed && typeof parsed === 'object' && parsed.version === 1) {
      const data = parsed as Partial<CanvasData>
      return Array.isArray(data.nodes)
        ? data.nodes
            .filter(
              (n): n is NodeConfig =>
                n != null &&
                typeof n === 'object' &&
                typeof (n as NodeConfig).id === 'string' &&
                typeof (n as NodeConfig).type === 'string'
            )
            .map(normalizeParsedNode)
        : []
    }
    return []
  } catch {
    return []
  }
}

// Compute bounding box of a node in stage coords (axis-aligned, rotation ignored for simplicity)
function getNodeBBox(node: NodeConfig): { x: number; y: number; width: number; height: number } {
  if (node.type === 'text' || node.type === 'rect' || node.type === 'image' || node.type === 'qr' || node.type === 'barcode') {
    const h = 'height' in node ? (node.height ?? 0) : 0
    const w = 'width' in node ? node.width : 0
    return { x: node.x, y: node.y, width: w, height: h }
  }
  if (node.type === 'circle') {
    return {
      x: node.x - node.radiusX,
      y: node.y - node.radiusY,
      width: node.radiusX * 2,
      height: node.radiusY * 2,
    }
  }
  if (node.type === 'line') {
    const xs: number[] = []
    const ys: number[] = []
    for (let i = 0; i < node.points.length; i += 2) {
      xs.push(node.points[i] + node.x)
      ys.push(node.points[i + 1] + node.y)
    }
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    return {
      x: minX,
      y: minY,
      width: Math.max(...xs) - minX,
      height: Math.max(...ys) - minY,
    }
  }
  return { x: 0, y: 0, width: 0, height: 0 }
}

// Set top-left x of a node (bbox aware)
function setNodeX(node: NodeConfig, newX: number): Partial<NodeConfig> {
  const bbox = getNodeBBox(node)
  const dx = newX - bbox.x
  return { x: node.x + dx } as Partial<NodeConfig>
}

function setNodeY(node: NodeConfig, newY: number): Partial<NodeConfig> {
  const bbox = getNodeBBox(node)
  const dy = newY - bbox.y
  return { y: node.y + dy } as Partial<NodeConfig>
}

// Hook wrapper for async image loading for KonvaImage
function useImage(src: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!src) {
      setImg(null)
      return
    }
    const image = new window.Image()
    image.crossOrigin = 'anonymous'
    let cancelled = false
    image.onload = () => {
      if (!cancelled) setImg(image)
    }
    image.onerror = () => {
      if (!cancelled) setImg(null)
    }
    image.src = src
    return () => {
      cancelled = true
    }
  }, [src])
  return img
}

interface ImageNodeProps {
  node: Extract<NodeConfig, { type: 'image' }>
  onSelect: (e: Konva.KonvaEventObject<Event>) => void
  onChange: (patch: Partial<NodeConfig>) => void
  shapeRef: (n: Konva.Node | null) => void
  onTransform?: (e: Konva.KonvaEventObject<Event>) => void
  locked?: boolean
}

function ImageNode({ node, onSelect, onChange, shapeRef, onTransform, locked }: ImageNodeProps) {
  const image = useImage(node.src)
  const localRef = useRef<Konva.Image>(null)
  useEffect(() => {
    shapeRef(localRef.current)
    return () => shapeRef(null)
  }, [shapeRef])
  return (
    <KonvaImage
      ref={localRef}
      id={node.id}
      image={image ?? undefined}
      x={node.x}
      y={node.y}
      width={node.width}
      height={node.height}
      rotation={node.rotation}
      draggable={!locked}
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => {
        onChange({ x: e.target.x(), y: e.target.y() })
      }}
      onTransform={onTransform}
      onTransformEnd={(e) => {
        const n = e.target
        const sx = n.scaleX()
        const sy = n.scaleY()
        const newWidth = Math.max(4, n.width() * sx)
        const newHeight = Math.max(4, n.height() * sy)
        n.scaleX(1)
        n.scaleY(1)
        onChange({
          x: n.x(),
          y: n.y(),
          width: newWidth,
          height: newHeight,
          rotation: n.rotation(),
        })
      }}
    />
  )
}

const SNAP_THRESHOLD = 6

export const LabelCanvas = forwardRef<LabelCanvasHandle, LabelCanvasProps>(
  function LabelCanvas(
    {
      template,
      variableValues,
      activeTool,
      labelProfile,
      displayOrientation,
      onCanvasChange,
      onBitmapUpdate,
      onSelectionChange,
      onNodesChange,
      onToolUsed,
      onImageImportError,
      onPdfFileSelected,
      onHistoryStateChange,
    },
    ref
  ) {
    const dims = useMemo(
      () => getCanvasDims(labelProfile, displayOrientation),
      [labelProfile, displayOrientation]
    )

    const effectivePrintDir = getEffectivePrintDirection(labelProfile, displayOrientation)

    const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
      w: dims.w + 48,
      h: dims.h + 48,
    })
    const [camera, setCamera] = useState<CameraState>(() =>
      computeFitCamera({ w: dims.w + 48, h: dims.h + 48 }, dims)
    )
    const zoom = camera.scale
    const [panMode, setPanMode] = useState(false)
    const [isSpacePressed, setIsSpacePressed] = useState(false)
    const [isPanning, setIsPanning] = useState(false)
    const isPanActive = panMode || isSpacePressed || isPanning
    const [canUndo, setCanUndo] = useState(false)
    const [canRedo, setCanRedo] = useState(false)
    const [pendingCodePlacement, setPendingCodePlacement] = useState<{
      type: 'qr' | 'barcode'
      x: number
      y: number
      value: string
    } | null>(null)

    const [nodes, setNodes] = useState<NodeConfig[]>(() =>
      parseCanvasJson(template.canvas_json)
    )
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
    const [editingValue, setEditingValue] = useState<string>('')
    const textareaRef = useRef<HTMLTextAreaElement | null>(null)
    const [textareaStyle, setTextareaStyle] = useState<CSSProperties>({})
    const fileInputRef = useRef<HTMLInputElement | null>(null)
    const pendingImagePosRef = useRef<{ x: number; y: number } | null>(null)
    const pendingManualIconUploadRef = useRef<ManualIconUploadOptions | undefined>(undefined)

    const stageRef = useRef<Konva.Stage | null>(null)
    const layerRef = useRef<Konva.Layer | null>(null)
    const guideLayerRef = useRef<Konva.Layer | null>(null)
    const overlayLayerRef = useRef<Konva.Layer | null>(null)
    const backgroundLayerRef = useRef<Konva.Layer | null>(null)
    const renderingRef = useRef(false)
    const renderQueuedRef = useRef(false)
    const stageLockRef = useRef(createSerialLock())
    const transformerRef = useRef<Konva.Transformer | null>(null)
    const nodeRefs = useRef<Map<string, Konva.Node>>(new Map())
    const nodeRefRegistryRef = useRef<NodeRefRegistry<Konva.Node> | null>(null)
    if (!nodeRefRegistryRef.current) {
      nodeRefRegistryRef.current = createNodeRefRegistry(nodeRefs.current)
    }
    const b1PreparedImageCacheRef = useRef<B1PreparedImageCache<HTMLCanvasElement> | null>(null)
    if (!b1PreparedImageCacheRef.current) {
      b1PreparedImageCacheRef.current = createLabelB1PreparedImageCache()
    }
    const dynamicCodeImageCacheRef = useRef<DynamicCodeImageCache<HTMLImageElement> | null>(null)
    if (!dynamicCodeImageCacheRef.current) {
      dynamicCodeImageCacheRef.current = createDynamicCodeImageCache<HTMLImageElement>()
    }
    const textMeasureCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const textMeasureCtxRef = useRef<CanvasRenderingContext2D | null>(null)
    const copiedNodesRef = useRef<NodeConfig[]>([])
    const activeDragIdRef = useRef<string | null>(null)

    const mountedRef = useRef(true)
    const prevTemplateIdRef = useRef(template.id)
    const prevNodesRef = useRef(nodes)
    const prevVariableValuesRef = useRef(variableValues)
    const prevLayoutRef = useRef({
      profileId: labelProfile.id,
      orientation: displayOrientation,
    })
    const renderBitmapRef = useRef<() => Promise<void>>(async () => {})
    const renderControllerRef = useRef<CanvasRenderController | null>(null)
    const lastEmittedCanvasJsonRef = useRef<string | null>(null)
    const nodeRegenControllerRef = useRef<NodeRegenerationController<string> | null>(null)
    if (!nodeRegenControllerRef.current) {
      nodeRegenControllerRef.current = createNodeRegenerationController<string>({
        debounceMs: 120,
        onError: (nodeId, error) => {
          const node = nodesRef.current.find((n) => n.id === nodeId)
          if (
            node?.type === 'barcode' &&
            hasTemplatePlaceholder(node.content ?? '') &&
            !validateBarcodeContent(node.content ?? '', normalizeBarcodeFormat(node.format)).valid
          ) {
            return
          }
          const message = error instanceof Error ? error.message : String(error)
          if (message) {
            onImageImportErrorRef.current(message)
          }
        },
      })
    }
    const cameraSchedulerRef = useRef<CameraFrameScheduler | null>(null)
    const historyRef = useRef<NodeConfig[][]>([])
    const historyIndexRef = useRef(-1)
    const isUndoRedoRef = useRef(false)
    const asyncSrcHistoryRef = useRef<AsyncSrcHistoryTracker<NodeConfig> | null>(null)
    if (!asyncSrcHistoryRef.current) {
      asyncSrcHistoryRef.current = createAsyncSrcHistoryTracker<NodeConfig>(nodes)
    }
    const nodesRef = useRef(nodes)
    const selectedIdsRef = useRef(selectedIds)
    const activeToolRef = useRef(activeTool)
    const variableValuesRef = useRef(variableValues)
    const onCanvasChangeRef = useRef(onCanvasChange)
    const onBitmapUpdateRef = useRef(onBitmapUpdate)
    const onSelectionChangeRef = useRef(onSelectionChange)
    const onNodesChangeRef = useRef(onNodesChange)
    const onToolUsedRef = useRef(onToolUsed)
    const onImageImportErrorRef = useRef(onImageImportError)
    const onPdfFileSelectedRef = useRef(onPdfFileSelected)
    const onHistoryStateChangeRef = useRef(onHistoryStateChange)
    const dimsRef = useRef(dims)
    const viewportSizeRef = useRef(viewportSize)
    const cameraRef = useRef(camera)
    const isAutoFitRef = useRef(true)
    const panModeRef = useRef(panMode)
    const isSpacePressedRef = useRef(isSpacePressed)

    const syncHistoryFlags = useCallback(() => {
      const nextCanUndo = historyIndexRef.current > 0
      const nextCanRedo = historyIndexRef.current < historyRef.current.length - 1
      setCanUndo(nextCanUndo)
      setCanRedo(nextCanRedo)
      onHistoryStateChangeRef.current?.({ canUndo: nextCanUndo, canRedo: nextCanRedo })
    }, [])

    const undoInternal = useCallback(() => {
      if (historyIndexRef.current > 0) {
        nodeRegenControllerRef.current?.cancelAll()
        historyIndexRef.current--
        isUndoRedoRef.current = true
        setNodes(cloneNodesForHistory(historyRef.current[historyIndexRef.current]))
        syncHistoryFlags()
      }
    }, [syncHistoryFlags])

    const redoInternal = useCallback(() => {
      if (historyIndexRef.current < historyRef.current.length - 1) {
        nodeRegenControllerRef.current?.cancelAll()
        historyIndexRef.current++
        isUndoRedoRef.current = true
        setNodes(cloneNodesForHistory(historyRef.current[historyIndexRef.current]))
        syncHistoryFlags()
      }
    }, [syncHistoryFlags])

    if (!cameraSchedulerRef.current) {
      cameraSchedulerRef.current = createCameraFrameScheduler({
        getCurrentCamera: () => cameraRef.current,
        onCommit: (nextCamera) => {
          cameraRef.current = nextCamera
          setCamera(nextCamera)
        },
      })
    }

    const zoomInInternal = useCallback(() => {
      isAutoFitRef.current = false
      cameraSchedulerRef.current?.cancel()
      const vp = viewportSizeRef.current
      setCamera((prev) =>
        zoomCameraAtPoint(prev, { x: vp.w / 2, y: vp.h / 2 }, prev.scale * ZOOM_BUTTON_STEP)
      )
    }, [])

    const zoomOutInternal = useCallback(() => {
      isAutoFitRef.current = false
      cameraSchedulerRef.current?.cancel()
      const vp = viewportSizeRef.current
      setCamera((prev) =>
        zoomCameraAtPoint(prev, { x: vp.w / 2, y: vp.h / 2 }, prev.scale / ZOOM_BUTTON_STEP)
      )
    }, [])

    const resetZoomInternal = useCallback(() => {
      isAutoFitRef.current = false
      cameraSchedulerRef.current?.cancel()
      setCamera(computeCenteredCamera(viewportSizeRef.current, dimsRef.current, 1))
    }, [])

    const fitToViewInternal = useCallback(() => {
      isAutoFitRef.current = true
      cameraSchedulerRef.current?.cancel()
      setCamera(computeFitCamera(viewportSizeRef.current, dimsRef.current))
    }, [])

    const panByInternal = useCallback((dx: number, dy: number) => {
      isAutoFitRef.current = false
      cameraSchedulerRef.current?.cancel()
      setCamera((prev) => {
        const next = panCamera(prev, dx, dy)
        cameraRef.current = next
        return next
      })
    }, [])

    useEffect(() => {
      nodesRef.current = nodes
    }, [nodes])
    useEffect(() => {
      const tracker = asyncSrcHistoryRef.current!
      if (isUndoRedoRef.current) {
        isUndoRedoRef.current = false
        tracker.reset(nodes)
        syncHistoryFlags()
        return
      }
      if (tracker.consumeHistorySkip(nodes)) {
        const activeSnapshot = historyRef.current[historyIndexRef.current]
        if (activeSnapshot) {
          historyRef.current[historyIndexRef.current] = tracker.syncActiveHistorySnapshot(
            activeSnapshot,
            nodes
          )
        }
        return
      }
      historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1)
      historyRef.current.push(cloneNodesForHistory(nodes))
      historyIndexRef.current = historyRef.current.length - 1
      if (historyRef.current.length > 50) {
        historyRef.current.shift()
        historyIndexRef.current--
      }
      syncHistoryFlags()
    }, [nodes, syncHistoryFlags])
    useEffect(() => {
      selectedIdsRef.current = selectedIds
    }, [selectedIds])
    useEffect(() => {
      activeToolRef.current = activeTool
    }, [activeTool])
    useEffect(() => {
      onCanvasChangeRef.current = onCanvasChange
    }, [onCanvasChange])
    useEffect(() => {
      onBitmapUpdateRef.current = onBitmapUpdate
    }, [onBitmapUpdate])
    useEffect(() => {
      onSelectionChangeRef.current = onSelectionChange
    }, [onSelectionChange])
    useEffect(() => {
      onNodesChangeRef.current = onNodesChange
    }, [onNodesChange])
    useEffect(() => {
      onToolUsedRef.current = onToolUsed
    }, [onToolUsed])
    useEffect(() => {
      onImageImportErrorRef.current = onImageImportError
    }, [onImageImportError])
    useEffect(() => {
      onPdfFileSelectedRef.current = onPdfFileSelected
    }, [onPdfFileSelected])
    useEffect(() => {
      onHistoryStateChangeRef.current = onHistoryStateChange
    }, [onHistoryStateChange])
    useEffect(() => {
      dimsRef.current = dims
    }, [dims])
    useEffect(() => {
      viewportSizeRef.current = viewportSize
    }, [viewportSize])
    useEffect(() => {
      cameraRef.current = camera
    }, [camera])
    useEffect(() => {
      panModeRef.current = panMode
    }, [panMode])
    useEffect(() => {
      isSpacePressedRef.current = isSpacePressed
    }, [isSpacePressed])

    // Reload nodes when template id changes (new template loaded without remount)
    useEffect(() => {
      if (prevTemplateIdRef.current === template.id) return
      prevTemplateIdRef.current = template.id
      nodeRegenControllerRef.current?.cancelAll()
      b1PreparedImageCacheRef.current?.clear()
      const parsed = parseCanvasJson(template.canvas_json)
      prevNodesRef.current = parsed
      setNodes(parsed)
      setSelectedIds([])
      renderControllerRef.current?.scheduleInitial()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [template.id])

    // Notify selection changes
    useEffect(() => {
      const selected = nodes.filter((n) => selectedIds.includes(n.id))
      onSelectionChangeRef.current(selected)
    }, [selectedIds, nodes])

    // Notify node list changes immediately without waiting for debounced JSON serialization
    useEffect(() => {
      onNodesChangeRef.current?.(nodes)
    }, [nodes])

    // Attach transformer to all selected nodes
    useEffect(() => {
      const transformer = transformerRef.current
      if (!transformer) return
      if (selectedIds.length === 0) {
        transformer.nodes([])
        transformer.getLayer()?.batchDraw()
        return
      }
      const selectedKonvaNodes = selectedIds
        .map((id) => nodeRefs.current.get(id))
        .filter((n): n is Konva.Node => n != null)
      transformer.nodes(selectedKonvaNodes)
      transformer.getLayer()?.batchDraw()
    }, [selectedIds, nodes])

    const renderStageWithVariables = useCallback(
      async (
        vars: Record<string, string>,
        options?: { strictBarcodes?: boolean; referenceDate?: Date }
      ): Promise<{ bitmap: Uint8Array; w: number; h: number } | null> => {
        if (!mountedRef.current) return null
        const stage = stageRef.current
        if (!stage) return null
        const strictBarcodes = options?.strictBarcodes ?? true
        const referenceDate = options?.referenceDate ?? new Date()
        const w = dims.w
        const h = dims.h

        // Index text NodeConfigs by id for O(1) lookups during variable substitution and auto-fit
        const textConfigById = new Map<string, Extract<NodeConfig, { type: 'text' }>>()
        for (const node of nodesRef.current) {
          if (node.type === 'text') {
            textConfigById.set(node.id, node)
          }
        }

        // Prepare text substitutions, auto-fit sizes, and dynamic images BEFORE mutating Konva nodes or layers
        const textPlans: Array<{
          node: Konva.Text
          original: string
          substituted: string
          originalFill: string
          actualFill: string
          originalFontSize: number
          nextFontSize: number
          autoFitConfig?: Extract<NodeConfig, { type: 'text' }>
        }> = []
        let hasAutoFitCandidates = false

        stage.find('Text').forEach((k) => {
          const t = k as Konva.Text
          const original = t.text() ?? ''
          const substituted = applyVariables(original, vars, referenceDate)
          const originalFill = t.fill() as string
          const originalFontSize = t.fontSize()
          const nodeConfig = textConfigById.get(t.id())
          const actualFill = nodeConfig?.fill ?? originalFill
          const shouldAutoFit = Boolean(nodeConfig?.autoFit && substituted.length > 0)
          if (shouldAutoFit) hasAutoFitCandidates = true
          textPlans.push({
            node: t,
            original,
            substituted,
            originalFill,
            actualFill,
            originalFontSize,
            nextFontSize: originalFontSize,
            autoFitConfig: shouldAutoFit ? nodeConfig : undefined,
          })
        })

        if (hasAutoFitCandidates) {
          if (typeof document !== 'undefined' && document.fonts?.ready) {
            try {
              await document.fonts.ready
            } catch {
              // proceed with available font metrics if font readiness rejects
            }
          }
          if (!mountedRef.current) return null
          if (!textMeasureCtxRef.current && typeof document !== 'undefined') {
            textMeasureCanvasRef.current = document.createElement('canvas')
            textMeasureCtxRef.current = textMeasureCanvasRef.current.getContext('2d')
          }
          const measureCtx = textMeasureCtxRef.current
          if (measureCtx) {
            for (const plan of textPlans) {
              const nodeConfig = plan.autoFitConfig
              if (!nodeConfig) continue
              const boxWidth = nodeConfig.width
              const boxHeight =
                nodeConfig.heightMode === 'manual' && nodeConfig.height
                  ? nodeConfig.height
                  : Math.max(0, h - Math.max(0, nodeConfig.y))
              if (boxWidth <= 0 || boxHeight <= 0) continue
              const minFontSize = clampAutoFitMinFontSize(nodeConfig.minFontSize, nodeConfig.fontSize)
              const fitResult = suggestTextFit(
                plan.substituted,
                { width: boxWidth, height: boxHeight },
                {
                  fontSize: nodeConfig.fontSize,
                  fontFamily: nodeConfig.fontFamily || 'Arial',
                  fontStyle: nodeConfig.fontStyle || 'normal',
                  lineHeightMultiplier: 1,
                },
                (value, fontSize, current) => {
                  measureCtx.font = `${current.fontStyle} ${fontSize}px ${current.fontFamily}`
                  return measureCtx.measureText(value).width
                },
                minFontSize,
              )
              if (fitResult.status === 'fit') {
                plan.nextFontSize = fitResult.fontSize
              } else if (fitResult.status === 'impossible') {
                plan.nextFontSize = fitResult.minimumFontSize
              }
            }
          }
        }

        const pendingImageSwaps: Array<{ node: Konva.Image; nextImage: CanvasImageSource }> = []

        const qrBarcodeSwaps = nodesRef.current
          .filter((n): n is Extract<NodeConfig, { type: 'qr' }> | Extract<NodeConfig, { type: 'barcode' }> =>
            n.type === 'qr' || n.type === 'barcode'
          )
          .map(async (n) => {
            const resolved = applyVariables(n.content ?? '', vars, referenceDate)
            if (n.type === 'barcode' && strictBarcodes) {
              if (hasTemplatePlaceholder(resolved)) {
                throw new Error(`Código de barras contém variável não preenchida: ${resolved}`)
              }
              const validation = validateBarcodeContent(resolved, normalizeBarcodeFormat(n.format))
              if (!validation.valid) {
                throw new Error(validation.message)
              }
            }
            if (resolved === (n.content ?? '')) return
            const konvaNode = nodeRefs.current.get(n.id)
            if (!(konvaNode instanceof Konva.Image)) return
            const fallbackErrorMessage =
              n.type === 'qr'
                ? 'Não foi possível atualizar o QR code para a prévia.'
                : 'Não foi possível atualizar o código de barras para a prévia.'
            const barcodeFormat = n.type === 'barcode' ? normalizeBarcodeFormat(n.format) : undefined
            const barcodeDisplayValue =
              n.type === 'barcode' ? (n.displayValue ?? DEFAULT_BARCODE_DISPLAY_VALUE) : undefined
            const barcodeFontSize = n.type === 'barcode' ? clampBarcodeFontSize(n.fontSize) : undefined
            try {
              const img = await dynamicCodeImageCacheRef.current!.getOrCreate(
                {
                  type: n.type,
                  content: resolved,
                  width: n.width,
                  height: n.height,
                  errorCorrectionLevel: n.type === 'qr' ? n.errorCorrectionLevel : undefined,
                  format: barcodeFormat,
                  displayValue: barcodeDisplayValue,
                  fontSize: barcodeFontSize,
                },
                async () => {
                  const dataUrl =
                    n.type === 'qr'
                      ? await generateQRDataURL(resolved, n.width, n.errorCorrectionLevel)
                      : await generateBarcodeDataURLAsync(resolved, n.width, n.height, {
                          format: barcodeFormat!,
                          displayValue: barcodeDisplayValue!,
                          fontSize: barcodeFontSize!,
                        })
                  return loadImageElement(dataUrl, undefined, fallbackErrorMessage)
                },
              )
              if (!mountedRef.current) return
              pendingImageSwaps.push({ node: konvaNode, nextImage: img })
            } catch (error) {
              const message = error instanceof Error && error.message ? error.message : fallbackErrorMessage
              if (mountedRef.current) {
                onImageImportErrorRef.current(message)
              }
              if (n.type === 'barcode' && strictBarcodes) {
                throw error instanceof Error ? error : new Error(message)
              }
            }
          })

        const preparedImageSwaps = nodesRef.current
          .filter(
            (n): n is Extract<NodeConfig, { type: 'image' }> & { b1Preparation: ImageB1Preparation } =>
              n.type === 'image' && !!n.b1Preparation
          )
          .map(async (n) => {
            const konvaNode = nodeRefs.current.get(n.id)
            if (!(konvaNode instanceof Konva.Image)) return
            try {
              const processed = await b1PreparedImageCacheRef.current!.getOrCreate(n)
              if (!mountedRef.current) return
              pendingImageSwaps.push({ node: konvaNode, nextImage: processed })
            } catch (error) {
              if (mountedRef.current) {
                onImageImportErrorRef.current(error instanceof Error ? error.message : 'Não foi possível preparar a imagem para a prévia B1.')
              }
            }
          })

        const swapResults = await Promise.allSettled([...qrBarcodeSwaps, ...preparedImageSwaps])
        const firstRejection = swapResults.find(
          (result): result is PromiseRejectedResult => result.status === 'rejected'
        )
        if (firstRejection) {
          throw firstRejection.reason
        }
        if (!mountedRef.current) return null

        // Temporarily hide transformer and guides and apply mutations right before export
        const transformer = transformerRef.current
        const transformerWasVisible = transformer?.visible() ?? false
        if (transformer) {
          transformer.visible(false)
        }
        const guideLayer = guideLayerRef.current
        const guideLayerWasVisible = guideLayer?.visible() ?? false
        if (guideLayer) {
          guideLayer.visible(false)
        }
        const bgLayer = backgroundLayerRef.current
        const bgWasVisible = bgLayer?.visible() ?? true
        if (bgLayer) bgLayer.visible(false)
        const overlayLayer = overlayLayerRef.current
        const overlayWasVisible = overlayLayer?.visible() ?? true
        if (overlayLayer) overlayLayer.visible(false)

        const imgRestores: Array<{ node: Konva.Image; original: CanvasImageSource | undefined }> = []
        try {
          for (const plan of textPlans) {
            if (plan.substituted !== plan.original) plan.node.text(plan.substituted)
            if (plan.actualFill !== plan.originalFill) plan.node.fill(plan.actualFill)
            if (plan.nextFontSize !== plan.originalFontSize) plan.node.fontSize(plan.nextFontSize)
          }
          for (const swap of pendingImageSwaps) {
            imgRestores.push({ node: swap.node, original: swap.node.image() as CanvasImageSource | undefined })
            swap.node.image(swap.nextImage)
          }

          const srcCanvas = await konvaStageToCanvas(stage, w, h, 0, 0)
          if (!mountedRef.current) return null

          const imageRegions: ImageDitherRegion[] = nodesRef.current
            .filter((n): n is Extract<NodeConfig, { type: 'image' }> => n.type === 'image' && !n.b1Preparation)
            .map((n) => ({
              x: n.x,
              y: n.y,
              w: n.width,
              h: n.height,
              algorithm: n.ditherAlgorithm ?? 'threshold',
              threshold: n.ditherThreshold ?? 128,
            }))
            .filter((r) => r.algorithm !== 'threshold' || r.threshold !== 128)
          const { bitmap } = canvasTo1BitBitmap(srcCanvas, w, h, imageRegions)

          if (!mountedRef.current) return null
          return { bitmap, w, h }
        } finally {
          // Restore without painting temporary batch state to the live editor
          for (const plan of textPlans) {
            plan.node.text(plan.original)
            plan.node.fill(plan.originalFill)
            plan.node.fontSize(plan.originalFontSize)
          }
          for (const { node, original } of imgRestores) {
            node.image(original)
          }
          if (transformer && transformerWasVisible) {
            transformer.visible(true)
          }
          if (guideLayer && guideLayerWasVisible) {
            guideLayer.visible(true)
          }
          if (overlayLayer) overlayLayer.visible(overlayWasVisible)
          if (bgLayer) bgLayer.visible(bgWasVisible)
        }
      },
      [dims, labelProfile.id, displayOrientation]
    )

    const renderBitmap = useCallback(async () => {
      if (!mountedRef.current) return
      if (!stageRef.current) return
      if (renderingRef.current) {
        renderQueuedRef.current = true
        return
      }
      renderingRef.current = true
      try {
        const result = await stageLockRef.current(async () => {
          if (!mountedRef.current) return null
          const vars = { ...variableValuesRef.current }
          const rendered = await renderStageWithVariables(vars, { strictBarcodes: false })
          if (!rendered || !mountedRef.current) return null
          return { ...rendered, vars }
        })
        if (result && mountedRef.current) {
          onBitmapUpdateRef.current(result.bitmap, result.w, result.h, {
            templateId: template.id,
            variableValues: result.vars,
          })
        }
      } finally {
        renderingRef.current = false
        if (mountedRef.current && renderQueuedRef.current) {
          renderQueuedRef.current = false
          void renderBitmap()
        } else {
          renderQueuedRef.current = false
        }
      }
    }, [renderStageWithVariables, template.id])

    const renderBitmapForVariables = useCallback(
      async (
        vars: Record<string, string>,
        options?: { referenceDate?: Date }
      ): Promise<{ bitmap: Uint8Array; w: number; h: number }> => {
        const requestedVars = { ...vars }
        return stageLockRef.current(async () => {
          if (!mountedRef.current) {
            throw new Error('The label canvas is no longer mounted')
          }
          const rendered = await renderStageWithVariables(requestedVars, {
            referenceDate: options?.referenceDate,
          })
          if (!rendered || !mountedRef.current) {
            throw new Error('The label canvas could not render the preview')
          }
          return rendered
        })
      },
      [renderStageWithVariables]
    )

    renderBitmapRef.current = renderBitmap

    if (!renderControllerRef.current) {
      renderControllerRef.current = createCanvasRenderController({
        nodeDebounceMs: 300,
        variableDebounceMs: 150,
        layoutDebounceMs: 50,
        getFontsReady: () => document.fonts?.ready,
        onEmitCanvasChange: () => {
          if (!mountedRef.current) return
          const data: CanvasData = {
            version: 1,
            nodes: nodesRef.current,
          }
          const json = JSON.stringify(data)
          lastEmittedCanvasJsonRef.current = json
          onCanvasChangeRef.current(json)
        },
        renderBitmap: () => renderBitmapRef.current(),
      })
    }

    const scheduleUpdate = useCallback(() => {
      renderControllerRef.current?.scheduleChange({
        reason: 'nodes',
        emitCanvasChange: true,
      })
    }, [])

    // Unified mount/unmount lifecycle: runs one initial render after fonts settle
    useEffect(() => {
      mountedRef.current = true
      const controller = renderControllerRef.current!
      const regenController = nodeRegenControllerRef.current!
      regenController.mount()
      controller.mount()
      return () => {
        mountedRef.current = false
        renderQueuedRef.current = false
        controller.dispose()
        regenController.dispose()
        cameraSchedulerRef.current?.cancel()
        b1PreparedImageCacheRef.current?.clear()
        dynamicCodeImageCacheRef.current?.clear()
        textMeasureCanvasRef.current = null
        textMeasureCtxRef.current = null
        nodeRefRegistryRef.current?.clear()
      }
    }, [])

    // Coalesce subsequent node edits into a single debounced emit + bitmap render
    useEffect(() => {
      if (prevNodesRef.current === nodes) return
      prevNodesRef.current = nodes
      renderControllerRef.current?.scheduleChange({
        reason: 'nodes',
        emitCanvasChange: true,
      })
    }, [nodes])

    // Coalesce subsequent variable preview edits (debounced to avoid keystroke bursts)
    useEffect(() => {
      variableValuesRef.current = variableValues
      if (prevVariableValuesRef.current === variableValues) return
      prevVariableValuesRef.current = variableValues
      renderControllerRef.current?.scheduleChange({
        reason: 'variables',
      })
    }, [variableValues])

    // Coalesce subsequent orientation or label profile changes
    useEffect(() => {
      if (
        prevLayoutRef.current.profileId === labelProfile.id &&
        prevLayoutRef.current.orientation === displayOrientation
      ) {
        return
      }
      prevLayoutRef.current = {
        profileId: labelProfile.id,
        orientation: displayOrientation,
      }
      renderControllerRef.current?.scheduleChange({
        reason: 'layout',
      })
    }, [displayOrientation, labelProfile.id])

    const updateNode = useCallback((id: string, patch: Partial<NodeConfig>) => {
      setNodes((prev) =>
        prev.map((n) => (n.id === id ? ({ ...n, ...patch } as NodeConfig) : n))
      )
      const currentNode = nodesRef.current.find((n) => n.id === id)
      if (!currentNode) return
      const regenSpec = getCodeNodeRegenerationSpec(
        currentNode,
        patch as Record<string, unknown>
      )
      if (!regenSpec) return
      nodeRegenControllerRef.current?.schedule(
        id,
        () =>
          regenSpec.type === 'qr'
            ? generateQRDataURL(regenSpec.content, regenSpec.width, regenSpec.errorCorrectionLevel)
            : generateBarcodeDataURLAsync(regenSpec.content, regenSpec.width, regenSpec.height, {
                format: regenSpec.format,
                displayValue: regenSpec.displayValue,
                fontSize: regenSpec.fontSize,
              }),
        (src) => {
          setNodes((prev) => asyncSrcHistoryRef.current!.applyAsyncSrc(prev, id, src))
        }
      )
    }, [])

    const startEdit = useCallback((id: string) => {
      const node = nodes.find((n) => n.id === id)
      if (!node || node.type !== 'text') return
      setEditingNodeId(id)
      setEditingValue(node.text ?? '')
    }, [nodes])

    const commitEdit = useCallback(() => {
      if (!editingNodeId) return
      updateNode(editingNodeId, { text: editingValue })
      setEditingNodeId(null)
    }, [editingNodeId, editingValue, updateNode])

    const cancelEdit = useCallback(() => {
      setEditingNodeId(null)
    }, [])

    useEffect(() => {
      if (!editingNodeId) return
      const stage = stageRef.current
      if (!stage) return
      const konvaNode = stage.findOne('#' + editingNodeId) as Konva.Text | undefined
      if (!konvaNode) return
      const stageRect = stage.container().getBoundingClientRect()
      const absPos = konvaNode.getAbsolutePosition()
      const w = Math.max(konvaNode.width() * camera.scale, 60)
      const h = Math.max(konvaNode.height() * camera.scale, konvaNode.fontSize() * camera.scale * 1.5)
      const rotation = konvaNode.rotation()
      const rawFill = konvaNode.fill()
      const textFill = typeof rawFill === 'string' && rawFill ? rawFill : '#000000'
      setTextareaStyle({
        position: 'fixed',
        left: stageRect.left + absPos.x,
        top: stageRect.top + absPos.y,
        width: w,
        minHeight: h,
        fontSize: konvaNode.fontSize() * camera.scale,
        fontFamily: konvaNode.fontFamily(),
        fontWeight: konvaNode.fontStyle()?.includes('bold') ? 'bold' : 'normal',
        fontStyle: konvaNode.fontStyle()?.includes('italic') ? 'italic' : 'normal',
        textAlign: konvaNode.align() as CSSProperties['textAlign'],
        color: textFill,
        background: getInlineEditorBackground(textFill),
        border: '1.5px solid rgba(59,130,246,0.8)',
        outline: 'none',
        padding: '0px',
        resize: 'none',
        zIndex: 1000,
        lineHeight: '1.2',
        overflow: 'hidden',
        borderRadius: '2px',
        boxSizing: 'border-box',
        ...(rotation ? { transform: `rotate(${rotation}deg)`, transformOrigin: '0 0' } : {}),
      })
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus()
          textareaRef.current.select()
        }
      }, 0)
    }, [editingNodeId, camera.scale, camera.x, camera.y])

    const registerNodeRef = useCallback((id: string) => {
      return nodeRefRegistryRef.current!.getRefCallback(id)
    }, [])

    useEffect(() => {
      const activeIds = nodes.map((n) => n.id)
      nodeRefRegistryRef.current?.prune(activeIds)
      nodeRegenControllerRef.current?.prune(activeIds)
    }, [nodes])

    const addTextAt = useCallback((x: number, y: number) => {
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'text',
        x,
        y,
        width: 160,
        rotation: 0,
        text: 'Label text',
        fontSize: 24,
        fontStyle: 'normal',
        fontFamily: 'Arial',
        align: 'left',
        fill: '#000000',
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const addRectAt = useCallback((x: number, y: number) => {
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'rect',
        x,
        y,
        width: 80,
        height: 40,
        rotation: 0,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 2,
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const addCircleAt = useCallback((x: number, y: number) => {
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'circle',
        x: x + 30,
        y: y + 30,
        radiusX: 30,
        radiusY: 30,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 2,
        draggable: true,
        rotation: 0,
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const addLineAt = useCallback((x: number, y: number) => {
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'line',
        x,
        y,
        points: [0, 0, 100, 0],
        stroke: '#000000',
        strokeWidth: 2,
        draggable: true,
        rotation: 0,
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const addQRAt = useCallback(async (x: number, y: number, content: string) => {
      const dataUrl = await generateQRDataURL(content, 80, 'M')
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'qr',
        x,
        y,
        width: 80,
        height: 80,
        rotation: 0,
        content,
        src: dataUrl,
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const addImageAt = useCallback(async (
      x: number,
      y: number,
      dataUrl: string,
      iconGeneration?: IconGenerationMetadata,
    ) => {
      return new Promise<string>((resolve, reject) => {
        const img = new window.Image()
        img.onload = () => {
          const naturalW = img.naturalWidth || img.width || 100
          const naturalH = img.naturalHeight || img.height || 100
          const maxW = 100
          let w = naturalW
          let h = naturalH
          if (w > maxW) {
            const ratio = maxW / w
            w = maxW
            h = Math.max(1, Math.round(naturalH * ratio))
          }
          const id = genId()
          const newNode = attachIconGenerationMetadata({
            id,
            type: 'image',
            x,
            y,
            width: w,
            height: h,
            rotation: 0,
            src: dataUrl,
          }, iconGeneration) as NodeConfig
          setNodes((prev) => [...prev, newNode])
          setSelectedIds([id])
          resolve(id)
        }
        img.onerror = () => reject(new Error('Image failed to load'))
        img.src = dataUrl
      })
      }, [])

    const addBarcodeAt = useCallback(async (x: number, y: number, content: string) => {
      const format = DEFAULT_BARCODE_FORMAT
      const displayValue = DEFAULT_BARCODE_DISPLAY_VALUE
      const fontSize = DEFAULT_BARCODE_FONT_SIZE
      const dataUrl = await generateBarcodeDataURLAsync(content, 120, 40, {
        format,
        displayValue,
        fontSize,
      })
      const id = genId()
      const newNode: NodeConfig = {
        id,
        type: 'barcode',
        x,
        y,
        width: 120,
        height: 40,
        rotation: 0,
        content,
        src: dataUrl,
        format,
        displayValue,
        fontSize,
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedIds([id])
      return id
    }, [])

    const deleteSelectedInternal = useCallback(() => {
      const ids = selectedIdsRef.current
      if (ids.length === 0) return
      ids.forEach((id) => nodeRegenControllerRef.current?.cancel(id))
      setNodes((prev) => prev.filter((n) => !ids.includes(n.id)))
      setSelectedIds([])
    }, [])

    const copySelectedInternal = useCallback(() => {
      const ids = selectedIdsRef.current
      const selected = nodesRef.current.filter((n) => ids.includes(n.id))
      if (selected.length === 0) return
      copiedNodesRef.current = JSON.parse(JSON.stringify(selected)) as NodeConfig[]
    }, [])

    const pasteSelectedInternal = useCallback(() => {
      const copies = copiedNodesRef.current
      if (!copies || copies.length === 0) return
      const newNodes: NodeConfig[] = copies.map((c) => {
        const clone = JSON.parse(JSON.stringify(c)) as NodeConfig
        clone.id = genId()
        clone.x = (clone.x ?? 0) + 15
        clone.y = (clone.y ?? 0) + 15
        return clone
      })
      setNodes((prev) => [...prev, ...newNodes])
      setSelectedIds(newNodes.map((n) => n.id))
    }, [])

    const alignSelectedInternal = useCallback((direction: AlignDirection) => {
      const ids = selectedIdsRef.current
      if (ids.length < 2) return
      const targets = nodesRef.current.filter((n) => ids.includes(n.id))
      if (targets.length < 2) return

      const bboxes = targets.map((n) => ({ node: n, bbox: getNodeBBox(n) }))
      const lefts = bboxes.map((b) => b.bbox.x)
      const rights = bboxes.map((b) => b.bbox.x + b.bbox.width)
      const tops = bboxes.map((b) => b.bbox.y)
      const bottoms = bboxes.map((b) => b.bbox.y + b.bbox.height)
      const centersX = bboxes.map((b) => b.bbox.x + b.bbox.width / 2)
      const centersY = bboxes.map((b) => b.bbox.y + b.bbox.height / 2)

      const minLeft = Math.min(...lefts)
      const maxRight = Math.max(...rights)
      const minTop = Math.min(...tops)
      const maxBottom = Math.max(...bottoms)
      const avgCenterX = centersX.reduce((a, b) => a + b, 0) / centersX.length
      const avgCenterY = centersY.reduce((a, b) => a + b, 0) / centersY.length

      setNodes((prev) =>
        prev.map((n) => {
          if (!ids.includes(n.id)) return n
          const bbox = getNodeBBox(n)
          let patch: Partial<NodeConfig> = {}
          switch (direction) {
            case 'left':
              patch = setNodeX(n, minLeft)
              break
            case 'right':
              patch = setNodeX(n, maxRight - bbox.width)
              break
            case 'center-h':
              patch = setNodeX(n, avgCenterX - bbox.width / 2)
              break
            case 'top':
              patch = setNodeY(n, minTop)
              break
            case 'bottom':
              patch = setNodeY(n, maxBottom - bbox.height)
              break
            case 'middle-v':
              patch = setNodeY(n, avgCenterY - bbox.height / 2)
              break
          }
          return { ...n, ...patch } as NodeConfig
        })
      )
    }, [])

    const alignToDocumentInternal = useCallback((direction: AlignDocDirection) => {
      const ids = selectedIdsRef.current
      if (ids.length === 0) return
      const targets = nodesRef.current.filter((n) => ids.includes(n.id))
      if (targets.length === 0) return

      setNodes((prev) =>
        prev.map((n) => {
          if (!ids.includes(n.id)) return n
          let patch: Partial<NodeConfig> = {}
          if (n.type === 'circle') {
            switch (direction) {
              case 'left':
                patch = { x: n.radiusX }
                break
              case 'center-h':
                patch = { x: dims.w / 2 }
                break
              case 'right':
                patch = { x: dims.w - n.radiusX }
                break
              case 'top':
                patch = { y: n.radiusY }
                break
              case 'middle-v':
                patch = { y: dims.h / 2 }
                break
              case 'bottom':
                patch = { y: dims.h - n.radiusY }
                break
            }
          } else {
            const bbox = getNodeBBox(n)
            switch (direction) {
              case 'left':
                patch = setNodeX(n, 0)
                break
              case 'center-h':
                patch = setNodeX(n, (dims.w - bbox.width) / 2)
                break
              case 'right':
                patch = setNodeX(n, dims.w - bbox.width)
                break
              case 'top':
                patch = setNodeY(n, 0)
                break
              case 'middle-v':
                patch = setNodeY(n, (dims.h - bbox.height) / 2)
                break
              case 'bottom':
                patch = setNodeY(n, dims.h - bbox.height)
                break
            }
          }
          return { ...n, ...patch } as NodeConfig
        })
      )
      scheduleUpdate()
    }, [dims, scheduleUpdate])

    const distributeSelectedInternal = useCallback((direction: DistributeDirection) => {
      const ids = selectedIdsRef.current
      if (ids.length < 3) return
      const targets = nodesRef.current.filter((n) => ids.includes(n.id))
      if (targets.length < 3) return

      const bboxes = targets.map((n) => ({ node: n, bbox: getNodeBBox(n) }))

      if (direction === 'horizontal') {
        bboxes.sort((a, b) => a.bbox.x - b.bbox.x)
        const leftmost = bboxes[0].bbox.x
        const totalWidth = bboxes.reduce((sum, b) => sum + b.bbox.width, 0)
        const rightmost = bboxes[bboxes.length - 1].bbox.x + bboxes[bboxes.length - 1].bbox.width
        const gap = (rightmost - leftmost - totalWidth) / (bboxes.length - 1)
        const positions = new Map<string, number>()
        let curX = leftmost
        bboxes.forEach((b) => { positions.set(b.node.id, curX); curX += b.bbox.width + gap })
        setNodes((prev) =>
          prev.map((n) => {
            const newX = positions.get(n.id)
            if (newX === undefined) return n
            return { ...n, ...setNodeX(n, newX) } as NodeConfig
          })
        )
      } else {
        bboxes.sort((a, b) => a.bbox.y - b.bbox.y)
        const topmost = bboxes[0].bbox.y
        const totalHeight = bboxes.reduce((sum, b) => sum + b.bbox.height, 0)
        const bottommost = bboxes[bboxes.length - 1].bbox.y + bboxes[bboxes.length - 1].bbox.height
        const gap = (bottommost - topmost - totalHeight) / (bboxes.length - 1)
        const positions = new Map<string, number>()
        let curY = topmost
        bboxes.forEach((b) => { positions.set(b.node.id, curY); curY += b.bbox.height + gap })
        setNodes((prev) =>
          prev.map((n) => {
            const newY = positions.get(n.id)
            if (newY === undefined) return n
            return { ...n, ...setNodeY(n, newY) } as NodeConfig
          })
        )
      }
    }, [])

    const moveToFrontInternal = useCallback((id: string) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id)
        if (idx < 0 || idx === prev.length - 1) return prev
        const next = prev.slice()
        const [item] = next.splice(idx, 1)
        next.push(item)
        return next
      })
    }, [])

    const moveToBackInternal = useCallback((id: string) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id)
        if (idx <= 0) return prev
        const next = prev.slice()
        const [item] = next.splice(idx, 1)
        next.unshift(item)
        return next
      })
    }, [])

    const moveForwardInternal = useCallback((id: string) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id)
        if (idx < 0 || idx === prev.length - 1) return prev
        const next = prev.slice()
        const item = next[idx]
        next[idx] = next[idx + 1]
        next[idx + 1] = item
        return next
      })
    }, [])

    const moveBackwardInternal = useCallback((id: string) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id)
        if (idx <= 0) return prev
        const next = prev.slice()
        const item = next[idx]
        next[idx] = next[idx - 1]
        next[idx - 1] = item
        return next
      })
    }, [])

    const insertActiveToolAtCenterInternal = useCallback((): boolean => {
      const tool = activeToolRef.current
      if (!isPlacementTool(tool)) return false
      const centerX = Math.round(dimsRef.current.w / 2)
      const centerY = Math.round(dimsRef.current.h / 2)

      if (tool === 'text') {
        addTextAt(Math.max(0, Math.round(centerX - 80)), Math.max(0, Math.round(centerY - 12)))
        onToolUsedRef.current()
        return true
      }
      if (tool === 'rect') {
        addRectAt(Math.max(0, Math.round(centerX - 40)), Math.max(0, Math.round(centerY - 20)))
        onToolUsedRef.current()
        return true
      }
      if (tool === 'circle') {
        addCircleAt(Math.max(0, Math.round(centerX - 30)), Math.max(0, Math.round(centerY - 30)))
        onToolUsedRef.current()
        return true
      }
      if (tool === 'line') {
        addLineAt(Math.max(0, Math.round(centerX - 50)), centerY)
        onToolUsedRef.current()
        return true
      }
      if (tool === 'qr') {
        setPendingCodePlacement({
          type: 'qr',
          x: Math.max(0, Math.round(centerX - 40)),
          y: Math.max(0, Math.round(centerY - 40)),
          value: '{{url}}',
        })
        return true
      }
      if (tool === 'barcode') {
        setPendingCodePlacement({
          type: 'barcode',
          x: Math.max(0, Math.round(centerX - 60)),
          y: Math.max(0, Math.round(centerY - 20)),
          value: '{{barcode}}',
        })
        return true
      }
      return false
    }, [addTextAt, addRectAt, addCircleAt, addLineAt])

    useImperativeHandle(ref, () => ({
      addText() {
        addTextAt(20, 20)
      },
      addRect() {
        addRectAt(20, 20)
      },
      addCircle() {
        addCircleAt(20, 20)
      },
      addLine() {
        addLineAt(20, 20)
      },
      async addQR(content: string) {
        await addQRAt(20, 20, content)
      },
      async addBarcode(content: string) {
        await addBarcodeAt(20, 20, content)
      },
      insertActiveToolAtCenter() {
        return insertActiveToolAtCenterInternal()
      },
      deleteSelected() {
        deleteSelectedInternal()
      },
      copySelected() {
        copySelectedInternal()
      },
      pasteSelected() {
        pasteSelectedInternal()
      },
      alignSelected(direction: AlignDirection) {
        alignSelectedInternal(direction)
      },
      distributeSelected(direction: DistributeDirection) {
        distributeSelectedInternal(direction)
      },
      alignToDocument(direction: AlignDocDirection) {
        alignToDocumentInternal(direction)
      },
      getSelectedObject() {
        const ids = selectedIdsRef.current
        if (ids.length === 0) return null
        const selected = nodesRef.current.filter((n) => ids.includes(n.id))
        if (selected.length === 1) return selected[0]
        return selected
      },
      getCanvas() {
        return stageRef.current
      },
      updateSelected(patch: Record<string, unknown>) {
        const ids = selectedIdsRef.current
        if (ids.length !== 1) return
        updateNode(ids[0], patch as Partial<NodeConfig>)
      },
      getNodes() {
        return nodesRef.current
      },
      getSelectedIds() {
        return selectedIdsRef.current
      },
      selectNode(id: string, options?: { toggle?: boolean }) {
        if (options?.toggle) {
          setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((existingId) => existingId !== id) : [...prev, id]
          )
          return
        }
        setSelectedIds([id])
      },
      moveToFront(id: string) {
        moveToFrontInternal(id)
      },
      moveToBack(id: string) {
        moveToBackInternal(id)
      },
      moveForward(id: string) {
        moveForwardInternal(id)
      },
      moveBackward(id: string) {
        moveBackwardInternal(id)
      },
      reorderNodes(fromIndex: number, toIndex: number) {
        setNodes((prev) => {
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= prev.length ||
            toIndex >= prev.length
          ) {
            return prev
          }
          const next = [...prev]
          const [item] = next.splice(fromIndex, 1)
          next.splice(toIndex, 0, item)
          return next
        })
      },
      triggerImageUpload(manualIconUpload?: ManualIconUploadOptions) {
        pendingImagePosRef.current = { x: Math.round(dims.w / 2), y: Math.round(dims.h / 2) }
        pendingManualIconUploadRef.current = manualIconUpload
        const input = fileInputRef.current
        if (!input) return
        input.accept = manualIconUpload?.source === 'chatgpt-manual'
          ? 'image/png,.png'
          : GENERAL_IMAGE_ACCEPT
        input.click()
      },
      addImage(src: string, options?: { b1Preparation?: ImageB1Preparation; iconGeneration?: IconGenerationMetadata }) {
        const ICON_SIZE = 60
        const x = Math.round(dims.w / 2 - ICON_SIZE / 2)
        const y = Math.round(dims.h / 2 - ICON_SIZE / 2)
        fetch(src)
          .then((r) => r.blob())
          .then((blob) => {
            const reader = new FileReader()
            reader.onload = () => {
              const result = reader.result
              if (typeof result !== 'string') return
              const img = new window.Image()
              img.onload = () => {
                const naturalW = img.naturalWidth || ICON_SIZE
                const naturalH = img.naturalHeight || ICON_SIZE
                const scale = Math.min(ICON_SIZE / naturalW, ICON_SIZE / naturalH)
                const w = Math.max(1, Math.round(naturalW * scale))
                const h = Math.max(1, Math.round(naturalH * scale))
                const id = genId()
                const newNode: NodeConfig = {
                  id,
                  type: 'image',
                  x,
                  y,
                  width: w,
                  height: h,
                  rotation: 0,
                  src: result,
                  ...(options?.b1Preparation ? { b1Preparation: options.b1Preparation } : {}),
                  ...(options?.iconGeneration ? { iconGeneration: options.iconGeneration } : {}),
                }
                setNodes((prev) => [...prev, newNode])
                setSelectedIds([id])
              }
              img.src = result
            }
            reader.readAsDataURL(blob)
          })
          .catch(() => {
            // swallow errors; nothing to surface here
          })
      },
      addFullSizeImage(
        dataUrl: string,
        options: {
          width: number
          height: number
          ditherAlgorithm?: DitherAlgorithm
          ditherThreshold?: number
        }
      ) {
        const w = Math.max(1, Math.round(options.width))
        const h = Math.max(1, Math.round(options.height))
        const x = Math.round((dims.w - w) / 2)
        const y = Math.round((dims.h - h) / 2)
        const id = genId()
        const newNode: NodeConfig = {
          id,
          type: 'image',
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          src: dataUrl,
          ...(options.ditherAlgorithm ? { ditherAlgorithm: options.ditherAlgorithm } : {}),
          ...(options.ditherThreshold !== undefined ? { ditherThreshold: options.ditherThreshold } : {}),
        }
        setNodes((prev) => [...prev, newNode])
        setSelectedIds([id])
        return id
      },
      addNodes(newNodes: NodeConfig[]) {
        setNodes((prev) => [...prev, ...newNodes])
        setSelectedIds(newNodes.map((n) => n.id))
      },
      insertDecoration(kind: 'background' | 'frame', newNodes: NodeConfig[]) {
        if (kind === 'background') {
          setNodes((prev) => insertBackground(prev, newNodes))
          setSelectedIds([])
          return
        }
        const framed = insertFrame([], newNodes)
        setNodes((prev) => insertFrame(prev, newNodes))
        setSelectedIds(framed.map((n) => n.id))
      },
      async insertComposedNodes(drafts: LabelCanvasNodeDraft[]) {
        const imageDrafts = drafts.filter((node) => node.type === 'image')
        await Promise.all(imageDrafts.map((node, index) => new Promise<void>((resolve, reject) => {
          const image = new window.Image()
          image.onload = () => {
            if (!image.naturalWidth || !image.naturalHeight) {
              reject(new Error(`O PNG do ícone ${index + 1} não tem dimensões válidas. Exporte novamente como PNG.`))
              return
            }
            resolve()
          }
          image.onerror = () => reject(new Error(`O PNG do ícone ${index + 1} não pôde ser decodificado. Exporte novamente como PNG.`))
          image.src = node.src
        })))

        const usedIds = new Set(nodesRef.current.map((node) => node.id))
        const newNodes: NodeConfig[] = drafts.map((draft) => {
          let id = genId()
          while (usedIds.has(id)) id = genId()
          usedIds.add(id)
          return { ...draft, id } as NodeConfig
        })
        setNodes((prev) => [...prev, ...newNodes])
        setSelectedIds(newNodes.map((node) => node.id))
      },
      undo() {
        undoInternal()
      },
      redo() {
        redoInternal()
      },
      zoomIn() {
        zoomInInternal()
      },
      zoomOut() {
        zoomOutInternal()
      },
      resetZoom() {
        resetZoomInternal()
      },
      fitToView() {
        fitToViewInternal()
      },
      renderBitmapForVariables(vars: Record<string, string>, options?: { referenceDate?: Date }) {
        return renderBitmapForVariables(vars, options)
      },
      flushCanvasChange() {
        lastEmittedCanvasJsonRef.current = null
        const flushed = renderControllerRef.current?.flushCanvasChange() ?? false
        if (!flushed) return null
        const json = lastEmittedCanvasJsonRef.current
        lastEmittedCanvasJsonRef.current = null
        return json
      },
    }))

    // Keyboard shortcuts: copy/paste/delete
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (shouldIgnoreGlobalShortcut(e)) return
        const mod = e.ctrlKey || e.metaKey
        if (mod && e.shiftKey && e.key.toLowerCase() === 'z') {
          redoInternal()
          e.preventDefault()
          return
        }
        if (mod && e.key.toLowerCase() === 'z') {
          undoInternal()
          e.preventDefault()
          return
        }
        if (!mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          if (panModeRef.current) return
          if (selectedIdsRef.current.length === 0) return
          const delta = e.shiftKey ? 10 : 1
          const dx = e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0
          const dy = e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0
          setNodes((prev) =>
            prev.map((n) =>
              selectedIdsRef.current.includes(n.id)
                ? ({ ...n, x: (n.x ?? 0) + dx, y: (n.y ?? 0) + dy } as NodeConfig)
                : n
            )
          )
          e.preventDefault()
          return
        }
        if (mod && e.key.toLowerCase() === 'c') {
          if (window.getSelection()?.toString()) return
          copySelectedInternal()
          e.preventDefault()
          return
        }
        if (mod && e.key.toLowerCase() === 'v') {
          pasteSelectedInternal()
          e.preventDefault()
          return
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selectedIdsRef.current.length === 0) return
          deleteSelectedInternal()
          e.preventDefault()
          return
        }
        if (mod && e.key === ']') {
          const ids = selectedIdsRef.current
          if (ids.length !== 1) return
          moveForwardInternal(ids[0])
          e.preventDefault()
          return
        }
        if (mod && e.key === '[') {
          const ids = selectedIdsRef.current
          if (ids.length !== 1) return
          moveBackwardInternal(ids[0])
          e.preventDefault()
          return
        }
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }, [
      undoInternal,
      redoInternal,
      copySelectedInternal,
      pasteSelectedInternal,
      deleteSelectedInternal,
      moveForwardInternal,
      moveBackwardInternal,
    ])

    // Com outra ferramenta ativa, decorações não arrastam (clique cai no fundo).
    const decorationLocked = (id: string) => activeTool !== 'select' && isDecorationId(id)

    // Selection helpers
    const handleSelectNode = useCallback(
      (id: string, e: Konva.KonvaEventObject<Event>) => {
        // Com outra ferramenta ativa, a decoração conta como fundo: não seleciona.
        if (activeToolRef.current !== 'select' && isDecorationId(id)) return
        const evt = e.evt as unknown as { shiftKey?: boolean }
        const shift = !!evt?.shiftKey
        setSelectedIds((prev) => {
          if (shift) {
            if (prev.includes(id)) return prev.filter((x) => x !== id)
            return [...prev, id]
          }
          return [id]
        })
      },
      []
    )

    // Stage click/mouse-down - deselect or add element by tool
    const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      const mouseEvt = e.evt as MouseEvent
      if (mouseEvt.button === 1 || panModeRef.current || isSpacePressedRef.current) {
        return
      }
      const target = e.target
      const stage = target.getStage()
      // Com outra ferramenta ativa, molduras e fundos contam como o fundo do palco.
      const isBg =
        target === stage ||
        (activeToolRef.current !== 'select' && isDecorationId(target.id()))
      if (!isBg) return

      const tool = activeToolRef.current
      const pos = stage?.getPointerPosition()
      if (!pos) {
        setSelectedIds([])
        return
      }
      const labelPos = screenToLabel(pos, cameraRef.current)
      const x = labelPos.x
      const y = labelPos.y

      if (tool === 'select') {
        setSelectedIds([])
        return
      }

      if (tool === 'text') {
        addTextAt(x, y)
        onToolUsedRef.current()
        return
      }
      if (tool === 'rect') {
        addRectAt(x, y)
        onToolUsedRef.current()
        return
      }
      if (tool === 'circle') {
        addCircleAt(x, y)
        onToolUsedRef.current()
        return
      }
      if (tool === 'line') {
        addLineAt(x, y)
        onToolUsedRef.current()
        return
      }
      if (tool === 'qr') {
        setPendingCodePlacement({ type: 'qr', x, y, value: '{{url}}' })
        return
      }
      if (tool === 'barcode') {
        setPendingCodePlacement({ type: 'barcode', x, y, value: '{{barcode}}' })
        return
      }
    }

    const handleCancelCodePlacement = useCallback(() => {
      setPendingCodePlacement(null)
      onToolUsedRef.current()
    }, [])

    const handleSubmitCodePlacement = useCallback((e: FormEvent) => {
      e.preventDefault()
      if (!pendingCodePlacement) return
      const trimmed = pendingCodePlacement.value.trim()
      if (!trimmed) {
        setPendingCodePlacement(null)
        onToolUsedRef.current()
        return
      }
      const { type, x, y } = pendingCodePlacement
      setPendingCodePlacement(null)
      if (type === 'qr') {
        void addQRAt(x, y, trimmed)
      } else {
        void addBarcodeAt(x, y, trimmed)
      }
      onToolUsedRef.current()
    }, [pendingCodePlacement, addQRAt, addBarcodeAt])


    const handleImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      const pos = pendingImagePosRef.current
      const manualIconUpload = pendingManualIconUploadRef.current
      const isManualIconUpload = manualIconUpload?.source === 'chatgpt-manual'
      const iconGeneration = isManualIconUpload ? manualIconUpload.iconGeneration : undefined
      // Reset input value so same file re-selection re-fires onChange
      e.target.value = ''
      e.target.accept = GENERAL_IMAGE_ACCEPT
      pendingImagePosRef.current = null
      pendingManualIconUploadRef.current = undefined
      if (!file || !pos) return

      if (!isManualIconUpload && isPdfFile(file) && onPdfFileSelectedRef.current) {
        onPdfFileSelectedRef.current(file)
        return
      }

      const readImage = () => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = reader.result
          if (typeof result === 'string') {
            void addImageAt(pos.x, pos.y, result, iconGeneration)
              .then(() => onToolUsedRef.current())
              .catch(() => {
                onImageImportErrorRef.current(
                  isManualIconUpload
                    ? 'O arquivo selecionado não é um PNG válido.'
                    : 'Não foi possível decodificar a imagem selecionada. Verifique se o arquivo é válido.'
                )
              })
          } else {
            onImageImportErrorRef.current(
              isManualIconUpload
                ? 'Não foi possível ler o PNG selecionado.'
                : 'Não foi possível ler a imagem selecionada.'
            )
          }
        }
        reader.onerror = () => {
          onImageImportErrorRef.current(
            isManualIconUpload
              ? 'Não foi possível ler o PNG selecionado.'
              : 'Não foi possível ler a imagem selecionada.'
          )
        }
        reader.readAsDataURL(file)
      }

      if (!isManualIconUpload) {
        readImage()
        return
      }

      const signatureReader = new FileReader()
      signatureReader.onload = () => {
        const signature = signatureReader.result instanceof ArrayBuffer
          ? new Uint8Array(signatureReader.result)
          : new Uint8Array()
        if (!hasPngSignature(signature)) {
          onImageImportError('Selecione um arquivo PNG válido para importar o ícone.')
          return
        }
        readImage()
      }
      signatureReader.onerror = () => onImageImportError('Não foi possível validar o PNG selecionado.')
      signatureReader.readAsArrayBuffer(file.slice(0, 8))
    }

    // --- Snap guides ---
    const clearGuides = useCallback(() => {
      const gl = guideLayerRef.current
      if (!gl) return
      gl.destroyChildren()
      gl.batchDraw()
    }, [])

    const handleStageDragStart = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
      const dragged = e.target
      if (dragged === stageRef.current) return
      if (dragged.getClassName() === 'Transformer') return
      const id = dragged.id()
      if (id) activeDragIdRef.current = id
    }, [])

    const drawGuide = useCallback((orientation: 'v' | 'h', pos: number) => {
      const gl = guideLayerRef.current
      if (!gl) return
      const invScale = 1 / Math.max(cameraRef.current.scale, MIN_ZOOM)
      const line = new Konva.Line({
        stroke: '#ff3b30',
        strokeWidth: invScale,
        dash: [4 * invScale, 4 * invScale],
        listening: false,
        points:
          orientation === 'v'
            ? [pos, 0, pos, dims.h]
            : [0, pos, dims.w, pos],
      })
      gl.add(line)
    }, [dims.h, dims.w])

    // Returns snap points for a given node in label coordinates
    const getSnapPointsForKonva = (node: Konva.Node): { vertical: number[]; horizontal: number[] } => {
      const x = node.x()
      const y = node.y()
      const cr = node as unknown as { width?: () => number; height?: () => number }
      const w = typeof cr.width === 'function' ? cr.width() : 0
      const h = typeof cr.height === 'function' ? cr.height() : 0
      try {
        const rect = (node as Konva.Shape).getClientRect({
          relativeTo: layerRef.current ?? undefined,
        })
        return {
          vertical: [rect.x, rect.x + rect.width / 2, rect.x + rect.width],
          horizontal: [rect.y, rect.y + rect.height / 2, rect.y + rect.height],
        }
      } catch {
        return {
          vertical: [x, x + w / 2, x + w],
          horizontal: [y, y + h / 2, y + h],
        }
      }
    }

    const handleStageDragMove = useCallback(
      (e: Konva.KonvaEventObject<DragEvent>) => {
        const gl = guideLayerRef.current
        if (!gl) return
        const dragged = e.target
        if (dragged === stageRef.current) return
        if (dragged.getClassName() === 'Transformer') return

        const draggedId = dragged.id()
        if (!draggedId) return

        const ids = selectedIdsRef.current
        const isGroupDrag = ids.includes(draggedId) && ids.length > 1

        // Followers in a group drag skip snap — leader handles all movement
        if (isGroupDrag && draggedId !== activeDragIdRef.current) {
          return
        }

        let snap: { vertical: number[]; horizontal: number[] }

        if (isGroupDrag) {
          // Compute combined bounding box of all selected nodes
          let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity
          ids.forEach((id) => {
            const k = id === draggedId ? dragged : nodeRefs.current.get(id)
            if (!k) return
            try {
              const rect = (k as Konva.Shape).getClientRect({
                relativeTo: layerRef.current ?? undefined,
              })
              gMinX = Math.min(gMinX, rect.x); gMinY = Math.min(gMinY, rect.y)
              gMaxX = Math.max(gMaxX, rect.x + rect.width); gMaxY = Math.max(gMaxY, rect.y + rect.height)
            } catch { /* skip nodes with no valid rect */ }
          })
          snap = {
            vertical: [gMinX, (gMinX + gMaxX) / 2, gMaxX],
            horizontal: [gMinY, (gMinY + gMaxY) / 2, gMaxY],
          }
        } else {
          snap = getSnapPointsForKonva(dragged)
        }

        // Build guide source points from non-selected nodes and canvas edges
        const vSources: number[] = [0, dims.w / 2, dims.w]
        const hSources: number[] = [0, dims.h / 2, dims.h]
        nodesRef.current.forEach((n) => {
          if (n.id === draggedId) return
          if (ids.includes(n.id)) return
          const k = nodeRefs.current.get(n.id)
          if (!k) return
          const snaps = getSnapPointsForKonva(k)
          vSources.push(...snaps.vertical)
          hSources.push(...snaps.horizontal)
        })

        gl.destroyChildren()

        const snapThreshold = Math.max(2, Math.min(10, SNAP_THRESHOLD / cameraRef.current.scale))

        let bestVDelta = 0
        let bestVGuideLine: number | null = null
        let bestVAbs = Infinity
        snap.vertical.forEach((pt) => {
          vSources.forEach((src) => {
            const d = src - pt
            const ad = Math.abs(d)
            if (ad <= snapThreshold && ad < bestVAbs) {
              bestVAbs = ad; bestVDelta = d; bestVGuideLine = src
            }
          })
        })

        let bestHDelta = 0
        let bestHGuideLine: number | null = null
        let bestHAbs = Infinity
        snap.horizontal.forEach((pt) => {
          hSources.forEach((src) => {
            const d = src - pt
            const ad = Math.abs(d)
            if (ad <= snapThreshold && ad < bestHAbs) {
              bestHAbs = ad; bestHDelta = d; bestHGuideLine = src
            }
          })
        })

        if (bestVGuideLine != null) {
          dragged.x(dragged.x() + bestVDelta)
          drawGuide('v', bestVGuideLine)
        }
        if (bestHGuideLine != null) {
          dragged.y(dragged.y() + bestHDelta)
          drawGuide('h', bestHGuideLine)
        }

        // Apply snap delta to all other group members so they stay aligned
        if (isGroupDrag && (bestVGuideLine != null || bestHGuideLine != null)) {
          ids.forEach((id) => {
            if (id === draggedId) return
            const k = nodeRefs.current.get(id)
            if (!k) return
            if (bestVGuideLine != null) k.x(k.x() + bestVDelta)
            if (bestHGuideLine != null) k.y(k.y() + bestHDelta)
          })
        }

        gl.batchDraw()
      },
      [dims.h, dims.w, drawGuide]
    )

    const handleStageDragEnd = useCallback(() => {
      activeDragIdRef.current = null
      clearGuides()
      // Sync all selected nodes' Konva positions back to state (covers followers moved programmatically)
      const ids = selectedIdsRef.current
      if (ids.length > 1) {
        setNodes((prev) =>
          prev.map((n) => {
            if (!ids.includes(n.id)) return n
            const k = nodeRefs.current.get(n.id)
            if (!k) return n
            return { ...n, x: k.x(), y: k.y() } as NodeConfig
          })
        )
      }
    }, [clearGuides])

    const handleNodeTransform = useCallback((e: Konva.KonvaEventObject<Event>) => {
      const gl = guideLayerRef.current
      if (!gl) return
      gl.destroyChildren()

      const n = e.target as Konva.Shape
      const currentW = Math.round(Math.abs(n.width() * n.scaleX()))
      const currentH = Math.round(Math.abs(n.height() * n.scaleY()))
      const wMm = (currentW / 8).toFixed(1)
      const hMm = (currentH / 8).toFixed(1)

      const rect = (n as Konva.Shape).getClientRect({
        relativeTo: layerRef.current ?? undefined,
      })
      const rx = rect.x
      const ry = rect.y
      const invScale = 1 / Math.max(cameraRef.current.scale, MIN_ZOOM)

      const texts = [
        `W  ${currentW}px  ${wMm}mm`,
        `H  ${currentH}px  ${hMm}mm`,
      ]

      const lineH = 13 * invScale
      const pad = 4 * invScale
      const totalH = texts.length * lineH
      const yStart = ry + rect.height + pad + totalH > dims.h ? ry - pad - totalH : ry + rect.height + pad

      texts.forEach((text, i) => {
        const lbl = new Konva.Text({
          text,
          fontSize: 10 * invScale,
          fontFamily: 'monospace',
          fill: '#facc15',
          listening: false,
        })
        gl.add(lbl)
        lbl.x(rx + rect.width / 2 - lbl.width() / 2)
        lbl.y(yStart + i * lineH)
      })
      gl.batchDraw()
    }, [dims.h, dims.w])

    const containerRef = useRef<HTMLDivElement>(null)
    const canvasHintId = useId()

    // Measure canvas container dynamically with ResizeObserver and keep auto-fit synced
    useEffect(() => {
      const el = containerRef.current
      if (!el) return

      const updateViewport = (width: number, height: number) => {
        const nextW = Math.max(1, Math.round(width))
        const nextH = Math.max(1, Math.round(height))
        if (nextW === viewportSizeRef.current.w && nextH === viewportSizeRef.current.h) {
          return
        }
        const nextViewport = { w: nextW, h: nextH }
        viewportSizeRef.current = nextViewport
        setViewportSize(nextViewport)
        if (isAutoFitRef.current) {
          cameraSchedulerRef.current?.cancel()
          setCamera(computeFitCamera(nextViewport, dimsRef.current))
        }
      }

      const initialRect = el.getBoundingClientRect()
      if (initialRect.width > 0 && initialRect.height > 0) {
        const nextViewport = {
          w: Math.max(1, Math.round(initialRect.width)),
          h: Math.max(1, Math.round(initialRect.height)),
        }
        viewportSizeRef.current = nextViewport
        setViewportSize(nextViewport)
        if (isAutoFitRef.current) {
          cameraSchedulerRef.current?.cancel()
          setCamera(computeFitCamera(nextViewport, dimsRef.current))
        }
      }

      if (typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (!entry) return
        updateViewport(entry.contentRect.width, entry.contentRect.height)
      })
      observer.observe(el)
      return () => observer.disconnect()
    }, [])

    // Auto-fit when template, profile, or orientation changes
    useEffect(() => {
      isAutoFitRef.current = true
      cameraSchedulerRef.current?.cancel()
      setCamera(computeFitCamera(viewportSizeRef.current, dims))
    }, [template.id, labelProfile.id, displayOrientation, dims])

    // Spacebar hold to temporarily pan
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code !== 'Space' || e.repeat) return
        if (e.target === containerRef.current && isPlacementTool(activeToolRef.current)) return
        if (shouldIgnoreGlobalShortcut(e)) return
        e.preventDefault()
        setIsSpacePressed(true)
      }
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') {
          setIsSpacePressed(false)
        }
      }
      const onBlur = () => {
        setIsSpacePressed(false)
      }
      window.addEventListener('keydown', onKeyDown)
      window.addEventListener('keyup', onKeyUp)
      window.addEventListener('blur', onBlur)
      return () => {
        window.removeEventListener('keydown', onKeyDown)
        window.removeEventListener('keyup', onKeyUp)
        window.removeEventListener('blur', onBlur)
      }
    }, [])

    // Pointer-anchored wheel zoom, mouse pan (Space-drag / middle-mouse / pan mode), and touch pan/pinch
    useEffect(() => {
      const el = containerRef.current
      if (!el) return
      const scheduler = cameraSchedulerRef.current!

      const onWheel = (e: WheelEvent) => {
        e.preventDefault()
        const rect = el.getBoundingClientRect()
        const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1
        isAutoFitRef.current = false
        scheduler.schedule((prev) => zoomCameraAtPoint(prev, anchor, prev.scale * factor))
      }

      let activeMousePan: { lastX: number; lastY: number } | null = null

      const onMouseDown = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('[role="toolbar"], [data-canvas-ui="true"]')) return
        const isMiddle = e.button === 1
        const isLeftPan = e.button === 0 && (panModeRef.current || isSpacePressedRef.current)
        if (!isMiddle && !isLeftPan) return
        e.preventDefault()
        activeMousePan = { lastX: e.clientX, lastY: e.clientY }
        setIsPanning(true)
      }

      const onWindowMouseMove = (e: MouseEvent) => {
        if (!activeMousePan) return
        const dx = e.clientX - activeMousePan.lastX
        const dy = e.clientY - activeMousePan.lastY
        activeMousePan = { lastX: e.clientX, lastY: e.clientY }
        isAutoFitRef.current = false
        scheduler.schedule((prev) => panCamera(prev, dx, dy))
      }

      const onWindowMouseUp = () => {
        if (!activeMousePan) return
        activeMousePan = null
        setIsPanning(false)
      }

      // Multi-touch pinch-to-zoom + two-finger pan, and single-finger pan in pan mode
      let initialDist = 0
      let initialMidpoint = { x: 0, y: 0 }
      let baseCamera: CameraState = scheduler.getLatestCamera()
      let singleTouchPan: { lastX: number; lastY: number } | null = null

      const getTouchMidpoint = (touches: TouchList) => {
        const rect = el.getBoundingClientRect()
        return {
          x: (touches[0].clientX + touches[1].clientX) / 2 - rect.left,
          y: (touches[0].clientY + touches[1].clientY) / 2 - rect.top,
        }
      }

      const onTouchStart = (e: TouchEvent) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('[role="toolbar"], [data-canvas-ui="true"]')) return
        if (e.touches.length === 2) {
          singleTouchPan = null
          initialDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          )
          initialMidpoint = getTouchMidpoint(e.touches)
          baseCamera = scheduler.getLatestCamera()
          stageRef.current?.stopDrag()
        } else if (e.touches.length === 1 && panModeRef.current) {
          singleTouchPan = {
            lastX: e.touches[0].clientX,
            lastY: e.touches[0].clientY,
          }
          setIsPanning(true)
        }
      }

      const onTouchMove = (e: TouchEvent) => {
        if (e.touches.length === 2 && initialDist > 0) {
          e.preventDefault()
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          )
          const currentMidpoint = getTouchMidpoint(e.touches)
          const scaleRatio = dist / initialDist
          isAutoFitRef.current = false
          scheduler.schedule(pinchCamera(baseCamera, initialMidpoint, currentMidpoint, scaleRatio))
        } else if (e.touches.length === 1 && singleTouchPan && panModeRef.current) {
          e.preventDefault()
          const dx = e.touches[0].clientX - singleTouchPan.lastX
          const dy = e.touches[0].clientY - singleTouchPan.lastY
          singleTouchPan = {
            lastX: e.touches[0].clientX,
            lastY: e.touches[0].clientY,
          }
          isAutoFitRef.current = false
          scheduler.schedule((prev) => panCamera(prev, dx, dy))
        }
      }

      const onTouchEnd = (e: TouchEvent) => {
        if (e.touches.length < 2) {
          initialDist = 0
        }
        if (e.touches.length === 0 && singleTouchPan) {
          singleTouchPan = null
          setIsPanning(false)
        }
      }

      el.addEventListener('wheel', onWheel, { passive: false })
      el.addEventListener('mousedown', onMouseDown)
      window.addEventListener('mousemove', onWindowMouseMove)
      window.addEventListener('mouseup', onWindowMouseUp)
      el.addEventListener('touchstart', onTouchStart, { passive: true })
      el.addEventListener('touchmove', onTouchMove, { passive: false })
      el.addEventListener('touchend', onTouchEnd, { passive: true })
      el.addEventListener('touchcancel', onTouchEnd, { passive: true })
      return () => {
        scheduler.cancel()
        el.removeEventListener('wheel', onWheel)
        el.removeEventListener('mousedown', onMouseDown)
        window.removeEventListener('mousemove', onWindowMouseMove)
        window.removeEventListener('mouseup', onWindowMouseUp)
        el.removeEventListener('touchstart', onTouchStart)
        el.removeEventListener('touchmove', onTouchMove)
        el.removeEventListener('touchend', onTouchEnd)
        el.removeEventListener('touchcancel', onTouchEnd)
      }
    }, [])

    const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      const file = e.dataTransfer.files?.[0]
      if (!file) return
      if (isPdfFile(file)) {
        onPdfFileSelectedRef.current?.(file)
        return
      }
      if (!file.type.startsWith('image/')) return
      const stage = stageRef.current
      if (!stage) return
      const stageRect = stage.container().getBoundingClientRect()
      const labelPos = screenToLabel(
        { x: e.clientX - stageRect.left, y: e.clientY - stageRect.top },
        cameraRef.current
      )
      const x = Math.round(labelPos.x)
      const y = Math.round(labelPos.y)
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') void addImageAt(x, y, reader.result)
      }
      reader.readAsDataURL(file)
    }, [addImageAt])

    const handleContainerKeyDown = useCallback(
      (e: ReactKeyboardEvent<HTMLDivElement>) => {
        if (e.target !== containerRef.current) return
        if (shouldIgnoreGlobalShortcut(e.nativeEvent)) return

        if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
          if (insertActiveToolAtCenterInternal()) {
            e.preventDefault()
          }
          return
        }

        if (
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
        ) {
          if (!panModeRef.current && selectedIdsRef.current.length > 0) return
          const step = e.shiftKey ? PAN_STEP_SHIFT_PX : PAN_STEP_PX
          const dx = e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0
          const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0
          panByInternal(dx, dy)
          e.preventDefault()
        }
      },
      [insertActiveToolAtCenterInternal, panByInternal]
    )

    const invOverlayScale = 1 / Math.max(camera.scale, MIN_ZOOM)

    return (
      <div
        ref={containerRef}
        tabIndex={0}
        role="region"
        aria-label={ptBR.canvasControls.canvasRegionLabel}
        aria-describedby={canvasHintId}
        onKeyDown={handleContainerKeyDown}
        className={`relative flex-1 bg-[#1a1a1a] overflow-hidden touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
          isPanning ? 'cursor-grabbing' : panMode || isSpacePressed ? 'cursor-grab' : ''
        }`}
        onDrop={handleDrop}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
      >
        <p id={canvasHintId} className="sr-only">
          {ptBR.canvasControls.canvasKeyboardHint}
        </p>
        {isPlacementTool(activeTool) && (
          <div
            data-canvas-ui="true"
            className="absolute top-3 left-1/2 -translate-x-1/2 z-20"
          >
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={insertActiveToolAtCenterInternal}
              className="shadow-md whitespace-nowrap text-xs px-3.5 py-1.5"
            >
              {ptBR.canvasControls.insertAtCenter[activeTool]}
            </Button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          name="image-upload"
          accept={GENERAL_IMAGE_ACCEPT}
          style={{ display: 'none' }}
          onChange={handleImageInputChange}
        />
        <Stage
          width={viewportSize.w}
          height={viewportSize.h}
          scaleX={camera.scale}
          scaleY={camera.scale}
          x={camera.x}
          y={camera.y}
          ref={stageRef}
          onMouseDown={handleStageMouseDown}
          onTouchStart={handleStageMouseDown}
          onDragStart={handleStageDragStart}
          onDragMove={handleStageDragMove}
          onDragEnd={handleStageDragEnd}
        >
          <Layer ref={backgroundLayerRef} listening={false}>
              {(() => {
                const isRounded = template.corner_style === 'rounded'
                const CORNER_RADIUS_PX = 12
                const shadowProps = {
                  shadowColor: 'rgba(0,0,0,0.45)',
                  shadowBlur: 18,
                  shadowOffsetY: 4,
                }
                if (labelProfile.type === 'simple') {
                  const r = isRounded ? CORNER_RADIUS_PX : 0
                  return <Rect x={0} y={0} width={dims.w} height={dims.h} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                }
                if (labelProfile.type === 'double') {
                  if (effectivePrintDir === 'top') {
                    const r = isRounded ? CORNER_RADIUS_PX : 0
                    return (<>
                      <Rect x={0} y={0} width={dims.w} height={dims.h / 2} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                      <Rect x={0} y={dims.h / 2} width={dims.w} height={dims.h / 2} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                    </>)
                  } else {
                    const r = isRounded ? CORNER_RADIUS_PX : 0
                    return (<>
                      <Rect x={0} y={0} width={dims.w / 2} height={dims.h} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                      <Rect x={dims.w / 2} y={0} width={dims.w / 2} height={dims.h} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                    </>)
                  }
                }
                // cable
                const r = isRounded ? CORNER_RADIUS_PX : 0
                if (effectivePrintDir === 'left') {
                  const tailH = Math.round(dims.h * 8 / 30)
                  const tailY = Math.round(dims.h / 4 - tailH / 2)
                  return (<>
                    <Rect x={0} y={0} width={dims.w / 2} height={dims.h / 2} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                    <Rect x={0} y={dims.h / 2} width={dims.w / 2} height={dims.h / 2} fill="white" cornerRadius={r} strokeEnabled={false} listening={false} {...shadowProps} />
                    <Rect x={dims.w / 2} y={tailY} width={dims.w / 2} height={tailH} fill="white" cornerRadius={[0, r, r, 0]} strokeEnabled={false} listening={false} {...shadowProps} />
                  </>)
                } else {
                  return (<>
                    <Rect x={0} y={dims.h / 2} width={dims.w} height={dims.h / 2} fill="white" cornerRadius={[0, 0, r, r]} strokeEnabled={false} listening={false} {...shadowProps} />
                    <Rect x={0} y={0} width={dims.w / 2} height={dims.h / 2} fill="white" cornerRadius={[r, 0, 0, r]} strokeEnabled={false} listening={false} {...shadowProps} />
                  </>)
                }
              })()}
            </Layer>
            <Layer
              ref={layerRef}
              listening={!isPanActive}
            >
              {nodes.map((node) => {
                if (node.type === 'text') {
                  return (
                    <Text
                      key={node.id}
                      id={node.id}
                      ref={registerNodeRef(node.id)}
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      {...(node.heightMode === 'manual' && node.height ? { height: node.height } : {})}
                      {...(node.heightMode === 'manual' ? { verticalAlign: node.verticalAlign ?? 'top' } : {})}
                      rotation={node.rotation}
                      text={node.text}
                      fontSize={node.fontSize}
                      fontStyle={node.fontStyle}
                      fontFamily={node.fontFamily}
                      align={node.align}
                      fill={Object.keys(variableValues).some(name => node.text.includes('{{' + name + '}}')) ? VARIABLE_TEXT_HIGHLIGHT_COLOR : node.fill}
                      draggable={!decorationLocked(node.id)}
                      visible={editingNodeId !== node.id}
                      onClick={(e) => handleSelectNode(node.id, e)}
                      onTap={(e) => handleSelectNode(node.id, e)}
                      onDblClick={() => startEdit(node.id)}
                      onDblTap={() => startEdit(node.id)}
                      onDragEnd={(e) => {
                        updateNode(node.id, { x: e.target.x(), y: e.target.y() })
                      }}
                      onTransform={handleNodeTransform}
                      onTransformEnd={(e) => {
                        const n = e.target as Konva.Text
                        const sx = n.scaleX()
                        const newWidth = Math.max(20, n.width() * sx)
                        n.scaleX(1)
                        if (node.heightMode === 'manual') {
                          const newHeight = Math.max(4, n.height() * n.scaleY())
                          n.scaleY(1)
                          updateNode(node.id, {
                            x: n.x(),
                            y: n.y(),
                            width: newWidth,
                            height: newHeight,
                            rotation: n.rotation(),
                          })
                        } else {
                          n.scaleY(1)
                          updateNode(node.id, {
                            x: n.x(),
                            y: n.y(),
                            width: newWidth,
                            rotation: n.rotation(),
                          })
                        }
                        clearGuides()
                      }}
                    />
                  )
                }
                if (node.type === 'rect') {
                  return (
                    <Rect
                      key={node.id}
                      id={node.id}
                      ref={registerNodeRef(node.id)}
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      rotation={node.rotation}
                      fill={node.fill}
                      stroke={node.stroke}
                      strokeWidth={node.strokeWidth}
                      draggable={!decorationLocked(node.id)}
                      onClick={(e) => handleSelectNode(node.id, e)}
                      onTap={(e) => handleSelectNode(node.id, e)}
                      onDragEnd={(e) => {
                        updateNode(node.id, { x: e.target.x(), y: e.target.y() })
                      }}
                      onTransform={handleNodeTransform}
                      onTransformEnd={(e) => {
                        const n = e.target as Konva.Rect
                        const sx = n.scaleX()
                        const sy = n.scaleY()
                        const newWidth = Math.max(4, n.width() * sx)
                        const newHeight = Math.max(4, n.height() * sy)
                        n.scaleX(1)
                        n.scaleY(1)
                        updateNode(node.id, {
                          x: n.x(),
                          y: n.y(),
                          width: newWidth,
                          height: newHeight,
                          rotation: n.rotation(),
                        })
                        clearGuides()
                      }}
                    />
                  )
                }
                if (node.type === 'circle') {
                  return (
                    <Ellipse
                      key={node.id}
                      id={node.id}
                      ref={registerNodeRef(node.id)}
                      x={node.x}
                      y={node.y}
                      radiusX={node.radiusX}
                      radiusY={node.radiusY}
                      fill={node.fill}
                      stroke={node.stroke}
                      strokeWidth={node.strokeWidth}
                      rotation={node.rotation}
                      draggable={!decorationLocked(node.id)}
                      onClick={(e) => handleSelectNode(node.id, e)}
                      onTap={(e) => handleSelectNode(node.id, e)}
                      onDragEnd={(e) => {
                        updateNode(node.id, { x: e.target.x(), y: e.target.y() })
                      }}
                      onTransform={handleNodeTransform}
                      onTransformEnd={(e) => {
                        const n = e.target as Konva.Ellipse
                        const sx = n.scaleX()
                        const sy = n.scaleY()
                        const newRX = Math.max(2, n.radiusX() * sx)
                        const newRY = Math.max(2, n.radiusY() * sy)
                        n.scaleX(1)
                        n.scaleY(1)
                        updateNode(node.id, {
                          x: n.x(),
                          y: n.y(),
                          radiusX: newRX,
                          radiusY: newRY,
                          rotation: n.rotation(),
                        })
                        clearGuides()
                      }}
                    />
                  )
                }
                if (node.type === 'line') {
                  return (
                    <Line
                      key={node.id}
                      id={node.id}
                      ref={registerNodeRef(node.id)}
                      x={node.x}
                      y={node.y}
                      points={node.points}
                      stroke={node.stroke}
                      strokeWidth={node.strokeWidth}
                      rotation={node.rotation}
                      hitStrokeWidth={Math.max(10, node.strokeWidth + 6)}
                      draggable={!decorationLocked(node.id)}
                      onClick={(e) => handleSelectNode(node.id, e)}
                      onTap={(e) => handleSelectNode(node.id, e)}
                      onDragEnd={(e) => {
                        updateNode(node.id, { x: e.target.x(), y: e.target.y() })
                      }}
                      onTransform={handleNodeTransform}
                      onTransformEnd={(e) => {
                        const n = e.target as Konva.Line
                        const sx = n.scaleX()
                        const sy = n.scaleY()
                        const pts = n.points()
                        const newPts: number[] = []
                        for (let i = 0; i < pts.length; i += 2) {
                          newPts.push(pts[i] * sx, pts[i + 1] * sy)
                        }
                        n.scaleX(1)
                        n.scaleY(1)
                        updateNode(node.id, {
                          x: n.x(),
                          y: n.y(),
                          points: newPts,
                          rotation: n.rotation(),
                        })
                        clearGuides()
                      }}
                    />
                  )
                }
                if (node.type === 'image') {
                  return (
                    <ImageNode
                      key={node.id}
                      node={node}
                      onSelect={(e) => handleSelectNode(node.id, e)}
                      onChange={(patch) => updateNode(node.id, patch)}
                      shapeRef={registerNodeRef(node.id)}
                      onTransform={handleNodeTransform}
                      locked={decorationLocked(node.id)}
                    />
                  )
                }
                if (node.type === 'qr' || node.type === 'barcode') {
                  return (
                    <ImageNode
                      key={node.id}
                      node={node as unknown as Extract<NodeConfig, { type: 'image' }>}
                      onSelect={(e) => handleSelectNode(node.id, e)}
                      onChange={(patch) => updateNode(node.id, patch)}
                      shapeRef={registerNodeRef(node.id)}
                      onTransform={handleNodeTransform}
                    />
                  )
                }
                return null
              })}
            </Layer>
            <Layer listening={!isPanActive}>
              <Transformer
                ref={transformerRef}
                rotateEnabled={true}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 5 || newBox.height < 5) return oldBox
                  return newBox
                }}
              />
            </Layer>
            <Layer ref={overlayLayerRef} listening={false}>
              {/* Double label divider */}
              {labelProfile.type === 'double' && (
                effectivePrintDir === 'top' ? (
                  <Line points={[0, dims.h / 2, dims.w, dims.h / 2]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                ) : (
                  <Line points={[dims.w / 2, 0, dims.w / 2, dims.h]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                )
              )}
              {/* Cable label dividers */}
              {labelProfile.type === 'cable' && (
                effectivePrintDir === 'left' ? (<>
                  {(() => { const tailH = Math.round(dims.h * 8 / 30); const tailY = Math.round(dims.h / 4 - tailH / 2); return (<>
                    <Line points={[0, dims.h / 2, dims.w / 2, dims.h / 2]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                    <Line points={[dims.w / 2, tailY, dims.w, tailY]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                    <Line points={[dims.w / 2, tailY + tailH, dims.w, tailY + tailH]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                  </>) })()}
                </>) : (<>
                  <Line points={[dims.w / 2, 0, dims.w / 2, dims.h / 2]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                  <Line points={[0, dims.h / 2, dims.w / 2, dims.h / 2]} stroke="rgba(59,130,246,0.75)" strokeWidth={invOverlayScale} dash={[4 * invOverlayScale, 4 * invOverlayScale]} />
                </>)
              )}
              {/* Print direction indicator */}
              {effectivePrintDir === 'left' ? (
                <Line points={[0, 0, 0, dims.h]} stroke="rgba(59,130,246,0.9)" strokeWidth={2 * invOverlayScale} dash={[]} />
              ) : (
                <Line points={[0, 0, dims.w, 0]} stroke="rgba(59,130,246,0.9)" strokeWidth={2 * invOverlayScale} dash={[]} />
              )}
            </Layer>
            <Layer ref={guideLayerRef} listening={false} />
        </Stage>
        <div
          role="toolbar"
          aria-label={ptBR.canvasControls.toolbarLabel}
          className="absolute bottom-3 right-3 z-20 flex items-center gap-0.5 sm:gap-1 max-w-[calc(100%-1.5rem)] overflow-x-auto rounded-full sm:rounded-lg border border-white/15 bg-[#252526]/95 px-1 py-0.5 sm:p-1 shadow-lg backdrop-blur-sm"
        >
          <IconButton
            onClick={undoInternal}
            disabled={!canUndo}
            title={ptBR.canvasControls.undoTitle}
            aria-label={ptBR.canvasControls.undo}
            className="hidden sm:flex min-w-[44px] min-h-[44px] w-11 h-11 rounded text-gray-200 hover:bg-white/10 hover:text-white touch-manipulation disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon path={mdiUndo} size={0.85} aria-hidden="true" />
          </IconButton>
          <IconButton
            onClick={redoInternal}
            disabled={!canRedo}
            title={ptBR.canvasControls.redoTitle}
            aria-label={ptBR.canvasControls.redo}
            className="hidden sm:flex min-w-[44px] min-h-[44px] w-11 h-11 rounded text-gray-200 hover:bg-white/10 hover:text-white touch-manipulation disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon path={mdiRedo} size={0.85} aria-hidden="true" />
          </IconButton>
          <div className="hidden sm:block w-px h-6 bg-white/15 mx-0.5" aria-hidden="true" />
          <IconButton
            onClick={() => setPanMode((v) => !v)}
            aria-pressed={panMode}
            title={ptBR.canvasControls.panModeTitle}
            aria-label={ptBR.canvasControls.panMode}
            className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded touch-manipulation ${
              panMode
                ? 'bg-accent text-white'
                : 'text-gray-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon path={mdiHandBackRightOutline} size={0.85} aria-hidden="true" />
          </IconButton>
          {panMode && (
            <div className="flex items-center gap-0.5 sm:gap-1" role="group" aria-label={ptBR.canvasControls.panMode}>
              <IconButton
                onClick={(e) => panByInternal(e.shiftKey ? PAN_STEP_SHIFT_PX : PAN_STEP_PX, 0)}
                aria-label={ptBR.canvasControls.panLeft}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded border border-white/15 bg-[#2d2d30] text-gray-100 hover:bg-white/15 hover:text-white touch-manipulation"
              >
                <Icon path={mdiChevronLeft} size={0.85} aria-hidden="true" />
              </IconButton>
              <IconButton
                onClick={(e) => panByInternal(0, e.shiftKey ? PAN_STEP_SHIFT_PX : PAN_STEP_PX)}
                aria-label={ptBR.canvasControls.panUp}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded border border-white/15 bg-[#2d2d30] text-gray-100 hover:bg-white/15 hover:text-white touch-manipulation"
              >
                <Icon path={mdiChevronUp} size={0.85} aria-hidden="true" />
              </IconButton>
              <IconButton
                onClick={(e) => panByInternal(0, -(e.shiftKey ? PAN_STEP_SHIFT_PX : PAN_STEP_PX))}
                aria-label={ptBR.canvasControls.panDown}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded border border-white/15 bg-[#2d2d30] text-gray-100 hover:bg-white/15 hover:text-white touch-manipulation"
              >
                <Icon path={mdiChevronDown} size={0.85} aria-hidden="true" />
              </IconButton>
              <IconButton
                onClick={(e) => panByInternal(-(e.shiftKey ? PAN_STEP_SHIFT_PX : PAN_STEP_PX), 0)}
                aria-label={ptBR.canvasControls.panRight}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded border border-white/15 bg-[#2d2d30] text-gray-100 hover:bg-white/15 hover:text-white touch-manipulation"
              >
                <Icon path={mdiChevronRight} size={0.85} aria-hidden="true" />
              </IconButton>
            </div>
          )}
          <IconButton
            onClick={fitToViewInternal}
            title={ptBR.canvasControls.fitToViewTitle}
            aria-label={ptBR.canvasControls.fitToView}
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full sm:rounded text-gray-200 hover:bg-white/10 hover:text-white touch-manipulation"
          >
            <Icon path={mdiFitToScreenOutline} size={0.85} aria-hidden="true" />
          </IconButton>
          <IconButton
            onClick={zoomOutInternal}
            disabled={zoom <= MIN_ZOOM + 1e-6}
            title={ptBR.canvasControls.zoomOutTitle}
            aria-label={ptBR.canvasControls.zoomOut}
            className="hidden sm:flex min-w-[44px] min-h-[44px] w-11 h-11 rounded text-gray-200 hover:bg-white/10 hover:text-white touch-manipulation disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon path={mdiMagnifyMinusOutline} size={0.85} aria-hidden="true" />
          </IconButton>
          <IconButton
            onClick={resetZoomInternal}
            title={ptBR.canvasControls.resetZoomTitle}
            aria-label={ptBR.canvasControls.resetZoomLabel(Math.round(zoom * 100))}
            className="min-w-[44px] min-h-[44px] h-11 px-2 rounded-full sm:rounded text-xs font-medium tabular-nums text-gray-100 hover:bg-white/10 hover:text-white touch-manipulation"
          >
            {Math.round(zoom * 100)}%
          </IconButton>
          <IconButton
            onClick={zoomInInternal}
            disabled={zoom >= MAX_ZOOM - 1e-6}
            title={ptBR.canvasControls.zoomInTitle}
            aria-label={ptBR.canvasControls.zoomIn}
            className="hidden sm:flex min-w-[44px] min-h-[44px] w-11 h-11 rounded text-gray-200 hover:bg-white/10 hover:text-white touch-manipulation disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon path={mdiMagnifyPlusOutline} size={0.85} aria-hidden="true" />
          </IconButton>
        </div>
        {editingNodeId && (
          <textarea
            ref={textareaRef}
            name="canvas-text-edit"
            aria-label={ptBR.canvasControls.inlineTextEditLabel}
            autoComplete="off"
            style={textareaStyle}
            value={editingValue}
            onChange={(e) => setEditingValue(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); cancelEdit() }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit() }
            }}
          />
        )}
        {pendingCodePlacement && (
          <Modal
            title={
              pendingCodePlacement.type === 'qr'
                ? ptBR.codePlacement.qrTitle
                : ptBR.codePlacement.barcodeTitle
            }
            onClose={handleCancelCodePlacement}
          >
            <form onSubmit={handleSubmitCodePlacement} className="flex flex-col gap-4">
              <Input
                id="canvas-code-content"
                label={ptBR.codePlacement.contentLabel}
                value={pendingCodePlacement.value}
                placeholder={
                  pendingCodePlacement.type === 'qr'
                    ? ptBR.codePlacement.qrPlaceholder
                    : ptBR.codePlacement.barcodePlaceholder
                }
                autoFocus
                onChange={(e) =>
                  setPendingCodePlacement((prev) => (prev ? { ...prev, value: e.target.value } : null))
                }
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={handleCancelCodePlacement}>
                  {ptBR.common.cancel}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!pendingCodePlacement.value.trim()}
                >
                  {ptBR.codePlacement.insert}
                </Button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    )
  }
)
