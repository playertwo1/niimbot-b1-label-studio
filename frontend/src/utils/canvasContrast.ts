export const LIGHT_EDITOR_SURFACE = 'rgba(255,255,255,0.96)'
export const DARK_EDITOR_SURFACE = 'rgba(20,20,20,0.95)'
export const VARIABLE_TEXT_HIGHLIGHT_COLOR = '#4a6b12'

interface RgbColor {
  r: number
  g: number
  b: number
}

const NAMED_COLORS: Record<string, RgbColor> = {
  black: { r: 0, g: 0, b: 0 },
  white: { r: 255, g: 255, b: 255 },
}

export function parseCssColor(color: string): RgbColor | null {
  const trimmed = color.trim().toLowerCase()
  if (!trimmed) return null

  if (trimmed in NAMED_COLORS) {
    return NAMED_COLORS[trimmed]
  }

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
      return { r, g, b }
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
      return { r, g, b }
    }
    return null
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/)
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, Number(rgbMatch[1])))
    const g = Math.min(255, Math.max(0, Number(rgbMatch[2])))
    const b = Math.min(255, Math.max(0, Number(rgbMatch[3])))
    return { r, g, b }
  }

  return null
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4)
}

export function getRelativeLuminance(color: string): number {
  const rgb = parseCssColor(color)
  if (!rgb) return 0
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  )
}

export function getContrastRatio(foreground: string, background: string): number {
  const l1 = getRelativeLuminance(foreground)
  const l2 = getRelativeLuminance(background)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Selects a high-contrast inline text editor surface for the given Konva text fill.
 * Dark text fills render over a light surface; light text fills render over a dark surface.
 */
export function getInlineEditorBackground(textColor: string): string {
  const rgb = parseCssColor(textColor)
  if (!rgb) return LIGHT_EDITOR_SURFACE

  const contrastOnLight = getContrastRatio(textColor, '#ffffff')
  const contrastOnDark = getContrastRatio(textColor, '#141414')
  return contrastOnLight >= contrastOnDark ? LIGHT_EDITOR_SURFACE : DARK_EDITOR_SURFACE
}
