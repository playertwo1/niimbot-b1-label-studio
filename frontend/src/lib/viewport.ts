/**
 * Pure viewport clamping helpers for fixed-position dropdown menus.
 */

export function clampDropdownLeft(
  triggerLeft: number,
  menuWidth: number,
  viewportWidth: number,
  margin = 8,
): number {
  const safeViewport = Math.max(0, viewportWidth)
  const effectiveWidth = Math.min(Math.max(0, menuWidth), Math.max(0, safeViewport - margin * 2))
  const maxLeft = Math.max(margin, safeViewport - effectiveWidth - margin)
  return Math.min(Math.max(margin, triggerLeft), maxLeft)
}

export function clampRightAlignedDropdownLeft(
  triggerRight: number,
  menuWidth: number,
  viewportWidth: number,
  margin = 8,
): number {
  const desiredLeft = triggerRight - Math.max(0, menuWidth)
  return clampDropdownLeft(desiredLeft, menuWidth, viewportWidth, margin)
}
