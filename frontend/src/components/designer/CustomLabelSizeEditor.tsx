import { useEffect, useState } from 'react'
import {
  B1_MAX_PRINT_WIDTH_DOTS,
  B1_MAX_PRINT_WIDTH_MM,
  MAX_CUSTOM_LABEL_MM,
  MAX_CUSTOM_PROFILE_NAME_LENGTH,
  MIN_CUSTOM_LABEL_MM,
  clampLabelMm,
  exceedsB1PrintheadWidth,
  formatInlineCustomProfileId,
  getTransverseDots,
  getTransverseMm,
  mmToDots,
  type LabelPrintDirection,
} from '../../types/label'
import { ptBR } from '../../i18n/pt-BR'

interface CustomLabelSizeEditorProps {
  widthMm: number
  heightMm: number
  printDirection: LabelPrintDirection
  onDimensionsChange: (widthMm: number, heightMm: number, printDirection: LabelPrintDirection) => void
  onSavePreset: (input: {
    name: string
    widthMm: number
    heightMm: number
    printDirection: LabelPrintDirection
  }) => void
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
  onDimensionsChange,
  onSavePreset,
}: CustomLabelSizeEditorProps) {
  const [widthInput, setWidthInput] = useState(String(widthMm))
  const [heightInput, setHeightInput] = useState(String(heightMm))
  const [presetName, setPresetName] = useState('')
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  useEffect(() => {
    setWidthInput(String(widthMm))
  }, [widthMm])

  useEffect(() => {
    setHeightInput(String(heightMm))
  }, [heightMm])

  const parsedW = Number(widthInput)
  const parsedH = Number(heightInput)
  const isWidthInRange = Number.isFinite(parsedW) && parsedW >= MIN_CUSTOM_LABEL_MM && parsedW <= MAX_CUSTOM_LABEL_MM
  const isHeightInRange = Number.isFinite(parsedH) && parsedH >= MIN_CUSTOM_LABEL_MM && parsedH <= MAX_CUSTOM_LABEL_MM

  const effectiveW = isWidthInRange ? clampLabelMm(parsedW) : widthMm
  const effectiveH = isHeightInRange ? clampLabelMm(parsedH) : heightMm
  const widthPx = mmToDots(effectiveW)
  const heightPx = mmToDots(effectiveH)

  const handleWidthChange = (raw: string) => {
    setWidthInput(raw)
    setSavedNotice(null)
    const num = Number(raw)
    if (raw.trim() !== '' && Number.isFinite(num) && num >= MIN_CUSTOM_LABEL_MM && num <= MAX_CUSTOM_LABEL_MM) {
      onDimensionsChange(clampLabelMm(num), effectiveH, printDirection)
    }
  }

  const handleHeightChange = (raw: string) => {
    setHeightInput(raw)
    setSavedNotice(null)
    const num = Number(raw)
    if (raw.trim() !== '' && Number.isFinite(num) && num >= MIN_CUSTOM_LABEL_MM && num <= MAX_CUSTOM_LABEL_MM) {
      onDimensionsChange(effectiveW, clampLabelMm(num), printDirection)
    }
  }

  const handleBlurClamp = () => {
    const nextW = clampLabelMm(Number.isFinite(parsedW) && widthInput.trim() !== '' ? parsedW : widthMm)
    const nextH = clampLabelMm(Number.isFinite(parsedH) && heightInput.trim() !== '' ? parsedH : heightMm)
    setWidthInput(String(nextW))
    setHeightInput(String(nextH))
    if (
      formatInlineCustomProfileId(nextW, nextH, printDirection) !==
      formatInlineCustomProfileId(widthMm, heightMm, printDirection)
    ) {
      onDimensionsChange(nextW, nextH, printDirection)
    }
  }

  const handleDirectionChange = (nextDir: LabelPrintDirection) => {
    setSavedNotice(null)
    onDimensionsChange(effectiveW, effectiveH, nextDir)
  }

  const handleSave = () => {
    const finalW = clampLabelMm(isWidthInRange ? parsedW : widthMm)
    const finalH = clampLabelMm(isHeightInRange ? parsedH : heightMm)
    const finalName = presetName.trim() || `${finalW}×${finalH} mm`
    onSavePreset({
      name: finalName,
      widthMm: finalW,
      heightMm: finalH,
      printDirection,
    })
    setPresetName('')
    setSavedNotice(`Predefinição "${finalName}" salva.`)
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
            onChange={(e) => handleWidthChange(e.target.value)}
            onBlur={handleBlurClamp}
            className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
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
            onChange={(e) => handleHeightChange(e.target.value)}
            onBlur={handleBlurClamp}
            className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
          />
        </label>
      </div>

      {(!isWidthInRange || !isHeightInRange) && (
        <div className="text-[10px] text-amber-300">
          Informe dimensões entre {MIN_CUSTOM_LABEL_MM} mm e {MAX_CUSTOM_LABEL_MM} mm.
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
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-[#1a1a1a] text-gray-300 border-white/20 hover:bg-[#242424]'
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
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-[#1a1a1a] text-gray-300 border-white/20 hover:bg-[#242424]'
            }`}
          >
            {ptBR.labelSettings.printDirectionLeft}
          </button>
        </div>
      </div>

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
              setSavedNotice(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSave()
              }
            }}
            placeholder={ptBR.labelSettings.presetNamePlaceholder}
            className="bg-[#1a1a1a] border border-white/20 rounded px-2 py-1 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
          />
        </label>
        <button
          type="button"
          onClick={handleSave}
          className="w-full text-xs font-medium px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white transition-colors"
        >
          {ptBR.labelSettings.saveAsPreset}
        </button>
        {savedNotice && (
          <div role="status" className="text-[11px] text-emerald-300">
            {savedNotice}
          </div>
        )}
      </div>
    </div>
  )
}
