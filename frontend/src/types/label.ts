export type LabelType = 'simple' | 'double' | 'cable'
export type LabelCornerStyle = 'rect' | 'rounded'
export type LabelPrintDirection = 'top' | 'left'
export type LabelDisplayOrientation = 'landscape' | 'portrait'
export type B1LabelType = 1 | 2 | 5

export const B1_SUPPORTED_LABEL_TYPES = [1, 2, 5] as const
export const DEFAULT_B1_LABEL_TYPE: B1LabelType = 1

export function isValidB1LabelType(value: unknown): value is B1LabelType {
  return typeof value === 'number' && (B1_SUPPORTED_LABEL_TYPES as readonly number[]).includes(value)
}

export function normalizeB1LabelType(value: unknown): B1LabelType {
  return isValidB1LabelType(value) ? value : DEFAULT_B1_LABEL_TYPE
}

export const DOTS_PER_MM = 8
export const MIN_CUSTOM_LABEL_MM = 10
export const MAX_CUSTOM_LABEL_MM = 200
export const MIN_CUSTOM_LABEL_DOTS = MIN_CUSTOM_LABEL_MM * DOTS_PER_MM
export const MAX_CUSTOM_LABEL_DOTS = MAX_CUSTOM_LABEL_MM * DOTS_PER_MM
export const B1_MAX_PRINT_WIDTH_MM = 48
export const B1_MAX_PRINT_WIDTH_DOTS = 384
export const MAX_CUSTOM_PROFILE_NAME_LENGTH = 80
export const CUSTOM_PROFILES_STORAGE_KEY = 'niimbot-custom-label-profiles'
export const CUSTOM_PROFILES_SETTING_KEY = 'customLabelProfiles'
export const CUSTOM_SIZE_OPTION_VALUE = '__custom__'

export interface LabelProfileCalibration {
  labelSizeMm: { width: number; height: number }
  marginsMm: { left: number; right: number; top: number; bottom: number }
  printWindowPx: { x: number; y: number; width: number; height: number }
  additionalOffsetMm: { x: number; y: number }
}

export interface LabelProfile {
  id: string
  name: string
  type: LabelType
  canvasSize: { w: number; h: number } // canonical pixel dims (landscape)
  labelType: number // printer media type number
  printDirection: LabelPrintDirection
  calibration?: LabelProfileCalibration
  custom?: boolean
  widthMm?: number
  heightMm?: number
}

export const LABEL_PROFILES: LabelProfile[] = [
  {
    id: 'simple-50x30',
    name: '50×30mm',
    type: 'simple',
    canvasSize: { w: 400, h: 240 },
    labelType: 1,
    printDirection: 'top',
    calibration: {
      labelSizeMm: { width: 50, height: 30 },
      marginsMm: { left: 1, right: 1, top: 0, bottom: 0 },
      printWindowPx: { x: 8, y: 0, width: 384, height: 240 },
      additionalOffsetMm: { x: 0, y: 0 },
    },
  },
  {
    id: 'double-30x15',
    name: '2× 30×15mm',
    type: 'double',
    canvasSize: { w: 240, h: 240 },
    labelType: 1,
    printDirection: 'top',
  },
  {
    id: 'cable-40x30',
    name: 'Cable 40×30mm',
    type: 'cable',
    canvasSize: { w: 640, h: 240 },
    labelType: 1,
    printDirection: 'left',
  },
]

export const DEFAULT_PROFILE_ID = 'simple-50x30'

const BUILTIN_PROFILE_IDS = new Set(LABEL_PROFILES.map((p) => p.id))
const INLINE_CUSTOM_PROFILE_REGEX = /^custom-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)-(top|left)(?:-t([1-9]\d*))?$/

export function isBuiltInProfileId(id: string): boolean {
  return BUILTIN_PROFILE_IDS.has(id)
}

export function clampLabelMm(mm: number): number {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) return MIN_CUSTOM_LABEL_MM
  const rounded = Math.round(mm * 10) / 10
  return Math.min(MAX_CUSTOM_LABEL_MM, Math.max(MIN_CUSTOM_LABEL_MM, rounded))
}

export function mmToDots(mm: number): number {
  const clamped = clampLabelMm(mm)
  return Math.max(1, Math.round(clamped * DOTS_PER_MM))
}

export function dotsToMm(dots: number): number {
  if (typeof dots !== 'number' || !Number.isFinite(dots) || dots <= 0) return MIN_CUSTOM_LABEL_MM
  return Math.round((dots / DOTS_PER_MM) * 10) / 10
}

export function getProfileDimensionsMm(profile: LabelProfile): {
  widthMm: number
  heightMm: number
} {
  const widthMm =
    typeof profile.widthMm === 'number' && Number.isFinite(profile.widthMm) && profile.widthMm > 0
      ? profile.widthMm
      : dotsToMm(profile.canvasSize.w)
  const heightMm =
    typeof profile.heightMm === 'number' && Number.isFinite(profile.heightMm) && profile.heightMm > 0
      ? profile.heightMm
      : dotsToMm(profile.canvasSize.h)
  return { widthMm, heightMm }
}

export function getTransverseDots(widthPx: number, heightPx: number, printDirection: LabelPrintDirection): number {
  return printDirection === 'top' ? widthPx : heightPx
}

export function getTransverseMm(widthMm: number, heightMm: number, printDirection: LabelPrintDirection): number {
  return printDirection === 'top' ? widthMm : heightMm
}

export function exceedsB1PrintheadWidth(widthPx: number, heightPx: number, printDirection: LabelPrintDirection): boolean {
  return getTransverseDots(widthPx, heightPx, printDirection) > B1_MAX_PRINT_WIDTH_DOTS
}

function formatMmToken(mm: number): string {
  const clamped = clampLabelMm(mm)
  return Number.isInteger(clamped) ? String(clamped) : String(clamped)
}

export function formatInlineCustomProfileId(
  widthMm: number,
  heightMm: number,
  printDirection: LabelPrintDirection,
  labelType?: number
): string {
  const normalizedLabelType = normalizeB1LabelType(labelType)
  const base = `custom-${formatMmToken(widthMm)}x${formatMmToken(heightMm)}-${printDirection}`
  return normalizedLabelType === DEFAULT_B1_LABEL_TYPE ? base : `${base}-t${normalizedLabelType}`
}

export function isInlineCustomProfileId(id: string): boolean {
  return parseInlineCustomProfileId(id) !== null
}

export function parseInlineCustomProfileId(id: string): LabelProfile | null {
  if (typeof id !== 'string') return null
  const match = INLINE_CUSTOM_PROFILE_REGEX.exec(id.trim())
  if (!match) return null
  const widthMm = Number(match[1])
  const heightMm = Number(match[2])
  const printDirection = match[3] as LabelPrintDirection
  const rawLabelType = match[4] !== undefined ? Number(match[4]) : DEFAULT_B1_LABEL_TYPE
  if (!isValidB1LabelType(rawLabelType)) {
    return null
  }
  const labelType: B1LabelType = rawLabelType
  if (
    !Number.isFinite(widthMm) ||
    !Number.isFinite(heightMm) ||
    widthMm < MIN_CUSTOM_LABEL_MM ||
    widthMm > MAX_CUSTOM_LABEL_MM ||
    heightMm < MIN_CUSTOM_LABEL_MM ||
    heightMm > MAX_CUSTOM_LABEL_MM
  ) {
    return null
  }
  const w = mmToDots(widthMm)
  const h = mmToDots(heightMm)
  return {
    id: formatInlineCustomProfileId(widthMm, heightMm, printDirection, labelType),
    name: `${formatMmToken(widthMm)}×${formatMmToken(heightMm)}mm`,
    type: 'simple',
    canvasSize: { w, h },
    labelType,
    printDirection,
    custom: true,
    widthMm: clampLabelMm(widthMm),
    heightMm: clampLabelMm(heightMm),
  }
}

export function normalizeCustomProfile(raw: unknown): LabelProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  if (!id || isBuiltInProfileId(id)) return null

  const name = typeof record.name === 'string' ? record.name.trim().slice(0, MAX_CUSTOM_PROFILE_NAME_LENGTH) : ''
  if (!name) return null

  const printDirection: LabelPrintDirection = record.printDirection === 'left' ? 'left' : 'top'
  const canvasSize = record.canvasSize as { w?: unknown; h?: unknown } | undefined
  const rawW = typeof canvasSize?.w === 'number' && Number.isFinite(canvasSize.w) ? Math.round(canvasSize.w) : null
  const rawH = typeof canvasSize?.h === 'number' && Number.isFinite(canvasSize.h) ? Math.round(canvasSize.h) : null

  const minDots = MIN_CUSTOM_LABEL_MM * DOTS_PER_MM
  const maxDots = MAX_CUSTOM_LABEL_MM * DOTS_PER_MM

  let widthMm: number
  let heightMm: number
  if (
    typeof record.widthMm === 'number' &&
    Number.isFinite(record.widthMm) &&
    record.widthMm >= MIN_CUSTOM_LABEL_MM &&
    record.widthMm <= MAX_CUSTOM_LABEL_MM &&
    typeof record.heightMm === 'number' &&
    Number.isFinite(record.heightMm) &&
    record.heightMm >= MIN_CUSTOM_LABEL_MM &&
    record.heightMm <= MAX_CUSTOM_LABEL_MM
  ) {
    widthMm = clampLabelMm(record.widthMm)
    heightMm = clampLabelMm(record.heightMm)
  } else if (rawW !== null && rawH !== null && rawW >= minDots && rawW <= maxDots && rawH >= minDots && rawH <= maxDots) {
    widthMm = dotsToMm(rawW)
    heightMm = dotsToMm(rawH)
  } else {
    return null
  }

  const w = rawW !== null && rawW >= minDots && rawW <= maxDots ? rawW : mmToDots(widthMm)
  const h = rawH !== null && rawH >= minDots && rawH <= maxDots ? rawH : mmToDots(heightMm)
  const type: LabelType = record.type === 'double' || record.type === 'cable' ? record.type : 'simple'
  const labelType = normalizeB1LabelType(record.labelType)

  return {
    id,
    name,
    type,
    canvasSize: { w, h },
    labelType,
    printDirection,
    custom: true,
    widthMm,
    heightMm,
  }
}

export function isValidCustomProfile(profile: unknown): profile is LabelProfile {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false
  const p = profile as Partial<LabelProfile>
  if (typeof p.id !== 'string' || !p.id.trim()) return false
  if (isBuiltInProfileId(p.id.trim())) return false
  if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > MAX_CUSTOM_PROFILE_NAME_LENGTH) return false
  if (p.printDirection !== 'top' && p.printDirection !== 'left') return false
  if (!p.canvasSize || typeof p.canvasSize !== 'object') return false
  const { w, h } = p.canvasSize
  if (
    typeof w !== 'number' ||
    typeof h !== 'number' ||
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < MIN_CUSTOM_LABEL_DOTS ||
    w > MAX_CUSTOM_LABEL_DOTS ||
    h < MIN_CUSTOM_LABEL_DOTS ||
    h > MAX_CUSTOM_LABEL_DOTS
  ) {
    return false
  }
  if (p.widthMm !== undefined) {
    if (
      typeof p.widthMm !== 'number' ||
      !Number.isFinite(p.widthMm) ||
      p.widthMm < MIN_CUSTOM_LABEL_MM ||
      p.widthMm > MAX_CUSTOM_LABEL_MM
    ) {
      return false
    }
  }
  if (p.heightMm !== undefined) {
    if (
      typeof p.heightMm !== 'number' ||
      !Number.isFinite(p.heightMm) ||
      p.heightMm < MIN_CUSTOM_LABEL_MM ||
      p.heightMm > MAX_CUSTOM_LABEL_MM
    ) {
      return false
    }
  }
  if (p.type !== undefined && p.type !== 'simple' && p.type !== 'double' && p.type !== 'cable') {
    return false
  }
  if (p.labelType !== undefined && !isValidB1LabelType(p.labelType)) {
    return false
  }
  return true
}

export function parseCustomProfilesJson(raw: string | null | undefined): unknown[] | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

type CustomProfileListener = () => void
const customProfileListeners = new Set<CustomProfileListener>()
let cachedCustomProfiles: LabelProfile[] | null = null
let cachedAllProfiles: LabelProfile[] | null = null

function readCustomProfilesFromStorage(): LabelProfile[] {
  if (typeof localStorage === 'undefined') {
    return cachedCustomProfiles ?? []
  }
  try {
    const parsed = parseCustomProfilesJson(localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY))
    if (!parsed) return []
    const seen = new Set<string>()
    const result: LabelProfile[] = []
    for (const item of parsed) {
      const normalized = normalizeCustomProfile(item)
      if (normalized && !seen.has(normalized.id)) {
        seen.add(normalized.id)
        result.push(normalized)
      }
    }
    return result
  } catch {
    return []
  }
}

function writeCustomProfilesToStorage(profiles: LabelProfile[]): void {
  cachedCustomProfiles = profiles
  cachedAllProfiles = [...LABEL_PROFILES, ...profiles]
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_PROFILES_STORAGE_KEY, JSON.stringify(profiles))
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  for (const listener of customProfileListeners) {
    listener()
  }
}

export function subscribeCustomProfiles(listener: CustomProfileListener): () => void {
  customProfileListeners.add(listener)
  return () => {
    customProfileListeners.delete(listener)
  }
}

export function getCustomProfiles(): LabelProfile[] {
  if (cachedCustomProfiles === null) {
    cachedCustomProfiles = readCustomProfilesFromStorage()
    cachedAllProfiles = [...LABEL_PROFILES, ...cachedCustomProfiles]
  }
  return cachedCustomProfiles
}

export function getAllProfiles(): LabelProfile[] {
  if (cachedAllProfiles === null) {
    cachedAllProfiles = [...LABEL_PROFILES, ...getCustomProfiles()]
  }
  return cachedAllProfiles
}

export function reloadCustomProfilesFromStorage(): LabelProfile[] {
  cachedCustomProfiles = readCustomProfilesFromStorage()
  cachedAllProfiles = [...LABEL_PROFILES, ...cachedCustomProfiles]
  for (const listener of customProfileListeners) {
    listener()
  }
  return cachedCustomProfiles
}

export function replaceCustomProfiles(profiles: unknown[]): LabelProfile[] {
  const seen = new Set<string>()
  const normalizedList: LabelProfile[] = []
  for (const item of profiles) {
    const normalized = normalizeCustomProfile(item)
    if (normalized && !seen.has(normalized.id)) {
      seen.add(normalized.id)
      normalizedList.push(normalized)
    }
  }
  writeCustomProfilesToStorage(normalizedList)
  return normalizedList
}

function generateCustomPresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `custom-preset-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
  }
  return `custom-preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function saveCustomProfile(input: {
  id?: string
  name: string
  widthMm: number
  heightMm: number
  printDirection: LabelPrintDirection
  labelType?: number
}): LabelProfile {
  const widthMm = clampLabelMm(input.widthMm)
  const heightMm = clampLabelMm(input.heightMm)
  const trimmedName = input.name.trim().slice(0, MAX_CUSTOM_PROFILE_NAME_LENGTH)
  const name = trimmedName || `${formatMmToken(widthMm)}×${formatMmToken(heightMm)}mm`
  const requestedId = input.id?.trim()
  const id = requestedId && !isBuiltInProfileId(requestedId) ? requestedId : generateCustomPresetId()

  const profile: LabelProfile = {
    id,
    name,
    type: 'simple',
    canvasSize: { w: mmToDots(widthMm), h: mmToDots(heightMm) },
    labelType: normalizeB1LabelType(input.labelType),
    printDirection: input.printDirection === 'left' ? 'left' : 'top',
    custom: true,
    widthMm,
    heightMm,
  }

  const existing = getCustomProfiles()
  const idx = existing.findIndex((p) => p.id === id)
  const next = idx >= 0 ? existing.map((p, i) => (i === idx ? profile : p)) : [...existing, profile]

  writeCustomProfilesToStorage(next)
  return profile
}

export function deleteCustomProfile(id: string): boolean {
  if (!id || isBuiltInProfileId(id)) return false
  const existing = getCustomProfiles()
  const next = existing.filter((p) => p.id !== id)
  if (next.length === existing.length) return false
  writeCustomProfilesToStorage(next)
  return true
}

export function findProfileById(id: string): LabelProfile | null {
  if (typeof id !== 'string' || !id.trim()) return null
  const builtIn = LABEL_PROFILES.find((p) => p.id === id)
  if (builtIn) return builtIn
  const savedCustom = getCustomProfiles().find((p) => p.id === id)
  if (savedCustom) return savedCustom
  return parseInlineCustomProfileId(id)
}

export function getProfileById(id: string): LabelProfile {
  return findProfileById(id) ?? LABEL_PROFILES[0]
}

export function getCanvasDims(preset: LabelProfile, displayOrientation: LabelDisplayOrientation): { w: number; h: number } {
  const { w, h } = preset.canvasSize
  if (displayOrientation === 'portrait' && w !== h) {
    return { w: h, h: w }
  }
  return { w, h }
}

export function getEffectivePrintDirection(preset: LabelProfile, displayOrientation: LabelDisplayOrientation): LabelPrintDirection {
  if (displayOrientation === 'portrait') {
    return preset.printDirection === 'top' ? 'left' : 'top'
  }
  return preset.printDirection
}
