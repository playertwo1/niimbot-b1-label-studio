import type { PrintJobRecord } from './db'
import type { Template } from '../types/project'
import { DEFAULT_PROFILE_ID, findProfileById, getProfileById } from '../types/label'
import type { LabelDisplayOrientation, LabelProfile } from '../types/label'
import { ptBR } from '../i18n/pt-BR'
import { isCsvControlColumn } from './variable-csv'

export type PrintHistoryReprintMode = 'template' | 'saved-bitmap' | 'unavailable'

export interface PrintHistoryVariableChip {
  key: string
  value: string
}

export interface PrintHistoryDisplayItem {
  templateName: string
  isDeleted: boolean
  labelProfileId: string | null
  labelProfileLabel: string | null
  visibleVariables: PrintHistoryVariableChip[]
  overflowCount: number
  reprintMode: PrintHistoryReprintMode
}

export const MAX_HISTORY_VARIABLE_CHIPS = 3

export function resolveLabelProfileLabel(profileId: string | undefined | null): string | null {
  const trimmed = typeof profileId === 'string' ? profileId.trim() : ''
  if (!trimmed) return null
  const found = findProfileById(trimmed)
  return found ? found.name : trimmed
}

export function resolvePrintHistoryDisplay(
  job: PrintJobRecord,
  templatesById: ReadonlyMap<string, Template>,
  maxVariableChips = MAX_HISTORY_VARIABLE_CHIPS,
): PrintHistoryDisplayItem {
  const liveTemplate = templatesById.get(job.template_id) ?? null
  const isDeleted = liveTemplate === null

  const liveName = liveTemplate?.name?.trim()
  const snapshotName = job.template_name?.trim()
  const templateName = liveName || snapshotName || ptBR.history.unnamedTemplate

  const labelProfileId = liveTemplate?.label_profile?.trim() || job.label_profile?.trim() || null
  const labelProfileLabel = resolveLabelProfileLabel(labelProfileId)

  const rawVariables = job.variables_used && typeof job.variables_used === 'object'
    ? Object.entries(job.variables_used)
    : []
  const entries: PrintHistoryVariableChip[] = rawVariables
    .filter(([key]) => {
      const trimmed = key.trim()
      return trimmed.length > 0 && !isCsvControlColumn(trimmed)
    })
    .map(([key, value]) => ({ key: key.trim(), value: String(value ?? '') }))

  const limit = Math.max(0, maxVariableChips)
  const visibleVariables = entries.slice(0, limit)
  const overflowCount = Math.max(0, entries.length - visibleVariables.length)

  const hasSavedImage = typeof job.bitmap_png_b64 === 'string' && job.bitmap_png_b64.trim().length > 0
  const reprintMode: PrintHistoryReprintMode = liveTemplate
    ? 'template'
    : hasSavedImage
      ? 'saved-bitmap'
      : 'unavailable'

  return {
    templateName,
    isDeleted,
    labelProfileId,
    labelProfileLabel,
    visibleVariables,
    overflowCount,
    reprintMode,
  }
}

export function buildFallbackTemplateForPrintJob(
  job: PrintJobRecord,
  bitmapWidth: number,
  bitmapHeight: number,
): { template: Template; labelProfile: LabelProfile } {
  const labelProfile = getProfileById(job.label_profile?.trim() || DEFAULT_PROFILE_ID)
  const displayOrientation: LabelDisplayOrientation =
    labelProfile.canvasSize.w > labelProfile.canvasSize.h && bitmapHeight > bitmapWidth
      ? 'portrait'
      : 'landscape'

  const variables = job.variables_used && typeof job.variables_used === 'object'
    ? Object.entries(job.variables_used)
        .filter(([name]) => {
          const trimmed = name.trim()
          return trimmed.length > 0 && !isCsvControlColumn(trimmed)
        })
        .map(([name, value]) => ({
          name: name.trim(),
          type: 'text' as const,
          default: String(value ?? ''),
        }))
    : []

  const template: Template = {
    id: job.template_id,
    name: job.template_name?.trim() || ptBR.history.unnamedTemplate,
    mode: 'canvas',
    canvas_json: null,
    html: null,
    variables,
    label_profile: labelProfile.id,
    display_orientation: displayOrientation,
    corner_style: 'rect',
    density: 3,
    print_rows: [],
    variable_text: null,
    created_at: job.printed_at,
    updated_at: job.printed_at,
  }

  return { template, labelProfile }
}
