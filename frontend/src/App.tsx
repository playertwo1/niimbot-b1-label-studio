import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useParams, useMatch, useSearchParams, useNavigate } from 'react-router-dom'
import { wsClient } from './lib/ws-client'
import type { WsEvent, WsStatus } from './lib/ws-client'
import * as db from './lib/db'
import type { Template, Variable } from './types/project'
import { getProfileById, getCanvasDims, getEffectivePrintDirection } from './types/label'
import type { LabelProfile } from './types/label'
import { defaultHtmlForProfile } from './lib/defaults'
import { printerClient } from './lib/printer-client'
import type { PrinterStatus, PrintOptions } from './lib/printer-client'
import { bitmapToPngBase64 } from './lib/bitmap-utils'
import { prepareBitmapForB1, selectBitmapHalfForB1 } from './lib/label-renderer'
import { TemplateDropdown } from './components/projects/TemplateDropdown'
import { LabelCanvas } from './components/designer/LabelCanvas'
import type { LabelCanvasHandle, NodeConfig } from './components/designer/LabelCanvas'
import { ToolSidebar } from './components/designer/ToolSidebar'
import type { Tool } from './components/designer/ToolSidebar'
import { IconModal } from './components/designer/IconModal'
import { LabelComposeModal } from './components/designer/LabelComposeModal'
import type { IconGenerationMetadata } from './lib/icon-prompt'
import {
  hasPngSignature,
  parseLabelComposition,
  toLabelCanvasNodeDrafts,
} from './lib/label-compose'
import { AlignPanel } from './components/designer/AlignPanel'
import { DocAlignPanel } from './components/designer/DocAlignPanel'
import type { AlignDocDirection } from './components/designer/DocAlignPanel'
import { PropertiesPanel } from './components/designer/PropertiesPanel'
import { LayerPanel } from './components/designer/LayerPanel'
import { LabelSettings } from './components/designer/LabelSettings'
import { VariableList } from './components/designer/VariableList'
import { BitmapPreview } from './components/designer/BitmapPreview'
import { HtmlEditor } from './components/designer/HtmlEditor'
import { PrinterPanel } from './components/printer/PrinterPanel'
import { PrintDialog } from './components/printer/PrintDialog'
import { PrintHistory } from './components/history/PrintHistory'
import { WsStatusDot, SettingsPanel } from './components/settings/SettingsPanel'

function prepareBitmapForPrintHistory(
  bitmap: Uint8Array,
  width: number,
  height: number,
  options: PrintOptions
): { bitmap: Uint8Array; width: number; height: number } {
  const printDirection = options.printDirection ?? 'top'
  const prepared = prepareBitmapForB1(bitmap, width, height, printDirection)
  if (options.printHalf === 'top' || options.printHalf === 'bottom') {
    return selectBitmapHalfForB1(prepared.bitmap, prepared.width, prepared.height, printDirection, options.printHalf)
  }
  return prepared
}

export function App() {
  const { templateId } = useParams<{ templateId?: string }>()
  const isPreview = !!useMatch('/edit/:templateId/preview')
  const isPrint = !!useMatch('/edit/:templateId/print')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const urlVars = useMemo(() => {
    const vars: Record<string, string> = {}
    searchParams.forEach((value, key) => { vars[key] = value })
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
  const [varPaneOpen, setVarPaneOpen] = useState(true)

  // Printer state
  const [printerStatus, setPrinterStatus] = useState<PrinterStatus>({
    connected: false,
    deviceName: null,
    type: null,
  })
  const [connecting, setConnecting] = useState(false)
  const [showPrintDialog, setShowPrintDialog] = useState(false)
  const [autoPrintPending, setAutoPrintPending] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)
  const routeInitDoneRef = useRef(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showLabelSettings, setShowLabelSettings] = useState(false)
  const [showIconModal, setShowIconModal] = useState(false)
  const [showLabelComposeModal, setShowLabelComposeModal] = useState(false)
  const [printSuccess, setPrintSuccess] = useState<string | null>(null)

  // Backend / WS state
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected')
  const [backendUrl, setBackendUrl] = useState('')
  const [showSettings, setShowSettings] = useState(false)

  const [toast, setToast] = useState<string | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  const [templateLoading, setTemplateLoading] = useState(false)

  const canvasRef = useRef<LabelCanvasHandle | null>(null)
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const varSaveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const selectedTemplateIdRef = useRef(selectedTemplateId)
  useEffect(() => { selectedTemplateIdRef.current = selectedTemplateId }, [selectedTemplateId])
  const bitmapResolverRef = useRef<((bmp: Uint8Array, w: number, h: number) => void) | null>(null)
  const hydratingRef = useRef(false)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }, [])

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
    async function init() {
      const [tpls, lastId, storedUrl] = await Promise.all([
        db.listTemplates(),
        db.getSetting('lastTemplateId'),
        db.getSetting('backendUrl'),
      ])
      setTemplates(tpls)
      if (templateId && tpls.some((t) => t.id === templateId)) {
        setSelectedTemplateId(templateId)
      } else if (lastId && tpls.some((t) => t.id === lastId)) {
        setSelectedTemplateId(lastId)
      }
      if (storedUrl) {
        setBackendUrl(storedUrl)
        connectWs(storedUrl)
      }
      setLoadingTemplates(false)
    }
    init().catch((e: unknown) =>
      setError(e instanceof Error ? e.message : 'Failed to load')
    )
    return () => wsClient.disconnect()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function connectWs(url: string) {
    const wsUrl = url.replace(/^http/, 'ws') + '/ws/terminal'
    wsClient.connect(
      wsUrl,
      (event: WsEvent) => {
        if (event.type === 'queue:variables') {
          if (event.template_id !== selectedTemplateIdRef.current) {
            setSelectedTemplateId(event.template_id)
            showToast('Template switched by remote print request')
          }
          setPrintRows(event.rows)
          setActivePrintRow(0)
          setShowPrintDialog(true)
        } else if (event.type === 'queue:bitmap') {
          const binary = atob(event.bitmap_b64)
          const bytes = new Uint8Array(binary.length)
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
          if (bytes.length !== event.width * event.height) {
            setError(`Remote bitmap is ${bytes.length} bytes, expected ${event.width * event.height} (1 byte per pixel)`)
            return
          }
          setBitmap(bytes)
          setBitmapDims({ w: event.width, h: event.height })
          setShowPrintDialog(true)
        }
      },
      setWsStatus
    )
  }

  const handleSaveBackendUrl = useCallback(async (url: string) => {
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
    if (!selectedTemplateId) {
      setIsDirty(false)
      setTemplateLoading(false)
      return
    }
    const id = selectedTemplateId
    hydratingRef.current = true
    setTemplateLoading(true)
    db.getDraft(id).then(async (draft) => {
      const committed = await db.getTemplate(id)
      if (!committed) {
        setTemplateLoading(false)
        setIsDirty(false)
        setTimeout(() => { hydratingRef.current = false }, 800)
        return
      }
      const effective = draft ? { ...committed, ...draft.data } : committed
      setTemplates((prev) => prev.map((t) => t.id === id ? effective : t))
      const rows = effective.print_rows ?? []
      setBitmap(null)
      setSelectedObject(null)
      setActiveTool('select')
      setModeSwitchNotice(null)
      setCanvasNodes([])
      setCanvasSelectedIds([])
      setPrintRows(rows)
      setActivePrintRow(0)
      if (!isPreview && !isPrint) setVariableValues(rows[0] ?? {})
      setEditorMode(effective.mode ?? 'canvas')
      setIsDirty(draft !== null)
      setTemplateLoading(false)
      setTimeout(() => { hydratingRef.current = false }, 800)
    }).catch(() => {
      // fallback: reset without draft
      const base = templates.find((t) => t.id === id)
      if (base) {
        const rows = base.print_rows ?? []
        setPrintRows(rows)
        setActivePrintRow(0)
        if (!isPreview && !isPrint) setVariableValues(rows[0] ?? {})
        setEditorMode(base.mode ?? 'canvas')
      }
      setBitmap(null)
      setSelectedObject(null)
      setActiveTool('select')
      setModeSwitchNotice(null)
      setCanvasNodes([])
      setCanvasSelectedIds([])
      setIsDirty(false)
      setTemplateLoading(false)
      setTimeout(() => { hydratingRef.current = false }, 800)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateId])

  // Sync variableValues from active print row
  useEffect(() => {
    if (isPreview || isPrint) return
    const row = printRows[activePrintRow] ?? printRows[0] ?? {}
    setVariableValues(row)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePrintRow, printRows, isPreview, isPrint])

  const handleCreateTemplate = useCallback(async (
    name: string,
    presetId: string,
    mode: 'canvas' | 'html'
  ) => {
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
    setSelectedTemplateId(template.id)
  }, [])

  const handleDeleteTemplate = useCallback(async (id: string) => {
    await db.deleteTemplate(id)
    setTemplates((prev) => prev.filter((t) => t.id !== id))
    if (selectedTemplateId === id) setSelectedTemplateId(null)
  }, [selectedTemplateId])

  const handleRenameTemplate = useCallback(async (id: string, name: string) => {
    setTemplates((prev) => prev.map((t) => t.id === id ? { ...t, name } : t))
    await db.updateTemplate(id, { name })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to rename'))
  }, [])

  const handleImportTemplate = useCallback(async (data: Omit<Template, 'id' | 'created_at' | 'updated_at'>) => {
    const template = await db.createTemplate(data)
    setTemplates((prev) => [...prev, template])
    setSelectedTemplateId(template.id)
  }, [])

  const handleCanvasChange = useCallback((json: string) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, canvas_json: json } : t)
    )
    const nodes = canvasRef.current?.getNodes() ?? []
    setCanvasNodes(nodes)
    const ids = canvasRef.current?.getSelectedIds() ?? []
    setCanvasSelectedIds(ids)
    if (hydratingRef.current) return
    setIsDirty(true)
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current)
    saveDebounceRef.current = setTimeout(() => {
      db.saveDraft(selectedTemplateId, { canvas_json: json })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
    }, 500)
  }, [selectedTemplateId])

  const handleHtmlChange = useCallback((html: string) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, html } : t)
    )
    if (hydratingRef.current) return
    setIsDirty(true)
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current)
    saveDebounceRef.current = setTimeout(() => {
      db.saveDraft(selectedTemplateId, { html })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
    }, 500)
  }, [selectedTemplateId])

  const handleBitmapUpdate = useCallback((bmp: Uint8Array, w: number, h: number) => {
    setBitmap(bmp)
    setBitmapDims({ w, h })
    if (bitmapResolverRef.current) {
      bitmapResolverRef.current(bmp, w, h)
      bitmapResolverRef.current = null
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

  const pendingVarData = useRef<{ variables?: Variable[]; print_rows?: Record<string, string>[]; variable_text?: string }>({})

  const flushVarSave = useCallback((id: string) => {
    if (varSaveDebounceRef.current) clearTimeout(varSaveDebounceRef.current)
    varSaveDebounceRef.current = setTimeout(() => {
      const patch = pendingVarData.current
      pendingVarData.current = {}
      db.saveDraft(id, patch)
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
    }, 500)
  }, [])

  const handleVariablesChange = useCallback((vars: Variable[]) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, variables: vars } : t)
    )
    if (hydratingRef.current) return
    setIsDirty(true)
    pendingVarData.current.variables = vars
    flushVarSave(selectedTemplateId)
  }, [selectedTemplateId, flushVarSave])

  const handleVariableTextChange = useCallback((text: string) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, variable_text: text } : t)
    )
    if (hydratingRef.current) return
    setIsDirty(true)
    pendingVarData.current.variable_text = text
    flushVarSave(selectedTemplateId)
  }, [selectedTemplateId, flushVarSave])

  const handlePrintRowsChange = useCallback((rows: Record<string, string>[]) => {
    if (!selectedTemplateId) return
    setPrintRows(rows)
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, print_rows: rows } : t)
    )
    if (hydratingRef.current) return
    setIsDirty(true)
    pendingVarData.current.print_rows = rows
    flushVarSave(selectedTemplateId)
  }, [selectedTemplateId, flushVarSave])

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null
  const labelProfile: LabelProfile | null = selectedTemplate ? getProfileById(selectedTemplate.label_profile) : null
  const dims = labelProfile && selectedTemplate
    ? getCanvasDims(labelProfile, selectedTemplate.display_orientation)
    : { w: 0, h: 0 }

  // Reset route init when template or route changes
  useEffect(() => {
    routeInitDoneRef.current = false
  }, [templateId, isPreview, isPrint])

  // Handle /preview and /print routes: inject URL vars and trigger mode
  useEffect(() => {
    if (!selectedTemplate || routeInitDoneRef.current) return
    if (!isPreview && !isPrint) return
    routeInitDoneRef.current = true
    if (Object.keys(urlVars).length > 0) {
      setVariableValues(urlVars)
    }
    setShowPrintDialog(true)
    if (isPrint) {
      setAutoPrintPending(true)
    }
  }, [selectedTemplate, isPreview, isPrint, urlVars])

  const handleProfileChange = useCallback(async (presetId: string) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, label_profile: presetId } : t)
    )
    setIsDirty(true)
    await db.saveDraft(selectedTemplateId, { label_profile: presetId })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
  }, [selectedTemplateId])

  const handleProjectSettingsChange = useCallback(async (
    patch: Partial<Pick<Template, 'display_orientation' | 'density' | 'corner_style'>>
  ) => {
    if (!selectedTemplateId) return
    setTemplates((prev) =>
      prev.map((t) => t.id === selectedTemplateId ? { ...t, ...patch } : t)
    )
    setIsDirty(true)
    await db.saveDraft(selectedTemplateId, patch)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
  }, [selectedTemplateId])

  const handleSwitchMode = useCallback(() => {
    if (!selectedTemplateId || !selectedTemplate) return
    const nextMode = editorMode === 'canvas' ? 'html' : 'canvas'
    const notice = nextMode === 'html'
      ? 'Switching to HTML mode will not carry over canvas elements.'
      : 'Switching to Canvas mode will not carry over HTML content.'
    setModeSwitchNotice(notice)
    setEditorMode(nextMode)
    setBitmap(null)
    setIsDirty(true)
    db.saveDraft(selectedTemplateId, { mode: nextMode })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save mode'))
    setTimeout(() => setModeSwitchNotice(null), 4000)
  }, [editorMode, selectedTemplateId, selectedTemplate])

  const handleSaveTemplate = useCallback(async () => {
    if (!selectedTemplateId || !selectedTemplate) return
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current)
    if (varSaveDebounceRef.current) clearTimeout(varSaveDebounceRef.current)
    const patch: Partial<Template> = {
      canvas_json: selectedTemplate.canvas_json,
      html: selectedTemplate.html,
      variables: selectedTemplate.variables,
      variable_text: selectedTemplate.variable_text,
      print_rows: selectedTemplate.print_rows,
      label_profile: selectedTemplate.label_profile,
      display_orientation: selectedTemplate.display_orientation,
      density: selectedTemplate.density,
      corner_style: selectedTemplate.corner_style,
      mode: selectedTemplate.mode,
    }
    await db.updateTemplate(selectedTemplateId, patch)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to save'))
    await db.deleteDraft(selectedTemplateId)
      .catch(() => { /* non-fatal */ })
    setIsDirty(false)
    showToast('Saved')
  }, [selectedTemplateId, selectedTemplate, showToast])

  const handleRevertTemplate = useCallback(async () => {
    if (!selectedTemplateId) return
    if (!window.confirm('Discard unsaved changes and revert to the last saved version?')) return
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current)
    if (varSaveDebounceRef.current) clearTimeout(varSaveDebounceRef.current)
    await db.deleteDraft(selectedTemplateId)
      .catch(() => { /* non-fatal */ })
    const committed = await db.getTemplate(selectedTemplateId)
    if (!committed) return
    setTemplates((prev) => prev.map((t) => t.id === selectedTemplateId ? committed : t))
    const rows = committed.print_rows ?? []
    setBitmap(null)
    setSelectedObject(null)
    setActiveTool('select')
    setModeSwitchNotice(null)
    setCanvasNodes([])
    setCanvasSelectedIds([])
    setPrintRows(rows)
    setActivePrintRow(0)
    setVariableValues(rows[0] ?? {})
    setEditorMode(committed.mode ?? 'canvas')
    setIsDirty(false)
  }, [selectedTemplateId])

  // Printer handlers
  const handleConnectBLE = useCallback(async () => {
    setConnecting(true)
    try {
      await printerClient.connectBluetooth()
      setPrinterStatus(printerClient.getStatus())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'BLE connection failed')
    } finally {
      setConnecting(false)
    }
  }, [])

  const handleConnectSerial = useCallback(async () => {
    setConnecting(true)
    try {
      await printerClient.connectSerial()
      setPrinterStatus(printerClient.getStatus())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Serial connection failed')
    } finally {
      setConnecting(false)
    }
  }, [])

  const handleDisconnect = useCallback(async () => {
    await printerClient.disconnect()
    setPrinterStatus(printerClient.getStatus())
  }, [])

  const handlePrint = useCallback(async (
    printVariables: Record<string, string>,
    options: PrintOptions
  ) => {
    if (!bitmap || !selectedTemplate) return

    const w = bitmapDims.w || dims.w
    const h = bitmapDims.h || dims.h
    const printerName = printerStatus.deviceName ?? 'Unknown'

    let printError: string | undefined
    try {
      await printerClient.print(bitmap, w, h, options)
    } catch (e) {
      printError = e instanceof Error ? e.message : 'Print failed'
      throw e
    } finally {
      try {
        const historyBitmap = prepareBitmapForPrintHistory(bitmap, w, h, options)
        const pngB64 = await bitmapToPngBase64(historyBitmap.bitmap, historyBitmap.width, historyBitmap.height)
        await db.savePrintJob({
          template_id: selectedTemplate.id,
          variables_used: printVariables,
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

    setShowPrintDialog(false)
    setPrintSuccess(`Printed ${options.quantity}x on ${printerName}`)
    setTimeout(() => setPrintSuccess(null), 4000)
  }, [bitmap, bitmapDims, selectedTemplate, printerStatus, dims])

  // Show error immediately if auto-print is pending but printer is not connected
  useEffect(() => {
    if (!autoPrintPending || printerStatus.connected) return
    setPrintError('No printer connected')
  }, [autoPrintPending, printerStatus.connected])

  // Execute auto-print as soon as printer is connected and bitmap is ready
  useEffect(() => {
    if (!autoPrintPending || !printerStatus.connected || !bitmap || !selectedTemplate) return
    setAutoPrintPending(false)
    setPrintError(null)
    const lp = getProfileById(selectedTemplate.label_profile)
    handlePrint(variableValues, {
      density: selectedTemplate.density,
      quantity: 1,
      labelType: lp.labelType,
      printDirection: getEffectivePrintDirection(lp, selectedTemplate.display_orientation ?? 'landscape'),
    }).catch((e: unknown) => {
      setPrintError(e instanceof Error ? e.message : 'Print failed')
    })
  }, [autoPrintPending, printerStatus.connected, bitmap, selectedTemplate, variableValues, handlePrint])

  const handleBatchPrint = useCallback(async (
    rows: Record<string, string>[],
    options: PrintOptions
  ) => {
    if (!selectedTemplate) return
    const w = bitmapDims.w || dims.w
    const h = bitmapDims.h || dims.h
    const printerName = printerStatus.deviceName ?? 'Unknown'

    for (const row of rows) {
      const values = row

      setVariableValues(values)

      const { bmp, bw, bh } = await new Promise<{ bmp: Uint8Array; bw: number; bh: number }>((resolve) => {
        bitmapResolverRef.current = (b, bw, bh) => resolve({ bmp: b, bw, bh })
        setTimeout(() => {
          if (bitmapResolverRef.current) {
            bitmapResolverRef.current = null
            resolve({ bmp: bitmap!, bw: w, bh: h })
          }
        }, 500)
      })

      const historyBitmap = prepareBitmapForPrintHistory(bmp, bw, bh, options)
      try {
        await printerClient.print(bmp, bw, bh, { ...options, quantity: 1 })
        await db.savePrintJob({
          template_id: selectedTemplate.id,
          variables_used: values,
          bitmap_png_b64: await bitmapToPngBase64(historyBitmap.bitmap, historyBitmap.width, historyBitmap.height),
          printer_name: printerName,
          printed_at: new Date().toISOString(),
          success: true,
          error: null,
        })
      } catch (e) {
        try {
          await db.savePrintJob({
            template_id: selectedTemplate.id,
            variables_used: values,
            bitmap_png_b64: await bitmapToPngBase64(historyBitmap.bitmap, historyBitmap.width, historyBitmap.height),
            printer_name: printerName,
            printed_at: new Date().toISOString(),
            success: false,
            error: e instanceof Error ? e.message : 'Print failed',
          })
        } catch { /* non-fatal */ }
        throw e
      }
    }

    setShowPrintDialog(false)
    setPrintSuccess(`Printed ${rows.length} labels on ${printerName}`)
    setTimeout(() => setPrintSuccess(null), 4000)
  }, [selectedTemplate, bitmapDims, dims, printerStatus, bitmap])

  const handleRenderRow = useCallback(async (
    vars: Record<string, string>
  ): Promise<{ bitmap: Uint8Array; w: number; h: number }> => {
    const w = bitmapDims.w || dims.w
    const h = bitmapDims.h || dims.h
    setVariableValues(vars)
    return new Promise((resolve) => {
      bitmapResolverRef.current = (b, bw, bh) => resolve({ bitmap: b, w: bw, h: bh })
      setTimeout(() => {
        if (bitmapResolverRef.current) {
          bitmapResolverRef.current = null
          resolve({ bitmap: bitmap!, w, h })
        }
      }, 500)
    })
  }, [bitmapDims, dims, bitmap])

  // Intercept 'icon' tool: open modal and revert tool to 'select'
  useEffect(() => {
    if (activeTool === 'icon') {
      setShowIconModal(true)
      setActiveTool('select')
    }
  }, [activeTool])

  const hasSelection = selectedObject != null
  const multiSelected = Array.isArray(selectedObject) && selectedObject.length >= 2

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editorMode !== 'canvas') return
      if (!selectedTemplate) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const active = document.activeElement
      const tag = (active?.tagName ?? '').toLowerCase()
      const isEditable = active?.hasAttribute('contenteditable') === true
      const isInsideMonaco = !!active?.closest?.('.monaco-editor')
      if (['input', 'textarea', 'select'].includes(tag) || isEditable || isInsideMonaco) return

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
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSelection) {
        canvasRef.current?.deleteSelected()
        e.preventDefault()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editorMode, selectedTemplate, hasSelection])

  const handleIconSelect = useCallback((filename: string) => {
    canvasRef.current?.addImage('/icons/' + filename)
    setShowIconModal(false)
  }, [])

  const handleIconPngImport = useCallback((iconGeneration?: IconGenerationMetadata) => {
    canvasRef.current?.triggerImageUpload({ source: 'chatgpt-manual', iconGeneration })
    setShowIconModal(false)
  }, [])

  const handleLabelCompositionInsert = useCallback(async (json: string, iconFiles: File[]) => {
    if (!selectedTemplate || !labelProfile || editorMode !== 'canvas') {
      throw new Error('Abra uma etiqueta no modo Canvas antes de inserir a composição.')
    }

    const composition = parseLabelComposition(json, { width: dims.w, height: dims.h })
    const expectedIconCount = composition.objects.filter((object) => object.type === 'icon').length
    if (iconFiles.length !== expectedIconCount) {
      throw new Error(`Selecione exatamente ${expectedIconCount} PNG${expectedIconCount === 1 ? '' : 's'}, um para cada ícone.`)
    }

    const iconDataUrls = await Promise.all(iconFiles.map(async (file, index) => {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error(`O PNG do ícone ${index + 1} excede 10 MB. Exporte uma versão menor.`)
      }
      const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer())
      if (!hasPngSignature(signature)) {
        throw new Error(`O arquivo do ícone ${index + 1} não é um PNG válido. Selecione um arquivo PNG.`)
      }

      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error(`Não foi possível ler o PNG do ícone ${index + 1}. Selecione-o novamente.`))
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result)
          else reject(new Error(`Não foi possível carregar o PNG do ícone ${index + 1}. Selecione-o novamente.`))
        }
        reader.readAsDataURL(file.slice(0, file.size, 'image/png'))
      })
    }))

    const nodeDrafts = toLabelCanvasNodeDrafts(composition, iconDataUrls)
    const canvas = canvasRef.current
    if (!canvas) throw new Error('O canvas não está disponível. Reabra o editor e tente novamente.')
    await canvas.insertComposedNodes(nodeDrafts)
    setShowLabelComposeModal(false)
    showToast(`${nodeDrafts.length} objetos inseridos no canvas.`)
  }, [dims.w, dims.h, editorMode, labelProfile, selectedTemplate, showToast])


  return (
    <div className="flex flex-col h-screen bg-[#1a1a1a] text-white overflow-hidden">
      {/* Top bar */}
      <header className="flex items-center gap-3 px-5 py-3 border-b border-white/10 bg-[#2a2a2a] shrink-0">
        <h1 className="text-sm font-semibold tracking-wide">Niimbot Label Designer</h1>
        <span className="text-xs bg-accent/20 text-accent px-1.5 py-0.5 rounded font-mono">M4</span>
        <TemplateDropdown
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onSelectTemplate={setSelectedTemplateId}
          onCreate={handleCreateTemplate}
          onDelete={handleDeleteTemplate}
          onRename={handleRenameTemplate}
          onImport={handleImportTemplate}
          loading={loadingTemplates}
        />
        {selectedTemplate && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleSaveTemplate}
              className={`flex items-center gap-1 text-xs px-3 py-1.5 rounded border border-white/10 transition-colors ${
                isDirty
                  ? 'bg-accent hover:bg-accent/80 text-white'
                  : 'bg-[#333] hover:bg-[#444] text-gray-300'
              }`}
            >
              {isDirty && <span className="w-1.5 h-1.5 rounded-full bg-white inline-block" />}
              Save
            </button>
            {isDirty && (
              <button
                onClick={handleRevertTemplate}
                className="text-xs px-3 py-1.5 bg-[#333] hover:bg-[#444] text-gray-400 hover:text-gray-200 rounded border border-white/10 transition-colors"
              >
                Revert
              </button>
            )}
          </div>
        )}
        <div className="flex-1" />
        <WsStatusDot status={wsStatus} onClick={() => setShowSettings(true)} />
        <PrinterPanel
          status={printerStatus}
          connecting={connecting}
          onConnectBLE={handleConnectBLE}
          onConnectSerial={handleConnectSerial}
          onDisconnect={handleDisconnect}
        />
        {selectedTemplate && (
          <button
            onClick={() => setShowLabelSettings(true)}
            className="text-xs px-3 py-1.5 bg-[#333] hover:bg-[#444] rounded transition-colors border border-white/10"
          >
            Label Settings
          </button>
        )}
        <button
          onClick={() => setShowHistory(true)}
          className="text-xs px-3 py-1.5 bg-[#333] hover:bg-[#444] rounded transition-colors border border-white/10"
        >
          History
        </button>
        {error && (
          <span className="text-xs text-red-400 bg-red-900/20 px-2 py-0.5 rounded">
            {error}
            <button className="ml-2 text-red-300 hover:text-white" onClick={() => setError(null)}>×</button>
          </span>
        )}
        {printSuccess && (
          <span className="text-xs text-green-400 bg-green-900/20 px-2 py-0.5 rounded">
            {printSuccess}
          </span>
        )}
        {toast && (
          <span className="text-xs text-blue-300 bg-blue-900/20 px-2 py-0.5 rounded animate-pulse">
            {toast}
          </span>
        )}
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          {!selectedTemplate ? (
            <div className="flex-1 flex items-center justify-center text-gray-500">
              <p className="text-sm">Select a template to open the designer</p>
            </div>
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
              <div className="flex flex-col flex-1 overflow-hidden">
                {/* Mode toggle + print toolbar */}
                <div className="flex items-center gap-3 px-3 py-1.5 border-b border-white/10 bg-[#252525] shrink-0">
                  <span className="text-xs text-gray-400">Mode:</span>
                  <button
                    onClick={handleSwitchMode}
                    className={`text-xs px-2.5 py-1 rounded font-mono transition-colors ${
                      editorMode === 'canvas'
                        ? 'bg-blue-600 text-white'
                        : 'bg-[#333] text-gray-300 hover:bg-[#444]'
                    }`}
                  >
                    Canvas
                  </button>
                  <button
                    onClick={handleSwitchMode}
                    className={`text-xs px-2.5 py-1 rounded font-mono transition-colors ${
                      editorMode === 'html'
                        ? 'bg-blue-600 text-white'
                        : 'bg-[#333] text-gray-300 hover:bg-[#444]'
                    }`}
                  >
                    HTML
                  </button>
                  {editorMode === 'canvas' && !isPreview && !isPrint && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setShowLabelComposeModal(true)}
                      className="rounded border border-white/15 bg-[#333] px-2.5 py-1 text-xs text-gray-100 transition-colors hover:bg-[#444]"
                    >
                      Compor etiqueta com ChatGPT
                    </button>
                  )}
                  {modeSwitchNotice && (
                    <span className="text-xs text-yellow-400/80 ml-2">{modeSwitchNotice}</span>
                  )}
                  <div className="flex-1" />
                  <button
                    onClick={() => setShowPrintDialog(true)}
                    disabled={!bitmap}
                    className="text-xs px-3 py-1 bg-green-700 hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors font-medium"
                  >
                    Print
                  </button>
                </div>

                {templateLoading ? (
                  <div className="flex-1" />
                ) : editorMode === 'canvas' ? (
                  <LabelCanvas
                    ref={canvasRef}
                    template={selectedTemplate}
                    variableValues={variableValues}
                    activeTool={activeTool}
                    labelProfile={labelProfile!}
                    displayOrientation={selectedTemplate.display_orientation}
                    onCanvasChange={handleCanvasChange}
                    onBitmapUpdate={handleBitmapUpdate}
                    onSelectionChange={handleSelectionChange}
                    onToolUsed={() => setActiveTool('select')}
                    onImageImportError={showToast}
                  />
                ) : (
                  <HtmlEditor
                    html={selectedTemplate.html ?? defaultHtmlForProfile(selectedTemplate.label_profile)}
                    profileId={selectedTemplate.label_profile}
                    variableValues={variableValues}
                    onChange={handleHtmlChange}
                    onBitmapUpdate={handleBitmapUpdate}
                  />
                )}

                {/* Variable pane */}
                <div className="border-t border-white/10 shrink-0">
                  <button
                    onClick={() => setVarPaneOpen(v => !v)}
                    className="w-full flex items-center gap-2 px-3 py-1 bg-[#222] hover:bg-[#2a2a2a] transition-colors text-xs text-gray-500"
                  >
                    <span>{varPaneOpen ? '▼' : '▶'}</span>
                    <span>Variables</span>
                  </button>
                  {varPaneOpen && (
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
                      syncKey={selectedTemplate.id}
                    />
                  )}
                </div>
              </div>

              {/* Right sidebar */}
              <div className="w-[280px] shrink-0 border-l border-white/10 flex flex-col overflow-hidden bg-[#2a2a2a]">
                <BitmapPreview
                  bitmap={bitmap}
                  width={bitmapDims.w || dims.w}
                  height={bitmapDims.h || dims.h}
                  labelProfile={labelProfile!}
                  displayOrientation={selectedTemplate.display_orientation}
                  cornerStyle={selectedTemplate.corner_style}
                  printCount={printRows.length > 0 ? printRows.length : 1}
                  activePrintRow={activePrintRow}
                />
                {editorMode === 'canvas' && (
                  <>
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
                      />
                      {hasSelection && (
                        <DocAlignPanel onAlign={(dir: AlignDocDirection) => canvasRef.current?.alignToDocument(dir)} />
                      )}
                      <LayerPanel
                        nodes={canvasNodes}
                        selectedIds={canvasSelectedIds}
                        onSelect={(id) => canvasRef.current?.selectNode(id)}
                        onReorder={(from, to) => canvasRef.current?.reorderNodes(from, to)}
                        onMoveToFront={(id) => canvasRef.current?.moveToFront(id)}
                        onMoveToBack={(id) => canvasRef.current?.moveToBack(id)}
                        onMoveForward={(id) => canvasRef.current?.moveForward(id)}
                        onMoveBackward={(id) => canvasRef.current?.moveBackward(id)}
                      />
                    </div>
                  </>
                )}
                {editorMode === 'html' && <div className="flex-1" />}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {showPrintDialog && selectedTemplate && (
        <PrintDialog
          template={selectedTemplate}
          currentBitmap={bitmap}
          bitmapWidth={bitmapDims.w || dims.w}
          bitmapHeight={bitmapDims.h || dims.h}
          printerStatus={printerStatus}
          labelProfile={labelProfile!}
          printRows={isPreview || isPrint ? [] : printRows}
          onPrint={handlePrint}
          onBatchPrint={handleBatchPrint}
          onRenderRow={isPreview || isPrint ? undefined : handleRenderRow}
          initialVariableValues={variableValues}
          printError={printError}
          onPrintError={setPrintError}
          onClose={() => { setShowPrintDialog(false); setPrintError(null) }}
        />
      )}

      {showHistory && <PrintHistory onClose={() => setShowHistory(false)} />}

      {showIconModal && (
        <IconModal
          onSelect={handleIconSelect}
          onImportPng={handleIconPngImport}
          onClose={() => setShowIconModal(false)}
        />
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

      {showLabelSettings && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowLabelSettings(false)}>
          <div className="bg-[#2a2a2a] border border-white/10 rounded-lg w-80 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <h2 className="text-sm font-semibold">Label Settings</h2>
              <button onClick={() => setShowLabelSettings(false)} className="text-gray-400 hover:text-white text-lg leading-none">×</button>
            </div>
            <LabelSettings
              labelProfile={labelProfile!}
              displayOrientation={selectedTemplate!.display_orientation}
              density={selectedTemplate!.density}
              cornerStyle={selectedTemplate!.corner_style}
              onProfileChange={handleProfileChange}
              onChange={handleProjectSettingsChange}
            />
          </div>
        </div>
      )}

      {showSettings && (
        <SettingsPanel
          backendUrl={backendUrl}
          wsStatus={wsStatus}
          onSave={handleSaveBackendUrl}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
