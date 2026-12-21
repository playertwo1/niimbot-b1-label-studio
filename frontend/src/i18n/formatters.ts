import { getProfileById, normalizeB1LabelType, type LabelDisplayOrientation } from '../types/label'
import { ptBR } from './pt-BR'

export function formatB1LabelType(labelType?: number | null): string {
  return ptBR.mediaType.options[normalizeB1LabelType(labelType)]
}

export function formatLabelProfileName(profileId: string): string {
  const profile = getProfileById(profileId)
  return profile.id === profileId ? profile.name : profileId
}

export function formatDisplayOrientation(orientation: LabelDisplayOrientation | string): string {
  if (orientation === 'portrait') {
    return ptBR.orientation.portrait
  }
  if (orientation === 'landscape') {
    return ptBR.orientation.landscape
  }
  return orientation
}

export function formatProfileSummary(
  profileId: string,
  displayOrientation?: LabelDisplayOrientation | null,
): string {
  const profileName = formatLabelProfileName(profileId)
  if (!displayOrientation) {
    return profileName
  }
  return `${profileName} (${formatDisplayOrientation(displayOrientation)})`
}
