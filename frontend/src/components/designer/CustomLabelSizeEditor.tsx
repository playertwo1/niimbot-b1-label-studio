import { useEffect, useId, useState } from 'react'
import {
  B1_MAX_PRINT_WIDTH_DOTS,
  B1_MAX_PRINT_WIDTH_MM,
  B1_SUPPORTED_LABEL_TYPES,
  DEFAULT_B1_LABEL_TYPE,
  MAX_CUSTOM_LABEL_MM,
  MAX_CUSTOM_PROFILE_NAME_LENGTH,
  MIN_CUSTOM_LABEL_MM,
  clampLabelMm,
  exceedsB1PrintheadWidth,
  getTransverseDots,
  getTransverseMm,
  mmToDots,
  normalizeB1LabelType,
  type B1LabelType,
  type LabelPrintDirection,
} from '../../types/label'
import { ptBR } from '../../i18n/pt-BR'

export function isValidCustomDimensionInput(raw: string): boolean {
  if (raw.trim() === '') return false
  const num = Number(raw)
  return Number.isFinite(num) && num >= MIN_CUSTOM_LABEL_MM && num <= MAX_CUSTOM_LABEL_MM
}

interface CustomLabelSizeEditorProps {
  widthMm: number
  heightMm: number
  printDirection: LabelPrintDirection
  labelType?: B1LabelType
  onDimensionsChange: (
    widthMm: number,
    heightMm: number,
    printDirection: LabelPrintDirection,
    labelType: B1LabelType,
  ) => void
  onSavePreset: (input: {
    name: string
    widthMm: number
    heightMm: number
    printDirection: LabelPrintDirection
    labelType: B1LabelType
  }) => void
  onInteraction?: () => void
}

export function B1PrintheadGuardrail({
  widthMm,
  heightMm,
  printDirection,
  onSwitchDirection,
}: {
  widthMm: number
  heightMm: number
  printDirection: LabelPrintDirection
  onSwitchDirection?: (next: LabelPrintDirection) => void
}) {
  const widthPx = mmToDots(widthMm)
  const heightPx = mmToDots(heightMm)
  const transverseDots = getTransverseDots(widthPx, heightPx, printDirection)
  const transverseMm = getTransverseMm(widthMm, heightMm, printDirection)
  const exceeds = exceedsB1PrintheadWidth(widthPx, heightPx, printDirection)

  const alternateDir: LabelPrintDirection = printDirection === 'top' ? 'left' : 'top'
  const alternateTransverseMm = getTransverseMm(widthMm, heightMm, alternateDir)
  const alternateFits = !exceedsB1PrintheadWidth(widthPx, heightPx, alternateDir)
  const alternateDirLabel =
    alternateDir === 'left' ? ptBR.labelSettings.printDirectionLeft : ptBR.labelSettings.printDirectionTop

  if (!exceeds) {
    return (
      <div className="text-[11px] text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
        <span>✓ Cabeça B1 ({transverseMm} mm)</span>
        <span className="font-mono text-[10px] text-emerald-200/90">
          {transverseDots}/{B1_MAX_PRINT_WIDTH_DOTS} pt
        </span>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="text-[11px] text-amber-200 bg-amber-950/60 border border-amber-500/50 rounded px-2.5 py-2 flex flex-col gap-1.5"
    >
      <div className="font-medium text-amber-100">
        ⚠ Limite da cabeça B1 excedido ({transverseMm} mm / {transverseDots} pt)
      </div>
      <p className="text-[10px] leading-relaxed text-amber-200/90">
        O eixo transversal supera o limite de {B1_MAX_PRINT_WIDTH_MM} mm ({B1_MAX_PRINT_WIDTH_DOTS} pt) da B1 e as bordas serão cortadas sem redimensionamento.{' '}
        {alternateFits
          ? `Mude a direção para "${alternateDirLabel}" (${alternateTransverseMm} mm) ou reduza para até ${B1_MAX_PRINT_WIDTH_MM} mm.`
          : `Reduza a largura ou altura para no máximo ${B1_MAX_PRINT_WIDTH_MM} mm.`}
      </p>
      {alternateFits && onSwitchDirection && (
        <button
          type="button"
          onClick={() => onSwitchDirection(alternateDir)}
          className="self-start text-[11px] font-medium px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/40 transition-colors"
        >
          Trocar para {alternateDirLabel}
        </button>
      )}
    </div>
  )
}

export function CustomLabelSizeEditor({
  widthMm,
  heightMm,
  printDirection,
  labelType = DEFAULT_B1_LABEL_TYPE,
  onDimensionsChange,
  onSavePreset,
  onInteraction,
}: CustomLabelSizeEditorProps) {
  const rangeHintId = useId()
  const [widthInput, setWidthInput] = useState(String(widthMm))
  const [heightInput, setHeightInput] = useState(String(heightMm))
  const [selectedLabelType, setSelectedLabelType] = useState<B1LabelType>(() => normalizeB1LabelType(labelType))
  const [presetName, setPresetName] = useState('')

  useEffect(() => {
    setWidthInput(String(widthMm))
  }, [widthMm])

  useEffect(() => {
    setHeightInput(String(heightMm))
  }, [heightMm])

  useEffect(() => {
    setSelectedLabelType(normalizeB1LabelType(labelType))
  }, [labelType])

  const parsedW = Number(widthInput)
  const parsedH = Number(heightInput)
  const isWidthInRange = isValidCustomDimensionInput(widthInput)
  const isHeightInRange = isValidCustomDimensionInput(heightInput)
  const areDimensionsValid = isWidthInRange && isHeightInRange

  const effectiveW = isWidthInRange ? clampLabelMm(parsedW) : widthMm
  const effectiveH = isHeightInRange ? clampLabelMm(parsedH) : heightMm
  const widthPx = mmToDots(effectiveW)
  const heightPx = mmToDots(effectiveH)

  const handleWidthChange = (raw: string) => {
    setWidthInput(raw)
    onInteraction?.()
    if (isValidCustomDimensionInput(raw)) {
      onDimensionsChange(clampLabelMm(Number(raw)), effectiveH, printDirection, selectedLabelType)
    }
  }

  const handleHeightChange = (raw: string) => {
    setHeightInput(raw)
    onInteraction?.()
    if (isValidCustomDimensionInput(raw)) {
      onDimensionsChange(effectiveW, clampLabelMm(Number(raw)), printDirection, selectedLabelType)
    }
  }

  const handleDirectionChange = (nextDir: LabelPrintDirection) => {
    onInteraction?.()
    onDimensionsChange(effectiveW, effectiveH, nextDir, selectedLabelType)
  }

  const handleLabelTypeChange = (raw: string) => {
    const nextLabelType = normalizeB1LabelType(Number(raw))
    setSelectedLabelType(nextLabelType)
    onInteraction?.()
    onDimensionsChange(effectiveW, effectiveH, printDirection, nextLabelType)
  }

  const handleSave = () => {
    if (!areDimensionsValid) return
    const finalW = clampLabelMm(parsedW)
    const finalH = clampLabelMm(parsedH)
    const finalName = presetName.trim() || `${finalW}×${finalH} mm`
    onSavePreset({
      name: finalName,
      widthMm: finalW,
      heightMm: finalH,
      printDirection,
      labelType: selectedLabelType,
    })
    setPresetName('')
  }

  return (
    <div className="flex flex-col gap-2.5 bg-black/25 border border-white/10 rounded-md p-2.5">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-gray-300">{ptBR.labelSettings.customWidthMm}</span>
          <input
            type="number"
            name="custom-width-mm"
            min={MIN_CUSTOM_LABEL_MM}
            max={MAX_CUSTOM_LABEL_MM}
            step={1}
            value={widthInput}
            aria-invalid={!isWidthInRange}
            aria-describedby={!isWidthInRange ? rangeHintId : undefined}
            onChange={(e) => handleWidthChange(e.target.value)}
            className={`bg-[#1a1a1a] border rounded px-2 py-1 text-xs text-white focus:outline-none ${
              isWidthInRange
                ? 'border-control focus:border-focus focus:ring-1 focus:ring-focus'
                : 'border-amber-400 focus:border-amber-300'
            }`}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-gray-300">{ptBR.labelSettings.customHeightMm}</span>
          <input
            type="number"
            name="custom-height-mm"
            min={MIN_CUSTOM_LABEL_MM}
            max={MAX_CUSTOM_LABEL_MM}
            step={1}
            value={heightInput}
            aria-invalid={!isHeightInRange}
            aria-describedby={!isHeightInRange ? rangeHintId : undefined}
            onChange={(e) => handleHeightChange(e.target.value)}
            className={`bg-[#1a1a1a] border rounded px-2 py-1 text-xs text-white focus:outline-none ${
              isHeightInRange
                ? 'border-control focus:border-focus focus:ring-1 focus:ring-focus'
                : 'border-amber-400 focus:border-amber-300'
            }`}
          />
        </label>
      </div>

      {!areDimensionsValid && (
        <div id={rangeHintId} role="alert" className="text-[10px] text-amber-300">
          {ptBR.labelSettings.customDimensionsRangeError(MIN_CUSTOM_LABEL_MM, MAX_CUSTOM_LABEL_MM)}
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-gray-400">
        <span>Resolução (203 DPI):</span>
        <span className="font-mono text-gray-200">{widthPx} × {heightPx} px</span>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-gray-300">{ptBR.labelSettings.printDirection}</span>
        <div className="flex gap-1.5" role="group" aria-label={ptBR.labelSettings.printDirection}>
          <button
            type="button"
            aria-pressed={printDirection === 'top'}
            onClick={() => handleDirectionChange('top')}
            className={`flex-1 text-[11px] px-2 py-1 rounded border transition-colors ${
              printDirection === 'top'
                ? 'bg-accent text-white border-focus'
                : 'bg-[#1a1a1a] text-gray-300 border-control hover:bg-[#242424]'
            }`}
          >
            {ptBR.labelSettings.printDirectionTop}
          </button>
          <button
            type="button"
            aria-pressed={printDirection === 'left'}
            onClick={() => handleDirectionChange('left')}
            className={`flex-1 text-[11px] px-2 py-1 rounded border transition-colors ${
              printDirection === 'left'
                ? 'bg-accent text-white border-focus'
                : 'bg-[#1a1a1a] text-gray-300 border-control hover:bg-[#242424]'
            }`}
          >
            {ptBR.labelSettings.printDirectionLeft}
          </button>
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-gray-300">{ptBR.mediaType.shortLabel}</span>
        <select
          name="custom-label-type"
          value={selectedLabelType}
          onChange={(e) => handleLabelTypeChange(e.target.value)}
          className="bg-[#1a1a1a] border border-control rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
        >
          {B1_SUPPORTED_LABEL_TYPES.map((typeValue) => (
            <option key={typeValue} value={typeValue}>
              {ptBR.mediaType.options[typeValue]}
            </option>
          ))}
        </select>
      </label>

      <B1PrintheadGuardrail
        widthMm={effectiveW}
        heightMm={effectiveH}
        printDirection={printDirection}
        onSwitchDirection={handleDirectionChange}
      />

      <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-gray-300">Nome da predefinição</span>
          <input
            type="text"
            name="custom-preset-name"
            maxLength={MAX_CUSTOM_PROFILE_NAME_LENGTH}
            value={presetName}
            onChange={(e) => {
              setPresetName(e.target.value)
              onInteraction?.()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (!areDimensionsValid) return
                handleSave()
              }
            }}
            placeholder={ptBR.labelSettings.presetNamePlaceholder}
            className="bg-[#1a1a1a] border border-control rounded px-2 py-1 text-xs text-white placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
          />
        </label>
        <button
          type="button"
          disabled={!areDimensionsValid}
          onClick={handleSave}
          className="w-full text-xs font-medium px-2.5 py-1.5 rounded bg-accent hover:bg-accent-hover text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent"
        >
          {ptBR.labelSettings.saveAsPreset}
        </button>
      </div>
    </div>
  )
}
