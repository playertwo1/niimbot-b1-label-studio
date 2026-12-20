export const MIN_PRINT_DENSITY = 1
export const MAX_PRINT_DENSITY = 5
export const DEFAULT_PRINT_DENSITY = 3

export function clampPrintDensity(value: number, fallback = DEFAULT_PRINT_DENSITY): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(MAX_PRINT_DENSITY, Math.max(MIN_PRINT_DENSITY, Math.round(value)))
}

export function normalizeRemoteDensity(density: unknown): number | undefined {
  if (typeof density !== 'number' || !Number.isFinite(density)) {
    return undefined
  }
  return clampPrintDensity(density)
}

export function resolveInitialPrintDensity(
  initialDensity: number | undefined,
  templateDensity: number
): number {
  if (typeof initialDensity === 'number' && Number.isFinite(initialDensity)) {
    return clampPrintDensity(initialDensity)
  }
  return clampPrintDensity(templateDensity)
}
