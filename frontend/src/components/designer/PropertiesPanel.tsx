import { useEffect, useState, useCallback, useRef } from 'react'
import type { NodeConfig } from './LabelCanvas'
import { IconPrepareModal } from './IconPrepareModal'
import { QrWizard } from './QrWizard'
import { suggestCanvasTextFit, formatTextFitPreview } from '../../lib/text-fit-canvas'
import type { TextFitResult } from '../../lib/text-fit'
import { ptBR } from '../../i18n/pt-BR'
import { CURATED_FONTS } from '../../data/font-families'
import { ToggleButton, ToggleButtonGroup } from '../ui/ToggleButtonGroup'
import {
  BARCODE_FORMATS,
  clampBarcodeFontSize,
  DEFAULT_BARCODE_DISPLAY_VALUE,
  DEFAULT_BARCODE_FONT_SIZE,
  DEFAULT_BARCODE_FORMAT,
  MAX_BARCODE_FONT_SIZE,
  MIN_BARCODE_FONT_SIZE,
  normalizeBarcodeFormat,
  validateBarcodeContent,
  type BarcodeFormat,
} from '../../lib/canvas-utils'

declare global {
  interface Window {
    queryLocalFonts?: () => Promise<{ family: string; fullName: string }[]>
  }
}

interface PropertiesPanelProps {
  selectedObject: NodeConfig | NodeConfig[] | null
  onUpdate: (patch: Partial<NodeConfig>) => void
  canvasHeight: number
}

interface ObjState {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  // text
  text: string
  fontSize: number
  fontWeight: string // 'normal' | 'bold'
  fontStyle: string // 'normal' | 'italic'
  fontFamily: string
  textAlign: string
  // rect / circle / line
  fill: string
  stroke: string
  strokeWidth: number
  // circle
  radiusX: number
  radiusY: number
  // image
  ditherAlgorithm: 'threshold' | 'floyd-steinberg' | 'atkinson' | 'ordered'
  ditherThreshold: number
  // line
  lineLength: number
  lineAngle: number
  // text height
  heightMode: 'auto' | 'manual'
  verticalAlign: string
  // qr / barcode
  content: string
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H'
  barcodeFormat: BarcodeFormat
  barcodeDisplayValue: boolean
  barcodeFontSize: number
}

function parseFontStyle(style: string): { bold: boolean; italic: boolean } {
  const tokens = (style ?? '').toLowerCase().split(/\s+/)
  return {
    bold: tokens.includes('bold'),
    italic: tokens.includes('italic'),
  }
}

function composeFontStyle(bold: boolean, italic: boolean): string {
  const parts: string[] = []
  if (bold) parts.push('bold')
  if (italic) parts.push('italic')
  return parts.length === 0 ? 'normal' : parts.join(' ')
}

function readState(node: NodeConfig | null): ObjState {
  const defaults: ObjState = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    rotation: 0,
    text: '',
    fontSize: 20,
    fontWeight: 'normal',
    fontStyle: 'normal',
    fontFamily: 'Arial',
    textAlign: 'left',
    fill: '#ffffff',
    stroke: '#000000',
    strokeWidth: 1,
    radiusX: 0,
    radiusY: 0,
    ditherAlgorithm: 'threshold' as const,
    ditherThreshold: 128,
    heightMode: 'auto' as const,
    verticalAlign: 'top',
    lineLength: 100,
    lineAngle: 0,
    content: '',
    errorCorrectionLevel: 'M' as const,
    barcodeFormat: DEFAULT_BARCODE_FORMAT,
    barcodeDisplayValue: DEFAULT_BARCODE_DISPLAY_VALUE,
    barcodeFontSize: DEFAULT_BARCODE_FONT_SIZE,
  }
  if (!node) return defaults

  const base: ObjState = {
    ...defaults,
    x: Math.round(node.x ?? 0),
    y: Math.round(node.y ?? 0),
    rotation: Math.round(node.rotation ?? 0),
  }

  if (node.type === 'text') {
    const { bold, italic } = parseFontStyle(node.fontStyle)
    return {
      ...base,
      width: Math.round(node.width ?? 0),
      height: node.heightMode === 'manual' && node.height ? Math.round(node.height) : 0,
      heightMode: node.heightMode ?? 'auto',
      verticalAlign: node.verticalAlign ?? 'top',
      text: node.text ?? '',
      fontSize: node.fontSize ?? 20,
      fontWeight: bold ? 'bold' : 'normal',
      fontStyle: italic ? 'italic' : 'normal',
      fontFamily: node.fontFamily ?? 'Arial',
      textAlign: node.align ?? 'left',
      fill: node.fill ?? '#000000',
    }
  }

  if (node.type === 'rect') {
    return {
      ...base,
      width: Math.round(node.width ?? 0),
      height: Math.round(node.height ?? 0),
      fill: String(node.fill ?? '#ffffff'),
      stroke: String(node.stroke ?? '#000000'),
      strokeWidth: node.strokeWidth ?? 1,
    }
  }

  if (node.type === 'circle') {
    return {
      ...base,
      radiusX: Math.round(node.radiusX ?? 0),
      radiusY: Math.round(node.radiusY ?? 0),
      fill: String(node.fill ?? '#ffffff'),
      stroke: String(node.stroke ?? '#000000'),
      strokeWidth: node.strokeWidth ?? 1,
    }
  }

  if (node.type === 'line') {
    const pts = node.points ?? [0, 0, 100, 0]
    const dx = (pts[2] ?? 100) - (pts[0] ?? 0)
    const dy = (pts[3] ?? 0) - (pts[1] ?? 0)
    return {
      ...base,
      stroke: String(node.stroke ?? '#000000'),
      strokeWidth: node.strokeWidth ?? 1,
      lineLength: Math.round(Math.sqrt(dx * dx + dy * dy)),
      lineAngle: Math.round(Math.atan2(dy, dx) * (180 / Math.PI)),
    }
  }

  if (node.type === 'qr' || node.type === 'barcode') {
    return {
      ...base,
      width: Math.round(node.width ?? 0),
      height: Math.round(node.height ?? 0),
      content: node.content ?? '',
      errorCorrectionLevel: node.type === 'qr' ? (node.errorCorrectionLevel ?? 'M') : 'M',
      barcodeFormat: node.type === 'barcode' ? normalizeBarcodeFormat(node.format) : DEFAULT_BARCODE_FORMAT,
      barcodeDisplayValue:
        node.type === 'barcode'
          ? (node.displayValue ?? DEFAULT_BARCODE_DISPLAY_VALUE)
          : DEFAULT_BARCODE_DISPLAY_VALUE,
      barcodeFontSize:
        node.type === 'barcode'
          ? clampBarcodeFontSize(node.fontSize)
          : DEFAULT_BARCODE_FONT_SIZE,
    }
  }

  // image
  return {
    ...base,
    width: Math.round(node.width ?? 0),
    height: Math.round(node.height ?? 0),
    ditherAlgorithm: ((node as Extract<NodeConfig, { type: 'image' }>).ditherAlgorithm ?? 'threshold') as ObjState['ditherAlgorithm'],
    ditherThreshold: (node as Extract<NodeConfig, { type: 'image' }>).ditherThreshold ?? 128,
  }
}

export function PropertiesPanel({ selectedObject, onUpdate, canvasHeight }: PropertiesPanelProps) {
  const isArray = Array.isArray(selectedObject)
  const single = !isArray ? (selectedObject as NodeConfig | null) : null

  const [state, setState] = useState<ObjState>(readState(single))
  const [localFonts, setLocalFonts] = useState<string[] | null>(null)
  const [fontsAttempted, setFontsAttempted] = useState(false)
  const [textFitResult, setTextFitResult] = useState<TextFitResult | null>(null)
  const [textFitError, setTextFitError] = useState('')
  const [isSuggestingTextFit, setIsSuggestingTextFit] = useState(false)
  const [showIconPrepare, setShowIconPrepare] = useState(false)
  const [showQrWizard, setShowQrWizard] = useState(false)
  const textFitRevisionRef = useRef(0)

  useEffect(() => {
    textFitRevisionRef.current += 1
    setState(readState(single))
    setShowIconPrepare(false)
    setShowQrWizard(false)
    setTextFitResult(null)
    setTextFitError('')
    setIsSuggestingTextFit(false)
  }, [single, canvasHeight])

  useEffect(() => {
    if (fontsAttempted) return
    if (!single || single.type !== 'text') return
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') {
      setFontsAttempted(true)
      return
    }
    setFontsAttempted(true)
    window
      .queryLocalFonts()
      .then((fonts) => {
        const families = Array.from(new Set(fonts.map((f) => f.family))).sort((a, b) =>
          a.localeCompare(b)
        )
        setLocalFonts(families)
      })
      .catch(() => {
        })
  }, [single, fontsAttempted])

  const apply = useCallback(
    (patch: Partial<ObjState>) => {
      if (!single) return
      textFitRevisionRef.current += 1
      setTextFitResult(null)
      setTextFitError('')
      setIsSuggestingTextFit(false)
      const next = { ...state, ...patch }
      setState(next)

      const nodePatch: Record<string, unknown> = {
        x: next.x,
        y: next.y,
        rotation: next.rotation,
      }

      if (single.type === 'text') {
        nodePatch.width = next.width
        nodePatch.text = next.text
        nodePatch.fontSize = next.fontSize
        nodePatch.fontStyle = composeFontStyle(
          next.fontWeight === 'bold',
          next.fontStyle === 'italic'
        )
        nodePatch.fontFamily = next.fontFamily
        nodePatch.align = next.textAlign
        nodePatch.fill = next.fill
        nodePatch.heightMode = next.heightMode
        nodePatch.height = next.heightMode === 'manual' ? next.height : undefined
        nodePatch.verticalAlign = next.heightMode === 'manual' ? next.verticalAlign : undefined
      }

      if (single.type === 'rect') {
        nodePatch.width = next.width
        nodePatch.height = next.height
        nodePatch.fill = next.fill
        nodePatch.stroke = next.stroke
        nodePatch.strokeWidth = next.strokeWidth
      }

      if (single.type === 'circle') {
        nodePatch.radiusX = next.radiusX
        nodePatch.radiusY = next.radiusY
        nodePatch.fill = next.fill
        nodePatch.stroke = next.stroke
        nodePatch.strokeWidth = next.strokeWidth
      }

      if (single.type === 'line') {
        nodePatch.stroke = next.stroke
        nodePatch.strokeWidth = next.strokeWidth
        const rad = next.lineAngle * (Math.PI / 180)
        nodePatch.points = [0, 0, Math.round(next.lineLength * Math.cos(rad)), Math.round(next.lineLength * Math.sin(rad))]
      }

      if (single.type === 'image') {
        nodePatch.width = next.width
        nodePatch.height = next.height
        nodePatch.ditherAlgorithm = next.ditherAlgorithm
        nodePatch.ditherThreshold = next.ditherThreshold
      }

      if (single.type === 'qr' || single.type === 'barcode') {
        nodePatch.width = next.width
        nodePatch.height = next.height
        nodePatch.content = next.content
        if (single.type === 'qr') nodePatch.errorCorrectionLevel = next.errorCorrectionLevel
        if (single.type === 'barcode') {
          nodePatch.format = next.barcodeFormat
          nodePatch.displayValue = next.barcodeDisplayValue
          nodePatch.fontSize = clampBarcodeFontSize(next.barcodeFontSize)
        }
      }

      onUpdate(nodePatch as Partial<NodeConfig>)
    },
    [single, onUpdate, state]
  )

  const handleSuggestTextFit = async () => {
    if (!single || single.type !== 'text') return
    const requestRevision = textFitRevisionRef.current + 1
    textFitRevisionRef.current = requestRevision
    if (/\{\{[^}]+\}\}/u.test(state.text)) {
      setTextFitResult(null)
      setTextFitError('Este texto contém variáveis. Substitua por um valor real antes de medir.')
      setIsSuggestingTextFit(false)
      return
    }
    const height = state.heightMode === 'manual'
      ? state.height
      : Math.max(0, canvasHeight - Math.max(0, state.y))
    const fontStyle = composeFontStyle(state.fontWeight === 'bold', state.fontStyle === 'italic')
    setIsSuggestingTextFit(true)
    setTextFitResult(null)
    setTextFitError('')
    try {
      const result = await suggestCanvasTextFit(state.text, { width: state.width, height }, {
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        fontStyle,
        lineHeightMultiplier: 1,
      }, localFonts ?? undefined)
      if (textFitRevisionRef.current === requestRevision) setTextFitResult(result)
    } catch (error) {
      if (textFitRevisionRef.current === requestRevision) {
        setTextFitError(error instanceof Error ? error.message : 'Não foi possível medir o texto.')
      }
    } finally {
      if (textFitRevisionRef.current === requestRevision) setIsSuggestingTextFit(false)
    }
  }

  // Nothing selected
  if (!selectedObject || (Array.isArray(selectedObject) && selectedObject.length === 0)) {
    return (
      <div className="p-3 border-b border-white/10">
        <div className="bg-[#1a1a1a] border border-white/10 rounded-md p-3 text-center">
          <p className="text-xs text-ink-secondary leading-relaxed">{ptBR.properties.emptySelection}</p>
        </div>
      </div>
    )
  }

  // Multi-selection: show minimal info only
  if (Array.isArray(selectedObject)) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <p className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">
          {ptBR.properties.multiSelectionTitle(selectedObject.length)}
        </p>
        <p className="text-xs text-ink-secondary leading-relaxed">
          {ptBR.properties.multiSelectionHint(selectedObject.length)}
        </p>
      </div>
    )
  }

  const node = single as NodeConfig
  const isText = node.type === 'text'
  const isRectObj = node.type === 'rect'
  const isCircle = node.type === 'circle'
  const isLine = node.type === 'line'
  const isImage = node.type === 'image'
  const isQR = node.type === 'qr'
  const isBarcode = node.type === 'barcode'
  const barcodeValidation = isBarcode
    ? validateBarcodeContent(state.content, state.barcodeFormat, { allowPlaceholders: true })
    : null
  const barcodeValidationMessage =
    barcodeValidation && !barcodeValidation.valid
      ? barcodeValidation.reason === 'empty'
        ? ptBR.properties.qrBarcode.barcodeEmptyError
        : ptBR.properties.qrBarcode.barcodeInvalidFormatError(state.barcodeFormat)
      : null

  return (
    <div className="flex flex-col gap-4 p-4">
      <p className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">{ptBR.properties.title}</p>

      {isText && (
        <section className="flex flex-col gap-3">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{ptBR.properties.text.title}</p>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-secondary">{ptBR.properties.text.content}</span>
            <textarea
              name="text-content"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1.5 text-xs text-white resize-none focus:outline-none focus:border-accent"
              rows={3}
              value={state.text}
              onChange={(e) => apply({ text: e.target.value })}
            />
          </label>

          <div className="rounded border border-white/10 bg-[#222] p-3">
            <p className="text-xs font-medium text-ink-primary">Ajuste assistido</p>
            <p className="mt-1 text-[11px] text-ink-muted">Mede com a fonte atual e preserva o texto original. A sugestão só é aplicada quando você confirmar.</p>
            <button
              type="button"
              onClick={() => void handleSuggestTextFit()}
              disabled={isSuggestingTextFit || !state.text.trim()}
              className="mt-2 rounded border border-white/20 px-2 py-1 text-[11px] text-gray-200 hover:bg-white/10 disabled:opacity-50"
            >
              {isSuggestingTextFit ? 'Medindo…' : 'Sugerir tamanho e quebra'}
            </button>
            {textFitError && <p role="alert" className="mt-2 text-[11px] text-amber-200">{textFitError}</p>}
            {textFitResult?.status === 'fit' && (
              <div className="mt-2 space-y-2">
                <p className="text-[11px] text-gray-200">
                  {textFitResult.fontSize !== state.fontSize
                    ? `Sugestão: ${textFitResult.fontSize} px · ${textFitResult.lineCount} linha(s).`
                    : `O tamanho atual cabe em ${textFitResult.lineCount} linha(s).`}
                </p>
                <p className="whitespace-pre-wrap break-words rounded bg-[#111] p-2 text-[11px] text-gray-300" style={{ fontFamily: state.fontFamily, fontSize: `${Math.min(textFitResult.fontSize, 18)}px`, fontWeight: state.fontWeight, fontStyle: state.fontStyle }}>
                  {formatTextFitPreview(state.text, textFitResult.lineBreakOffsets)}
                </p>
                {textFitResult.fontSize !== state.fontSize && (
                  <button
                    type="button"
                    onClick={() => apply({ fontSize: textFitResult.fontSize })}
                    className="rounded bg-blue-600 px-2 py-1 text-[11px] text-white hover:bg-blue-500"
                  >
                    Aplicar {textFitResult.fontSize} px
                  </button>
                )}
              </div>
            )}
            {textFitResult?.status === 'impossible' && (
              <p role="alert" className="mt-2 text-[11px] text-amber-200">Não cabe nem a 16 px. Simplifique o conteúdo; o texto será mantido integralmente.</p>
            )}
            {textFitResult?.status === 'measurement-error' && (
              <p role="alert" className="mt-2 text-[11px] text-amber-200">{textFitResult.message}</p>
            )}
            {textFitResult?.status === 'invalid-input' && (
              <p role="alert" className="mt-2 text-[11px] text-amber-200">{textFitResult.message}</p>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.text.fontSize}</span>
            <input
              type="number"
              name="font-size"
              autoComplete="off"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white w-full focus:outline-none focus:border-accent"
              value={state.fontSize}
              min={6}
              max={200}
              onChange={(e) => apply({ fontSize: Number(e.target.value) })}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.text.fontFamily}</span>
            <select
              name="font-family"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1.5 text-xs text-white w-full focus:outline-none focus:border-accent"
              value={state.fontFamily}
              onChange={(e) => apply({ fontFamily: e.target.value })}
              style={{ fontFamily: state.fontFamily }}
            >
              {!CURATED_FONTS.some((f) => f.name === state.fontFamily || f.family === state.fontFamily) &&
                (!localFonts || !localFonts.includes(state.fontFamily)) && (
                  <option value={state.fontFamily} style={{ fontFamily: state.fontFamily }}>
                    {state.fontFamily} (Personalizada)
                  </option>
                )}

              {(['Sans-Serif', 'Condensada / Display', 'Serif / Luxo', 'Mono / Código', 'Decorativa / Manuscrita'] as const).map((cat) => (
                <optgroup key={cat} label={`── ${cat} ──`} className="bg-[#242424] text-gray-400 font-semibold">
                  {CURATED_FONTS.filter((f) => f.category === cat).map((font) => (
                    <option
                      key={font.name}
                      value={font.name}
                      style={{ fontFamily: font.name }}
                      className="bg-[#1a1a1a] text-white py-1"
                    >
                      {font.name} — {font.description}
                    </option>
                  ))}
                </optgroup>
              ))}

              {localFonts && localFonts.length > 0 && (
                <optgroup label="── Fontes do Sistema ──" className="bg-[#242424] text-gray-400 font-semibold">
                  {localFonts.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }} className="bg-[#1a1a1a] text-white">
                      {f}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <div
              className="mt-1 px-2.5 py-1.5 rounded bg-[#111] border border-white/10 text-center text-xs text-gray-200 overflow-hidden text-ellipsis whitespace-nowrap"
              style={{ fontFamily: state.fontFamily }}
            >
              Prévia: {state.fontFamily} • 123 ABC abc
            </div>
          </label>

          <div className="flex gap-2" role="group" aria-label="Estilo do texto">
            <ToggleButton
              pressed={state.fontWeight === 'bold'}
              className="flex-1 py-1 rounded text-xs border"
              onClick={() => apply({ fontWeight: state.fontWeight === 'bold' ? 'normal' : 'bold' })}
            >
              B {ptBR.properties.text.bold}
            </ToggleButton>
            <ToggleButton
              pressed={state.fontStyle === 'italic'}
              className="flex-1 py-1 rounded text-xs border italic"
              onClick={() => apply({ fontStyle: state.fontStyle === 'italic' ? 'normal' : 'italic' })}
            >
              I {ptBR.properties.text.italic}
            </ToggleButton>
          </div>

          <ToggleButtonGroup
            ariaLabel="Alinhamento horizontal do texto"
            value={state.textAlign as 'left' | 'center' | 'right'}
            onChange={(a) => apply({ textAlign: a })}
            options={[
              { value: 'left', label: ptBR.properties.text.alignLeft },
              { value: 'center', label: ptBR.properties.text.alignCenter },
              { value: 'right', label: ptBR.properties.text.alignRight },
            ]}
          />

          <div className="flex flex-col gap-1">
            <span className="text-xs text-ink-secondary">{ptBR.properties.text.heightMode}</span>
            <ToggleButtonGroup
              ariaLabel={ptBR.properties.text.heightMode}
              value={state.heightMode}
              onChange={(mode) => apply({ heightMode: mode })}
              options={[
                { value: 'auto', label: ptBR.properties.text.heightAuto },
                { value: 'manual', label: ptBR.properties.text.heightManual },
              ]}
            />
          </div>

          {state.heightMode === 'manual' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-ink-secondary">Altura manual</span>
                <input
                  type="number"
                  name="text-height"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white w-full focus:outline-none focus:border-accent"
                  value={state.height}
                  min={4}
                  onChange={(e) => apply({ height: Number(e.target.value) })}
                />
              </label>
              <ToggleButtonGroup
                ariaLabel="Alinhamento vertical do texto"
                value={state.verticalAlign as 'top' | 'middle' | 'bottom'}
                onChange={(a) => apply({ verticalAlign: a })}
                options={[
                  { value: 'top', label: ptBR.properties.text.valignTop },
                  { value: 'middle', label: ptBR.properties.text.valignMiddle },
                  { value: 'bottom', label: ptBR.properties.text.valignBottom },
                ]}
              />
            </>
          )}
        </section>
      )}

      {(isQR || isBarcode) && (
        <section className="flex flex-col gap-3">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">
            {isQR ? ptBR.properties.qrBarcode.qrTitle : ptBR.properties.qrBarcode.barcodeTitle}
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-secondary">{ptBR.properties.qrBarcode.content}</span>
            <textarea
              name="qr-content"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1.5 text-xs text-white resize-none focus:outline-none focus:border-accent"
              rows={3}
              value={state.content}
              onChange={(e) => apply({ content: e.target.value })}
            />
          </label>
          {isQR && (
            <>
              <button
                type="button"
                onClick={() => setShowQrWizard(true)}
                className="rounded border border-blue-500/40 bg-blue-950/30 px-3 py-1.5 text-left text-xs text-blue-100 hover:bg-blue-900/40 flex items-center justify-between transition-colors"
              >
                <span>{ptBR.properties.qrBarcode.wizardBtn}</span>
              </button>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-ink-secondary">{ptBR.properties.qrBarcode.errorCorrection}</span>
                <ToggleButtonGroup
                  ariaLabel={ptBR.properties.qrBarcode.errorCorrection}
                  value={state.errorCorrectionLevel}
                  onChange={(lvl) => apply({ errorCorrectionLevel: lvl })}
                  activeClassName="bg-blue-600 text-white border-blue-500"
                  inactiveClassName="bg-[#1a1a1a] text-ink-secondary border-white/20 hover:bg-[#242424] hover:text-white"
                  options={[
                    { value: 'L', label: 'L', title: '7%' },
                    { value: 'M', label: 'M', title: '15%' },
                    { value: 'Q', label: 'Q', title: '25%' },
                    { value: 'H', label: 'H', title: '30%' },
                  ]}
                />
              </div>
            </>
          )}
          {isBarcode && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-ink-secondary">{ptBR.properties.qrBarcode.barcodeFormat}</span>
                <select
                  name="barcode-format"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1.5 text-xs text-white w-full focus:outline-none focus:border-accent"
                  value={state.barcodeFormat}
                  onChange={(e) => apply({ barcodeFormat: normalizeBarcodeFormat(e.target.value) })}
                >
                  {BARCODE_FORMATS.map((fmt) => (
                    <option key={fmt.value} value={fmt.value} className="bg-[#1a1a1a] text-white">
                      {fmt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  name="barcode-display-value"
                  className="h-3.5 w-3.5 rounded border-white/20 bg-[#1a1a1a] accent-blue-500"
                  checked={state.barcodeDisplayValue}
                  onChange={(e) => apply({ barcodeDisplayValue: e.target.checked })}
                />
                <span className="text-xs text-ink-secondary">{ptBR.properties.qrBarcode.showCaption}</span>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-ink-secondary">{ptBR.properties.qrBarcode.captionFontSize}</span>
                <input
                  type="number"
                  name="barcode-font-size"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white w-full focus:outline-none focus:border-accent disabled:opacity-50"
                  value={state.barcodeFontSize}
                  min={MIN_BARCODE_FONT_SIZE}
                  max={MAX_BARCODE_FONT_SIZE}
                  onChange={(e) => {
                    const parsed = Number(e.target.value)
                    if (Number.isFinite(parsed)) {
                      apply({ barcodeFontSize: clampBarcodeFontSize(parsed) })
                    }
                  }}
                />
              </label>

              {barcodeValidationMessage && (
                <p role="alert" className="text-[11px] text-amber-200 leading-snug">
                  {barcodeValidationMessage}
                </p>
              )}
            </>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{ptBR.properties.transform.title}</p>
        <div className="grid grid-cols-2 gap-2">
          {([['x', 'X'], ['y', 'Y']] as const).map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1">
              <span className="text-xs text-gray-400">{label}</span>
              <input
                type="number"
                name={key}
                autoComplete="off"
                className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                value={state[key]}
                onChange={(e) => apply({ [key]: Number(e.target.value) })}
              />
            </label>
          ))}
          {!isCircle && !isLine && !isText && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">Largura (W)</span>
                <input
                  type="number"
                  name="width"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                  value={state.width}
                  onChange={(e) => apply({ width: Number(e.target.value) })}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">Altura (H)</span>
                <input
                  type="number"
                  name="height"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                  value={state.height}
                  onChange={(e) => apply({ height: Number(e.target.value) })}
                />
              </label>
            </>
          )}
          {!isCircle && !isLine && isText && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-400">Largura (W)</span>
              <input
                type="number"
                name="width"
                autoComplete="off"
                className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                value={state.width}
                onChange={(e) => apply({ width: Number(e.target.value) })}
              />
            </label>
          )}
          {isCircle && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">Raio X</span>
                <input
                  type="number"
                  name="radius-x"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                  value={state.radiusX}
                  onChange={(e) => apply({ radiusX: Number(e.target.value) })}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">Raio Y</span>
                <input
                  type="number"
                  name="radius-y"
                  autoComplete="off"
                  className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                  value={state.radiusY}
                  onChange={(e) => apply({ radiusY: Number(e.target.value) })}
                />
              </label>
            </>
          )}
          <label className="flex flex-col gap-1 col-span-2">
            <span className="text-xs text-gray-400">{ptBR.properties.transform.rotation}</span>
            <input
              type="number"
              name="rotation"
              autoComplete="off"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
              value={state.rotation}
              min={-180}
              max={180}
              onChange={(e) => apply({ rotation: Number(e.target.value) })}
            />
          </label>
        </div>
      </section>

      {(isRectObj || isCircle) && (
        <section className="flex flex-col gap-3">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{ptBR.properties.style.title}</p>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.style.fill}</span>
            <input
              type="color"
              name="fill-color"
              className="w-full h-8 rounded border border-white/20 bg-[#1a1a1a] cursor-pointer"
              value={state.fill}
              onChange={(e) => apply({ fill: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.style.stroke}</span>
            <input
              type="color"
              name="stroke-color"
              className="w-full h-8 rounded border border-white/20 bg-[#1a1a1a] cursor-pointer"
              value={state.stroke}
              onChange={(e) => apply({ stroke: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.style.strokeWidth}</span>
            <input
              type="number"
              name="stroke-width"
              autoComplete="off"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
              value={state.strokeWidth}
              min={0}
              max={20}
              onChange={(e) => apply({ strokeWidth: Number(e.target.value) })}
            />
          </label>
        </section>
      )}

      {isImage && (
        <section className="flex flex-col gap-2">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Preparação NIIMBOT B1</p>
          <button type="button" onClick={() => setShowIconPrepare(true)} className="rounded border border-blue-500/40 bg-blue-950/30 px-3 py-2 text-left text-xs text-blue-100 hover:bg-blue-900/40">
            {node.b1Preparation ? 'Ajustar preparação B1' : 'Preparar imagem para B1'}
          </button>
          {node.b1Preparation && <p className="text-[11px] text-green-300">Aplicado: limiar {node.b1Preparation.threshold}, engrossamento {node.b1Preparation.thickening} ponto(s). A prévia reprocessa o PNG original.</p>}
        </section>
      )}

      {isImage && node.iconGeneration && (
        <section className="flex flex-col gap-1.5 rounded border border-white/10 bg-[#222] p-2.5">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Metadados ChatGPT</p>
          <p className="text-[11px] text-ink-secondary"><strong className="text-white">Descrição:</strong> {node.iconGeneration.description}</p>
          <p className="text-[10px] text-ink-muted">Estilo: <span className="text-ink-secondary capitalize">{node.iconGeneration.style}</span> · Simplificação: <span className="text-ink-secondary capitalize">{node.iconGeneration.simplification}</span> · Variação: <span className="text-ink-secondary">{node.iconGeneration.variation}</span></p>
          <details className="mt-1">
            <summary className="cursor-pointer text-[10px] text-blue-300 hover:text-blue-200">Ver prompt utilizado</summary>
            <p className="mt-1 text-[10px] leading-relaxed text-ink-secondary bg-[#161616] p-2 rounded border border-white/5 font-mono select-all">{node.iconGeneration.prompt}</p>
          </details>
        </section>
      )}

      {isImage && !node.b1Preparation && (
        <section className="flex flex-col gap-3">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{ptBR.properties.image.ditherTitle}</p>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-ink-secondary">{ptBR.properties.image.algorithm}</span>
            <ToggleButtonGroup
              ariaLabel={ptBR.properties.image.algorithm}
              value={state.ditherAlgorithm}
              onChange={(alg) =>
                apply({
                  ditherAlgorithm: state.ditherAlgorithm === alg ? 'threshold' : alg,
                  ditherThreshold: state.ditherAlgorithm === alg ? 128 : state.ditherThreshold,
                })
              }
              className="grid grid-cols-2 gap-1"
              buttonClassName="text-xs py-1 px-1 rounded border capitalize"
              activeClassName="bg-blue-600 text-white border-blue-500"
              inactiveClassName="bg-[#1a1a1a] text-ink-secondary border-white/20 hover:bg-[#242424] hover:text-white"
              options={[
                { value: 'threshold', label: 'Threshold' },
                { value: 'floyd-steinberg', label: 'Floyd-S.' },
                { value: 'atkinson', label: 'Atkinson' },
                { value: 'ordered', label: 'Ordered' },
              ]}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.image.threshold} ({state.ditherThreshold})</span>
            <input
              type="range"
              name="dither-threshold"
              min={0}
              max={255}
              value={state.ditherThreshold}
              onChange={(e) => apply({ ditherThreshold: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        </section>
      )}

      {isImage && showIconPrepare && (
        <IconPrepareModal
          key={node.id}
          node={node as Extract<NodeConfig, { type: 'image' }>}
          onApply={(b1Preparation) => {
            onUpdate({ b1Preparation })
            setShowIconPrepare(false)
          }}
          onClose={() => setShowIconPrepare(false)}
        />
      )}

      {isQR && showQrWizard && (
        <QrWizard
          initialPayload={state.content}
          initialErrorCorrection={state.errorCorrectionLevel}
          initialSizeDots={state.width}
          maxCanvasHeight={canvasHeight}
          onClose={() => setShowQrWizard(false)}
          onApply={({ payload, targetSizeDots, errorCorrection }) => {
            apply({
              content: payload,
              width: targetSizeDots,
              height: targetSizeDots,
              errorCorrectionLevel: errorCorrection,
            })
            setShowQrWizard(false)
          }}
        />
      )}

      {isLine && (
        <section className="flex flex-col gap-3">
          <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{ptBR.properties.line.title}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-400">{ptBR.properties.line.length}</span>
              <input
                type="number"
                name="line-length"
                autoComplete="off"
                className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                value={state.lineLength}
                min={1}
                onChange={(e) => apply({ lineLength: Math.max(1, Number(e.target.value)) })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-400">{ptBR.properties.line.angle}</span>
              <input
                type="number"
                name="line-angle"
                autoComplete="off"
                className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
                value={state.lineAngle}
                min={-180}
                max={180}
                onChange={(e) => apply({ lineAngle: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.line.color}</span>
            <input
              type="color"
              name="line-color"
              className="w-full h-8 rounded border border-white/20 bg-[#1a1a1a] cursor-pointer"
              value={state.stroke}
              onChange={(e) => apply({ stroke: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{ptBR.properties.line.thickness}</span>
            <input
              type="number"
              name="stroke-width"
              autoComplete="off"
              className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent"
              value={state.strokeWidth}
              min={1}
              max={20}
              onChange={(e) => apply({ strokeWidth: Number(e.target.value) })}
            />
          </label>
        </section>
      )}
    </div>
  )
}
