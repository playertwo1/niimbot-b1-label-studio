import {
  mdiBattery,
  mdiBattery10,
  mdiBattery30,
  mdiBattery50,
  mdiBattery70,
  mdiBattery90,
  mdiBatteryAlertVariantOutline,
  mdiBatteryUnknown,
} from '@mdi/js'
import {
  LABEL_PROFILES,
  clampLabelMm,
  exceedsB1PrintheadWidth,
  formatInlineCustomProfileId,
  getProfileDimensionsMm,
  isValidB1LabelType,
  mmToDots,
  normalizeB1LabelType,
  type LabelPrintDirection,
  type LabelProfile,
} from '../types/label'
import { ptBR } from '../i18n/pt-BR'

export type BatteryLevelTone = 'good' | 'warn' | 'critical' | 'unknown'

export function getBatteryLevelTone(percent: number | null): BatteryLevelTone {
  if (percent === null || !Number.isFinite(percent)) return 'unknown'
  if (percent <= 15) return 'critical'
  if (percent <= 30) return 'warn'
  return 'good'
}

export function getBatteryIconPath(percent: number | null): string {
  if (percent === null || !Number.isFinite(percent)) return mdiBatteryUnknown
  if (percent <= 10) return mdiBatteryAlertVariantOutline
  if (percent <= 25) return mdiBattery10
  if (percent <= 45) return mdiBattery30
  if (percent <= 65) return mdiBattery50
  if (percent <= 85) return mdiBattery70
  if (percent < 98) return mdiBattery90
  return mdiBattery
}

export const LABEL_TYPE_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: ptBR.printer.consumablesTypes.withGaps },
  { value: 2, label: ptBR.printer.consumablesTypes.black },
  { value: 3, label: ptBR.printer.consumablesTypes.continuous },
  { value: 4, label: ptBR.printer.consumablesTypes.perforated },
  { value: 5, label: ptBR.printer.consumablesTypes.transparent },
  { value: 6, label: ptBR.printer.consumablesTypes.pvcTag },
  { value: 10, label: ptBR.printer.consumablesTypes.blackMarkGap },
  { value: 11, label: ptBR.printer.consumablesTypes.heatShrinkTube },
]

export function getConsumablesTypeLabel(consumablesType: number | undefined | null): string {
  if (typeof consumablesType !== 'number' || !Number.isFinite(consumablesType)) {
    return ptBR.printer.consumablesTypes.unknown
  }
  const match = LABEL_TYPE_OPTIONS.find((option) => option.value === consumablesType)
  return match ? match.label : ptBR.printer.consumablesTypes.other(consumablesType)
}

export interface RfidProfileResolution {
  profileId: string
  matchedExisting: boolean
  matchedName: string
  widthMm: number
  heightMm: number
  printDirection: LabelPrintDirection
  exceedsPrinthead: boolean
  alternateDirectionFits: boolean
  alternateDirection: LabelPrintDirection
}

export function resolveRfidProfileMatch(
  rawWidthMm: number,
  rawHeightMm: number,
  customProfiles: readonly LabelProfile[] = [],
  preferredDirection: LabelPrintDirection = 'top',
  preferredLabelType?: number | null,
): RfidProfileResolution {
  const widthMm = clampLabelMm(rawWidthMm)
  const heightMm = clampLabelMm(rawHeightMm)

  const approxEqual = (a: number, b: number) => Math.abs(a - b) < 0.05
  const targetLabelType = isValidB1LabelType(preferredLabelType) ? preferredLabelType : null
  const matchesLabelType = (profile: LabelProfile) =>
    targetLabelType === null || normalizeB1LabelType(profile.labelType) === targetLabelType

  const savedCustomMatch = customProfiles.find((profile) => {
    if (profile.type !== 'simple') return false
    if (!matchesLabelType(profile)) return false
    const dims = getProfileDimensionsMm(profile)
    return approxEqual(dims.widthMm, widthMm) && approxEqual(dims.heightMm, heightMm)
  })

  if (savedCustomMatch) {
    const widthPx = savedCustomMatch.canvasSize.w
    const heightPx = savedCustomMatch.canvasSize.h
    const alternateDirection: LabelPrintDirection =
      savedCustomMatch.printDirection === 'top' ? 'left' : 'top'
    return {
      profileId: savedCustomMatch.id,
      matchedExisting: true,
      matchedName: savedCustomMatch.name,
      widthMm,
      heightMm,
      printDirection: savedCustomMatch.printDirection,
      exceedsPrinthead: exceedsB1PrintheadWidth(widthPx, heightPx, savedCustomMatch.printDirection),
      alternateDirectionFits: !exceedsB1PrintheadWidth(widthPx, heightPx, alternateDirection),
      alternateDirection,
    }
  }

  const builtInMatch = LABEL_PROFILES.find((profile) => {
    if (profile.type !== 'simple') return false
    if (!matchesLabelType(profile)) return false
    const dims = getProfileDimensionsMm(profile)
    return approxEqual(dims.widthMm, widthMm) && approxEqual(dims.heightMm, heightMm)
  })

  if (builtInMatch) {
    const widthPx = builtInMatch.canvasSize.w
    const heightPx = builtInMatch.canvasSize.h
    const alternateDirection: LabelPrintDirection =
      builtInMatch.printDirection === 'top' ? 'left' : 'top'
    // Built-in profiles with explicit B1 calibration printWindowPx fit within B1 printhead
    const exceedsPrinthead = builtInMatch.calibration
      ? builtInMatch.calibration.printWindowPx.width > 384
      : exceedsB1PrintheadWidth(widthPx, heightPx, builtInMatch.printDirection)
    const alternateDirectionFits = !exceedsB1PrintheadWidth(widthPx, heightPx, alternateDirection)
    return {
      profileId: builtInMatch.id,
      matchedExisting: true,
      matchedName: builtInMatch.name,
      widthMm,
      heightMm,
      printDirection: builtInMatch.printDirection,
      exceedsPrinthead,
      alternateDirectionFits,
      alternateDirection,
    }
  }

  const printDirection: LabelPrintDirection = preferredDirection === 'left' ? 'left' : 'top'
  const alternateDirection: LabelPrintDirection = printDirection === 'top' ? 'left' : 'top'
  const widthPx = mmToDots(widthMm)
  const heightPx = mmToDots(heightMm)

  return {
    profileId: formatInlineCustomProfileId(widthMm, heightMm, printDirection, preferredLabelType ?? undefined),
    matchedExisting: false,
    matchedName: `${widthMm}×${heightMm} mm`,
    widthMm,
    heightMm,
    printDirection,
    exceedsPrinthead: exceedsB1PrintheadWidth(widthPx, heightPx, printDirection),
    alternateDirectionFits: !exceedsB1PrintheadWidth(widthPx, heightPx, alternateDirection),
    alternateDirection,
  }
}

export function resolveEffectiveLabelType(params: {
  manualOverride?: number | null
  rfidConsumablesType?: number | null
  profileLabelType?: number | null
}): number {
  const { manualOverride, rfidConsumablesType, profileLabelType } = params
  if (typeof manualOverride === 'number' && Number.isInteger(manualOverride) && manualOverride > 0) {
    return manualOverride
  }
  if (
    typeof rfidConsumablesType === 'number' &&
    Number.isInteger(rfidConsumablesType) &&
    rfidConsumablesType > 0
  ) {
    return rfidConsumablesType
  }
  if (
    typeof profileLabelType === 'number' &&
    Number.isInteger(profileLabelType) &&
    profileLabelType > 0
  ) {
    return profileLabelType
  }
  return 1
}
