import type { Template } from './project'
import type { PersonalIcon } from './icon'
import type { MaterialConfig } from './material'
import type { LabelProfile } from './label'
import type { DraftRecord, PrintJobRecord } from '../lib/db'
import type { TemplateVersion } from './template-version'
import { BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION } from '../lib/backup'

export { BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION }

export interface BackupSettings {
  favoriteStarterKeys?: string[]
  lastTemplateId?: string | null
  backendUrl?: string
}

export interface BackupPackage {
  format: typeof BACKUP_FORMAT_ID
  version: typeof BACKUP_SCHEMA_VERSION
  exportedAt: string
  app: 'niimbot-b1-label-studio'
  templates: Template[]
  drafts: DraftRecord[]
  personalIcons: PersonalIcon[]
  templateVersions: TemplateVersion[]
  settings: BackupSettings
  printHistory?: PrintJobRecord[]
  /** Configurações de materiais vinculadas aos perfis (E15, G10.3) */
  materialConfigs?: MaterialConfig[]
  /** Predefinições personalizadas de tamanho de etiqueta */
  customLabelProfiles?: LabelProfile[]
}

export interface BackupExportOptions {
  includePrintHistory?: boolean
  includeRelayUrl?: boolean
}

export interface BackupSummary {
  templatesCount: number
  personalIconsCount: number
  draftsCount: number
  versionsCount: number
  materialConfigsCount: number
  customLabelProfilesCount?: number
  hasRelayUrl: boolean
  relayUrl?: string
  printHistoryCount: number
  estimatedBytes: number
}
