const NUMERIC_DRAFT_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

export interface NumericDraftOptions {
  min?: number
  max?: number
  allowNegative?: boolean
  normalize?: (value: number) => number
}

export interface NumericDraftCommitResult {
  committed: number
  display: string
  changed: boolean
}

export function formatNumericDraft(value: number): string {
  if (!Number.isFinite(value)) return ''
  return String(Object.is(value, -0) ? 0 : value)
}

export function parseNumericDraft(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed || !NUMERIC_DRAFT_PATTERN.test(trimmed)) {
    return null
  }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    return null
  }
  return Object.is(parsed, -0) ? 0 : parsed
}

export function clampNumericValue(value: number, options: NumericDraftOptions = {}): number {
  const { min, max, allowNegative, normalize } = options
  const effectiveAllowNegative = allowNegative ?? (min === undefined || min < 0)
  let next = value
  if (!effectiveAllowNegative && min === undefined && next < 0) {
    next = 0
  }
  if (min !== undefined && next < min) {
    next = min
  }
  if (max !== undefined && next > max) {
    next = max
  }
  if (normalize) {
    next = normalize(next)
  }
  return Object.is(next, -0) ? 0 : next
}

export function resolveNumericDraftCommit(
  draft: string,
  committedValue: number,
  options: NumericDraftOptions = {}
): NumericDraftCommitResult {
  const parsed = parseNumericDraft(draft)
  if (parsed === null) {
    return {
      committed: committedValue,
      display: formatNumericDraft(committedValue),
      changed: false,
    }
  }
  const committed = clampNumericValue(parsed, options)
  return {
    committed,
    display: formatNumericDraft(committed),
    changed: committed !== committedValue,
  }
}

function getStepPrecision(step: number): number {
  const text = String(step)
  const dotIndex = text.indexOf('.')
  return dotIndex === -1 ? 0 : text.length - dotIndex - 1
}

export function stepNumericDraft(
  draft: string,
  committedValue: number,
  direction: 1 | -1,
  step = 1,
  options: NumericDraftOptions = {}
): number {
  const effectiveStep = Number.isFinite(step) && step > 0 ? step : 1
  const parsed = parseNumericDraft(draft)
  const base = parsed ?? committedValue
  const rawNext = base + direction * effectiveStep
  const precision = getStepPrecision(effectiveStep)
  const rounded = precision > 0 ? Number(rawNext.toFixed(precision)) : rawNext
  return clampNumericValue(rounded, options)
}
