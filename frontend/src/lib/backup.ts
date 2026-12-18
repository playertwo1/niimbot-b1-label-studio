import type { RawDbSnapshot } from './db'
import type {
  BackupExportOptions,
  BackupPackage,
  BackupSettings,
  BackupSummary,
} from '../types/backup'
import type { Template } from '../types/project'
import type { PersonalIcon } from '../types/icon'
import type { MaterialConfig } from '../types/material'
import type { LabelProfile } from '../types/label'
import { saveJsonFile } from './json-file-save'

function isValidBackupSvg(svg: string): boolean {
  if (typeof svg !== 'string' || !svg.toLowerCase().includes('<svg')) return false
  if (/\b(script|animate|foreignobject|iframe|embed|object)\b/i.test(svg)) return false
  if (/\bon[a-z]+\s*=/i.test(svg)) return false
  const clean = svg.replace(/xmlns[^=]*=["']https?:\/\/www\.w3\.org\/[^"']+["']/gi, '')
  if (/https?:\/\/|javascript:|\/\//i.test(clean)) return false
  return true
}

export const BACKUP_FORMAT_ID = 'niimbot-b1-backup' as const
export const BACKUP_SCHEMA_VERSION = 1 as const
export const SUPPORTED_BACKUP_PROFILES = ['simple-50x30', 'double-30x15', 'cable-40x30'] as const
export const STARTER_FAVORITES_SETTING_KEY = 'starterTemplateFavorites' as const
export const LEGACY_STARTER_FAVORITES_SETTING_KEY = 'starter_favorite_template_keys' as const
export const CUSTOM_LABEL_PROFILES_SETTING_KEY = 'customLabelProfiles' as const

const MIN_CUSTOM_LABEL_MM = 10
const MAX_CUSTOM_LABEL_MM = 200
const MIN_CUSTOM_LABEL_DOTS = 80
const MAX_CUSTOM_LABEL_DOTS = 1600
const INLINE_CUSTOM_PROFILE_REGEX = /^custom-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)-(top|left)$/

function isValidInlineCustomProfileId(profileId: string): boolean {
  const match = INLINE_CUSTOM_PROFILE_REGEX.exec(profileId)
  if (!match) return false
  const w = Number(match[1])
  const h = Number(match[2])
  return (
    Number.isFinite(w) &&
    Number.isFinite(h) &&
    w >= MIN_CUSTOM_LABEL_MM &&
    w <= MAX_CUSTOM_LABEL_MM &&
    h >= MIN_CUSTOM_LABEL_MM &&
    h <= MAX_CUSTOM_LABEL_MM
  )
}

function isValidBackupCustomProfile(profile: unknown): profile is LabelProfile {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false
  const p = profile as Partial<LabelProfile>
  if (typeof p.id !== 'string' || !p.id.trim()) return false
  if (SUPPORTED_BACKUP_PROFILES.includes(p.id.trim() as (typeof SUPPORTED_BACKUP_PROFILES)[number])) {
    return false
  }
  if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 80) return false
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
    if (typeof p.widthMm !== 'number' || !Number.isFinite(p.widthMm) || p.widthMm < MIN_CUSTOM_LABEL_MM || p.widthMm > MAX_CUSTOM_LABEL_MM) {
      return false
    }
  }
  if (p.heightMm !== undefined) {
    if (typeof p.heightMm !== 'number' || !Number.isFinite(p.heightMm) || p.heightMm < MIN_CUSTOM_LABEL_MM || p.heightMm > MAX_CUSTOM_LABEL_MM) {
      return false
    }
  }
  if (p.type !== undefined && p.type !== 'simple' && p.type !== 'double' && p.type !== 'cable') {
    return false
  }
  if (p.labelType !== undefined && (typeof p.labelType !== 'number' || !Number.isInteger(p.labelType) || p.labelType <= 0)) {
    return false
  }
  return true
}

function isSupportedBackupProfileId(profileId: unknown, allowedProfileIds: ReadonlySet<string>): profileId is string {
  if (typeof profileId !== 'string' || !profileId.trim()) return false
  return allowedProfileIds.has(profileId) || isValidInlineCustomProfileId(profileId)
}

function extractCustomLabelProfiles(raw: RawDbSnapshot): LabelProfile[] {
  if (Array.isArray(raw.customLabelProfiles)) {
    return raw.customLabelProfiles.filter((p): p is LabelProfile => isValidBackupCustomProfile(p))
  }
  const setting = (raw.settings ?? []).find((s) => s.key === CUSTOM_LABEL_PROFILES_SETTING_KEY)
  if (setting && typeof setting.value === 'string') {
    try {
      const parsed: unknown = JSON.parse(setting.value)
      if (Array.isArray(parsed)) {
        return parsed.filter((p): p is LabelProfile => isValidBackupCustomProfile(p))
      }
    } catch {
      // ignore malformed customLabelProfiles JSON
    }
  }
  return []
}

function isValidBackupMaterial(
  mat: Partial<MaterialConfig>,
  allowedProfileIds: ReadonlySet<string> = new Set(SUPPORTED_BACKUP_PROFILES),
): boolean {
  if (!mat || typeof mat !== 'object') return false
  if (typeof mat.name !== 'string' || !mat.name.trim() || mat.name.length > 80) return false
  if (!isSupportedBackupProfileId(mat.profile_id, allowedProfileIds)) {
    return false
  }
  if (typeof mat.density !== 'number' || !Number.isInteger(mat.density) || mat.density < 1 || mat.density > 5) return false
  if (typeof mat.offset_x_dots !== 'number' || mat.offset_x_dots < -32 || mat.offset_x_dots > 32) return false
  if (typeof mat.offset_y_dots !== 'number' || mat.offset_y_dots < -64 || mat.offset_y_dots > 64) return false
  return true
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getBackupFilename(date: Date = new Date()): string {
  const pad = (n: number) => n.toString().padStart(2, '0')
  const y = date.getFullYear()
  const m = pad(date.getMonth() + 1)
  const d = pad(date.getDate())
  const hh = pad(date.getHours())
  const mm = pad(date.getMinutes())
  const ss = pad(date.getSeconds())
  return `niimbot-backup-${y}${m}${d}-${hh}${mm}${ss}.json`
}

export function createBackupPackage(
  raw: RawDbSnapshot,
  options: BackupExportOptions = {},
): BackupPackage {
  const settingsList = raw.settings ?? []
  const settingsObj: BackupSettings = {}

  const favStarter =
    settingsList.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY) ??
    settingsList.find((s) => s.key === LEGACY_STARTER_FAVORITES_SETTING_KEY)
  if (favStarter && typeof favStarter.value === 'string') {
    try {
      const parsed = JSON.parse(favStarter.value)
      if (Array.isArray(parsed)) {
        settingsObj.favoriteStarterKeys = parsed.filter((k): k is string => typeof k === 'string')
      }
    } catch {
      // ignore malformed starter favorites JSON
    }
  }

  const lastTpl = settingsList.find((s) => s.key === 'lastTemplateId')
  if (lastTpl && typeof lastTpl.value === 'string' && lastTpl.value.trim()) {
    settingsObj.lastTemplateId = lastTpl.value.trim()
  }

  if (options.includeRelayUrl) {
    const backendUrl = settingsList.find((s) => s.key === 'backendUrl')
    if (backendUrl && typeof backendUrl.value === 'string' && backendUrl.value.trim()) {
      settingsObj.backendUrl = backendUrl.value.trim()
    }
  }

  const customLabelProfiles = extractCustomLabelProfiles(raw)

  const pkg: BackupPackage = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'niimbot-b1-label-studio',
    templates: Array.isArray(raw.templates) ? raw.templates : [],
    drafts: Array.isArray(raw.drafts) ? raw.drafts : [],
    personalIcons: Array.isArray(raw.personalIcons) ? raw.personalIcons : [],
    templateVersions: Array.isArray(raw.templateVersions) ? raw.templateVersions : [],
    materialConfigs: Array.isArray(raw.materialConfigs) ? raw.materialConfigs : [],
    ...(customLabelProfiles.length > 0 ? { customLabelProfiles } : {}),
    settings: settingsObj,
  }

  if (options.includePrintHistory && Array.isArray(raw.printHistory)) {
    pkg.printHistory = raw.printHistory
  }

  return pkg
}

export function calculateBackupSummary(
  raw: RawDbSnapshot,
  options: BackupExportOptions = {},
): BackupSummary {
  const pkg = createBackupPackage(raw, options)
  const json = JSON.stringify(pkg)
  const bytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(json).length
    : Buffer.byteLength(json, 'utf8')

  const backendUrlSetting = (raw.settings ?? []).find((s) => s.key === 'backendUrl')
  const relayUrl = backendUrlSetting?.value?.trim() || undefined

  return {
    templatesCount: (raw.templates ?? []).length,
    personalIconsCount: (raw.personalIcons ?? []).length,
    draftsCount: (raw.drafts ?? []).length,
    versionsCount: (raw.templateVersions ?? []).length,
    materialConfigsCount: (raw.materialConfigs ?? []).length,
    customLabelProfilesCount: (pkg.customLabelProfiles ?? []).length,
    hasRelayUrl: Boolean(relayUrl),
    relayUrl,
    printHistoryCount:
      typeof raw.printHistoryCount === 'number'
        ? raw.printHistoryCount
        : (raw.printHistory ?? []).length,
    estimatedBytes: bytes,
  }
}

export function validateBackupPackage(
  pkg: unknown,
): { valid: true; data: BackupPackage } | { valid: false; error: string } {
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    return { valid: false, error: 'O arquivo de backup deve ser um objeto JSON válido.' }
  }

  const record = pkg as Record<string, unknown>

  if (record.format !== BACKUP_FORMAT_ID) {
    return {
      valid: false,
      error: `Formato de backup inválido ou não suportado (esperado: "${BACKUP_FORMAT_ID}", recebido: "${String(record.format)}").`,
    }
  }

  if (typeof record.version !== 'number' || record.version !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Versão do esquema de backup não suportada (versão atual suportada: ${BACKUP_SCHEMA_VERSION}).`,
    }
  }

  if (typeof record.exportedAt !== 'string' || Number.isNaN(Date.parse(record.exportedAt))) {
    return { valid: false, error: 'Data de exportação inválida no pacote de backup.' }
  }

  const allowedProfileIds = new Set<string>(SUPPORTED_BACKUP_PROFILES)

  if (record.customLabelProfiles !== undefined) {
    if (!Array.isArray(record.customLabelProfiles)) {
      return {
        valid: false,
        error: 'A coleção de perfis personalizados ("customLabelProfiles") deve ser uma lista quando presente.',
      }
    }
    for (let i = 0; i < record.customLabelProfiles.length; i++) {
      const customProfile = record.customLabelProfiles[i]
      if (!isValidBackupCustomProfile(customProfile)) {
        return {
          valid: false,
          error: `Perfil de etiqueta personalizado no índice ${i} é inválido.`,
        }
      }
      allowedProfileIds.add(customProfile.id)
    }
  }

  if (!Array.isArray(record.templates)) {
    return { valid: false, error: 'A coleção de modelos ("templates") deve ser uma lista.' }
  }

  for (let i = 0; i < record.templates.length; i++) {
    const tpl = record.templates[i] as Partial<Template>
    if (!tpl || typeof tpl !== 'object') {
      return { valid: false, error: `Modelo no índice ${i} é inválido.` }
    }
    if (typeof tpl.id !== 'string' || !tpl.id.trim()) {
      return { valid: false, error: `Modelo no índice ${i} não possui um ID válido.` }
    }
    if (typeof tpl.name !== 'string' || !tpl.name.trim()) {
      return { valid: false, error: `Modelo "${tpl.id}" não possui um nome válido.` }
    }
    if (tpl.mode !== 'canvas' && tpl.mode !== 'html') {
      return { valid: false, error: `Modelo "${tpl.id}" possui modo de edição desconhecido.` }
    }
    const profile = tpl.label_profile
    if (!isSupportedBackupProfileId(profile, allowedProfileIds)) {
      return {
        valid: false,
        error: `O modelo "${tpl.name}" utiliza o perfil de etiqueta não suportado "${String(profile)}".`,
      }
    }
  }

  if (!Array.isArray(record.personalIcons)) {
    return { valid: false, error: 'A coleção de ícones pessoais ("personalIcons") deve ser uma lista.' }
  }

  for (let i = 0; i < record.personalIcons.length; i++) {
    const icon = record.personalIcons[i] as Partial<PersonalIcon>
    if (!icon || typeof icon !== 'object') {
      return { valid: false, error: `Ícone pessoal no índice ${i} é inválido.` }
    }
    if (typeof icon.id !== 'string' || !icon.id.trim()) {
      return { valid: false, error: `Ícone no índice ${i} não possui um ID válido.` }
    }
    if (typeof icon.name !== 'string' || !icon.name.trim()) {
      return { valid: false, error: `Ícone "${icon.id}" não possui um nome válido.` }
    }
    if (typeof icon.originalPng !== 'string' || !icon.originalPng.startsWith('data:image/png;base64,')) {
      return {
        valid: false,
        error: `O ícone "${icon.name}" possui dados de imagem PNG corrompidos ou sem imagem PNG válida em base64.`,
      }
    }
    if (icon.originalSvg !== undefined) {
      if (typeof icon.originalSvg !== 'string' || !isValidBackupSvg(icon.originalSvg)) {
        return {
          valid: false,
          error: `O ícone "${icon.name}" possui código SVG incompatível ou inseguro.`,
        }
      }
    }
  }

  if (!Array.isArray(record.drafts)) {
    return { valid: false, error: 'A coleção de rascunhos ("drafts") deve ser uma lista.' }
  }

  if (record.templateVersions !== undefined && !Array.isArray(record.templateVersions)) {
    return { valid: false, error: 'A coleção de versões ("templateVersions") deve ser uma lista quando presente.' }
  }

  if (record.materialConfigs !== undefined) {
    if (!Array.isArray(record.materialConfigs)) {
      return { valid: false, error: 'A coleção de configurações de material ("materialConfigs") deve ser uma lista quando presente.' }
    }
    for (let i = 0; i < record.materialConfigs.length; i++) {
      const mat = record.materialConfigs[i] as Partial<MaterialConfig>
      if (!isValidBackupMaterial(mat, allowedProfileIds)) {
        return { valid: false, error: `Configuração de material no índice ${i} é inválida.` }
      }
    }
  }

  if (record.printHistory !== undefined && !Array.isArray(record.printHistory)) {
    return { valid: false, error: 'A coleção de histórico ("printHistory") deve ser uma lista quando presente.' }
  }

  if (
    record.settings !== undefined &&
    (typeof record.settings !== 'object' || record.settings === null || Array.isArray(record.settings))
  ) {
    return { valid: false, error: 'A seção de configurações ("settings") deve ser um objeto quando presente.' }
  }

  return { valid: true, data: record as unknown as BackupPackage }
}

export async function downloadBackupPackage(
  pkg: BackupPackage,
  filename: string = getBackupFilename(),
): Promise<{ filename: string; bytes: number }> {
  try {
    const result = await saveJsonFile(pkg, {
      filename,
      description: 'Arquivo de Backup JSON',
    })
    return { filename: result.filename, bytes: result.bytes }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new DOMException('Download cancelado pelo usuário.', 'AbortError')
    }
    throw e
  }
}
