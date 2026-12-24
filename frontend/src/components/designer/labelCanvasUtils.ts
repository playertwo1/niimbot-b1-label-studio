export const AUTO_FIT_MIN_FONT_SIZE_FLOOR = 8
export const DEFAULT_AUTO_FIT_MIN_FONT_SIZE = 12

export function clampAutoFitMinFontSize(value: unknown, maxFontSize: number): number {
  const safeMax = Number.isFinite(maxFontSize)
    ? Math.max(AUTO_FIT_MIN_FONT_SIZE_FLOOR, Math.floor(maxFontSize))
    : DEFAULT_AUTO_FIT_MIN_FONT_SIZE
  const raw = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : DEFAULT_AUTO_FIT_MIN_FONT_SIZE
  return Math.min(safeMax, Math.max(AUTO_FIT_MIN_FONT_SIZE_FLOOR, raw))
}
