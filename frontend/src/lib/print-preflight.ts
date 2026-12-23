import { getProfileById, getProfileDimensionsMm, type LabelPrintDirection, type LabelProfile } from '../types/label'
import { getB1PrepareWindow, type B1PrepareOptions, type B1PrintHalf } from './label-renderer'
import { ptBR } from '../i18n/pt-BR'

const SMALL_TEXT_WARNING = 'Texto abaixo de 16 px pode perder legibilidade; aumente a fonte.'
const CROP_WARNING = 'Arte fora da janela útil de 384 pontos será cortada; reposicione.'
const FINE_DETAIL_WARNING = 'Possível traço de 1 ponto no ícone (heurística); confira em 1:1 e engrosse.'
const CALIBRATION_WARNING = 'Perfil 50×30 sem calibração no papel; confira o offset após a grade.'
const RFID_DIMENSION_TOLERANCE_MM = 0.5

export interface PrintPreflightRfidInput {
  tagPresent?: boolean
  paperWidthMm?: number
  paperHeightMm?: number
  remainingPaper?: number
}

export interface PrintPreflightContextOptions {
  canvasJson: string | null | undefined
  printDirection: LabelPrintDirection
  profileId: string
  labelProfile?: LabelProfile
  printHalf?: B1PrintHalf
  offsetTransverseDots?: number
  offsetFeedDots?: number
  rfid?: PrintPreflightRfidInput | null
  requestedLabelCount?: number
}

export interface PrintPreflightBitmapInput {
  bitmap: Uint8Array | null
  bitmapWidth: number
  bitmapHeight: number
}

export interface PrintPreflightContext {
  getWarnings: (input: PrintPreflightBitmapInput) => string[]
}

export interface PrintPreflightOptions extends PrintPreflightContextOptions, PrintPreflightBitmapInput {}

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

function getSelectedHalfBounds(
  width: number,
  height: number,
  printDirection: LabelPrintDirection,
  printHalf: B1PrintHalf = 'both',
): { startX: number; endX: number; startY: number; endY: number } {
  if (printHalf === 'both') {
    return { startX: 0, endX: width, startY: 0, endY: height }
  }
  if (printDirection === 'top') {
    const halfHeight = Math.floor(height / 2)
    return printHalf === 'bottom'
      ? { startX: 0, endX: width, startY: halfHeight, endY: height }
      : { startX: 0, endX: width, startY: 0, endY: halfHeight }
  }
  const halfWidth = Math.floor(width / 2)
  return printHalf === 'bottom'
    ? { startX: halfWidth, endX: width, startY: 0, endY: height }
    : { startX: 0, endX: halfWidth, startY: 0, endY: height }
}

function hasBlackPixelsInCroppedArea(
  bitmap: Uint8Array,
  width: number,
  height: number,
  printDirection: LabelPrintDirection,
  prepareOptions?: B1PrepareOptions,
  printHalf: B1PrintHalf = 'both',
): boolean {
  try {
    const { sourceStartX, sourceStartY, outputWidth, outputHeight } = getB1PrepareWindow(
      width,
      height,
      printDirection,
      prepareOptions,
    )
    const evalRegion = getSelectedHalfBounds(width, height, printDirection, printHalf)

    let keepStartX = sourceStartX
    let keepEndX = sourceStartX + outputWidth
    let keepStartY = sourceStartY
    let keepEndY = sourceStartY + outputHeight

    if (printHalf === 'top' || printHalf === 'bottom') {
      if (printDirection === 'top') {
        const halfOutputHeight = Math.floor(outputHeight / 2)
        keepStartY = printHalf === 'bottom' ? sourceStartY + halfOutputHeight : sourceStartY
        keepEndY = keepStartY + halfOutputHeight
      } else {
        const halfOutputWidth = Math.floor(outputWidth / 2)
        keepStartX = printHalf === 'bottom' ? sourceStartX + halfOutputWidth : sourceStartX
        keepEndX = keepStartX + halfOutputWidth
      }
    }

    if (
      keepStartX <= evalRegion.startX
      && keepEndX >= evalRegion.endX
      && keepStartY <= evalRegion.startY
      && keepEndY >= evalRegion.endY
    ) {
      return false
    }

    for (let y = evalRegion.startY; y < evalRegion.endY; y++) {
      const rowCropped = y < keepStartY || y >= keepEndY
      for (let x = evalRegion.startX; x < evalRegion.endX; x++) {
        if ((rowCropped || x < keepStartX || x >= keepEndX) && bitmap[y * width + x] < 128) {
          return true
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

function hasSmallTextNode(nodes: JsonRecord[]): boolean {
  return nodes.some((node) =>
    node.type === 'text'
    && typeof node.fontSize === 'number'
    && Number.isFinite(node.fontSize)
    && node.fontSize < 16,
  )
}

function isIconCandidateNode(node: JsonRecord): boolean {
  return node.type === 'image'
    && (node.compositionIcon === true || isRecord(node.iconGeneration) || isRecord(node.b1Preparation))
}

function needsCalibrationWarning(profileId: string): boolean {
  const profile = getProfileById(profileId)
  return profileId === 'simple-50x30' && !profile.calibration
}

function hasFineDetailWarning(
  iconCandidateNodes: JsonRecord[],
  bitmap: Uint8Array,
  bitmapWidth: number,
  bitmapHeight: number,
  printDirection: LabelPrintDirection,
  printHalf: B1PrintHalf = 'both',
): boolean {
  const evalRegion = getSelectedHalfBounds(bitmapWidth, bitmapHeight, printDirection, printHalf)
  return iconCandidateNodes.some((node) => {
    const bounds = getImageBounds(node, bitmapWidth, bitmapHeight)
    if (bounds === null) return false
    const clipped: Bounds = {
      left: Math.max(bounds.left, evalRegion.startX),
      top: Math.max(bounds.top, evalRegion.startY),
      right: Math.min(bounds.right, evalRegion.endX - 1),
      bottom: Math.min(bounds.bottom, evalRegion.endY - 1),
    }
    return clipped.left <= clipped.right
      && clipped.top <= clipped.bottom
      && hasLikelyOneDotStroke(bitmap, bitmapWidth, clipped)
  })
}

export function hasRfidDimensionMismatch(
  profile: LabelProfile,
  rfid: PrintPreflightRfidInput | null | undefined,
): boolean {
  if (!rfid?.tagPresent) return false
  const rfidWidth = rfid.paperWidthMm
  const rfidHeight = rfid.paperHeightMm
  if (
    typeof rfidWidth !== 'number' ||
    typeof rfidHeight !== 'number' ||
    !Number.isFinite(rfidWidth) ||
    !Number.isFinite(rfidHeight) ||
    rfidWidth <= 0 ||
    rfidHeight <= 0
  ) {
    return false
  }
  const { widthMm: templateWidthMm, heightMm: templateHeightMm } = getProfileDimensionsMm(profile)
  const directMatch =
    Math.abs(rfidWidth - templateWidthMm) <= RFID_DIMENSION_TOLERANCE_MM &&
    Math.abs(rfidHeight - templateHeightMm) <= RFID_DIMENSION_TOLERANCE_MM
  const rotatedMatch =
    Math.abs(rfidWidth - templateHeightMm) <= RFID_DIMENSION_TOLERANCE_MM &&
    Math.abs(rfidHeight - templateWidthMm) <= RFID_DIMENSION_TOLERANCE_MM
  return !directMatch && !rotatedMatch
}

export function getRfidPreflightWarnings(options: {
  profileId: string
  labelProfile?: LabelProfile
  rfid?: PrintPreflightRfidInput | null
  requestedLabelCount?: number
}): string[] {
  const { rfid, requestedLabelCount } = options
  if (!rfid?.tagPresent) return []

  const warnings: string[] = []
  const profile = options.labelProfile ?? getProfileById(options.profileId)
  if (hasRfidDimensionMismatch(profile, rfid)) {
    const { widthMm: templateWidthMm, heightMm: templateHeightMm } = getProfileDimensionsMm(profile)
    warnings.push(
      ptBR.printDialog.rfidSizeMismatchWarning(
        templateWidthMm,
        templateHeightMm,
        rfid.paperWidthMm!,
        rfid.paperHeightMm!,
        profile.type !== 'simple',
      ),
    )
  }

  if (
    typeof rfid.remainingPaper === 'number' &&
    Number.isInteger(rfid.remainingPaper) &&
    rfid.remainingPaper >= 0 &&
    typeof requestedLabelCount === 'number' &&
    Number.isFinite(requestedLabelCount) &&
    requestedLabelCount > 0 &&
    rfid.remainingPaper < requestedLabelCount
  ) {
    warnings.push(ptBR.printDialog.rfidInsufficientSupplyWarning(requestedLabelCount, rfid.remainingPaper))
  }

  return warnings
}

export function createPrintPreflightContext(options: PrintPreflightContextOptions): PrintPreflightContext {
  const nodes = parseCanvasNodes(options.canvasJson)
  const hasSmallText = hasSmallTextNode(nodes)
  const iconCandidateNodes = nodes.filter(isIconCandidateNode)
  const hasCalibration = needsCalibrationWarning(options.profileId)
  const rfidWarnings = getRfidPreflightWarnings({
    profileId: options.profileId,
    labelProfile: options.labelProfile,
    rfid: options.rfid,
    requestedLabelCount: options.requestedLabelCount,
  })
  const printHalf = options.printHalf ?? 'both'
  const prepareOptions: B1PrepareOptions = {
    offsetTransverseDots: options.offsetTransverseDots,
    offsetFeedDots: options.offsetFeedDots,
  }
  const staticWarnings: string[] = [...rfidWarnings]
  if (hasSmallText) staticWarnings.push(SMALL_TEXT_WARNING)
  if (hasCalibration) staticWarnings.push(CALIBRATION_WARNING)

  const bitmapCache = new WeakMap<Uint8Array, { bitmapWidth: number; bitmapHeight: number; warnings: string[] }>()

  const getWarnings = ({ bitmap, bitmapWidth, bitmapHeight }: PrintPreflightBitmapInput): string[] => {
    if (!hasValidBitmap(bitmap, bitmapWidth, bitmapHeight)) {
      return [...staticWarnings]
    }

    const cached = bitmapCache.get(bitmap)
    if (cached && cached.bitmapWidth === bitmapWidth && cached.bitmapHeight === bitmapHeight) {
      return [...cached.warnings]
    }

    const warnings: string[] = [...rfidWarnings]
    if (
      hasBlackPixelsInCroppedArea(
        bitmap,
        bitmapWidth,
        bitmapHeight,
        options.printDirection,
        prepareOptions,
        printHalf,
      )
    ) {
      warnings.push(CROP_WARNING)
    }

    if (hasSmallText) {
      warnings.push(SMALL_TEXT_WARNING)
    }

    if (hasFineDetailWarning(iconCandidateNodes, bitmap, bitmapWidth, bitmapHeight, options.printDirection, printHalf)) {
      warnings.push(FINE_DETAIL_WARNING)
    }

    if (hasCalibration) {
      warnings.push(CALIBRATION_WARNING)
    }

    bitmapCache.set(bitmap, { bitmapWidth, bitmapHeight, warnings })
    return [...warnings]
  }

  return { getWarnings }
}

export function getPrintPreflightWarnings(options: PrintPreflightOptions): string[] {
  return createPrintPreflightContext({
    canvasJson: options.canvasJson,
    printDirection: options.printDirection,
    profileId: options.profileId,
    labelProfile: options.labelProfile,
    printHalf: options.printHalf,
    offsetTransverseDots: options.offsetTransverseDots,
    offsetFeedDots: options.offsetFeedDots,
    rfid: options.rfid,
    requestedLabelCount: options.requestedLabelCount,
  }).getWarnings({
    bitmap: options.bitmap,
    bitmapWidth: options.bitmapWidth,
    bitmapHeight: options.bitmapHeight,
  })
}
