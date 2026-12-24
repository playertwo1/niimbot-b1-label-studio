import { useId, useState } from 'react'
import type { MaterialConfig } from '../../types/material'
import {
  CUSTOM_SIZE_OPTION_VALUE,
  DEFAULT_PROFILE_ID,
  LABEL_PROFILES,
  deleteCustomProfile,
  formatInlineCustomProfileId,
  getProfileDimensionsMm,
  isBuiltInProfileId,
  isInlineCustomProfileId,
  normalizeB1LabelType,
  saveCustomProfile,
} from '../../types/label'
import type { B1LabelType, LabelDisplayOrientation, LabelPrintDirection, LabelProfile } from '../../types/label'
import type { PrinterTelemetry } from '../../lib/printer-client'
import { getConsumablesTypeLabel, resolveRfidProfileMatch } from '../../lib/printer-telemetry'
import { useLabelProfiles } from '../../hooks/useLabelProfiles'
import { usePrinterTelemetry } from '../../hooks/usePrinterTelemetry'
import { ptBR } from '../../i18n/pt-BR'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Select } from '../ui/Select'
import { ToggleButtonGroup } from '../ui/ToggleButtonGroup'
import { B1PrintheadGuardrail, CustomLabelSizeEditor } from './CustomLabelSizeEditor'

interface LabelSettingsProps {
  labelProfile: LabelProfile
  displayOrientation: LabelDisplayOrientation
  density: number
  cornerStyle: 'rect' | 'rounded'
  materialConfigId?: string | null
  materials?: MaterialConfig[]
  onProfileChange: (presetId: string) => void
  onChange: (
    patch: Partial<
      Pick<
        {
          display_orientation: LabelDisplayOrientation
          density: number
          corner_style: 'rect' | 'rounded'
          material_config_id?: string | null
        },
        'display_orientation' | 'density' | 'corner_style' | 'material_config_id'
      >
    >
  ) => void
  onOpenMaterialModal?: () => void
  onCustomProfilesChanged?: (profiles: LabelProfile[]) => void
  printerConnected?: boolean
  printerTelemetry?: PrinterTelemetry
  onRefreshRfid?: () => Promise<void>
}

const TYPE_LABELS: Record<string, string> = {
  simple: 'Padrão / Simples',
  double: 'Dupla',
  cable: 'Cabo / Envelopamento',
}

export function LabelSettings({
  labelProfile,
  displayOrientation,
  density,
  cornerStyle,
  materialConfigId,
  materials = [],
  onProfileChange,
  onChange,
  onOpenMaterialModal,
  onCustomProfilesChanged,
  printerConnected = false,
  printerTelemetry: printerTelemetryProp,
  onRefreshRfid,
}: LabelSettingsProps) {
  const livePrinterTelemetry = usePrinterTelemetry()
  const printerTelemetry = printerTelemetryProp ?? livePrinterTelemetry
  const materialSelectId = useId()
  const { customProfiles } = useLabelProfiles()
  const [customModeForced, setCustomModeForced] = useState(() => isInlineCustomProfileId(labelProfile.id))
  const [presetPendingDelete, setPresetPendingDelete] = useState<{
    id: string
    name: string
  } | null>(null)
  const [presetNotice, setPresetNotice] = useState<string | null>(null)
  const groups = ['simple', 'double', 'cable'] as const
  const activeMaterial = materials.find((m) => m.id === materialConfigId)

  const isInlineCustom = isInlineCustomProfileId(labelProfile.id)
  const isCustomMode = customModeForced || isInlineCustom
  const isSavedCustomPreset = Boolean(labelProfile.custom) && !isInlineCustom && !isBuiltInProfileId(labelProfile.id)
  const { widthMm, heightMm } = getProfileDimensionsMm(labelProfile)
  const printDirectionLabel =
    labelProfile.printDirection === 'left' ? ptBR.labelSettings.printDirectionLeft : ptBR.labelSettings.printDirectionTop

  const handleSelectChange = (value: string) => {
    setPresetNotice(null)
    if (value === CUSTOM_SIZE_OPTION_VALUE) {
      setCustomModeForced(true)
      const inlineId = formatInlineCustomProfileId(
        widthMm,
        heightMm,
        labelProfile.printDirection,
        normalizeB1LabelType(labelProfile.labelType)
      )
      onProfileChange(inlineId)
      return
    }
    setCustomModeForced(false)
    onProfileChange(value)
  }

  const handleCustomDimensionsChange = (
    nextWidthMm: number,
    nextHeightMm: number,
    nextDirection: LabelPrintDirection,
    nextLabelType: B1LabelType
  ) => {
    setPresetNotice(null)
    const inlineId = formatInlineCustomProfileId(nextWidthMm, nextHeightMm, nextDirection, nextLabelType)
    onProfileChange(inlineId)
  }

  const handleSaveCustomPreset = (input: {
    name: string
    widthMm: number
    heightMm: number
    printDirection: LabelPrintDirection
    labelType?: B1LabelType
  }) => {
    const saved = saveCustomProfile(input)
    const nextProfiles = customProfiles.some((p) => p.id === saved.id)
      ? customProfiles.map((p) => (p.id === saved.id ? saved : p))
      : [...customProfiles, saved]
    onCustomProfilesChanged?.(nextProfiles)
    setCustomModeForced(false)
    onProfileChange(saved.id)
    setPresetNotice(ptBR.labelSettings.presetSavedNotice(saved.name))
  }

  const handleSwitchSavedPresetDirection = (nextDirection: LabelPrintDirection) => {
    if (!isSavedCustomPreset) return
    const updated = saveCustomProfile({
      id: labelProfile.id,
      name: labelProfile.name,
      widthMm,
      heightMm,
      printDirection: nextDirection,
      labelType: normalizeB1LabelType(labelProfile.labelType),
    })
    const nextProfiles = customProfiles.some((p) => p.id === updated.id)
      ? customProfiles.map((p) => (p.id === updated.id ? updated : p))
      : [...customProfiles, updated]
    onCustomProfilesChanged?.(nextProfiles)
    const nextDirectionLabel = nextDirection === 'left' ? ptBR.labelSettings.printDirectionLeft : ptBR.labelSettings.printDirectionTop
    setPresetNotice(ptBR.labelSettings.presetDirectionUpdatedNotice(updated.name, nextDirectionLabel))
  }

  const handleConfirmDeleteSavedPreset = () => {
    if (!presetPendingDelete) return
    const { id, name } = presetPendingDelete
    setPresetPendingDelete(null)
    if (isBuiltInProfileId(id)) return
    const deleted = deleteCustomProfile(id)
    if (!deleted) return
    onCustomProfilesChanged?.(customProfiles.filter((p) => p.id !== id))
    if (labelProfile.id === id) {
      setCustomModeForced(false)
      onProfileChange(DEFAULT_PROFILE_ID)
    }
    setPresetNotice(ptBR.labelSettings.presetDeletedNotice(name))
  }

  const rfid = printerConnected ? (printerTelemetry?.rfid ?? null) : null
  const hasRfidDimensions = Boolean(rfid?.tagPresent && typeof rfid.paperWidthMm === 'number' && typeof rfid.paperHeightMm === 'number')

  const handleApplyRfidSize = () => {
    if (!hasRfidDimensions || !rfid) return
    const resolution = resolveRfidProfileMatch(
      rfid.paperWidthMm!,
      rfid.paperHeightMm!,
      customProfiles,
      labelProfile.printDirection,
      rfid.consumablesType
    )
    setCustomModeForced(!resolution.matchedExisting)
    onProfileChange(resolution.profileId)
    setPresetNotice(
      resolution.matchedExisting
        ? ptBR.labelSettings.rfidAppliedMatchedNotice(resolution.matchedName)
        : ptBR.labelSettings.rfidAppliedCustomNotice(resolution.widthMm, resolution.heightMm)
    )
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {printerConnected && (
        <div
          data-testid="label-settings-rfid-card"
          className="flex flex-col gap-2 rounded-md border border-white/10 bg-black/25 p-2.5 text-[11px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-gray-200">{ptBR.labelSettings.rfidDetectedTitle}</span>
            {onRefreshRfid && (
              <button
                type="button"
                onClick={() => void onRefreshRfid()}
                disabled={Boolean(printerTelemetry?.rfidLoading)}
                className="text-[10px] text-blue-400 hover:text-blue-300 underline disabled:opacity-50"
              >
                {printerTelemetry?.rfidLoading ? ptBR.printer.rfidRefreshing : ptBR.printer.rfidRefresh}
              </button>
            )}
          </div>
          {hasRfidDimensions && rfid ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-1 text-gray-300">
                <span className="font-mono font-semibold text-white">
                  {ptBR.labelSettings.rfidDetectedDimensions(rfid.paperWidthMm!, rfid.paperHeightMm!)}
                </span>
                <span className="text-gray-400">
                  {getConsumablesTypeLabel(rfid.consumablesType)}
                  {typeof rfid.remainingPaper === 'number' && typeof rfid.allPaper === 'number'
                    ? ` · ${ptBR.printer.rfidRemaining(rfid.remainingPaper, rfid.allPaper)}`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={handleApplyRfidSize}
                data-testid="apply-rfid-dimensions-btn"
                className="w-full rounded bg-accent hover:bg-accent-hover px-2.5 py-1.5 text-xs font-medium text-white transition-colors"
              >
                {ptBR.labelSettings.rfidApplyButton(rfid.paperWidthMm!, rfid.paperHeightMm!)}
              </button>
            </>
          ) : (
            <p className="text-[11px] text-gray-400 leading-relaxed">
              {printerTelemetry?.rfidError ? ptBR.printer.rfidReadFailed : ptBR.labelSettings.rfidNoTagNotice}
            </p>
          )}
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">{ptBR.labelSettings.profile}</span>
        <Select
          size="sm"
          name="label-profile"
          className="py-1.5"
          value={isCustomMode ? CUSTOM_SIZE_OPTION_VALUE : labelProfile.id}
          onChange={(e) => handleSelectChange(e.target.value)}
        >
          {groups.map((type) => (
            <optgroup key={type} label={TYPE_LABELS[type]}>
              {LABEL_PROFILES.filter((p) => p.type === type).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
          {customProfiles.length > 0 && (
            <optgroup label={ptBR.labelSettings.customPresetsGroup}>
              {customProfiles.map((p) => {
                const dimsMm = getProfileDimensionsMm(p)
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({dimsMm.widthMm}×{dimsMm.heightMm}mm)
                  </option>
                )
              })}
            </optgroup>
          )}
          <option value={CUSTOM_SIZE_OPTION_VALUE}>{ptBR.labelSettings.customSizeOption}</option>
        </Select>
      </label>

      {isCustomMode && (
        <CustomLabelSizeEditor
          widthMm={widthMm}
          heightMm={heightMm}
          printDirection={labelProfile.printDirection}
          labelType={normalizeB1LabelType(labelProfile.labelType)}
          onDimensionsChange={handleCustomDimensionsChange}
          onSavePreset={handleSaveCustomPreset}
          onInteraction={() => setPresetNotice(null)}
        />
      )}

      {isSavedCustomPreset && !isCustomMode && (
        <div className="flex flex-col gap-2 bg-black/20 border border-white/10 rounded p-2.5 text-[11px] text-gray-300">
          <div className="flex items-center justify-between gap-2">
            <span>
              {widthMm}×{heightMm} mm · {labelProfile.canvasSize.w}×{labelProfile.canvasSize.h} px ({printDirectionLabel}) ·{' '}
              {ptBR.mediaType.options[normalizeB1LabelType(labelProfile.labelType)]}
            </span>
            <button
              type="button"
              onClick={() => setPresetPendingDelete({ id: labelProfile.id, name: labelProfile.name })}
              className="text-[11px] text-red-400 hover:text-red-300 underline shrink-0"
            >
              {ptBR.labelSettings.deletePreset}
            </button>
          </div>
          <B1PrintheadGuardrail
            widthMm={widthMm}
            heightMm={heightMm}
            printDirection={labelProfile.printDirection}
            onSwitchDirection={handleSwitchSavedPresetDirection}
          />
        </div>
      )}

      {presetNotice && (
        <div
          role="status"
          aria-live="polite"
          className="text-[11px] text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded px-2.5 py-1.5"
        >
          {presetNotice}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">{ptBR.labelSettings.cornerStyle}</span>
        <ToggleButtonGroup
          ariaLabel={ptBR.labelSettings.cornerStyle}
          value={cornerStyle}
          onChange={(value) => onChange({ corner_style: value })}
          options={[
            { value: 'rect', label: ptBR.labelSettings.cornerRect },
            { value: 'rounded', label: ptBR.labelSettings.cornerRounded },
          ]}
          className="flex gap-2"
          buttonClassName="flex-1 text-xs px-2 py-1.5 rounded border"
          activeClassName="bg-accent text-white border-focus"
          inactiveClassName="bg-[#1a1a1a] text-gray-200 border-control hover:bg-[#242424]"
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs text-ink-muted">{ptBR.labelSettings.orientation}</span>
        <ToggleButtonGroup
          ariaLabel={ptBR.labelSettings.orientation}
          value={displayOrientation}
          onChange={(value) => onChange({ display_orientation: value })}
          options={[
            { value: 'landscape', label: 'Paisagem ↔' },
            { value: 'portrait', label: 'Retrato ↕' },
          ]}
          className="flex gap-2"
          buttonClassName="flex-1 text-xs px-2 py-1.5 rounded border"
          activeClassName="bg-accent text-white border-focus"
          inactiveClassName="bg-[#1a1a1a] text-gray-200 border-control hover:bg-[#242424]"
        />
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">
          {ptBR.labelSettings.defaultDensity}: {density}
        </span>
        <input
          type="range"
          name="density"
          min={1}
          max={5}
          value={density}
          onChange={(e) => onChange({ density: Number(e.target.value) })}
          className="w-full"
        />
      </label>

      {/* Configuração por Material (E15 - G10.1) */}
      <div className="flex flex-col gap-1 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between">
          <label htmlFor={materialSelectId} className="text-xs text-gray-400">
            Material / Calibração
          </label>
          {onOpenMaterialModal && (
            <button type="button" onClick={onOpenMaterialModal} className="text-[11px] text-accent-fg hover:text-blue-300 underline">
              Gerenciar...
            </button>
          )}
        </div>
        <Select
          size="sm"
          id={materialSelectId}
          name="material-config"
          className="py-1.5"
          value={materialConfigId ?? ''}
          onChange={(e) => {
            const val = e.target.value || null
            onChange({ material_config_id: val })
          }}
        >
          <option value="">Padrão (Sem calibração específica)</option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.test_status === 'tested_ok' ? 'Aprovado' : m.test_status === 'tested_failed' ? 'Falhou' : 'Não testado'})
            </option>
          ))}
        </Select>
        {activeMaterial && (
          <div className="text-[10px] text-gray-400 mt-1 flex flex-col gap-0.5 bg-black/20 p-2 rounded border border-white/5">
            <div className="flex justify-between">
              <span>Status:</span>
              <span className={activeMaterial.test_status === 'tested_ok' ? 'text-emerald-400' : 'text-gray-400'}>
                {activeMaterial.test_status === 'tested_ok'
                  ? '✓ Aprovado em teste físico'
                  : activeMaterial.test_status === 'tested_failed'
                    ? '✕ Falhou em teste'
                    : '⚪ Não testado neste aparelho'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Deslocamento:</span>
              <span>
                X: {activeMaterial.offset_x_dots > 0 ? `+${activeMaterial.offset_x_dots}` : activeMaterial.offset_x_dots} pt | Y:{' '}
                {activeMaterial.offset_y_dots > 0 ? `+${activeMaterial.offset_y_dots}` : activeMaterial.offset_y_dots} pt
              </span>
            </div>
          </div>
        )}
      </div>
      {presetPendingDelete && (
        <ConfirmDialog
          title={ptBR.confirmDialogs.deleteCustomPreset.title}
          confirmLabel={ptBR.confirmDialogs.deleteCustomPreset.confirm}
          cancelLabel={ptBR.common.cancel}
          confirmVariant="danger"
          onCancel={() => setPresetPendingDelete(null)}
          onConfirm={handleConfirmDeleteSavedPreset}
        >
          <p>{ptBR.confirmDialogs.deleteCustomPreset.message(presetPendingDelete.name)}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
