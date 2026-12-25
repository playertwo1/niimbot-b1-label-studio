import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense, type ChangeEvent } from 'react'
import { useParams, useMatch, useSearchParams, useNavigate } from 'react-router'
import Icon from '@mdi/react'
import { mdiUndo, mdiRedo } from '@mdi/js'
import { wsClient } from './lib/ws-client'
import type { WsEvent, WsStatus } from './lib/ws-client'
import { normalizeRemoteDensity } from './lib/remote-bitmap'
import { discoverLauncherBackendUrl } from './lib/launcher'
import * as db from './lib/db'
import type { Template, Variable } from './types/project'
import {
  CUSTOM_PROFILES_SETTING_KEY,
  DEFAULT_PROFILE_ID,
  getCanvasDims,
  getCustomProfiles,
  getProfileById,
  normalizeB1LabelType,
  replaceCustomProfiles,
} from './types/label'
import type { LabelProfile } from './types/label'
import { useLabelProfiles } from './hooks/useLabelProfiles'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { defaultHtmlForProfile } from './lib/defaults'
import { createDirectRowRenderer, resolveBatchRenderConcurrency } from './lib/batch-render'
import { getPrinterTransportSupport, isPrintCancelledError, printerClient } from './lib/printer-client'
import type { PrinterStatus, PrintOptions } from './lib/printer-client'
import { resolveRfidProfileMatch } from './lib/printer-telemetry'
import { createHydrationGuard } from './lib/hydration-guard'
import { createDraftSaveQueue } from './lib/draft-save-queue'
import { bitmapToPngBase64, pngBase64To1BitBitmap } from './lib/bitmap-utils'
import { DEFAULT_PRINT_HISTORY_LIMIT } from './lib/restore'
import { buildFallbackTemplateForPrintJob } from './lib/print-history'
import { saveJsonFile } from './lib/json-file-save'
import { bitmapToPngBlob, buildLabelPngFilename, savePngFile } from './lib/png-file-save'
import {
  dispatchReviewedBatch,
  dispatchReviewedPrint,
  resolveBatchRowQuantity,
  type ReviewedBatchExecutionControl,
  type ReviewedPrintExecutionControl,
} from './lib/print-confirmation'
import type { ReviewedLabelBitmap } from './lib/print-confirmation'
import { getB1PrepareOptionsFromMaterial, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from './lib/label-renderer'
import { TemplateDropdown } from './components/projects/TemplateDropdown'
import { EmptyWorkspace } from './components/projects/EmptyWorkspace'
import { resolveNextSelectedTemplateId, runStartupTemplateLoad, syncRestoredBackendUrl } from './lib/workspace-state'
import { retryableLazy } from './lib/retryable-lazy'
const TemplateGallery = retryableLazy(() =>
  import('./components/projects/TemplateGallery').then((module) => ({
    default: module.TemplateGallery,
  }))
)
import { shouldIgnoreGlobalShortcut } from './components/ui/useDialogAccessibility'
import { LazyModalBoundary } from './components/ui/LazyModalBoundary'
import { ConfirmDialog } from './components/ui/ConfirmDialog'
import { LabelCanvas } from './components/designer/LabelCanvas'
import type { LabelCanvasHandle, NodeConfig } from './components/designer/LabelCanvas'
import type { PersonalIcon, ImageB1Preparation } from './types/icon'
const QuickLabelModal = retryableLazy(() =>
  import('./components/designer/QuickLabelModal').then((module) => ({
    default: module.QuickLabelModal,
  }))
)
import { ToolSidebar } from './components/designer/ToolSidebar'
import type { Tool } from './components/designer/ToolSidebar'
const IconModal = retryableLazy(() =>
  import('./components/designer/IconModal').then((module) => ({
    default: module.IconModal,
  }))
)
const FrameModal = retryableLazy(() =>
  import('./components/designer/FrameModal').then((module) => ({
    default: module.FrameModal,
  }))
)
const PdfImportModal = retryableLazy(() =>
  import('./components/designer/PdfImportModal').then((module) => ({
    default: module.PdfImportModal,
  }))
)
import type { PdfRasterizedResult } from './lib/pdf-import'
import type { FrameDefinition } from './data/frame-templates'
import { createBackgroundNode, type BackgroundDefinition } from './data/background-node'
import { STARTER_TEMPLATES_COUNT } from './data/starter-templates-meta'
import { getLabelAreas } from './lib/label-areas'
import { placeInAreas } from './lib/decoration-layers'
import { LabelComposeModal } from './components/designer/LabelComposeModal'
import type { IconGenerationMetadata } from './lib/icon-prompt'
import { hasPngSignature, parseLabelComposition, toLabelCanvasNodeDrafts } from './lib/label-compose'
import type { LabelCanvasNodeDraft } from './lib/label-compose'
import { QUICK_LABEL_PROFILE_ID } from './lib/quick-label'
import { AlignPanel } from './components/designer/AlignPanel'
import { DocAlignPanel } from './components/designer/DocAlignPanel'
import type { AlignDocDirection } from './components/designer/DocAlignPanel'
import { PropertiesPanel } from './components/designer/PropertiesPanel'
import { LayerPanel } from './components/designer/LayerPanel'
import { LabelSettings } from './components/designer/LabelSettings'
import { Modal } from './components/ui/Modal'
import { Drawer } from './components/ui/Drawer'
const MaterialSettingsModal = retryableLazy(() =>
  import('./components/settings/MaterialSettingsModal').then((module) => ({
    default: module.MaterialSettingsModal,
  }))
)
import type { MaterialConfig } from './types/material'
import { VariableList } from './components/designer/VariableList'
import {
  CSV_TIMES_COLUMN,
  decodeCsvFileBytes,
  extractTemplatePlaceholders,
  hasTemplateVariablesContent,
  normalizeTabularToCsv,
  parseCsvWithIndex,
  parseRowTimesValue,
  serialize,
  stripCsvControlColumns,
} from './lib/variable-csv'
import { BitmapPreview } from './components/designer/BitmapPreview'
import { ptBR } from './i18n/pt-BR'
import { formatUiError } from './i18n/error-messages'
import { formatB1LabelType, formatDisplayOrientation, formatLabelProfileName } from './i18n/formatters'
const HtmlEditor = lazy(() =>
  import('./components/designer/HtmlEditor').then((module) => ({
    default: module.HtmlEditor,
  }))
)
import { PrinterPanel } from './components/printer/PrinterPanel'
const PrintDialog = retryableLazy(() =>
  import('./components/printer/PrintDialog').then((module) => ({
    default: module.PrintDialog,
  }))
)
import { PrintHistory } from './components/history/PrintHistory'
import { WsStatusDot, SettingsPanel } from './components/settings/SettingsPanel'
const BackupPanel = retryableLazy(() =>
  import('./components/settings/BackupPanel').then((module) => ({
    default: module.BackupPanel,
  }))
)
import { TemplateVersionsModal } from './components/projects/TemplateVersionsModal'
import { SequenceModal } from './components/designer/SequenceModal'
import { DateFieldsModal } from './components/designer/DateFieldsModal'
const PrintBasketModal = retryableLazy(() =>
  import('./components/printer/PrintBasketModal').then((module) => ({
    default: module.PrintBasketModal,
  }))
)
import { FeedbackOverlay } from './components/ui/FeedbackOverlay'
import { StatusText } from './components/ui/StatusText'
import { HeaderOverflowMenu } from './components/ui/HeaderOverflowMenu'
import type { HeaderOverflowMenuItem } from './components/ui/HeaderOverflowMenu'
import type { BasketItem } from './types/print-basket'
import { validateBasketCompatibility, prepareBasketItem, getBasketSummary, type BasketCompatibilityResult } from './lib/print-basket'
import { getPrintPreflightWarnings } from './lib/print-preflight'
import { getEffectivePrintDirection } from './types/label'
import type { SequenceApplyMode } from './types/sequence'
import { applySequenceToRows } from './lib/sequence-generator'

const MOBILE_DRAWER_ID = 'mobile-properties-drawer'

function prepareBitmapForPrintHistory(
  bitmap: Uint8Array,
  width: number,
  height: number,
  options: PrintOptions
): { bitmap: Uint8Array; width: number; height: number } {
  return prepareB1PrintBitmap({
    bitmap,
    width,
    height,
    printDirection: options.printDirection ?? 'top',
    printHalf: options.printHalf ?? 'both',
    calibration: resolveB1CalibrationOffsets(options),
  })
}

type BitmapRenderContext = { templateId: string; variableValues: Record<string, string> }
type ReviewedBitmap = ReviewedLabelBitmap
type ReviewedBatchRow = ReviewedLabelBitmap & { variables: Record<string, string> }
type RemoteReviewReturnContext = {
  templateId: string | null
  variableValues: Record<string, string>
  activePrintRow: number
}
type RemotePrintReview =
  | {
      id: number
      kind: 'variables'
      templateId: string
      rows: Record<string, string>[]
      ready: boolean
      singleMode?: boolean
      source?: string
    }
  | {
      id: number
      kind: 'bitmap'
      templateId: string
      bitmap: Uint8Array
      width: number
      height: number
      density?: number
      ready: boolean
      source?: string
      fallbackTemplate?: Template
      fallbackLabelProfile?: LabelProfile
    }

function sameVariableValues(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key])
}

export function App() {
  const { templateId } = useParams<{ templateId?: string }>()
  const isPreview = !!useMatch('/edit/:templateId/preview')
  const editPrintMatch = useMatch('/edit/:templateId/print')
  const rootPrintMatch = useMatch('/print')
  const isPrint = !!editPrintMatch || !!rootPrintMatch
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const urlVars = useMemo(() => {
    const vars: Record<string, string> = {}
    searchParams.forEach((value, key) => {
      vars[key] = value
    })
    return vars
  }, [searchParams])

  const [templates, setTemplates] = useState<Template[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [loadingTemplates, setLoadingTemplates] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Designer state
  const [variableValues, setVariableValues] = useState<Record<string, string>>({})
  const [printRows, setPrintRows] = useState<Record<string, string>[]>([])
  const [activePrintRow, setActivePrintRow] = useState(0)
  const [bitmap, setBitmap] = useState<Uint8Array | null>(null)
  const [bitmapDims, setBitmapDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [selectedObject, setSelectedObject] = useState<NodeConfig | NodeConfig[] | null>(null)
  const [activeTool, setActiveTool] = useState<Tool>('select')
  const [editorMode, setEditorMode] = useState<'canvas' | 'html'>('canvas')
  const [modeSwitchNotice, setModeSwitchNotice] = useState<string | null>(null)
  const [canvasNodes, setCanvasNodes] = useState<NodeConfig[]>([])
  const [canvasSelectedIds, setCanvasSelectedIds] = useState<string[]>([])
  const [varPaneOpen, setVarPaneOpen] = useState(false)

  useLabelProfiles()

  useEffect(() => {
    void db
      .listMaterialConfigs()
      .then(setMaterialConfigs)
      .catch(() => {})
    void db
      .getSetting(CUSTOM_PROFILES_SETTING_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed: unknown = JSON.parse(raw)
            if (Array.isArray(parsed) && parsed.length > 0 && getCustomProfiles().length === 0) {
              replaceCustomProfiles(parsed)
            }
          } catch {
            // ignore malformed setting
          }
        } else {
          const localProfiles = getCustomProfiles()
          if (localProfiles.length > 0) {
            void db.setSetting(CUSTOM_PROFILES_SETTING_KEY, JSON.stringify(localProfiles)).catch(() => {})
          }
        }
      })
      .catch(() => {})
  }, [])

  // Printer state
  const [printerStatus, setPrinterStatus] = useState<PrinterStatus>({
    connected: false,
    deviceName: null,
    type: null,
  })
  const [connecting, setConnecting] = useState(false)
  const [printerConnectionError, setPrinterConnectionError] = useState<string | null>(null)
  const connectingRef = useRef(false)
  const [showPrintDialog, setShowPrintDialog] = useState(false)
  const [remotePrintReview, setRemotePrintReview] = useState<RemotePrintReview | null>(null)
  const remotePrintReviewRef = useRef<RemotePrintReview | null>(null)
  remotePrintReviewRef.current = remotePrintReview
  const [printError, setPrintError] = useState<string | null>(null)
  const routeInitDoneRef = useRef(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showLabelSettings, setShowLabelSettings] = useState(false)
  const [showMaterialModal, setShowMaterialModal] = useState(false)
  const [materialConfigs, setMaterialConfigs] = useState<MaterialConfig[]>([])
  const [showIconModal, setShowIconModal] = useState(false)
  const [showFrameModal, setShowFrameModal] = useState(false)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null)
  const [showLabelComposeModal, setShowLabelComposeModal] = useState(false)
  const [showQuickLabelModal, setShowQuickLabelModal] = useState(false)
  const [showGallery, setShowGallery] = useState(false)
  const [printSuccess, setPrintSuccess] = useState<string | null>(null)

  // Backend / WS state
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected')
  const [backendUrl, setBackendUrl] = useState('')
  const backendUrlRef = useRef(backendUrl)
  backendUrlRef.current = backendUrl
  const [showSettings, setShowSettings] = useState(false)
  const [showBackup, setShowBackup] = useState(false)
  const [showVersionsModal, setShowVersionsModal] = useState(false)
  const [showRevertConfirm, setShowRevertConfirm] = useState(false)
  const [isReverting, setIsReverting] = useState(false)
  const [showSequenceModal, setShowSequenceModal] = useState(false)
  const [showDateFieldsModal, setShowDateFieldsModal] = useState(false)
  const [basketItems, setBasketItems] = useState<BasketItem[]>([])
  const basketItemsRef = useRef<BasketItem[]>(basketItems)
  basketItemsRef.current = basketItems
  const [addingToBasket, setAddingToBasket] = useState(false)
  const addingToBasketRef = useRef(false)
  const basketSummary = useMemo(() => getBasketSummary(basketItems), [basketItems])
  const [showPrintBasket, setShowPrintBasket] = useState(false)
  const [varSyncNonce, setVarSyncNonce] = useState(0)
  const [canvasSyncNonce, setCanvasSyncNonce] = useState(0)
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)').matches : true
  )
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 639px)').matches : false
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(min-width: 1024px)')
    const handleViewportChange = (event: MediaQueryListEvent | MediaQueryList) => {
      setIsDesktopViewport(event.matches)
      if (event.matches) {
        setMobilePanelOpen(false)
      }
    }
    handleViewportChange(mediaQuery)
    mediaQuery.addEventListener('change', handleViewportChange)
    return () => mediaQuery.removeEventListener('change', handleViewportChange)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(max-width: 639px)')
    const handleNarrowChange = (event: MediaQueryListEvent | MediaQueryList) => {
      setIsNarrowViewport(event.matches)
    }
    handleNarrowChange(mediaQuery)
    mediaQuery.addEventListener('change', handleNarrowChange)
    return () => mediaQuery.removeEventListener('change', handleNarrowChange)
  }, [])

  const [toast, setToast] = useState<string | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [canvasHistory, setCanvasHistory] = useState({ canUndo: false, canRedo: false })

  const canvasRef = useRef<LabelCanvasHandle | null>(null)
  const csvFileInputRef = useRef<HTMLInputElement | null>(null)
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const printSuccessTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const modeSwitchNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const templatesRef = useRef(templates)
  templatesRef.current = templates
  const selectedTemplateIdRef = useRef(selectedTemplateId)
  selectedTemplateIdRef.current = selectedTemplateId
  const selectedTemplateRef = useRef<Template | null>(null)
  const editorModeRef = useRef(editorMode)
  editorModeRef.current = editorMode
  const variableValuesRef = useRef(variableValues)
  variableValuesRef.current = variableValues
  const activePrintRowRef = useRef(activePrintRow)
  activePrintRowRef.current = activePrintRow
  const bitmapRenderEpochRef = useRef(0)
  const cancelBitmapRendersRef = useRef<() => void>(() => {})
  const remoteReviewIdRef = useRef(0)
  const remoteReviewReturnContextRef = useRef<RemoteReviewReturnContext | null>(null)
  const pendingRemoteReviewRestoreRef = useRef<RemoteReviewReturnContext | null>(null)
  const templateLoadRequestRef = useRef(0)
  const launcherDiscoveryAbortRef = useRef<AbortController | null>(null)
  const persistCurrentDraftRef = useRef<() => Promise<void>>(async () => {})
  const [hydration] = useState(() => createHydrationGuard())
  const [draftQueue] = useState(() =>
    createDraftSaveQueue({
      saveDraft: db.saveDraft,
      onError: (e: unknown) => setError(formatUiError(e, ptBR.messages.saveFailed)),
    })
  )

  const showToast = useCallback((msg: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current)
    }
    setToast(msg)
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null)
      toastTimeoutRef.current = null
    }, 3000)
  }, [])

  const showPrintSuccess = useCallback((msg: string) => {
    if (printSuccessTimeoutRef.current) {
      clearTimeout(printSuccessTimeoutRef.current)
    }
    setPrintSuccess(msg)
    printSuccessTimeoutRef.current = setTimeout(() => {
      setPrintSuccess(null)
      printSuccessTimeoutRef.current = null
    }, 4000)
  }, [])

  /* eslint-disable react-hooks/exhaustive-deps -- flush latest canvas handle on unmount */
  useEffect(() => {
    return () => {
      canvasRef.current?.flushCanvasChange()
      void draftQueue.flush()
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current)
      if (printSuccessTimeoutRef.current) clearTimeout(printSuccessTimeoutRef.current)
      if (modeSwitchNoticeTimeoutRef.current) clearTimeout(modeSwitchNoticeTimeoutRef.current)
    }
  }, [draftQueue])
  /* eslint-enable react-hooks/exhaustive-deps */

  // Wire up disconnect callback
  useEffect(() => {
    printerClient.setDisconnectCallback(() => {
      setPrinterStatus(printerClient.getStatus())
    })
  }, [])

  // Persist selected template
  useEffect(() => {
    if (selectedTemplateId) db.setSetting('lastTemplateId', selectedTemplateId)
  }, [selectedTemplateId])

  // Sync selected template to URL
  useEffect(() => {
    if (!selectedTemplateId || isPreview || isPrint) return
    navigate(`/edit/${selectedTemplateId}`, { replace: true })
  }, [selectedTemplateId, isPreview, isPrint, navigate])

  // Init: load templates + settings, connect WS if URL configured
  useEffect(() => {
    let cancelled = false
    const discoveryController = new AbortController()
    launcherDiscoveryAbortRef.current = discoveryController

    runStartupTemplateLoad({
      loadLocalState: async () => {
        const [tpls, lastTemplateId, storedBackendUrl] = await Promise.all([
          db.listTemplates(),
          db.getSetting('lastTemplateId'),
          db.getSetting('backendUrl'),
        ])
        return { templates: tpls, lastTemplateId, storedBackendUrl }
      },
      routeTemplateId: templateId,
      onLoaded: (tpls, initialSelectedId) => {
        setTemplates(tpls)
        if (initialSelectedId) {
          setSelectedTemplateId(initialSelectedId)
        }
      },
      onLoadingChange: setLoadingTemplates,
      // Never configured: poll the daemon bundled with the Windows launcher while it boots.
      resolveBackendUrl: async (storedUrl) => {
        if (discoveryController.signal.aborted) return null
        return storedUrl ?? (await discoverLauncherBackendUrl({ signal: discoveryController.signal }))
      },
      onBackendUrl: (effectiveUrl) => {
        if (discoveryController.signal.aborted) return
        setBackendUrl(effectiveUrl)
        connectWs(effectiveUrl)
      },
      isCancelled: () => cancelled,
    }).catch((e: unknown) => {
      if (!cancelled) {
        setError(formatUiError(e, ptBR.messages.loadFailed))
      }
    })
    return () => {
      cancelled = true
      discoveryController.abort()
      if (launcherDiscoveryAbortRef.current === discoveryController) {
        launcherDiscoveryAbortRef.current = null
      }
      wsClient.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function connectWs(url: string) {
    const wsUrl = url.replace(/^http/, 'ws') + '/ws/terminal'
    wsClient.connect(
      wsUrl,
      (event: WsEvent) => {
        if (event.type === 'queue:variables') {
          if (event.rows.length === 0) {
            setPrintError(ptBR.messages.remotePrintEmptyRows)
            return
          }
          const review: RemotePrintReview = {
            id: ++remoteReviewIdRef.current,
            kind: 'variables',
            templateId: event.template_id,
            rows: event.rows.map((row) => ({ ...row })),
            ready: false,
          }
          remoteReviewReturnContextRef.current = pendingRemoteReviewRestoreRef.current ??
            remoteReviewReturnContextRef.current ?? {
              templateId: selectedTemplateIdRef.current,
              variableValues: { ...variableValuesRef.current },
              activePrintRow: activePrintRowRef.current,
            }
          cancelBitmapRendersRef.current()
          setPrintError(null)
          setShowPrintDialog(false)
          setRemotePrintReview(review)
          void db
            .getTemplate(event.template_id)
            .then(async (remoteTemplate) => {
              if (remoteReviewIdRef.current !== review.id) return
              if (!remoteTemplate) {
                remoteReviewReturnContextRef.current = null
                setRemotePrintReview(null)
                setPrintError(ptBR.messages.remotePrintUnknownTemplate(event.template_id))
                return
              }
              if (event.template_id !== selectedTemplateIdRef.current) {
                await persistCurrentDraftRef.current()
                if (remoteReviewIdRef.current !== review.id) return
                setTemplateLoading(true)
                setSelectedTemplateId(event.template_id)
                showToast(ptBR.messages.remotePrintTemplateSwitched)
              }
              setRemotePrintReview((current) => (current?.id === review.id ? { ...current, ready: true } : current))
            })
            .catch((e: unknown) => {
              if (remoteReviewIdRef.current !== review.id) return
              remoteReviewReturnContextRef.current = null
              setRemotePrintReview(null)
              setPrintError(formatUiError(e, ptBR.messages.remotePrintPrepareFailed))
            })
        } else if (event.type === 'queue:bitmap') {
          let binary: string
          try {
            if (typeof event.bitmap_b64 !== 'string') {
              throw new Error('Invalid bitmap_b64')
            }
            binary = atob(event.bitmap_b64)
          } catch {
            setError(ptBR.messages.remoteBitmapInvalidBase64)
            return
          }
          const bytes = new Uint8Array(binary.length)
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
          if (event.width <= 0 || event.height <= 0 || bytes.length !== event.width * event.height) {
            setError(ptBR.messages.remoteBitmapSizeMismatch(bytes.length, event.width * event.height))
            return
          }
          const templateId = selectedTemplateIdRef.current
          if (!templateId) {
            setPrintError(ptBR.messages.remoteBitmapSelectTemplate)
            return
          }
          const review: RemotePrintReview = {
            id: ++remoteReviewIdRef.current,
            kind: 'bitmap',
            templateId,
            bitmap: bytes,
            width: event.width,
            height: event.height,
            density: normalizeRemoteDensity(event.density),
            ready: true,
          }
          cancelBitmapRendersRef.current()
          setPrintError(null)
          setShowPrintDialog(false)
          setRemotePrintReview(review)
        }
      },
      setWsStatus
    )
  }

  const handleSaveBackendUrl = useCallback(async (url: string) => {
    launcherDiscoveryAbortRef.current?.abort()
    launcherDiscoveryAbortRef.current = null
    setBackendUrl(url)
    await db.setSetting('backendUrl', url)
    if (url) {
      connectWs(url)
    } else {
      wsClient.disconnect()
    }
    setShowSettings(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reset designer state when template changes (applies draft overlay first)
  useEffect(() => {
    const loadRequestId = ++templateLoadRequestRef.current
    if (!selectedTemplateId) {
      setVarPaneOpen(false)
      setIsDirty(false)
      setTemplateLoading(false)
      return
    }
    const id = selectedTemplateId
    hydration.begin()
    setTemplateLoading(true)
    draftQueue
      .flush(id)
      .then(() => db.getDraft(id))
      .then(async (draft) => {
        const committed = await db.getTemplate(id)
        if (templateLoadRequestRef.current !== loadRequestId) return
        if (!committed) {
          const pendingRestore = pendingRemoteReviewRestoreRef.current?.templateId === id ? pendingRemoteReviewRestoreRef.current : null
          if (pendingRestore) {
            pendingRemoteReviewRestoreRef.current = null
            setSelectedTemplateId(null)
            setPrintRows([])
            setActivePrintRow(0)
            setVariableValues({ ...pendingRestore.variableValues })
          }
          setTemplateLoading(false)
          setIsDirty(false)
          hydration.release()
          return
        }
        const effective = draft ? { ...committed, ...draft.data } : committed
        setTemplates((prev) => prev.map((t) => (t.id === id ? effective : t)))
        const rows = effective.print_rows ?? []
        const pendingRestore = pendingRemoteReviewRestoreRef.current?.templateId === id ? pendingRemoteReviewRestoreRef.current : null
        setBitmap(null)
        setSelectedObject(null)
        setActiveTool('select')
        setModeSwitchNotice(null)
        setCanvasNodes([])
        setCanvasSelectedIds([])
        setPrintRows(rows)
        setActivePrintRow(pendingRestore?.activePrintRow ?? 0)
        if (pendingRestore) {
          setVariableValues(stripCsvControlColumns(pendingRestore.variableValues))
        } else if (!isPreview && !isPrint) {
          setVariableValues(stripCsvControlColumns(rows[0]))
        }
        setEditorMode(effective.mode ?? 'canvas')
        setVarPaneOpen(hasTemplateVariablesContent(effective))
        setIsDirty(draft !== null)
        setTemplateLoading(false)
        hydration.release()
      })
      .catch(() => {
        if (templateLoadRequestRef.current !== loadRequestId) return
        // fallback: reset without draft
        const base = templates.find((t) => t.id === id)
        if (base) {
          const rows = base.print_rows ?? []
          const pendingRestore = pendingRemoteReviewRestoreRef.current?.templateId === id ? pendingRemoteReviewRestoreRef.current : null
          setPrintRows(rows)
          setActivePrintRow(pendingRestore?.activePrintRow ?? 0)
          if (pendingRestore) {
            setVariableValues(stripCsvControlColumns(pendingRestore.variableValues))
          } else if (!isPreview && !isPrint) {
            setVariableValues(stripCsvControlColumns(rows[0]))
          }
          setEditorMode(base.mode ?? 'canvas')
          setVarPaneOpen(hasTemplateVariablesContent(base))
        } else {
          setVarPaneOpen(false)
        }
        setBitmap(null)
        setSelectedObject(null)
        setActiveTool('select')
        setModeSwitchNotice(null)
        setCanvasNodes([])
        setCanvasSelectedIds([])
        setIsDirty(false)
        setTemplateLoading(false)
        hydration.release()
      })
    return () => {
      void draftQueue.flush(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateId])

  // Sync variableValues from active print row
  useEffect(() => {
    const pendingRestore = pendingRemoteReviewRestoreRef.current
    if (pendingRestore && pendingRestore.templateId === selectedTemplateIdRef.current) {
      pendingRemoteReviewRestoreRef.current = null
      setVariableValues({ ...pendingRestore.variableValues })
      return
    }
    if (isPreview || isPrint) return
    const row = printRows[activePrintRow] ?? printRows[0] ?? {}
    setVariableValues(stripCsvControlColumns(row))
  }, [activePrintRow, printRows, isPreview, isPrint])

  const handleSelectTemplate = useCallback(
    (id: string | null) => {
      const currentId = selectedTemplateIdRef.current
      if (id !== currentId) {
        canvasRef.current?.flushCanvasChange()
        if (currentId) {
          void draftQueue.flush(currentId)
        }
      }
      setSelectedTemplateId(id)
    },
    [draftQueue]
  )

  const handleOpenPrintDialog = useCallback(() => {
    canvasRef.current?.flushCanvasChange()
    setShowPrintDialog(true)
  }, [])

  const handleCreateTemplate = useCallback(
    async (name: string, presetId: string, mode: 'canvas' | 'html') => {
      const initialHtml = mode === 'html' ? defaultHtmlForProfile(presetId) : null
      const template = await db.createTemplate({
        name,
        label_profile: presetId,
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        mode,
        html: initialHtml,
        variables: [],
        canvas_json: null,
        print_rows: [],
        variable_text: null,
      })
      setTemplates((prev) => [...prev, template])
      handleSelectTemplate(template.id)
    },
    [handleSelectTemplate]
  )

  const handleDeleteTemplate = useCallback(
    async (id: string) => {
      await draftQueue.discard(id)
      await db.deleteTemplate(id)
      const nextSelectedId = resolveNextSelectedTemplateId(templatesRef.current, id, selectedTemplateIdRef.current)
      setTemplates((prev) => prev.filter((t) => t.id !== id))
      if (selectedTemplateIdRef.current === id) {
        setSelectedTemplateId(nextSelectedId)
      }
    },
    [draftQueue]
  )

  const handleRenameTemplate = useCallback(async (id: string, name: string) => {
    await db.updateTemplate(id, { name })
    setTemplates((prev) => prev.map((t) => (t.id === id ? { ...t, name } : t)))
  }, [])

  const handleImportTemplate = useCallback(
    async (data: Omit<Template, 'id' | 'created_at' | 'updated_at'>) => {
      const template = await db.createTemplate(data)
      setTemplates((prev) => [...prev, template])
      handleSelectTemplate(template.id)
    },
    [handleSelectTemplate]
  )

  const handleToggleTemplateFavorite = useCallback((id: string, favorite: boolean) => {
    setTemplates((prev) => prev.map((t) => (t.id === id ? { ...t, favorite } : t)))
  }, [])

  const handleCanvasChange = useCallback(
    (json: string) => {
      if (!selectedTemplateId) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, canvas_json: json } : t)))
      const ids = canvasRef.current?.getSelectedIds() ?? []
      setCanvasSelectedIds(ids)
      if (hydration.isActive()) return
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { canvas_json: json })
    },
    [draftQueue, hydration, selectedTemplateId]
  )

  const handleHtmlChange = useCallback(
    (html: string) => {
      if (!selectedTemplateId) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, html } : t)))
      if (hydration.isActive()) return
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { html })
    },
    [draftQueue, hydration, selectedTemplateId]
  )

  const handleBitmapUpdate = useCallback((bmp: Uint8Array, w: number, h: number, renderContext?: BitmapRenderContext) => {
    if (renderContext && renderContext.templateId !== selectedTemplateIdRef.current) return
    if (renderContext && !sameVariableValues(renderContext.variableValues, variableValuesRef.current)) return
    setBitmap(bmp)
    setBitmapDims({ w, h })
  }, [])

  const handleHtmlRenderError = useCallback((renderError: string | null, renderContext?: { templateId: string }) => {
    if (renderContext && renderContext.templateId !== selectedTemplateIdRef.current) return
    if (renderError) {
      setBitmap(null)
    }
  }, [])

  const handleSelectionChange = useCallback((objs: NodeConfig[]) => {
    if (!objs || objs.length === 0) {
      setSelectedObject(null)
    } else if (objs.length === 1) {
      setSelectedObject(objs[0])
    } else {
      setSelectedObject(objs)
    }
    setCanvasSelectedIds(objs.map((o) => o.id))
  }, [])

  cancelBitmapRendersRef.current = () => {
    bitmapRenderEpochRef.current += 1
  }

  const handleVariablesChange = useCallback(
    (vars: Variable[]) => {
      if (!selectedTemplateId) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, variables: vars } : t)))
      if (hydration.isActive()) return
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { variables: vars })
    },
    [draftQueue, hydration, selectedTemplateId]
  )

  const handleVariableTextChange = useCallback(
    (text: string) => {
      if (!selectedTemplateId) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, variable_text: text } : t)))
      if (hydration.isActive()) return
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { variable_text: text })
    },
    [draftQueue, hydration, selectedTemplateId]
  )

  const handlePrintRowsChange = useCallback(
    (rows: Record<string, string>[]) => {
      if (!selectedTemplateId) return
      setPrintRows(rows)
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, print_rows: rows } : t)))
      if (hydration.isActive()) return
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { print_rows: rows })
    },
    [draftQueue, hydration, selectedTemplateId]
  )

  const handleApplySequence = useCallback(
    (sequenceValues: string[], targetVariable: string, mode: SequenceApplyMode) => {
      if (!selectedTemplateId) return
      const current = templates.find((t) => t.id === selectedTemplateId)
      if (!current) return

      const updatedVariables = [...current.variables]
      if (!updatedVariables.some((v) => v.name === targetVariable)) {
        updatedVariables.push({
          name: targetVariable,
          type: 'text',
          default: sequenceValues[0] ?? '',
        })
      }

      const existingRows = current.print_rows ?? []
      const defaultOthers = Object.fromEntries(updatedVariables.map((v) => [v.name, v.default]))
      const updatedRows = applySequenceToRows(existingRows, sequenceValues, targetVariable, mode, defaultOthers)

      const updatedCsv = serialize(updatedVariables, updatedRows)

      handleVariablesChange(updatedVariables)
      handlePrintRowsChange(updatedRows)
      handleVariableTextChange(updatedCsv)
      setActivePrintRow(0)
      setIsDirty(true)
      setVarSyncNonce((n) => n + 1)
      showToast(`Sequência de ${sequenceValues.length} etiquetas gerada para "${targetVariable}".`)
    },
    [selectedTemplateId, templates, handleVariablesChange, handlePrintRowsChange, handleVariableTextChange, showToast]
  )

  const handleApplyDateFields = useCallback(
    (dateEntries: Record<string, string>, applyToAllRows: boolean) => {
      if (!selectedTemplateId) return
      const current = templates.find((t) => t.id === selectedTemplateId)
      if (!current) return

      const updatedVariables = [...current.variables]
      for (const [varName, val] of Object.entries(dateEntries)) {
        if (!updatedVariables.some((v) => v.name === varName)) {
          updatedVariables.push({ name: varName, type: 'text', default: val })
        }
      }

      let existingRows = current.print_rows ?? []
      if (existingRows.length === 0) {
        existingRows = [{ ...dateEntries }]
      } else if (applyToAllRows) {
        existingRows = existingRows.map((row) => ({ ...row, ...dateEntries }))
      } else {
        const targetIndex = activePrintRow >= 0 && activePrintRow < existingRows.length ? activePrintRow : 0
        existingRows = existingRows.map((row, idx) => (idx === targetIndex ? { ...row, ...dateEntries } : row))
      }

      const updatedCsv = serialize(updatedVariables, existingRows)

      handleVariablesChange(updatedVariables)
      handlePrintRowsChange(existingRows)
      handleVariableTextChange(updatedCsv)
      setIsDirty(true)
      setVarSyncNonce((n) => n + 1)
      showToast('Datas aplicadas com sucesso nas variáveis do lote.')
    },
    [selectedTemplateId, templates, activePrintRow, handleVariablesChange, handlePrintRowsChange, handleVariableTextChange, showToast]
  )

  const handleImportCsvFile = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file || !selectedTemplateId) return
      try {
        const buffer = await file.arrayBuffer()
        const rawText = decodeCsvFileBytes(new Uint8Array(buffer))
        const normalized = normalizeTabularToCsv(rawText)
        const parsed = parseCsvWithIndex(normalized.text)
        if (parsed.variables.length === 0 && parsed.printRows.length === 0) {
          setError(ptBR.variables.importFailed)
          return
        }
        handleVariablesChange(parsed.variables)
        handlePrintRowsChange(parsed.printRows)
        handleVariableTextChange(normalized.text)
        if (parsed.printRows.length > 0) {
          setVariableValues(stripCsvControlColumns(parsed.printRows[0]))
        } else {
          setVariableValues(Object.fromEntries(parsed.variables.map((v) => [v.name, v.default])))
        }
        setActivePrintRow(0)
        setIsDirty(true)
        setVarSyncNonce((n) => n + 1)
        setVarPaneOpen(true)
        const delimiterLabel = normalized.delimiter === '\t' ? 'TSV' : normalized.delimiter === ';' ? 'ponto e vírgula' : undefined
        showToast(ptBR.variables.importSuccess(parsed.printRows.length, delimiterLabel))
      } catch (err) {
        setError(formatUiError(err, ptBR.variables.importFailed))
      }
    },
    [selectedTemplateId, handleVariablesChange, handlePrintRowsChange, handleVariableTextChange, showToast]
  )

  persistCurrentDraftRef.current = async () => {
    const currentId = selectedTemplateIdRef.current
    if (!currentId) return
    canvasRef.current?.flushCanvasChange()
    await draftQueue.flush(currentId)
  }

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null
  selectedTemplateRef.current = selectedTemplate

  useDocumentTitle({
    isPreview,
    isPrint,
    templateName: selectedTemplate?.name,
  })

  const activeMaterialConfig = useMemo(() => {
    if (!selectedTemplate?.material_config_id) return null
    return materialConfigs.find((m) => m.id === selectedTemplate.material_config_id) ?? null
  }, [materialConfigs, selectedTemplate?.material_config_id])
  const activeMaterialPrepareOptions = useMemo(() => getB1PrepareOptionsFromMaterial(activeMaterialConfig), [activeMaterialConfig])
  const labelProfile: LabelProfile | null = selectedTemplate ? getProfileById(selectedTemplate.label_profile) : null
  const dims = useMemo(
    () => (labelProfile && selectedTemplate ? getCanvasDims(labelProfile, selectedTemplate.display_orientation) : { w: 0, h: 0 }),
    [labelProfile, selectedTemplate]
  )
  const templatePlaceholders = useMemo(
    () =>
      extractTemplatePlaceholders({
        mode: editorMode,
        canvasJson: selectedTemplate?.canvas_json,
        html: selectedTemplate?.html,
      }),
    [editorMode, selectedTemplate?.canvas_json, selectedTemplate?.html]
  )

  // Reset route init when template or route changes
  useEffect(() => {
    routeInitDoneRef.current = false
  }, [templateId, isPreview, isPrint])

  // Handle /preview and /print routes: initialize values and prepare review only.
  useEffect(() => {
    if (!selectedTemplate || templateLoading || routeInitDoneRef.current) return
    if (!isPreview && !isPrint) return
    routeInitDoneRef.current = true
    const initialValues =
      Object.keys(urlVars).length > 0
        ? urlVars
        : selectedTemplate.print_rows?.[0]
          ? stripCsvControlColumns(selectedTemplate.print_rows[0])
          : Object.fromEntries(selectedTemplate.variables.map((variable) => [variable.name, variable.default]))
    setBitmap(null)
    setVariableValues(initialValues)
    setShowPrintDialog(true)
  }, [selectedTemplate, selectedTemplateId, isPreview, isPrint, urlVars, templateLoading])

  useEffect(() => {
    if (!remotePrintReview?.ready) return
    if (remotePrintReview.kind === 'bitmap' && remotePrintReview.fallbackTemplate) {
      setShowPrintDialog(true)
      return
    }
    if (!selectedTemplate || templateLoading) return
    if (selectedTemplate.id !== remotePrintReview.templateId) return
    if (remotePrintReview.kind === 'variables') {
      setBitmap(null)
      setVariableValues(remotePrintReview.rows[0] ?? {})
    }
    setShowPrintDialog(true)
  }, [remotePrintReview, selectedTemplate, templateLoading])

  const handleProfileChange = useCallback(
    async (presetId: string) => {
      if (!selectedTemplateId) return
      cancelBitmapRendersRef.current()
      setBitmap(null)
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, label_profile: presetId } : t)))
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { label_profile: presetId })
      await draftQueue.flush(selectedTemplateId)
    },
    [draftQueue, selectedTemplateId]
  )

  const handleProjectSettingsChange = useCallback(
    async (patch: Partial<Pick<Template, 'display_orientation' | 'density' | 'corner_style' | 'material_config_id'>>) => {
      if (!selectedTemplateId) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, ...patch } : t)))
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, patch)
      await draftQueue.flush(selectedTemplateId)
    },
    [draftQueue, selectedTemplateId]
  )

  const handleSwitchMode = useCallback(
    (targetMode: 'canvas' | 'html') => {
      if (!selectedTemplateId || !selectedTemplate || targetMode === editorMode) return
      canvasRef.current?.flushCanvasChange()
      const notice = targetMode === 'html' ? ptBR.messages.modeSwitchToHtml : ptBR.messages.modeSwitchToCanvas
      if (modeSwitchNoticeTimeoutRef.current) {
        clearTimeout(modeSwitchNoticeTimeoutRef.current)
      }
      setModeSwitchNotice(notice)
      setEditorMode(targetMode)
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? { ...t, mode: targetMode } : t)))
      setBitmap(null)
      setIsDirty(true)
      draftQueue.schedule(selectedTemplateId, { mode: targetMode })
      void draftQueue.flush(selectedTemplateId)
      modeSwitchNoticeTimeoutRef.current = setTimeout(() => {
        setModeSwitchNotice(null)
        modeSwitchNoticeTimeoutRef.current = null
      }, 4000)
    },
    [draftQueue, editorMode, selectedTemplateId, selectedTemplate]
  )

  const handleSaveTemplate = useCallback(async () => {
    if (!selectedTemplateId || !selectedTemplate) return
    const flushedCanvasJson = canvasRef.current?.flushCanvasChange() ?? null
    await draftQueue.discard(selectedTemplateId)
    const patch: Partial<Template> = {
      canvas_json: flushedCanvasJson ?? selectedTemplate.canvas_json,
      html: selectedTemplate.html,
      variables: selectedTemplate.variables,
      variable_text: selectedTemplate.variable_text,
      print_rows: selectedTemplate.print_rows,
      label_profile: selectedTemplate.label_profile,
      display_orientation: selectedTemplate.display_orientation,
      density: selectedTemplate.density,
      corner_style: selectedTemplate.corner_style,
      material_config_id: selectedTemplate.material_config_id ?? null,
      mode: selectedTemplate.mode,
    }
    const saved = await db.updateTemplate(selectedTemplateId, patch).catch((e: unknown) => {
      setError(formatUiError(e, ptBR.messages.saveFailed))
      return null
    })
    if (!saved) return
    await db.createTemplateVersion(saved, 'save').catch(() => {
      /* non-fatal version snapshot failure */
    })
    await db.deleteDraft(selectedTemplateId).catch(() => {
      /* non-fatal */
    })
    setIsDirty(false)
    showToast(ptBR.common.saved)
  }, [draftQueue, selectedTemplateId, selectedTemplate, showToast])

  const handleSaveTemplateFile = useCallback(async () => {
    if (!selectedTemplate) return
    const flushedCanvasJson = canvasRef.current?.flushCanvasChange() ?? null
    const templateToSave = flushedCanvasJson !== null ? { ...selectedTemplate, canvas_json: flushedCanvasJson } : selectedTemplate

    const safeName = templateToSave.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'template'
    const filename = `${safeName}.json`

    try {
      const { method } = await saveJsonFile(templateToSave, {
        filename,
        description: ptBR.messages.jsonFileDescription,
      })
      showToast(method === 'picker' ? ptBR.messages.templateFileSaved : ptBR.messages.templateFileDownloadStarted)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setError(formatUiError(e, ptBR.messages.saveTemplateFileFailed))
    }
  }, [selectedTemplate, showToast])

  const handleExportLabelPng = useCallback(async () => {
    if (!selectedTemplate || !bitmap || !labelProfile) return
    const sourceWidth = bitmapDims.w || dims.w
    const sourceHeight = bitmapDims.h || dims.h
    if (sourceWidth <= 0 || sourceHeight <= 0) return

    const prepared = prepareB1PrintBitmap({
      bitmap,
      width: sourceWidth,
      height: sourceHeight,
      printDirection: getEffectivePrintDirection(labelProfile, selectedTemplate.display_orientation),
      printHalf: 'both',
      calibration: resolveB1CalibrationOffsets(activeMaterialPrepareOptions),
    })

    const filename = buildLabelPngFilename(selectedTemplate.name, {
      printCount: printRows.length > 0 ? printRows.length : 1,
      activePrintRow,
    })

    try {
      const blob = await bitmapToPngBlob(prepared.bitmap, prepared.width, prepared.height)
      const { method } = await savePngFile(blob, {
        filename,
        description: ptBR.messages.pngFileDescription,
      })
      showToast(method === 'picker' ? ptBR.messages.labelPngSaved : ptBR.messages.labelPngDownloadStarted)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setError(formatUiError(e, ptBR.messages.exportLabelPngFailed))
    }
  }, [
    selectedTemplate,
    bitmap,
    labelProfile,
    bitmapDims.w,
    bitmapDims.h,
    dims.w,
    dims.h,
    activeMaterialPrepareOptions,
    printRows.length,
    activePrintRow,
    showToast,
  ])

  const syncEditorToTemplate = useCallback(
    (template: Template, dirty = false) => {
      void draftQueue.discard(template.id)
      // The canvas/HTML editors remount below and re-emit the same content; that is not a user edit.
      hydration.begin()
      hydration.release()
      const rows = template.print_rows ?? []
      setBitmap(null)
      setSelectedObject(null)
      setActiveTool('select')
      setModeSwitchNotice(null)
      setCanvasNodes([])
      setCanvasSelectedIds([])
      setPrintRows(rows)
      setActivePrintRow(0)
      setVariableValues(stripCsvControlColumns(rows[0]))
      setEditorMode(template.mode ?? 'canvas')
      setIsDirty(dirty)
      setVarSyncNonce((n) => n + 1)
      setCanvasSyncNonce((n) => n + 1)
    },
    [draftQueue, hydration]
  )

  const handleRevertTemplate = useCallback(async () => {
    if (!selectedTemplateId) return
    setIsReverting(true)
    try {
      await draftQueue.discard(selectedTemplateId)
      await db.deleteDraft(selectedTemplateId).catch(() => {
        /* non-fatal */
      })
      const committed = await db.getTemplate(selectedTemplateId)
      if (!committed) return
      setTemplates((prev) => prev.map((t) => (t.id === selectedTemplateId ? committed : t)))
      syncEditorToTemplate(committed, false)
    } finally {
      setIsReverting(false)
      setShowRevertConfirm(false)
    }
  }, [draftQueue, selectedTemplateId, syncEditorToTemplate])

  const handleRestoreSuccess = useCallback(async () => {
    await draftQueue.discard()
    const [loadedTemplates, loadedMaterials, rawCustomProfiles, storedBackendUrl] = await Promise.all([
      db.listTemplates(),
      db.listMaterialConfigs().catch(() => [] as MaterialConfig[]),
      db.getSetting(CUSTOM_PROFILES_SETTING_KEY).catch(() => null),
      db.getSetting('backendUrl').catch(() => undefined),
    ])
    if (storedBackendUrl !== undefined) {
      launcherDiscoveryAbortRef.current?.abort()
      launcherDiscoveryAbortRef.current = null
      const { nextBackendUrl } = syncRestoredBackendUrl({
        currentBackendUrl: backendUrlRef.current,
        storedBackendUrl,
        connect: connectWs,
        disconnect: () => wsClient.disconnect(),
      })
      setBackendUrl(nextBackendUrl)
    }
    if (rawCustomProfiles !== null) {
      try {
        const parsed: unknown = JSON.parse(rawCustomProfiles)
        if (Array.isArray(parsed)) {
          replaceCustomProfiles(parsed)
        }
      } catch {
        // ignore malformed restored custom profiles
      }
    }
    setTemplates(loadedTemplates)
    setMaterialConfigs(loadedMaterials)
    if (loadedTemplates.length === 0) {
      setSelectedTemplateId(null)
    } else if (selectedTemplateId && loadedTemplates.some((t) => t.id === selectedTemplateId)) {
      const restoredSelected = loadedTemplates.find((t) => t.id === selectedTemplateId)!
      const draft = await db.getDraft(restoredSelected.id).catch(() => null)
      const effective = draft ? { ...restoredSelected, ...draft.data } : restoredSelected
      setTemplates((prev) => prev.map((t) => (t.id === effective.id ? effective : t)))
      syncEditorToTemplate(effective, draft !== null)
    } else {
      setSelectedTemplateId(loadedTemplates[0].id)
    }
    showToast('Restauração concluída. Modelos e biblioteca atualizados.')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateId, syncEditorToTemplate, showToast])

  // Printer handlers
  const handleConnectBLE = useCallback(async () => {
    if (connectingRef.current) return
    connectingRef.current = true
    setConnecting(true)
    setPrinterConnectionError(null)
    try {
      await printerClient.connectBluetooth()
      setPrinterStatus(printerClient.getStatus())
      setPrinterConnectionError(null)
    } catch (e) {
      const msg = formatUiError(e, ptBR.printer.bleConnectionFailed)
      setPrinterConnectionError(msg)
      setError(msg)
    } finally {
      connectingRef.current = false
      setConnecting(false)
    }
  }, [])

  const handleConnectSerial = useCallback(async () => {
    if (connectingRef.current) return
    connectingRef.current = true
    setConnecting(true)
    setPrinterConnectionError(null)
    try {
      await printerClient.connectSerial()
      setPrinterStatus(printerClient.getStatus())
      setPrinterConnectionError(null)
    } catch (e) {
      const msg = formatUiError(e, ptBR.printer.serialConnectionFailed)
      setPrinterConnectionError(msg)
      setError(msg)
    } finally {
      connectingRef.current = false
      setConnecting(false)
    }
  }, [])

  const handleDisconnect = useCallback(async () => {
    await printerClient.disconnect()
    setPrinterStatus(printerClient.getStatus())
    setPrinterConnectionError(null)
  }, [])

  const handleRefreshRfid = useCallback(async () => {
    await printerClient.refreshRfidInfo()
  }, [])

  const handleApplyRfidDimensions = useCallback(
    (widthMm: number, heightMm: number, consumablesType?: number) => {
      const activeTemplate = selectedTemplateRef.current
      if (!activeTemplate) return
      const currentProfile = getProfileById(activeTemplate.label_profile)
      const resolution = resolveRfidProfileMatch(widthMm, heightMm, getCustomProfiles(), currentProfile.printDirection, consumablesType)
      void handleProfileChange(resolution.profileId)
      if (resolution.exceedsPrinthead) {
        showToast(ptBR.printer.rfidAppliedGuardrailToast(resolution.widthMm, resolution.heightMm))
        setShowLabelSettings(true)
      } else {
        showToast(ptBR.printer.rfidAppliedToast(resolution.matchedName))
      }
    },
    [handleProfileChange, showToast]
  )

  const handlePrint = useCallback(
    async (
      printVariables: Record<string, string>,
      options: PrintOptions,
      reviewedContent?: ReviewedBitmap,
      control?: ReviewedPrintExecutionControl
    ) => {
      const templateId = reviewedContent?.templateId ?? selectedTemplate?.id
      const activeReview = remotePrintReviewRef.current
      const fallbackTemplate =
        activeReview?.kind === 'bitmap' && activeReview.fallbackTemplate?.id === templateId ? activeReview.fallbackTemplate : undefined
      const template = templates.find((candidate) => candidate.id === templateId) ?? fallbackTemplate
      const sourceBitmap = reviewedContent?.bitmap ?? bitmap
      if (!sourceBitmap || !template) throw new Error(ptBR.messages.noReviewedContent)

      const reviewedBitmap = new Uint8Array(sourceBitmap)
      const w = reviewedContent?.width ?? (bitmapDims.w || dims.w)
      const h = reviewedContent?.height ?? (bitmapDims.h || dims.h)
      if (w <= 0 || h <= 0 || reviewedBitmap.length !== w * h) {
        throw new Error(ptBR.messages.invalidReviewedBitmap)
      }
      const printerName = printerStatus.deviceName ?? ptBR.printer.unknownDevice
      const frozenOptions = { ...options }

      let printError: string | undefined
      let printCancelled = false
      let sentToPrinter = false
      try {
        await dispatchReviewedPrint(
          {
            templateId: template.id,
            variables: { ...printVariables },
            bitmap: reviewedBitmap,
            width: w,
            height: h,
          },
          frozenOptions,
          (reviewed, sendOptions, sendControl) => {
            sentToPrinter = true
            return printerClient.print(reviewed.bitmap, reviewed.width, reviewed.height, sendOptions, sendControl)
          },
          control
        )
      } catch (e) {
        if (isPrintCancelledError(e)) {
          printCancelled = true
          printError = ptBR.printDialog.printCancelled
          showToast(ptBR.messages.printCancelled)
        } else {
          printError = formatUiError(e, ptBR.printDialog.printFailed)
        }
        throw e
      } finally {
        if (sentToPrinter || !printCancelled) {
          try {
            const historyBitmap = prepareBitmapForPrintHistory(reviewedBitmap, w, h, frozenOptions)
            const pngB64 = await bitmapToPngBase64(historyBitmap.bitmap, historyBitmap.width, historyBitmap.height)
            await db.savePrintJob({
              template_id: template.id,
              template_name: template.name,
              label_profile: template.label_profile,
              bitmap_width: historyBitmap.width,
              bitmap_height: historyBitmap.height,
              variables_used: stripCsvControlColumns(printVariables),
              bitmap_png_b64: pngB64,
              printer_name: printerName,
              printed_at: new Date().toISOString(),
              success: printError === undefined,
              error: printError ?? null,
            })
          } catch {
            // history save failure is non-fatal
          }
        }
      }

      showPrintSuccess(ptBR.messages.printSuccess(frozenOptions.quantity, printerName))
    },
    [bitmap, bitmapDims, selectedTemplate, templates, printerStatus, dims, showPrintSuccess, showToast]
  )

  const handleBatchPrint = useCallback(
    async (rows: ReviewedBatchRow[], options: PrintOptions, templateId: string, control?: ReviewedBatchExecutionControl) => {
      const template = templates.find((candidate) => candidate.id === templateId)
      if (!template) throw new Error(ptBR.messages.reviewedTemplateUnavailable)
      if (rows.length === 0) throw new Error(ptBR.messages.selectAtLeastOneRow)
      const frozenRows = rows.map((row) => {
        const rowBitmap = new Uint8Array(row.bitmap)
        if (row.templateId !== templateId || row.width <= 0 || row.height <= 0 || rowBitmap.length !== row.width * row.height) {
          throw new Error(ptBR.messages.invalidBatchBitmap)
        }
        return { ...row, variables: { ...row.variables }, bitmap: rowBitmap }
      })
      const printerName = printerStatus.deviceName ?? ptBR.printer.unknownDevice
      const frozenOptions = { ...options }
      const totalLabels = frozenRows.reduce((sum, row) => sum + resolveBatchRowQuantity(row.quantity, frozenOptions.quantity), 0)
      let completedLabels = 0
      const pendingHistoryEntries: Array<{
        row: {
          bitmap: Uint8Array
          width: number
          height: number
          variables?: Record<string, string>
        }
        rowOptions: PrintOptions
        printed_at: string
        success: boolean
        error: string | null
      }> = []

      try {
        await dispatchReviewedBatch(
          frozenRows,
          frozenOptions,
          async (row, rowOptions, rowControl) => {
            try {
              await printerClient.print(row.bitmap, row.width, row.height, rowOptions, rowControl)
              completedLabels += rowOptions.quantity
              pendingHistoryEntries.push({
                row,
                rowOptions,
                printed_at: new Date().toISOString(),
                success: true,
                error: null,
              })
            } catch (e) {
              const cancelled = isPrintCancelledError(e)
              pendingHistoryEntries.push({
                row,
                rowOptions,
                printed_at: new Date().toISOString(),
                success: false,
                error: cancelled ? ptBR.printDialog.printCancelled : formatUiError(e, ptBR.printDialog.printFailed),
              })
              throw e
            }
          },
          control
        )
      } catch (e) {
        if (isPrintCancelledError(e)) {
          showToast(ptBR.messages.batchPrintCancelled(completedLabels, totalLabels))
        }
        throw e
      } finally {
        if (pendingHistoryEntries.length > 0) {
          try {
            const entriesToPersist = pendingHistoryEntries.slice(-DEFAULT_PRINT_HISTORY_LIMIT)
            const historyRecords: Array<Omit<db.PrintJobRecord, 'id'>> = []
            for (const entry of entriesToPersist) {
              const historyBitmap = prepareBitmapForPrintHistory(entry.row.bitmap, entry.row.width, entry.row.height, entry.rowOptions)
              historyRecords.push({
                template_id: template.id,
                template_name: template.name,
                label_profile: template.label_profile,
                bitmap_width: historyBitmap.width,
                bitmap_height: historyBitmap.height,
                variables_used: stripCsvControlColumns(entry.row.variables ?? {}),
                bitmap_png_b64: await bitmapToPngBase64(historyBitmap.bitmap, historyBitmap.width, historyBitmap.height),
                printer_name: printerName,
                printed_at: entry.printed_at,
                success: entry.success,
                error: entry.error,
              })
            }
            await db.savePrintJobs(historyRecords)
          } catch {
            /* non-fatal */
          }
        }
      }

      showPrintSuccess(ptBR.messages.batchPrintSuccess(totalLabels, printerName))
    },
    [templates, printerStatus, showPrintSuccess, showToast]
  )

  const handleReprintHistoryJob = useCallback(
    async (job: db.PrintJobRecord) => {
      const liveTemplate =
        templates.find((candidate) => candidate.id === job.template_id) ?? (await db.getTemplate(job.template_id).catch(() => null))

      if (liveTemplate) {
        const mergedVariables: Record<string, string> = {
          ...Object.fromEntries(liveTemplate.variables.map((variable) => [variable.name, variable.default])),
          ...stripCsvControlColumns(job.variables_used),
        }
        const review: RemotePrintReview = {
          id: ++remoteReviewIdRef.current,
          kind: 'variables',
          templateId: liveTemplate.id,
          rows: [mergedVariables],
          ready: false,
          singleMode: true,
          source: ptBR.history.reprintSource,
        }
        remoteReviewReturnContextRef.current = pendingRemoteReviewRestoreRef.current ??
          remoteReviewReturnContextRef.current ?? {
            templateId: selectedTemplateIdRef.current,
            variableValues: { ...variableValuesRef.current },
            activePrintRow: activePrintRowRef.current,
          }
        cancelBitmapRendersRef.current()
        setPrintError(null)
        setShowPrintDialog(false)
        setShowHistory(false)
        setRemotePrintReview(review)

        if (liveTemplate.id !== selectedTemplateIdRef.current) {
          await persistCurrentDraftRef.current()
          if (remoteReviewIdRef.current !== review.id) return
          setTemplateLoading(true)
          setSelectedTemplateId(liveTemplate.id)
        }
        setRemotePrintReview((current) => (current?.id === review.id ? { ...current, ready: true } : current))
        return
      }

      if (job.bitmap_png_b64) {
        const decoded = await pngBase64To1BitBitmap(job.bitmap_png_b64)
        const { template: fallbackTemplate, labelProfile: fallbackLabelProfile } = buildFallbackTemplateForPrintJob(
          job,
          decoded.width,
          decoded.height
        )
        const review: RemotePrintReview = {
          id: ++remoteReviewIdRef.current,
          kind: 'bitmap',
          templateId: fallbackTemplate.id,
          bitmap: decoded.bitmap,
          width: decoded.width,
          height: decoded.height,
          ready: true,
          source: ptBR.history.reprintSource,
          fallbackTemplate,
          fallbackLabelProfile,
        }
        cancelBitmapRendersRef.current()
        setPrintError(null)
        setShowPrintDialog(false)
        setShowHistory(false)
        setRemotePrintReview(review)
        return
      }

      throw new Error(ptBR.history.reprintUnavailable)
    },
    [templates]
  )

  const handleRenderRow = useMemo(
    () =>
      createDirectRowRenderer({
        getSelectedTemplate: () => selectedTemplateRef.current,
        getSelectedTemplateId: () => selectedTemplateIdRef.current,
        getEditorMode: () => editorModeRef.current,
        getRenderEpoch: () => bitmapRenderEpochRef.current,
        renderCanvasVariables: async (requestedValues, options) => {
          const canvas = canvasRef.current
          if (!canvas) {
            throw new Error(ptBR.messages.canvasNotReadyForPreview)
          }
          return canvas.renderBitmapForVariables(requestedValues, options)
        },
        renderHtml: async (html, w, h, vars, referenceDate) => {
          const { htmlTo1BitBitmap } = await import('./lib/html-renderer')
          return htmlTo1BitBitmap(html, w, h, vars, referenceDate)
        },
        getDefaultHtml: defaultHtmlForProfile,
        getCanvasSize: (profileId, displayOrientation) => getCanvasDims(getProfileById(profileId), displayOrientation),
      }),
    []
  )

  const handleAddToBasket = useCallback(async () => {
    if (addingToBasketRef.current) return
    if (!selectedTemplate || !bitmap || !labelProfile) {
      showToast('Nenhum modelo ou bitmap pronto para adicionar à cesta')
      return
    }
    const flushedCanvasJson = canvasRef.current?.flushCanvasChange() ?? null
    const templateSnapshot = flushedCanvasJson !== null ? { ...selectedTemplate, canvas_json: flushedCanvasJson } : selectedTemplate
    const profileSnapshot = labelProfile
    const prepareOptionsSnapshot = activeMaterialPrepareOptions
    const variableSnapshot = stripCsvControlColumns(variableValues)
    const activeRowTimesRaw = printRows[activePrintRow]?.[CSV_TIMES_COLUMN]
    const initialBasketQuantity = Math.max(1, parseRowTimesValue(activeRowTimesRaw).copies)
    const effectiveLabelType = normalizeB1LabelType(activeMaterialConfig?.label_type ?? profileSnapshot.labelType)

    const formatIncompatibilityToast = (compatResult: BasketCompatibilityResult): string => {
      if (compatResult.compatible) {
        return ptBR.messages.incompatibleBasketFallback
      }
      switch (compatResult.reason) {
        case 'material':
          return ptBR.messages.incompatibleMaterial(
            formatLabelProfileName(compatResult.expected),
            formatLabelProfileName(compatResult.actual)
          )
        case 'orientation':
          return ptBR.messages.incompatibleOrientation(
            formatDisplayOrientation(compatResult.expected),
            formatDisplayOrientation(compatResult.actual)
          )
        case 'media_type':
          return ptBR.messages.incompatibleMediaType(formatB1LabelType(compatResult.expected), formatB1LabelType(compatResult.actual))
      }
    }

    const compatTarget = {
      labelProfile: templateSnapshot.label_profile,
      displayOrientation: templateSnapshot.display_orientation,
      labelType: effectiveLabelType,
    }
    const compat = validateBasketCompatibility(basketItemsRef.current, compatTarget)
    if (!compat.compatible) {
      showToast(formatIncompatibilityToast(compat))
      return
    }

    addingToBasketRef.current = true
    setAddingToBasket(true)
    try {
      const item = await prepareBasketItem({
        template: templateSnapshot,
        variableValues: variableSnapshot,
        renderBitmap: handleRenderRow,
        getPreflightWarnings: (rendered) =>
          getPrintPreflightWarnings({
            canvasJson: templateSnapshot.canvas_json,
            bitmap: rendered.bitmap,
            bitmapWidth: rendered.w,
            bitmapHeight: rendered.h,
            printDirection: getEffectivePrintDirection(profileSnapshot, templateSnapshot.display_orientation),
            profileId: profileSnapshot.id,
            ...prepareOptionsSnapshot,
          }),
        labelType: effectiveLabelType,
        density: templateSnapshot.density,
        quantity: initialBasketQuantity,
        ...prepareOptionsSnapshot,
      })

      const latestCompat = validateBasketCompatibility(basketItemsRef.current, compatTarget)
      if (!latestCompat.compatible) {
        showToast(formatIncompatibilityToast(latestCompat))
        return
      }

      setBasketItems((prev) => {
        if (!validateBasketCompatibility(prev, compatTarget).compatible) {
          return prev
        }
        return [...prev, item]
      })
      showToast(`"${templateSnapshot.name}" adicionado à cesta`)
    } catch (err) {
      showToast(formatUiError(err))
    } finally {
      addingToBasketRef.current = false
      setAddingToBasket(false)
    }
  }, [
    selectedTemplate,
    bitmap,
    labelProfile,
    activeMaterialConfig,
    variableValues,
    printRows,
    activePrintRow,
    activeMaterialPrepareOptions,
    handleRenderRow,
    showToast,
  ])

  const handlePrintBasketItem = useCallback(
    async (item: BasketItem, control?: ReviewedPrintExecutionControl) => {
      const itemProfile = getProfileById(item.labelProfile)
      const calibration = resolveB1CalibrationOffsets({
        offsetTransverseDots: item.offsetTransverseDots,
        offsetFeedDots: item.offsetFeedDots,
      })
      const options: PrintOptions = {
        density: item.density,
        quantity: item.quantity,
        labelType: normalizeB1LabelType(item.labelType ?? itemProfile.labelType),
        printHalf: 'both',
        printDirection: getEffectivePrintDirection(itemProfile, item.displayOrientation),
        ...calibration,
      }
      await handlePrint(
        item.variableValues,
        options,
        {
          templateId: item.templateId,
          bitmap: item.bitmap,
          width: item.bitmapWidth,
          height: item.bitmapHeight,
        },
        control
      )
    },
    [handlePrint]
  )

  // Intercept 'icon', 'frame', and 'pdf' tools: open modal
  useEffect(() => {
    if (activeTool === 'icon') {
      setShowIconModal(true)
      setActiveTool('select')
    } else if (activeTool === 'frame') {
      setShowFrameModal(true)
      setActiveTool('select')
    } else if (activeTool === 'pdf') {
      setShowPdfModal(true)
    }
  }, [activeTool])

  const hasSelection = selectedObject != null
  const multiSelected = Array.isArray(selectedObject) && selectedObject.length >= 2

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editorMode !== 'canvas') return
      if (!selectedTemplate) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (shouldIgnoreGlobalShortcut(e)) return

      const key = e.key.toLowerCase()

      if (key === 'v' || e.key === 'Escape') {
        setActiveTool('select')
        e.preventDefault()
      } else if (key === 't') {
        setActiveTool('text')
        e.preventDefault()
      } else if (key === 'r') {
        setActiveTool('rect')
        e.preventDefault()
      } else if (key === 'c') {
        setActiveTool('circle')
        e.preventDefault()
      } else if (key === 'l') {
        setActiveTool('line')
        e.preventDefault()
      } else if (key === 'q') {
        setActiveTool('qr')
        e.preventDefault()
      } else if (key === 'b') {
        setActiveTool('barcode')
        e.preventDefault()
      } else if (key === 'i') {
        canvasRef.current?.triggerImageUpload()
        e.preventDefault()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editorMode, selectedTemplate])

  const handleFrameSelect = useCallback(
    (frame: FrameDefinition) => {
      if (!labelProfile || !selectedTemplate) return
      const areas = getLabelAreas(labelProfile, selectedTemplate.display_orientation)
      canvasRef.current?.insertDecoration('frame', placeInAreas(areas, frame.createNodes))
      setShowFrameModal(false)
      setActiveTool('select')
    },
    [labelProfile, selectedTemplate]
  )

  const handleBackgroundSelect = useCallback(
    (background: BackgroundDefinition) => {
      if (!labelProfile || !selectedTemplate) return
      const areas = getLabelAreas(labelProfile, selectedTemplate.display_orientation)
      canvasRef.current?.insertDecoration(
        'background',
        placeInAreas(areas, (w, h) => [createBackgroundNode(background, w, h)])
      )
      setShowFrameModal(false)
      setActiveTool('select')
    },
    [labelProfile, selectedTemplate]
  )

  const handleIconSelect = useCallback((filename: string) => {
    const src = filename.startsWith('data:') || filename.startsWith('/') ? filename : '/icons/' + filename
    canvasRef.current?.addImage(src)
    setShowIconModal(false)
  }, [])

  const handlePersonalIconSelect = useCallback((icon: PersonalIcon) => {
    canvasRef.current?.addImage(icon.originalPng, {
      b1Preparation: {
        crop: { x: 0, y: 0, width: 1, height: 1 },
        threshold: icon.processingParameters?.threshold ?? 128,
        thickening: icon.processingParameters?.thickening ?? 0,
      },
      iconGeneration: icon.generation,
    })
    setShowIconModal(false)
  }, [])

  const handleIconPngImport = useCallback((iconGeneration?: IconGenerationMetadata) => {
    canvasRef.current?.triggerImageUpload({ source: 'chatgpt-manual', iconGeneration })
    setShowIconModal(false)
  }, [])

  const handleClosePdfModal = useCallback(() => {
    setShowPdfModal(false)
    setPendingPdfFile(null)
    setActiveTool('select')
  }, [])

  const handlePdfFileSelected = useCallback((file: File) => {
    setPendingPdfFile(file)
    setActiveTool('pdf')
    setShowPdfModal(true)
  }, [])

  const handlePdfInsert = useCallback((result: PdfRasterizedResult) => {
    canvasRef.current?.addFullSizeImage(result.dataUrl, {
      width: result.width,
      height: result.height,
      ditherAlgorithm: result.ditherAlgorithm,
      ditherThreshold: result.ditherThreshold,
    })
    setShowPdfModal(false)
    setPendingPdfFile(null)
    setActiveTool('select')
  }, [])

  const handleLabelCompositionInsert = useCallback(
    async (
      json: string,
      iconInputs: Array<
        | File
        | {
            dataUrl: string
            name: string
            b1Preparation?: ImageB1Preparation
            iconGeneration?: IconGenerationMetadata
          }
      >
    ) => {
      if (!selectedTemplate || !labelProfile || editorMode !== 'canvas') {
        throw new Error('Abra uma etiqueta no modo Canvas antes de inserir a composição.')
      }

      const composition = parseLabelComposition(json, { width: dims.w, height: dims.h })
      const expectedIconCount = composition.objects.filter((object) => object.type === 'icon').length
      if (iconInputs.length !== expectedIconCount) {
        throw new Error(`Selecione exatamente ${expectedIconCount} PNG${expectedIconCount === 1 ? '' : 's'}, um para cada ícone.`)
      }

      const iconDataUrls: string[] = []
      const iconOptions: Array<{
        b1Preparation?: ImageB1Preparation
        iconGeneration?: IconGenerationMetadata
      }> = []

      for (let index = 0; index < iconInputs.length; index++) {
        const input = iconInputs[index]
        if (input instanceof File) {
          if (input.size > 10 * 1024 * 1024) {
            throw new Error(`O PNG do ícone ${index + 1} excede 10 MB. Exporte uma versão menor.`)
          }
          const signature = new Uint8Array(await input.slice(0, 8).arrayBuffer())
          if (!hasPngSignature(signature)) {
            throw new Error(`O arquivo do ícone ${index + 1} não é um PNG válido. Selecione um arquivo PNG.`)
          }
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onerror = () => reject(new Error(`Não foi possível ler o PNG do ícone ${index + 1}. Selecione-o novamente.`))
            reader.onload = () => {
              if (typeof reader.result === 'string') resolve(reader.result)
              else reject(new Error(`Não foi possível carregar o PNG do ícone ${index + 1}. Selecione-o novamente.`))
            }
            reader.readAsDataURL(input.slice(0, input.size, 'image/png'))
          })
          iconDataUrls.push(dataUrl)
          iconOptions.push({})
        } else {
          iconDataUrls.push(input.dataUrl)
          iconOptions.push({
            b1Preparation: input.b1Preparation,
            iconGeneration: input.iconGeneration,
          })
        }
      }

      const nodeDrafts = toLabelCanvasNodeDrafts(composition, iconDataUrls, iconOptions)
      const canvas = canvasRef.current
      if (!canvas) throw new Error('O canvas não está disponível. Reabra o editor e tente novamente.')
      await canvas.insertComposedNodes(nodeDrafts)
      setShowLabelComposeModal(false)
      showToast(`${nodeDrafts.length} objetos inseridos no canvas.`)
    },
    [dims.w, dims.h, editorMode, labelProfile, selectedTemplate, showToast]
  )

  const handleQuickLabelCreate = useCallback(
    async (title: string, drafts: LabelCanvasNodeDraft[]) => {
      await persistCurrentDraftRef.current()

      const usedIds = new Set<string>()
      const nodes: NodeConfig[] = drafts.map((draft) => {
        let id = crypto.randomUUID()
        while (usedIds.has(id)) id = crypto.randomUUID()
        usedIds.add(id)
        return { ...draft, id } as NodeConfig
      })
      const template = await db.createTemplate({
        name: `Etiqueta rápida — ${title}`.slice(0, 100),
        mode: 'canvas',
        canvas_json: JSON.stringify({ version: 1, nodes }),
        html: null,
        variables: [],
        label_profile: QUICK_LABEL_PROFILE_ID,
        display_orientation: 'landscape',
        corner_style: 'rect',
        density: 3,
        print_rows: [],
        variable_text: null,
      })

      setTemplates((previous) => [...previous, template])
      setBitmap(null)
      setBitmapDims({ w: 0, h: 0 })
      setSelectedObject(null)
      setCanvasNodes([])
      setCanvasSelectedIds([])
      setActiveTool('select')
      setPrintRows([])
      setActivePrintRow(0)
      setVariableValues({})
      setEditorMode('canvas')
      setIsDirty(false)
      setSelectedTemplateId(template.id)
      showToast('Nova etiqueta 50×30 criada como modelo independente.')
    },
    [showToast]
  )

  const transportSupport = useMemo(() => getPrinterTransportSupport(), [])

  const overflowMenuItems = useMemo<HeaderOverflowMenuItem[]>(() => {
    const bleUnavailableReason = transportSupport.bluetooth.supported
      ? null
      : transportSupport.bluetooth.reason === 'insecure-context'
        ? ptBR.printer.bleUnavailableInsecure
        : ptBR.printer.bleUnavailableBrowser
    const serialUnavailableReason = transportSupport.serial.supported
      ? null
      : transportSupport.serial.reason === 'insecure-context'
        ? ptBR.printer.usbUnavailableInsecure
        : ptBR.printer.usbUnavailableBrowser

    const mobilePrinterAndRevertItems: HeaderOverflowMenuItem[] = isNarrowViewport
      ? [
          ...(printerStatus.connected
            ? [
                {
                  id: 'disconnect-printer',
                  label: ptBR.header.disconnectPrinter,
                  disabled: connecting,
                  onSelect: () => {
                    void handleDisconnect()
                  },
                },
              ]
            : [
                {
                  id: 'connect-ble',
                  label: ptBR.header.connectPrinterBle,
                  title: bleUnavailableReason ?? ptBR.printer.connectBleTitle,
                  disabled: connecting || !transportSupport.bluetooth.supported,
                  onSelect: () => {
                    void handleConnectBLE()
                  },
                },
                {
                  id: 'connect-serial',
                  label: ptBR.header.connectPrinterUsb,
                  title: serialUnavailableReason ?? ptBR.printer.connectUsbTitle,
                  disabled: connecting || !transportSupport.serial.supported,
                  onSelect: () => {
                    void handleConnectSerial()
                  },
                },
              ]),
          ...(selectedTemplate && isDirty
            ? [
                {
                  id: 'revert-changes',
                  label: ptBR.header.revertChanges,
                  tone: 'warning' as const,
                  onSelect: () => setShowRevertConfirm(true),
                },
              ]
            : []),
        ]
      : []

    if (mobilePrinterAndRevertItems.length > 0) {
      mobilePrinterAndRevertItems[mobilePrinterAndRevertItems.length - 1] = {
        ...mobilePrinterAndRevertItems[mobilePrinterAndRevertItems.length - 1],
        dividerAfter: true,
      }
    }

    const mobileHeaderItems: HeaderOverflowMenuItem[] =
      isNarrowViewport && !isPreview && !isPrint
        ? [
            {
              id: 'gallery',
              label: ptBR.header.galleryMenuItem(templates.length + STARTER_TEMPLATES_COUNT),
              title: ptBR.header.galleryButtonTitle(templates.length, STARTER_TEMPLATES_COUNT),
              onSelect: () => setShowGallery(true),
            },
            {
              id: 'quick-label',
              label: ptBR.emptyWorkspace.quickLabel,
              onSelect: () => setShowQuickLabelModal(true),
            },
          ]
        : []

    return [
      ...mobilePrinterAndRevertItems,
      ...mobileHeaderItems,
      {
        id: 'save-file',
        label: ptBR.header.saveFile,
        title: ptBR.header.saveFileTitle,
        disabled: !selectedTemplate,
        onSelect: handleSaveTemplateFile,
      },
      {
        id: 'export-png',
        label: ptBR.header.exportPng,
        title: ptBR.header.exportPngTitle,
        disabled: !selectedTemplate || !bitmap || !labelProfile,
        onSelect: handleExportLabelPng,
      },
      {
        id: 'versions',
        label: ptBR.header.versions,
        title: ptBR.header.versionsTitle,
        disabled: !selectedTemplate,
        onSelect: () => setShowVersionsModal(true),
      },
      {
        id: 'label-settings',
        label: ptBR.header.labelSettings,
        disabled: !selectedTemplate,
        onSelect: () => setShowLabelSettings(true),
      },
      {
        id: 'materials',
        label: ptBR.header.materials,
        title: ptBR.header.materialsTitle,
        disabled: !selectedTemplate,
        onSelect: () => setShowMaterialModal(true),
      },
      {
        id: 'history',
        label: ptBR.header.history,
        onSelect: () => setShowHistory(true),
      },
      {
        id: 'backup',
        label: ptBR.header.backup,
        onSelect: () => setShowBackup(true),
      },
    ]
  }, [
    isNarrowViewport,
    isPreview,
    isPrint,
    printerStatus.connected,
    connecting,
    handleConnectBLE,
    handleConnectSerial,
    handleDisconnect,
    selectedTemplate,
    bitmap,
    labelProfile,
    isDirty,
    handleSaveTemplateFile,
    handleExportLabelPng,
    transportSupport,
    templates.length,
  ])

  const sidebarContent = selectedTemplate ? (
    <>
      <BitmapPreview
        bitmap={bitmap}
        width={bitmapDims.w || dims.w}
        height={bitmapDims.h || dims.h}
        labelProfile={labelProfile!}
        displayOrientation={selectedTemplate.display_orientation}
        cornerStyle={selectedTemplate.corner_style}
        printCount={printRows.length > 0 ? printRows.length : 1}
        activePrintRow={activePrintRow}
        prepareOptions={activeMaterialPrepareOptions}
        onExportPng={handleExportLabelPng}
      />
      {editorMode === 'canvas' && (
        <div className="flex-1 overflow-y-auto">
          {multiSelected && (
            <AlignPanel
              onAlign={(dir) => canvasRef.current?.alignSelected(dir)}
              onDistribute={(dir) => canvasRef.current?.distributeSelected(dir)}
            />
          )}
          <PropertiesPanel
            selectedObject={selectedObject}
            onUpdate={(patch) => canvasRef.current?.updateSelected(patch)}
            canvasHeight={dims.h}
          />
          {hasSelection && <DocAlignPanel onAlign={(dir: AlignDocDirection) => canvasRef.current?.alignToDocument(dir)} />}
          <LayerPanel
            nodes={canvasNodes}
            selectedIds={canvasSelectedIds}
            onSelect={(id, options) => canvasRef.current?.selectNode(id, options)}
            onReorder={(from, to) => canvasRef.current?.reorderNodes(from, to)}
            onMoveToFront={(id) => canvasRef.current?.moveToFront(id)}
            onMoveToBack={(id) => canvasRef.current?.moveToBack(id)}
            onMoveForward={(id) => canvasRef.current?.moveForward(id)}
            onMoveBackward={(id) => canvasRef.current?.moveBackward(id)}
          />
        </div>
      )}
      {editorMode === 'html' && <div className="flex-1" />}
    </>
  ) : null

  return (
    <div className="flex flex-col h-dvh bg-[#1a1a1a] text-white overflow-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded focus:bg-blue-700 focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-blue-700"
      >
        Pular para o conteúdo principal
      </a>
      {/* Top bar */}
      <header className="relative z-30 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 border-b border-white/10 bg-[#2a2a2a] shrink-0 min-w-0 whitespace-nowrap">
        <h1 className="sr-only sm:not-sr-only text-sm font-semibold tracking-wide shrink-0">{ptBR.header.title}</h1>
        <div className="min-w-0 max-w-[140px] sm:max-w-none [&>div]:max-w-full [&_button]:max-w-full">
          <TemplateDropdown
            templates={templates}
            selectedTemplateId={selectedTemplateId}
            onSelectTemplate={handleSelectTemplate}
            onCreate={handleCreateTemplate}
            onDelete={handleDeleteTemplate}
            onRename={handleRenameTemplate}
            onImport={handleImportTemplate}
            onImportError={setError}
            onOpenGallery={() => setShowGallery(true)}
            loading={loadingTemplates}
          />
        </div>
        {!isPreview && !isPrint && (
          <>
            <button
              type="button"
              onClick={() => setShowGallery(true)}
              className="hidden sm:flex items-center gap-1.5 rounded border border-blue-500/40 bg-blue-600/20 px-2.5 py-1.5 text-xs font-semibold text-blue-200 transition-colors hover:bg-blue-600/35 hover:border-blue-400 shadow-sm shrink-0"
              title={ptBR.header.galleryButtonTitle(templates.length, STARTER_TEMPLATES_COUNT)}
            >
              <span>📂</span>
              <span>{ptBR.header.galleryButton}</span>
              <span className="rounded-full bg-accent-hover px-1.5 py-0.2 text-[10px] text-white font-mono">
                {templates.length + STARTER_TEMPLATES_COUNT}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowQuickLabelModal(true)}
              className="hidden sm:inline-flex rounded border border-control bg-[#333] px-2.5 py-1.5 text-xs text-gray-200 transition-colors hover:bg-[#444] shrink-0"
            >
              Criar etiqueta rápida
            </button>
          </>
        )}
        {selectedTemplate && (
          <div className={`items-center gap-1 sm:gap-1.5 shrink-0 ${isDirty ? 'flex' : 'hidden sm:flex'}`}>
            <button
              onClick={handleSaveTemplate}
              className={`flex items-center gap-1 text-xs px-2 sm:px-2.5 py-1.5 rounded border transition-colors ${
                isDirty
                  ? 'bg-accent hover:bg-accent-hover text-white border-transparent'
                  : 'bg-[#333] hover:bg-[#444] text-gray-200 border-control'
              }`}
            >
              {isDirty && <span className="w-1.5 h-1.5 rounded-full bg-white inline-block" />}
              {ptBR.common.save}
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => setShowRevertConfirm(true)}
                className="hidden sm:inline-block text-xs px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-ink-muted hover:text-gray-200 rounded border border-control transition-colors"
              >
                {ptBR.common.revert}
              </button>
            )}
          </div>
        )}
        <div className="flex-1 min-w-0" />
        <WsStatusDot status={wsStatus} onClick={() => setShowSettings(true)} />
        <PrinterPanel
          status={printerStatus}
          connecting={connecting}
          onConnectBLE={handleConnectBLE}
          onConnectSerial={handleConnectSerial}
          onDisconnect={handleDisconnect}
          connectionError={printerConnectionError}
          onDismissError={() => setPrinterConnectionError(null)}
          onRefreshRfid={handleRefreshRfid}
          onApplyRfidDimensions={selectedTemplate ? handleApplyRfidDimensions : undefined}
        />
        <button
          type="button"
          onClick={() => setShowPrintBasket(true)}
          className={`text-xs px-2 sm:px-2.5 py-1.5 rounded transition-colors border flex items-center gap-1 sm:gap-1.5 shrink-0 ${
            basketSummary.remainingItemCount > 0
              ? 'bg-blue-900/40 hover:bg-blue-800/40 border-blue-500/50 text-blue-200'
              : basketSummary.completedItemCount > 0
                ? 'bg-green-900/30 hover:bg-green-800/35 border-green-500/40 text-green-200'
                : 'bg-[#333] hover:bg-[#444] border-control text-gray-200'
          }`}
          title={ptBR.header.basketTitle}
          aria-label={ptBR.header.basket}
        >
          <span aria-hidden="true">🧺</span>
          <span className="hidden sm:inline">{ptBR.header.basket}</span>
          {basketSummary.remainingLabels > 0 ? (
            <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-accent text-white font-bold">{basketSummary.remainingLabels}</span>
          ) : basketSummary.completedItemCount > 0 ? (
            <span
              className="px-1.5 py-0.2 text-[10px] rounded-full bg-green-700 text-white font-bold"
              aria-label={ptBR.printBasket.allPrintedButton}
            >
              ✓
            </span>
          ) : null}
        </button>
        <HeaderOverflowMenu items={overflowMenuItems} />
      </header>

      <FeedbackOverlay error={error} onDismissError={() => setError(null)} printSuccess={printSuccess} toast={toast} />

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          {loadingTemplates ? (
            <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center focus:outline-none">
              <div role="status" aria-live="polite" className="text-sm text-ink-muted">
                {ptBR.emptyWorkspace.loading}
              </div>
            </main>
          ) : !selectedTemplate ? (
            <EmptyWorkspace
              templates={templates}
              onSelectTemplate={handleSelectTemplate}
              onOpenGallery={() => setShowGallery(true)}
              onOpenQuickLabel={() => setShowQuickLabelModal(true)}
              onCreateBlankTemplate={() => handleCreateTemplate(ptBR.emptyWorkspace.blankTemplateDefaultName, DEFAULT_PROFILE_ID, 'canvas')}
              onOpenBackup={() => setShowBackup(true)}
              readOnly={isPreview || isPrint}
              onError={setError}
            />
          ) : (
            <div className="flex flex-1 overflow-hidden">
              {editorMode === 'canvas' && (
                <ToolSidebar
                  activeTool={activeTool}
                  onToolChange={setActiveTool}
                  hasSelection={hasSelection}
                  onDelete={() => canvasRef.current?.deleteSelected()}
                  onImageUpload={() => canvasRef.current?.triggerImageUpload()}
                />
              )}
              <main id="main-content" tabIndex={-1} className="flex flex-col flex-1 min-w-0 overflow-hidden focus:outline-none">
                {/* Mode toggle + print toolbar */}
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-2 sm:gap-y-1.5 px-1 sm:px-3 py-1 sm:py-1.5 border-b border-white/10 bg-[#252525] shrink-0">
                  <div className="flex flex-wrap items-center gap-0.5 sm:gap-2 min-w-0">
                    <div className="flex items-center gap-0.5 sm:gap-2">
                      <span className="hidden sm:inline text-xs text-ink-muted">{ptBR.header.mode}</span>
                      <button
                        type="button"
                        aria-pressed={editorMode === 'canvas'}
                        onClick={() => handleSwitchMode('canvas')}
                        className={`text-[11px] sm:text-xs px-1.5 sm:px-2.5 py-1 min-h-[32px] sm:min-h-0 rounded border font-mono transition-colors touch-manipulation ${
                          editorMode === 'canvas'
                            ? 'bg-accent hover:bg-accent-hover text-white border-transparent'
                            : 'bg-[#333] text-gray-200 border-control hover:bg-[#444]'
                        }`}
                      >
                        Canvas
                      </button>
                      <button
                        type="button"
                        aria-pressed={editorMode === 'html'}
                        onClick={() => handleSwitchMode('html')}
                        className={`text-[11px] sm:text-xs px-1.5 sm:px-2.5 py-1 min-h-[32px] sm:min-h-0 rounded border font-mono transition-colors touch-manipulation ${
                          editorMode === 'html'
                            ? 'bg-accent hover:bg-accent-hover text-white border-transparent'
                            : 'bg-[#333] text-gray-200 border-control hover:bg-[#444]'
                        }`}
                      >
                        HTML
                      </button>
                    </div>
                    {editorMode === 'canvas' && (
                      <div className="flex sm:hidden items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => canvasRef.current?.undo()}
                          disabled={!canvasHistory.canUndo}
                          title={ptBR.canvasControls.undoTitle}
                          aria-label={ptBR.canvasControls.undo}
                          className="min-w-[28px] min-h-[32px] w-7 h-8 flex items-center justify-center rounded border border-control bg-[#333] text-gray-200 hover:bg-[#444] hover:text-white transition-colors touch-manipulation disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Icon path={mdiUndo} size={0.7} />
                        </button>
                        <button
                          type="button"
                          onClick={() => canvasRef.current?.redo()}
                          disabled={!canvasHistory.canRedo}
                          title={ptBR.canvasControls.redoTitle}
                          aria-label={ptBR.canvasControls.redo}
                          className="min-w-[28px] min-h-[32px] w-7 h-8 flex items-center justify-center rounded border border-control bg-[#333] text-gray-200 hover:bg-[#444] hover:text-white transition-colors touch-manipulation disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Icon path={mdiRedo} size={0.7} />
                        </button>
                      </div>
                    )}
                    {editorMode === 'canvas' && !isPreview && !isPrint && (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setShowLabelComposeModal(true)}
                        title={ptBR.header.composeGpt}
                        aria-label={isNarrowViewport ? ptBR.header.composeGptMobileLabel : ptBR.header.composeGpt}
                        className="shrink-0 text-center rounded border border-control bg-[#333] px-1.5 sm:px-2.5 py-1 min-h-[32px] sm:min-h-0 text-[11px] sm:text-xs text-gray-100 transition-colors hover:bg-[#444] touch-manipulation"
                      >
                        <span className="sm:hidden" aria-hidden="true">
                          {ptBR.header.composeGptShort}
                        </span>
                        <span className="hidden sm:inline">{ptBR.header.composeGpt}</span>
                      </button>
                    )}
                    <StatusText
                      as="span"
                      text={modeSwitchNotice}
                      className="text-xs text-yellow-400/80 whitespace-normal sm:whitespace-nowrap"
                    />
                  </div>
                  <div className="flex items-center gap-0.5 sm:gap-2 ml-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobilePanelOpen((v) => !v)}
                      aria-expanded={mobilePanelOpen}
                      aria-controls={MOBILE_DRAWER_ID}
                      className={`lg:hidden text-[11px] sm:text-xs px-1.5 sm:px-2.5 py-1 min-h-[32px] min-w-6 sm:min-h-6 rounded border transition-colors flex items-center justify-center gap-1 touch-manipulation ${
                        mobilePanelOpen ? 'bg-accent text-white border-focus' : 'bg-[#333] hover:bg-[#444] text-gray-200 border-control'
                      }`}
                      title={ptBR.header.mobilePanelToggleTitle}
                      aria-label={ptBR.header.mobilePanelToggleLabel}
                    >
                      <span aria-hidden="true">{mobilePanelOpen ? '✕' : '⚙'}</span>
                      <span className="hidden sm:inline">{mobilePanelOpen ? ptBR.common.close : ptBR.header.mobilePanelOpen}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddToBasket}
                      disabled={!bitmap || addingToBasket}
                      aria-busy={addingToBasket || undefined}
                      className="text-[11px] sm:text-xs px-1.5 sm:px-2.5 py-1 min-h-[32px] min-w-6 sm:min-h-0 bg-[#333] hover:bg-[#444] text-blue-200 hover:text-white disabled:opacity-40 rounded border border-control transition-colors flex items-center justify-center gap-1 font-medium touch-manipulation"
                      title={ptBR.header.addToBasketTitle}
                      aria-label="Adicionar à cesta"
                    >
                      <span aria-hidden="true">🧺</span>
                      <span className="hidden sm:inline">+ Cesta</span>
                    </button>
                    <button
                      onClick={handleOpenPrintDialog}
                      disabled={!bitmap}
                      className="text-[11px] sm:text-xs px-1.5 sm:px-3 py-1 min-h-[32px] sm:min-h-0 bg-green-700 hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors font-medium touch-manipulation"
                    >
                      {ptBR.header.print}
                    </button>
                  </div>
                </div>

                {templateLoading ? (
                  <div role="status" aria-live="polite" className="flex-1 flex items-center justify-center text-sm text-gray-400">
                    {ptBR.common.loading}
                  </div>
                ) : editorMode === 'canvas' ? (
                  <LabelCanvas
                    key={`${selectedTemplate.id}:${canvasSyncNonce}`}
                    ref={canvasRef}
                    template={selectedTemplate}
                    variableValues={variableValues}
                    activeTool={activeTool}
                    labelProfile={labelProfile!}
                    displayOrientation={selectedTemplate.display_orientation}
                    onCanvasChange={handleCanvasChange}
                    onBitmapUpdate={handleBitmapUpdate}
                    onSelectionChange={handleSelectionChange}
                    onNodesChange={setCanvasNodes}
                    onToolUsed={() => setActiveTool('select')}
                    onImageImportError={setError}
                    onPdfFileSelected={!isPreview && !isPrint ? handlePdfFileSelected : undefined}
                    onHistoryStateChange={setCanvasHistory}
                  />
                ) : (
                  <Suspense
                    fallback={
                      <div className="flex-1 flex items-center justify-center bg-[#1e1e1e] text-xs text-gray-400">
                        Carregando editor HTML…
                      </div>
                    }
                  >
                    <HtmlEditor
                      templateId={selectedTemplate.id}
                      html={selectedTemplate.html ?? defaultHtmlForProfile(selectedTemplate.label_profile)}
                      profileId={selectedTemplate.label_profile}
                      displayOrientation={selectedTemplate.display_orientation}
                      variableValues={variableValues}
                      onChange={handleHtmlChange}
                      onBitmapUpdate={handleBitmapUpdate}
                      onRenderError={handleHtmlRenderError}
                    />
                  </Suspense>
                )}

                {/* Variable pane */}
                <div className="border-t border-white/10 shrink-0">
                  <div className="flex items-center justify-between gap-1.5 px-2 sm:px-3 py-[3px] bg-[#222] min-w-0">
                    <button
                      type="button"
                      aria-expanded={varPaneOpen}
                      aria-controls="variables-pane"
                      onClick={() => setVarPaneOpen((v) => !v)}
                      className="flex items-center gap-1.5 sm:gap-2 min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded border border-transparent hover:border-control text-xs font-medium text-ink-secondary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus transition-colors min-w-0"
                    >
                      <span aria-hidden="true" className="shrink-0">
                        {varPaneOpen ? '▼' : '▶'}
                      </span>
                      <span className="whitespace-nowrap">{ptBR.variables.title}</span>
                      <span
                        data-testid="variables-count-badge"
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono whitespace-nowrap truncate max-w-[92px] sm:max-w-none ${
                          selectedTemplate.variables.length > 0 || printRows.length > 0
                            ? 'bg-blue-500/25 text-blue-200 border border-blue-400/30'
                            : 'bg-white/10 text-ink-muted'
                        }`}
                      >
                        {ptBR.variables.countSummary(selectedTemplate.variables.length, printRows.length)}
                      </span>
                    </button>
                    {!isPreview && !isPrint && (
                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        <input
                          ref={csvFileInputRef}
                          type="file"
                          accept=".csv,.tsv,text/csv,text/tab-separated-values"
                          className="hidden"
                          onChange={(e) => void handleImportCsvFile(e)}
                        />
                        <button
                          type="button"
                          data-testid="import-csv-btn"
                          onClick={() => csvFileInputRef.current?.click()}
                          title={ptBR.variables.btnImportCsvTitle}
                          className="text-[11px] min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 bg-[#333] hover:bg-[#444] text-amber-200 hover:text-white rounded border border-control transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <span aria-hidden="true">📄</span>
                          <span className="sm:hidden">{ptBR.variables.btnImportCsvShort}</span>
                          <span className="hidden sm:inline">{ptBR.variables.btnImportCsv}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVarPaneOpen(true)
                            setShowSequenceModal(true)
                          }}
                          title="Gerar numeração sequencial para o lote"
                          className="text-[11px] min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 bg-[#333] hover:bg-[#444] text-blue-300 hover:text-white rounded border border-control transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <span aria-hidden="true">🔢</span>
                          <span className="sm:hidden">Seq.</span>
                          <span className="hidden sm:inline">+ Sequência</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVarPaneOpen(true)
                            setShowDateFieldsModal(true)
                          }}
                          title="Calcular datas de fabricação e validade"
                          className="text-[11px] min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 bg-[#333] hover:bg-[#444] text-emerald-300 hover:text-white rounded border border-control transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <span aria-hidden="true">📅</span>
                          <span className="sm:hidden">Datas</span>
                          <span className="hidden sm:inline">+ Datas</span>
                        </button>
                      </div>
                    )}
                  </div>
                  {varPaneOpen && (
                    <div id="variables-pane">
                      <VariableList
                        variables={selectedTemplate.variables}
                        values={variableValues}
                        onChange={handleVariablesChange}
                        onValuesChange={isPreview || isPrint ? () => {} : setVariableValues}
                        onTextChange={handleVariableTextChange}
                        initialText={selectedTemplate.variable_text ?? ''}
                        printRows={printRows}
                        activePrintRow={activePrintRow}
                        onPrintRowsChange={isPreview || isPrint ? () => {} : handlePrintRowsChange}
                        onActivePrintRowChange={setActivePrintRow}
                        templatePlaceholders={templatePlaceholders}
                        syncKey={`${selectedTemplate.id}:${varSyncNonce}`}
                      />
                    </div>
                  )}
                </div>
              </main>

              {/* Right sidebar */}
              {isDesktopViewport ? (
                <aside
                  aria-label="Inspetor de propriedades e camadas"
                  className="hidden lg:flex lg:static lg:w-[280px] shrink-0 border-l border-white/10 flex-col overflow-hidden bg-[#2a2a2a]"
                >
                  {sidebarContent}
                </aside>
              ) : (
                mobilePanelOpen && (
                  <Drawer id={MOBILE_DRAWER_ID} title={ptBR.header.mobilePanelTitle} onClose={() => setMobilePanelOpen(false)}>
                    {sidebarContent}
                  </Drawer>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {(() => {
        const isFallbackBitmapReview = remotePrintReview?.kind === 'bitmap' && Boolean(remotePrintReview.fallbackTemplate)
        const printDialogTemplate =
          remotePrintReview?.kind === 'bitmap' && remotePrintReview.fallbackTemplate ? remotePrintReview.fallbackTemplate : selectedTemplate
        const printDialogLabelProfile =
          remotePrintReview?.kind === 'bitmap' && remotePrintReview.fallbackLabelProfile
            ? remotePrintReview.fallbackLabelProfile
            : labelProfile
        if (!showPrintDialog || !printDialogTemplate || !printDialogLabelProfile) return null
        return (
          <LazyModalBoundary
            loadingLabel="Carregando impressão…"
            onRetry={PrintDialog.reset}
            onClose={() => {
              setShowPrintDialog(false)
              setPrintError(null)
              setRemotePrintReview(null)
              remoteReviewReturnContextRef.current = null
            }}
          >
            <PrintDialog
              key={remotePrintReview?.id ?? `editor-${printDialogTemplate.id}`}
              template={printDialogTemplate}
              initialDensity={remotePrintReview?.kind === 'bitmap' ? remotePrintReview.density : undefined}
              currentBitmap={remotePrintReview?.kind === 'bitmap' ? remotePrintReview.bitmap : bitmap}
              bitmapWidth={remotePrintReview?.kind === 'bitmap' ? remotePrintReview.width : bitmapDims.w || dims.w}
              bitmapHeight={remotePrintReview?.kind === 'bitmap' ? remotePrintReview.height : bitmapDims.h || dims.h}
              printerStatus={printerStatus}
              connecting={connecting}
              onConnectBLE={handleConnectBLE}
              onConnectSerial={handleConnectSerial}
              onDisconnect={handleDisconnect}
              onRefreshRfid={handleRefreshRfid}
              onApplyRfidDimensions={selectedTemplate && remotePrintReview?.kind !== 'bitmap' ? handleApplyRfidDimensions : undefined}
              printerConnectionError={printerConnectionError}
              onDismissPrinterConnectionError={() => setPrinterConnectionError(null)}
              labelProfile={printDialogLabelProfile}
              activeMaterial={isFallbackBitmapReview ? null : activeMaterialConfig}
              printRows={
                remotePrintReview?.kind === 'variables'
                  ? remotePrintReview.singleMode
                    ? []
                    : remotePrintReview.rows
                  : isPreview || isPrint
                    ? []
                    : printRows
              }
              onPrint={handlePrint}
              onBatchPrint={handleBatchPrint}
              onRenderRow={remotePrintReview?.kind === 'bitmap' ? undefined : handleRenderRow}
              batchRenderConcurrency={resolveBatchRenderConcurrency(editorMode)}
              initialVariableValues={
                remotePrintReview?.kind === 'variables'
                  ? (remotePrintReview.rows[0] ?? {})
                  : isFallbackBitmapReview
                    ? Object.fromEntries(printDialogTemplate.variables.map((v) => [v.name, v.default]))
                    : variableValues
              }
              cancelVariableValues={
                remotePrintReview?.kind === 'variables'
                  ? (remoteReviewReturnContextRef.current?.variableValues ?? variableValues)
                  : variableValues
              }
              bitmapLocked={remotePrintReview?.kind === 'bitmap'}
              requestSource={
                remotePrintReview
                  ? (remotePrintReview.source ?? 'Solicitação remota')
                  : isPrint
                    ? 'URL de impressão'
                    : isPreview
                      ? 'URL de prévia'
                      : 'Editor'
              }
              printError={printError}
              onPrintError={setPrintError}
              onCancelReview={(values) => {
                cancelBitmapRendersRef.current()
                const returnContext = remoteReviewReturnContextRef.current
                remoteReviewReturnContextRef.current = null
                if (!returnContext) {
                  if (!sameVariableValues(values, variableValuesRef.current)) {
                    setBitmap(null)
                    setVariableValues(values)
                  }
                  return
                }

                const restoredValues = { ...returnContext.variableValues }
                if (returnContext.templateId === selectedTemplateIdRef.current) {
                  const needsRowRestore = activePrintRowRef.current !== returnContext.activePrintRow
                  const needsVarRestore = !sameVariableValues(restoredValues, variableValuesRef.current)
                  pendingRemoteReviewRestoreRef.current = needsRowRestore ? returnContext : null
                  if (needsRowRestore) {
                    setActivePrintRow(returnContext.activePrintRow)
                  }
                  if (needsVarRestore) {
                    setBitmap(null)
                    setVariableValues(restoredValues)
                  }
                } else if (returnContext.templateId) {
                  pendingRemoteReviewRestoreRef.current = returnContext
                  setBitmap(null)
                  setTemplateLoading(true)
                  setSelectedTemplateId(returnContext.templateId)
                } else {
                  pendingRemoteReviewRestoreRef.current = null
                  setBitmap(null)
                  setSelectedTemplateId(null)
                  setPrintRows([])
                  setActivePrintRow(0)
                  setVariableValues(restoredValues)
                }
              }}
              onClose={() => {
                setShowPrintDialog(false)
                setPrintError(null)
                setPrinterConnectionError(null)
                setRemotePrintReview(null)
                remoteReviewReturnContextRef.current = null
              }}
            />
          </LazyModalBoundary>
        )
      })()}

      {showHistory && <PrintHistory templates={templates} onReprint={handleReprintHistoryJob} onClose={() => setShowHistory(false)} />}

      {showIconModal && (
        <LazyModalBoundary loadingLabel="Carregando ícones…" onRetry={IconModal.reset} onClose={() => setShowIconModal(false)}>
          <IconModal
            onSelect={handleIconSelect}
            onSelectPersonal={handlePersonalIconSelect}
            onImportPng={handleIconPngImport}
            onClose={() => setShowIconModal(false)}
          />
        </LazyModalBoundary>
      )}

      {showFrameModal && (
        <LazyModalBoundary
          loadingLabel="Carregando molduras e fundos…"
          onRetry={FrameModal.reset}
          onClose={() => {
            setShowFrameModal(false)
            setActiveTool('select')
          }}
        >
          <FrameModal
            onSelect={handleFrameSelect}
            onSelectBackground={handleBackgroundSelect}
            onClose={() => {
              setShowFrameModal(false)
              setActiveTool('select')
            }}
          />
        </LazyModalBoundary>
      )}

      {showPdfModal && selectedTemplate && labelProfile && (
        <LazyModalBoundary loadingLabel={ptBR.pdfImport.loadingModal} onRetry={PdfImportModal.reset} onClose={handleClosePdfModal}>
          <PdfImportModal
            initialFile={pendingPdfFile}
            targetWidth={dims.w}
            targetHeight={dims.h}
            onInsert={handlePdfInsert}
            onClose={handleClosePdfModal}
          />
        </LazyModalBoundary>
      )}

      {showLabelComposeModal && selectedTemplate && labelProfile && (
        <LabelComposeModal
          profileName={labelProfile.name}
          width={dims.w}
          height={dims.h}
          onInsert={handleLabelCompositionInsert}
          onClose={() => setShowLabelComposeModal(false)}
        />
      )}

      {showQuickLabelModal && (
        <LazyModalBoundary
          loadingLabel="Carregando etiqueta rápida…"
          onRetry={QuickLabelModal.reset}
          onClose={() => setShowQuickLabelModal(false)}
        >
          <QuickLabelModal onCreate={handleQuickLabelCreate} onClose={() => setShowQuickLabelModal(false)} />
        </LazyModalBoundary>
      )}

      {showLabelSettings && (
        <Modal
          title={ptBR.labelSettings.title}
          onClose={() => setShowLabelSettings(false)}
          dialogClassName="max-w-sm border border-white/10 shadow-2xl"
          bodyClassName="p-0"
        >
          <LabelSettings
            labelProfile={labelProfile!}
            displayOrientation={selectedTemplate!.display_orientation}
            density={selectedTemplate!.density}
            cornerStyle={selectedTemplate!.corner_style}
            materialConfigId={selectedTemplate!.material_config_id}
            materials={materialConfigs.filter((m) => m.profile_id === labelProfile?.id)}
            onProfileChange={handleProfileChange}
            onChange={handleProjectSettingsChange}
            onOpenMaterialModal={() => setShowMaterialModal(true)}
            onCustomProfilesChanged={(profiles) => {
              void db.setSetting(CUSTOM_PROFILES_SETTING_KEY, JSON.stringify(profiles)).catch(() => {})
            }}
            printerConnected={printerStatus.connected}
            onRefreshRfid={handleRefreshRfid}
          />
        </Modal>
      )}

      {/* Depois de Ajustes: aberto a partir dele, precisa pintar por cima (mesmo z-index). */}
      {showMaterialModal && (
        <LazyModalBoundary
          loadingLabel="Carregando materiais…"
          onRetry={MaterialSettingsModal.reset}
          onClose={() => {
            setShowMaterialModal(false)
            void db
              .listMaterialConfigs()
              .then(setMaterialConfigs)
              .catch(() => {})
          }}
        >
          <MaterialSettingsModal
            currentProfileId={labelProfile?.id ?? 'simple-50x30'}
            selectedMaterialId={selectedTemplate?.material_config_id}
            onSelectMaterial={(mat) => {
              void handleProjectSettingsChange({ material_config_id: mat.id, density: mat.density })
              void db
                .listMaterialConfigs()
                .then(setMaterialConfigs)
                .catch(() => {})
            }}
            onClose={() => {
              setShowMaterialModal(false)
              void db
                .listMaterialConfigs()
                .then(setMaterialConfigs)
                .catch(() => {})
            }}
          />
        </LazyModalBoundary>
      )}

      {showSettings && (
        <SettingsPanel
          backendUrl={backendUrl}
          wsStatus={wsStatus}
          onSave={handleSaveBackendUrl}
          onClose={() => setShowSettings(false)}
          onOpenBackup={() => setShowBackup(true)}
        />
      )}

      {showBackup && (
        <LazyModalBoundary loadingLabel="Carregando backup…" onRetry={BackupPanel.reset} onClose={() => setShowBackup(false)}>
          <BackupPanel onClose={() => setShowBackup(false)} onRestoreSuccess={handleRestoreSuccess} />
        </LazyModalBoundary>
      )}

      {showVersionsModal && selectedTemplate && (
        <TemplateVersionsModal
          template={selectedTemplate}
          onClose={() => setShowVersionsModal(false)}
          onRestore={(restored) => {
            setTemplates((prev) => prev.map((t) => (t.id === restored.id ? restored : t)))
            syncEditorToTemplate(restored, false)
            showToast(`Versão restaurada para "${restored.name}".`)
          }}
        />
      )}

      {showSequenceModal && selectedTemplate && (
        <SequenceModal
          existingVariables={selectedTemplate.variables}
          existingRowCount={printRows.length}
          onClose={() => setShowSequenceModal(false)}
          onApply={handleApplySequence}
        />
      )}

      {showDateFieldsModal && selectedTemplate && (
        <DateFieldsModal
          existingVariables={selectedTemplate.variables}
          existingRowsCount={printRows.length}
          onClose={() => setShowDateFieldsModal(false)}
          onApply={handleApplyDateFields}
        />
      )}

      {showPrintBasket && (
        <LazyModalBoundary
          loadingLabel="Carregando cesta de impressão…"
          onRetry={PrintBasketModal.reset}
          onClose={() => {
            setShowPrintBasket(false)
            setPrinterConnectionError(null)
          }}
        >
          <PrintBasketModal
            items={basketItems}
            printerStatus={printerStatus}
            connecting={connecting}
            onConnectBLE={handleConnectBLE}
            onConnectSerial={handleConnectSerial}
            onDisconnect={handleDisconnect}
            printerConnectionError={printerConnectionError}
            onDismissPrinterConnectionError={() => setPrinterConnectionError(null)}
            onUpdateItems={setBasketItems}
            onPrintItem={handlePrintBasketItem}
            onClose={() => {
              setShowPrintBasket(false)
              setPrinterConnectionError(null)
            }}
          />
        </LazyModalBoundary>
      )}

      {showGallery && (
        <LazyModalBoundary
          loadingLabel="Carregando galeria de modelos…"
          onRetry={TemplateGallery.reset}
          onClose={() => setShowGallery(false)}
        >
          <TemplateGallery
            templates={templates}
            selectedTemplateId={selectedTemplateId}
            loading={loadingTemplates}
            onOpenTemplate={(id) => {
              handleSelectTemplate(id)
              setShowGallery(false)
            }}
            onCreateCopy={async (data) => {
              await handleImportTemplate(data)
              setShowGallery(false)
            }}
            onToggleTemplateFavorite={handleToggleTemplateFavorite}
            onRenameTemplate={handleRenameTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onClose={() => setShowGallery(false)}
          />
        </LazyModalBoundary>
      )}

      {showRevertConfirm && (
        <ConfirmDialog
          title={ptBR.confirmDialogs.revertTemplate.title}
          confirmLabel={ptBR.confirmDialogs.revertTemplate.confirm}
          cancelLabel={ptBR.common.cancel}
          confirmVariant="danger"
          canClose={!isReverting}
          onCancel={() => setShowRevertConfirm(false)}
          onConfirm={() => {
            if (!isReverting) void handleRevertTemplate()
          }}
        >
          <p>{ptBR.confirmDialogs.revertTemplate.message}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
