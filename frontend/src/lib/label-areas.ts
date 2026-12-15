import { getCanvasDims, getEffectivePrintDirection } from '../types/label.ts'
import type { LabelDisplayOrientation, LabelProfile } from '../types/label.ts'

export interface LabelArea {
  x: number
  y: number
  width: number
  height: number
}

/** Áreas da etiqueta onde cabe conteúdo (sem a haste do cabo). */
export function getLabelAreas(
  profile: LabelProfile,
  orientation: LabelDisplayOrientation,
): LabelArea[] {
  const { w, h } = getCanvasDims(profile, orientation)

  if (profile.type === 'double') {
    if (getEffectivePrintDirection(profile, orientation) === 'top') {
      const half = h / 2
      return [
        { x: 0, y: 0, width: w, height: half },
        { x: 0, y: half, width: w, height: half },
      ]
    }
    const half = w / 2
    return [
      { x: 0, y: 0, width: half, height: h },
      { x: half, y: 0, width: half, height: h },
    ]
  }

  if (profile.type === 'cable') {
    if (w >= h) {
      const half = h / 2
      return [
        { x: 0, y: 0, width: w / 2, height: half },
        { x: 0, y: half, width: w / 2, height: half },
      ]
    }
    const half = w / 2
    return [
      { x: 0, y: h / 2, width: half, height: h / 2 },
      { x: half, y: h / 2, width: half, height: h / 2 },
    ]
  }

  return [{ x: 0, y: 0, width: w, height: h }]
}
