import { MAX_CUSTOM_LABEL_MM, MIN_CUSTOM_LABEL_MM } from '../../types/label'

export function isValidCustomDimensionInput(raw: string): boolean {
  if (raw.trim() === '') return false
  const num = Number(raw)
  return Number.isFinite(num) && num >= MIN_CUSTOM_LABEL_MM && num <= MAX_CUSTOM_LABEL_MM
}
