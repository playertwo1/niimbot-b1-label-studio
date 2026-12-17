import type { MaterialConfig } from '../types/material'

export type DitherAlgorithm = 'threshold' | 'floyd-steinberg' | 'atkinson' | 'ordered'

export interface ImageDitherRegion {
  x: number
  y: number
  w: number
  h: number
  algorithm: DitherAlgorithm
  threshold: number
}

export const B1_MAX_PRINT_WIDTH = 384

export interface B1CalibrationOffsets {
  offsetTransverseDots: number
  offsetFeedDots: number
}

export interface B1PrepareOptions {
  offsetTransverseDots?: number
  offsetFeedDots?: number
}

export type B1PrintHalf = 'both' | 'top' | 'bottom'

export interface B1PrintPipelineInput {
  bitmap: Uint8Array
  width: number
  height: number
  printDirection: 'top' | 'left'
  printHalf?: B1PrintHalf
  calibration: B1CalibrationOffsets
}

export interface B1PrepareWindow {
  sourceStartX: number
  sourceStartY: number
  outputWidth: number
  outputHeight: number
}

function sanitizeOffsetDots(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.round(value) || 0
}

/**
 * Normalize optional or partial offset inputs into explicit finite integer dots,
 * defaulting missing or non-finite values to 0.
 */
export function resolveB1CalibrationOffsets(
  options?: B1PrepareOptions | null
): B1CalibrationOffsets {
  return {
    offsetTransverseDots: sanitizeOffsetDots(options?.offsetTransverseDots),
    offsetFeedDots: sanitizeOffsetDots(options?.offsetFeedDots),
  }
}

/**
 * Map calibrated MaterialConfig offsets (offset_x_dots -> transverse, offset_y_dots -> feed)
 * into explicit B1CalibrationOffsets, defaulting missing or non-finite values to 0.
 */
export function getB1PrepareOptionsFromMaterial(
  material?: Partial<Pick<MaterialConfig, 'offset_x_dots' | 'offset_y_dots'>> | null
): B1CalibrationOffsets {
  return {
    offsetTransverseDots: sanitizeOffsetDots(material?.offset_x_dots),
    offsetFeedDots: sanitizeOffsetDots(material?.offset_y_dots),
  }
}

export function getB1PrepareWindow(
  width: number,
  height: number,
  printDirection: 'top' | 'left',
  options?: B1PrepareOptions
): B1PrepareWindow {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Bitmap dimensions must be positive integers')
  }

  const offsetTransverse = sanitizeOffsetDots(options?.offsetTransverseDots)
  const offsetFeed = sanitizeOffsetDots(options?.offsetFeedDots)

  const transverseSize = printDirection === 'top' ? width : height
  const baseCropStart = Math.max(0, Math.floor((transverseSize - B1_MAX_PRINT_WIDTH) / 2))
  const cropStart = baseCropStart + offsetTransverse
  const cropSize = Math.min(transverseSize, B1_MAX_PRINT_WIDTH)
  const outputWidth = printDirection === 'top' ? cropSize : width
  const outputHeight = printDirection === 'left' ? cropSize : height

  return {
    sourceStartX: printDirection === 'top' ? cropStart : offsetFeed,
    sourceStartY: printDirection === 'left' ? cropStart : offsetFeed,
    outputWidth,
    outputHeight,
  }
}

/**
 * Crop the non-feed axis to the B1's 384-dot printhead without scaling.
 * top encodes canvas width across the head; left encodes canvas height.
 * Supports calibrated material offsets (E15 - G10.1).
 */
export function prepareBitmapForB1(
  bitmap: Uint8Array,
  width: number,
  height: number,
  printDirection: 'top' | 'left',
  options?: B1PrepareOptions
): { bitmap: Uint8Array; width: number; height: number } {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Bitmap dimensions must be positive integers')
  }
  if (bitmap.length !== width * height) {
    throw new RangeError('Bitmap data length must match its dimensions')
  }

  const { sourceStartX, sourceStartY, outputWidth, outputHeight } = getB1PrepareWindow(
    width,
    height,
    printDirection,
    options
  )
  const output = new Uint8Array(outputWidth * outputHeight)

  for (let y = 0; y < outputHeight; y++) {
    const rawSourceY = y + sourceStartY
    for (let x = 0; x < outputWidth; x++) {
      const rawSourceX = x + sourceStartX
      if (rawSourceX < 0 || rawSourceX >= width || rawSourceY < 0 || rawSourceY >= height) {
        output[y * outputWidth + x] = 255
      } else {
        output[y * outputWidth + x] = bitmap[rawSourceY * width + rawSourceX] < 128 ? 0 : 255
      }
    }
  }

  return { bitmap: output, width: outputWidth, height: outputHeight }
}

/** Select the same top/bottom half used for B1 encoding after the 384-dot crop. */
export function selectBitmapHalfForB1(
  bitmap: Uint8Array,
  width: number,
  height: number,
  printDirection: 'top' | 'left',
  printHalf: 'top' | 'bottom'
): { bitmap: Uint8Array; width: number; height: number } {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Bitmap dimensions must be positive integers')
  }
  if (bitmap.length !== width * height) {
    throw new RangeError('Bitmap data length must match its dimensions')
  }

  if (printDirection === 'top') {
    const halfHeight = Math.floor(height / 2)
    const startRow = printHalf === 'bottom' ? halfHeight : 0
    const output = new Uint8Array(width * halfHeight)
    for (let row = 0; row < halfHeight; row++) {
      const sourceStart = (startRow + row) * width
      output.set(bitmap.slice(sourceStart, sourceStart + width), row * width)
    }
    return { bitmap: output, width, height: halfHeight }
  }

  const halfWidth = Math.floor(width / 2)
  const startColumn = printHalf === 'bottom' ? halfWidth : 0
  const output = new Uint8Array(halfWidth * height)
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < halfWidth; column++) {
      output[row * halfWidth + column] = bitmap[row * width + startColumn + column]
    }
  }
  return { bitmap: output, width: halfWidth, height }
}

/**
 * Shared production B1 print-preparation pipeline.
 * Applies calibrated transverse/feed offsets, crops to the 384-dot head window,
 * and optionally selects top/bottom half for double/cable labels.
 * Requires explicit calibration offsets so callers cannot silently omit them.
 */
export function prepareB1PrintBitmap(
  input: B1PrintPipelineInput
): { bitmap: Uint8Array; width: number; height: number } {
  const { bitmap, width, height, printDirection, printHalf = 'both', calibration } = input
  const prepared = prepareBitmapForB1(bitmap, width, height, printDirection, calibration)
  if (printHalf === 'top' || printHalf === 'bottom') {
    return selectBitmapHalfForB1(prepared.bitmap, prepared.width, prepared.height, printDirection, printHalf)
  }
  return prepared
}

const BAYER_4X4 = [
  [ 0,  8,  2, 10],
  [12,  4, 14,  6],
  [ 3, 11,  1,  9],
  [15,  7, 13,  5],
]

function applyFloydSteinberg(gray: Float32Array, canvasW: number, region: ImageDitherRegion): void {
  const { x: rx, y: ry, w, h, threshold } = region
  const sub = new Float32Array(w * h)
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++)
      sub[row * w + col] = gray[(ry + row) * canvasW + (rx + col)]

  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const old = sub[row * w + col]
      const neu = old < threshold ? 0 : 255
      sub[row * w + col] = neu
      const err = old - neu
      if (col + 1 < w) sub[row * w + col + 1] += err * 7 / 16
      if (row + 1 < h) {
        if (col > 0) sub[(row + 1) * w + col - 1] += err * 3 / 16
        sub[(row + 1) * w + col] += err * 5 / 16
        if (col + 1 < w) sub[(row + 1) * w + col + 1] += err / 16
      }
    }
  }
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++)
      gray[(ry + row) * canvasW + (rx + col)] = sub[row * w + col]
}

function applyAtkinson(gray: Float32Array, canvasW: number, region: ImageDitherRegion): void {
  const { x: rx, y: ry, w, h, threshold } = region
  const sub = new Float32Array(w * h)
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++)
      sub[row * w + col] = gray[(ry + row) * canvasW + (rx + col)]

  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const old = sub[row * w + col]
      const neu = old < threshold ? 0 : 255
      sub[row * w + col] = neu
      const err = Math.round((old - neu) / 8)
      const spread = (r: number, c: number) => {
        if (r >= 0 && r < h && c >= 0 && c < w) sub[r * w + c] += err
      }
      spread(row, col + 1)
      spread(row, col + 2)
      spread(row + 1, col - 1)
      spread(row + 1, col)
      spread(row + 1, col + 1)
      spread(row + 2, col)
    }
  }
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++)
      gray[(ry + row) * canvasW + (rx + col)] = sub[row * w + col]
}

function applyOrdered(gray: Float32Array, canvasW: number, region: ImageDitherRegion): void {
  const { x: rx, y: ry, w, h } = region
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const idx = (ry + row) * canvasW + (rx + col)
      const bayer = BAYER_4X4[row % 4][col % 4] / 16
      gray[idx] = (gray[idx] / 255) > bayer ? 255 : 0
    }
  }
}

let scratchDoc: Document | undefined
let scratchCanvas: HTMLCanvasElement | null = null
let scratchCtx: CanvasRenderingContext2D | null = null

function getScratchContext(w: number, h: number): CanvasRenderingContext2D {
  if (!scratchCanvas || !scratchCtx || scratchDoc !== document) {
    scratchDoc = document
    scratchCanvas = document.createElement('canvas')
    scratchCanvas.width = w
    scratchCanvas.height = h
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true })!
  } else if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w
    scratchCanvas.height = h
  }
  return scratchCtx
}

export function canvasTo1BitBitmap(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  imageRegions: ImageDitherRegion[] = []
): { bitmap: Uint8Array; width: number; height: number } {
  let data: Uint8ClampedArray
  const directCtx =
    canvas.width === w && canvas.height === h
      ? canvas.getContext('2d', { willReadFrequently: true })
      : null

  if (directCtx) {
    data = directCtx.getImageData(0, 0, w, h).data
  } else {
    const ctx = getScratchContext(w, h)
    ctx.clearRect?.(0, 0, w, h)
    ctx.drawImage(canvas, 0, 0, w, h)
    data = ctx.getImageData(0, 0, w, h).data
  }

  const pixelCount = w * h
  if (imageRegions.length === 0) {
    const bitmap = new Uint8Array(pixelCount)
    for (let i = 0; i < pixelCount; i++) {
      const offset = i * 4
      const alpha = data[offset + 3] / 255
      const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2]
      const composited = luminance * alpha + 255 * (1 - alpha)
      bitmap[i] = composited < 128 ? 0 : 255
    }
    return { bitmap, width: w, height: h }
  }

  const gray = new Float32Array(pixelCount)
  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4
    const alpha = data[offset + 3] / 255
    const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2]
    gray[i] = luminance * alpha + 255 * (1 - alpha)
  }

  let hasThresholdRegion = false

  // Per-region dithering (clamp region to canvas bounds)
  for (const region of imageRegions) {
    if (region.algorithm === 'threshold') {
      hasThresholdRegion = true
      continue
    }
    const rx = Math.max(0, Math.round(region.x))
    const ry = Math.max(0, Math.round(region.y))
    const rw = Math.min(w - rx, Math.round(region.w))
    const rh = Math.min(h - ry, Math.round(region.h))
    if (rw <= 0 || rh <= 0) continue
    const clamped: ImageDitherRegion = { ...region, x: rx, y: ry, w: rw, h: rh }
    if (region.algorithm === 'floyd-steinberg') applyFloydSteinberg(gray, w, clamped)
    else if (region.algorithm === 'atkinson') applyAtkinson(gray, w, clamped)
    else if (region.algorithm === 'ordered') applyOrdered(gray, w, clamped)
  }

  const bitmap = new Uint8Array(pixelCount)
  if (hasThresholdRegion) {
    // Build threshold map (default 128, overridden by threshold regions)
    const thresholdMap = new Float32Array(pixelCount).fill(128)
    for (const region of imageRegions) {
      if (region.algorithm !== 'threshold') continue
      const rx = Math.max(0, Math.round(region.x))
      const ry = Math.max(0, Math.round(region.y))
      const rw = Math.min(w - rx, Math.round(region.w))
      const rh = Math.min(h - ry, Math.round(region.h))
      if (rw <= 0 || rh <= 0) continue
      for (let row = 0; row < rh; row++)
        for (let col = 0; col < rw; col++)
          thresholdMap[(ry + row) * w + (rx + col)] = region.threshold
    }
    for (let i = 0; i < pixelCount; i++)
      bitmap[i] = gray[i] < thresholdMap[i] ? 0 : 255
  } else {
    for (let i = 0; i < pixelCount; i++)
      bitmap[i] = gray[i] < 128 ? 0 : 255
  }

  return { bitmap, width: w, height: h }
}

export function bitmapToImageData(
  bitmap: Uint8Array,
  width: number,
  height: number
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const v = bitmap[i]
    data[i * 4] = v
    data[i * 4 + 1] = v
    data[i * 4 + 2] = v
    data[i * 4 + 3] = 255
  }
  return new ImageData(data, width, height)
}

export function bitmapToCanvas(
  bitmap: Uint8Array,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const imageData = bitmapToImageData(bitmap, width, height)
  ctx.putImageData(imageData, 0, 0)
  return canvas
}

export function rotateBitmap90CW(
  bitmap: Uint8Array,
  w: number,
  h: number
): { bitmap: Uint8Array; w: number; h: number } {
  const newW = h
  const newH = w
  const out = new Uint8Array(newW * newH)
  for (let r = 0; r < newH; r++) {
    for (let c = 0; c < newW; c++) {
      out[r * newW + c] = bitmap[(h - 1 - c) * w + r]
    }
  }
  return { bitmap: out, w: newW, h: newH }
}

export function rotateBitmap90CCW(
  bitmap: Uint8Array,
  w: number,
  h: number
): { bitmap: Uint8Array; w: number; h: number } {
  const newW = h
  const newH = w
  const out = new Uint8Array(newW * newH)
  for (let r = 0; r < newH; r++) {
    for (let c = 0; c < newW; c++) {
      out[r * newW + c] = bitmap[c * w + (w - 1 - r)]
    }
  }
  return { bitmap: out, w: newW, h: newH }
}
