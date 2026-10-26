import { getProfileById, type LabelPrintDirection } from '../types/label'
import { prepareBitmapForB1 } from './label-renderer'

const SMALL_TEXT_WARNING = 'Texto abaixo de 16 px pode perder legibilidade; aumente a fonte.'
const CROP_WARNING = 'Arte fora da janela útil de 384 pontos será cortada; reposicione.'
const FINE_DETAIL_WARNING = 'Possível traço de 1 ponto no ícone (heurística); confira em 1:1 e engrosse.'
const CALIBRATION_WARNING = 'Perfil 50×30 sem calibração no papel; confira o offset após a grade.'

interface PrintPreflightOptions {
  canvasJson: string | null | undefined
  bitmap: Uint8Array | null
  bitmapWidth: number
  bitmapHeight: number
  printDirection: LabelPrintDirection
  profileId: string
}

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCanvasNodes(canvasJson: string | null | undefined): JsonRecord[] {
  if (typeof canvasJson !== 'string' || canvasJson.length === 0) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(canvasJson)
  } catch {
    return []
  }

  if (Array.isArray(parsed)) return parsed.filter(isRecord)
  if (!isRecord(parsed) || !Array.isArray(parsed.nodes)) return []
  return parsed.nodes.filter(isRecord)
}

function hasValidBitmap(bitmap: Uint8Array | null, width: number, height: number): bitmap is Uint8Array {
  return bitmap !== null
    && Number.isInteger(width)
    && Number.isInteger(height)
    && width > 0
    && height > 0
    && bitmap.length === width * height
}

function hasBlackPixelsInCroppedArea(
  bitmap: Uint8Array,
  width: number,
  height: number,
  printDirection: LabelPrintDirection,
): boolean {
  try {
    const prepared = prepareBitmapForB1(bitmap, width, height, printDirection)
    const sourceTransverseSize = printDirection === 'top' ? width : height
    const preparedTransverseSize = printDirection === 'top' ? prepared.width : prepared.height
    if (sourceTransverseSize <= preparedTransverseSize) return false

    const cropStart = Math.floor((sourceTransverseSize - preparedTransverseSize) / 2)
    const cropEnd = cropStart + preparedTransverseSize
    if (printDirection === 'top') {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if ((x < cropStart || x >= cropEnd) && bitmap[y * width + x] < 128) return true
        }
      }
    } else {
      for (let y = 0; y < height; y++) {
        if (y < cropStart || y >= cropEnd) {
          for (let x = 0; x < width; x++) {
            if (bitmap[y * width + x] < 128) return true
          }
        }
      }
    }
  } catch {
    // Invalid or legacy bitmap dimensions should not prevent opening the dialog.
  }
  return false
}

function getImageBounds(node: JsonRecord, canvasWidth: number, canvasHeight: number): Bounds | null {
  const x = node.x
  const y = node.y
  const width = node.width
  const height = node.height
  const rotation = node.rotation === undefined ? 0 : node.rotation
  if (![x, y, width, height, rotation].every((value) => typeof value === 'number' && Number.isFinite(value))) {
    return null
  }
  if ((width as number) <= 0 || (height as number) <= 0) return null

  const radians = (rotation as number) * Math.PI / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const corners = [
    [0, 0],
    [width as number, 0],
    [width as number, height as number],
    [0, height as number],
  ].map(([localX, localY]) => [
    (x as number) + localX * cos - localY * sin,
    (y as number) + localX * sin + localY * cos,
  ])
  const left = Math.max(0, Math.floor(Math.min(...corners.map(([cornerX]) => cornerX))))
  const top = Math.max(0, Math.floor(Math.min(...corners.map(([, cornerY]) => cornerY))))
  const right = Math.min(canvasWidth - 1, Math.ceil(Math.max(...corners.map(([cornerX]) => cornerX))) - 1)
  const bottom = Math.min(canvasHeight - 1, Math.ceil(Math.max(...corners.map(([, cornerY]) => cornerY))) - 1)
  return left <= right && top <= bottom ? { left, top, right, bottom } : null
}

function hasLikelyOneDotStroke(bitmap: Uint8Array, width: number, bounds: Bounds): boolean {
  const isBlack = (x: number, y: number) =>
    x >= bounds.left && x <= bounds.right
    && y >= bounds.top && y <= bounds.bottom
    && bitmap[y * width + x] < 128

  const directions = [
    { x: 1, y: 0, perpendicularX: 0, perpendicularY: 1 },
    { x: 0, y: 1, perpendicularX: 1, perpendicularY: 0 },
    { x: 1, y: 1, perpendicularX: 1, perpendicularY: -1 },
    { x: -1, y: 1, perpendicularX: 1, perpendicularY: 1 },
  ]

  for (const direction of directions) {
    for (let y = bounds.top; y <= bounds.bottom; y++) {
      for (let x = bounds.left; x <= bounds.right; x++) {
        if (!isBlack(x, y) || isBlack(x - direction.x, y - direction.y)) continue

        const run: Array<[number, number]> = []
        let runX = x
        let runY = y
        while (isBlack(runX, runY)) {
          run.push([runX, runY])
          runX += direction.x
          runY += direction.y
        }
        if (run.length < 5) continue

        const remainsOneDot = run.every(([pixelX, pixelY]) =>
          !isBlack(pixelX + direction.perpendicularX, pixelY + direction.perpendicularY)
          && !isBlack(pixelX - direction.perpendicularX, pixelY - direction.perpendicularY),
        )
        if (remainsOneDot) return true
      }
    }
  }
  return false
}

export function getPrintPreflightWarnings(options: PrintPreflightOptions): string[] {
  const warnings: string[] = []
  const nodes = parseCanvasNodes(options.canvasJson)
  const bitmap = options.bitmap
  const bitmapIsValid = hasValidBitmap(bitmap, options.bitmapWidth, options.bitmapHeight)

  if (
    bitmapIsValid
    && hasBlackPixelsInCroppedArea(
      bitmap,
      options.bitmapWidth,
      options.bitmapHeight,
      options.printDirection,
    )
  ) {
    warnings.push(CROP_WARNING)
  }

  if (nodes.some((node) =>
    node.type === 'text'
    && typeof node.fontSize === 'number'
    && Number.isFinite(node.fontSize)
    && node.fontSize < 16,
  )) {
    warnings.push(SMALL_TEXT_WARNING)
  }

  if (
    bitmapIsValid
    && nodes.some((node) => {
      if (node.type !== 'image' || (node.compositionIcon !== true && !isRecord(node.iconGeneration) && !isRecord(node.b1Preparation))) return false
      const bounds = getImageBounds(node, options.bitmapWidth, options.bitmapHeight)
      return bounds !== null && hasLikelyOneDotStroke(bitmap, options.bitmapWidth, bounds)
    })
  ) {
    warnings.push(FINE_DETAIL_WARNING)
  }

  const profile = getProfileById(options.profileId)
  if (options.profileId === 'simple-50x30' && !profile.calibration) warnings.push(CALIBRATION_WARNING)
  return warnings
}
