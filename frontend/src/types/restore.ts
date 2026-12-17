import type { BackupPackage } from './backup'
import type { Template } from './project'
import type { PersonalIcon } from './icon'
import type { MaterialConfig } from './material'
import type { TemplateVersion } from './template-version'
import type { DraftRecord, PrintJobRecord } from '../lib/db'

export type RestoreMode = 'add-copies' | 'replace'

export interface RestoreConflictReport {
  templateNameCollisions: Array<{ originalName: string; incomingId: string; existingId: string }>
  templateIdCollisions: string[]
  personalIconNameCollisions: Array<{ originalName: string; incomingId: string; existingId: string }>
  personalIconIdCollisions: string[]
}

export interface RestorePreview {
  valid: boolean
  error?: string
  format: string
  version: number
  exportedAt: string
  templatesCount: number
  personalIconsCount: number
  draftsCount: number
  versionsCount: number
  materialConfigsCount?: number
  printHistoryCount: number
  hasRelayUrl: boolean
  relayUrl?: string
  hasStarterFavorites: boolean
  conflicts: RestoreConflictReport
}

export interface RestoreOptions {
  mode: RestoreMode
  includePrintHistory?: boolean
  includeRelayUrl?: boolean
}

export interface PreparedRestoreData {
  mode: RestoreMode
  templates: Template[]
  drafts: DraftRecord[]
  personalIcons: PersonalIcon[]
  templateVersions?: TemplateVersion[]
  materialConfigs?: MaterialConfig[]
  printHistory?: PrintJobRecord[]
  settingsToSet: Array<{ key: string; value: string }>
  recoveryBackup?: BackupPackage
  idRemapping: {
    templates: Record<string, string>
    personalIcons: Record<string, string>
    materialConfigs: Record<string, string>
  }
}
