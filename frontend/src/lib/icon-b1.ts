// Fits an RGBA icon into the B1 window (columns 8..391) and thresholds it to 0/255. No dither.
// Pure: no bare imports, so scripts can load it through a data: URL.

const WIDTH = 400
const HEIGHT = 240
const BOX_X = 24 // content box: columns 24..375, rows 16..223
const BOX_Y = 16
const BOX_W = 352
const BOX_H = 208

// Source range [start, end) that feeds destination pixel i. At least one source pixel.
function sourceRange(i: number, src: number, dst: number): [number, number] {
  const start = Math.floor((i * src) / dst)
  return [start, Math.max(start + 1, Math.floor(((i + 1) * src) / dst))]
}

export function iconToB1Bitmap(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number
): { bitmap: Uint8Array; width: 400; height: 240 } {
  if (!(srcW >= 1 && srcH >= 1) || src.length < srcW * srcH * 4) {
    throw new RangeError('icon source must be at least 1x1 RGBA pixels')
  }
  // Luminance with alpha composited over white. Same formula as label-renderer.
  const value = new Float32Array(srcW * srcH)
  for (let i = 0; i < value.length; i++) {
    const a = src[i * 4 + 3] / 255
    const luma = 0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2]
    value[i] = luma * a + 255 * (1 - a)
  }
  const scale = Math.min(BOX_W / srcW, BOX_H / srcH)
  const dw = Math.min(BOX_W, Math.max(1, Math.round(srcW * scale)))
  const dh = Math.min(BOX_H, Math.max(1, Math.round(srcH * scale)))
  const x0 = BOX_X + Math.floor((BOX_W - dw) / 2)
  const y0 = BOX_Y + Math.floor((BOX_H - dh) / 2)

  const bitmap = new Uint8Array(WIDTH * HEIGHT).fill(255)
  for (let j = 0; j < dh; j++) {
    const [sy0, sy1] = sourceRange(j, srcH, dh)
    for (let i = 0; i < dw; i++) {
      const [sx0, sx1] = sourceRange(i, srcW, dw)
      let sum = 0
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) sum += value[sy * srcW + sx]
      }
      const mean = sum / ((sy1 - sy0) * (sx1 - sx0))
      bitmap[(y0 + j) * WIDTH + x0 + i] = mean < 128 ? 0 : 255
    }
  }
  return { bitmap, width: WIDTH, height: HEIGHT }
}

export interface NormalizedIconCrop {
  x: number
  y: number
  width: number
  height: number
}

export interface IconB1SamplingOptions {
  crop: NormalizedIconCrop
  objectWidth: number
  objectHeight: number
  sourceHasAlpha?: boolean
}

export interface SampledIconB1 {
  width: number
  height: number
  drawX: number
  drawY: number
  drawW: number
  drawH: number
  sourceHasAlpha: boolean
  meanLuminance: Float64Array
  meanAlpha: Float64Array
}

export interface IconB1FinalizeOptions {
  threshold: number
  thickening: 0 | 1 | 2
}

export interface IconB1ProcessingOptions {
  crop: NormalizedIconCrop
  objectWidth: number
  objectHeight: number
  threshold: number
  thickening: 0 | 1 | 2
}

export interface IconB1ProcessingDiagnostics {
  hasInk: boolean
  inkTouchesCropEdge: boolean
  inkTouchesOutputEdge: boolean
  enclosedVoidsBefore: number
  enclosedVoidsAfter: number
  enclosedVoidPixelsBefore: number
  enclosedVoidPixelsAfter: number
  reducedVoidPixels: number
  closedVoids: number
}

export interface ProcessedIconB1Raster {
  rgba: Uint8ClampedArray
  bitmap: Uint8Array
  width: number
  height: number
  diagnostics: IconB1ProcessingDiagnostics
}

export interface RasterizedIconB1 {
  rgba: Uint8ClampedArray
  width: number
  height: number
}

function validateSourceDimensions(src: Uint8Array | Uint8ClampedArray, srcW: number, srcH: number): void {
  if (
    !Number.isSafeInteger(srcW) ||
    !Number.isSafeInteger(srcH) ||
    srcW < 1 ||
    srcH < 1 ||
    !Number.isSafeInteger(srcW * srcH * 4) ||
    src.length < srcW * srcH * 4
  ) {
    throw new RangeError('O PNG original precisa ter dimensões RGBA válidas.')
  }
}

function validateSamplingOptions(options: IconB1SamplingOptions): void {
  const { crop, objectWidth, objectHeight } = options
  if (
    ![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) ||
    crop.x < 0 ||
    crop.y < 0 ||
    crop.width <= 0 ||
    crop.height <= 0 ||
    crop.x + crop.width > 1 ||
    crop.y + crop.height > 1
  ) {
    throw new RangeError('O recorte precisa estar normalizado entre 0 e 1 e dentro do PNG.')
  }
  if (
    !Number.isSafeInteger(objectWidth) ||
    !Number.isSafeInteger(objectHeight) ||
    objectWidth < 1 ||
    objectHeight < 1 ||
    !Number.isSafeInteger(objectWidth * objectHeight * 4)
  ) {
    throw new RangeError('O tamanho final do ícone precisa usar pixels inteiros positivos.')
  }
}

function validateFinalizeOptions(options: IconB1FinalizeOptions): void {
  const { threshold, thickening } = options
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
    throw new RangeError('O limiar precisa ser um inteiro entre 0 e 255.')
  }
  if (thickening !== 0 && thickening !== 1 && thickening !== 2) {
    throw new RangeError('O engrossamento precisa ser 0, 1 ou 2 pontos.')
  }
}

function validateProcessingInput(src: Uint8Array | Uint8ClampedArray, srcW: number, srcH: number, options: IconB1ProcessingOptions): void {
  validateSourceDimensions(src, srcW, srcH)
  validateSamplingOptions(options)
  validateFinalizeOptions(options)
}

/** Detect once whether an RGBA source image contains any non-opaque pixel (alpha < 255). */
export function detectSourceHasAlpha(src: Uint8Array | Uint8ClampedArray, srcW: number, srcH: number): boolean {
  validateSourceDimensions(src, srcW, srcH)
  const totalBytes = srcW * srcH * 4
  for (let i = 3; i < totalBytes; i += 4) {
    if (src[i] < 255) return true
  }
  return false
}

function bitmapFromRgba(rgba: Uint8ClampedArray): Uint8Array {
  const bitmap = new Uint8Array(rgba.length / 4).fill(255)
  for (let i = 0; i < bitmap.length; i++) {
    const offset = i * 4
    if (rgba[offset + 3] > 0 && rgba[offset] === 0) bitmap[i] = 0
  }
  return bitmap
}

function thickenIcon(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  precomputedBitmap?: Uint8Array
): Uint8ClampedArray {
  if (radius === 0) return rgba
  const result = rgba.slice()
  const sourceBitmap = precomputedBitmap ?? bitmapFromRgba(rgba)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (sourceBitmap[y * width + x] !== 0) continue
      for (let dy = -radius; dy <= radius; dy++) {
        const targetY = y + dy
        if (targetY < 0 || targetY >= height) continue
        for (let dx = -radius; dx <= radius; dx++) {
          const targetX = x + dx
          if (targetX < 0 || targetX >= width) continue
          const offset = (targetY * width + targetX) * 4
          result[offset] = 0
          result[offset + 1] = 0
          result[offset + 2] = 0
          result[offset + 3] = 255
        }
      }
    }
  }
  return result
}

function measureEnclosedWhite(bitmap: Uint8Array, width: number, height: number): { count: number; pixels: number } {
  const visited = new Uint8Array(bitmap.length)
  const queue = new Int32Array(bitmap.length)
  let head = 0
  let tail = 0

  const enqueue = (index: number) => {
    if (bitmap[index] !== 255 || visited[index]) return
    visited[index] = 1
    queue[tail++] = index
  }

  for (let x = 0; x < width; x++) {
    enqueue(x)
    enqueue((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width)
    enqueue(y * width + width - 1)
  }
  while (head < tail) {
    const index = queue[head++]
    const x = index % width
    const y = (index - x) / width
    if (x > 0) enqueue(index - 1)
    if (x + 1 < width) enqueue(index + 1)
    if (y > 0) enqueue(index - width)
    if (y + 1 < height) enqueue(index + width)
  }

  let count = 0
  let pixels = 0
  for (let i = 0; i < bitmap.length; i++) {
    if (bitmap[i] !== 255 || visited[i]) continue
    count += 1
    head = 0
    tail = 0
    visited[i] = 1
    queue[tail++] = i
    while (head < tail) {
      const index = queue[head++]
      pixels += 1
      const x = index % width
      const y = (index - x) / width
      if (x > 0) enqueue(index - 1)
      if (x + 1 < width) enqueue(index + 1)
      if (y > 0) enqueue(index - width)
      if (y + 1 < height) enqueue(index + width)
    }
  }
  return { count, pixels }
}

function touchesOutputEdge(bitmap: Uint8Array, width: number, height: number): boolean {
  for (let x = 0; x < width; x++) {
    if (bitmap[x] === 0 || bitmap[(height - 1) * width + x] === 0) return true
  }
  for (let y = 0; y < height; y++) {
    if (bitmap[y * width] === 0 || bitmap[y * width + width - 1] === 0) return true
  }
  return false
}

/** Sample mean luminance and mean alpha for the cropped icon at the target object dimensions. */
export function sampleIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1SamplingOptions
): SampledIconB1 {
  validateSourceDimensions(src, srcW, srcH)
  validateSamplingOptions(options)
  const { crop, objectWidth: width, objectHeight: height } = options
  const cropX0 = Math.min(srcW - 1, Math.floor(crop.x * srcW))
  const cropY0 = Math.min(srcH - 1, Math.floor(crop.y * srcH))
  const cropX1 = Math.max(cropX0 + 1, Math.min(srcW, Math.ceil((crop.x + crop.width) * srcW)))
  const cropY1 = Math.max(cropY0 + 1, Math.min(srcH, Math.ceil((crop.y + crop.height) * srcH)))
  const cropW = cropX1 - cropX0
  const cropH = cropY1 - cropY0
  const scale = Math.min(width / cropW, height / cropH)
  const drawW = Math.min(width, Math.max(1, Math.round(cropW * scale)))
  const drawH = Math.min(height, Math.max(1, Math.round(cropH * scale)))
  const drawX = Math.floor((width - drawW) / 2)
  const drawY = Math.floor((height - drawH) / 2)
  const sourceHasAlpha = options.sourceHasAlpha ?? detectSourceHasAlpha(src, srcW, srcH)

  const meanLuminance = new Float64Array(drawW * drawH)
  const meanAlpha = new Float64Array(drawW * drawH)

  if (!sourceHasAlpha) {
    meanAlpha.fill(255)
    for (let y = 0; y < drawH; y++) {
      const [sourceY0, sourceY1] = sourceRange(y, cropH, drawH)
      for (let x = 0; x < drawW; x++) {
        const [sourceX0, sourceX1] = sourceRange(x, cropW, drawW)
        let luminance = 0
        const samples = (sourceY1 - sourceY0) * (sourceX1 - sourceX0)
        const spanBytes = (sourceX1 - sourceX0) * 4
        for (let sy = sourceY0; sy < sourceY1; sy++) {
          let offset = ((cropY0 + sy) * srcW + cropX0 + sourceX0) * 4
          const endOffset = offset + spanBytes
          for (; offset < endOffset; offset += 4) {
            luminance += 0.299 * src[offset] + 0.587 * src[offset + 1] + 0.114 * src[offset + 2]
          }
        }
        meanLuminance[y * drawW + x] = luminance / samples
      }
    }
  } else {
    for (let y = 0; y < drawH; y++) {
      const [sourceY0, sourceY1] = sourceRange(y, cropH, drawH)
      for (let x = 0; x < drawW; x++) {
        const [sourceX0, sourceX1] = sourceRange(x, cropW, drawW)
        let luminance = 0
        let alpha = 0
        const samples = (sourceY1 - sourceY0) * (sourceX1 - sourceX0)
        const spanBytes = (sourceX1 - sourceX0) * 4
        for (let sy = sourceY0; sy < sourceY1; sy++) {
          let offset = ((cropY0 + sy) * srcW + cropX0 + sourceX0) * 4
          const endOffset = offset + spanBytes
          for (; offset < endOffset; offset += 4) {
            const alphaByte = src[offset + 3]
            const a = alphaByte / 255
            const luma = 0.299 * src[offset] + 0.587 * src[offset + 1] + 0.114 * src[offset + 2]
            luminance += luma * a + 255 * (1 - a)
            alpha += alphaByte
          }
        }
        const sampleIndex = y * drawW + x
        meanLuminance[sampleIndex] = luminance / samples
        meanAlpha[sampleIndex] = alpha / samples
      }
    }
  }

  return { width, height, drawX, drawY, drawW, drawH, sourceHasAlpha, meanLuminance, meanAlpha }
}

function thresholdSampledIconForB1(sampled: SampledIconB1, threshold: number): Uint8ClampedArray {
  const { width, height, drawX, drawY, drawW, drawH, sourceHasAlpha, meanLuminance, meanAlpha } = sampled
  const backgroundAlpha = sourceHasAlpha ? 0 : 255
  const base = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4
    base[offset] = 255
    base[offset + 1] = 255
    base[offset + 2] = 255
    base[offset + 3] = backgroundAlpha
  }

  const thresholdBound = threshold - 1e-9
  for (let y = 0; y < drawH; y++) {
    const rowOffset = (drawY + y) * width + drawX
    const sampleRowOffset = y * drawW
    for (let x = 0; x < drawW; x++) {
      const sampleIndex = sampleRowOffset + x
      const target = (rowOffset + x) * 4
      const hasPixel = !sourceHasAlpha || meanAlpha[sampleIndex] >= 128
      if (hasPixel) {
        // A pure grey at the threshold can land a few ulps below it because
        // the luminance coefficients sum to 0.9999999999999999 in JS.
        const value = meanLuminance[sampleIndex] < thresholdBound ? 0 : 255
        base[target] = value
        base[target + 1] = value
        base[target + 2] = value
        base[target + 3] = 255
      } else {
        base[target] = 255
        base[target + 1] = 255
        base[target + 2] = 255
        base[target + 3] = 0
      }
    }
  }

  return base
}

/** Rasterize a pre-sampled icon by applying threshold and thickening without computing diagnostics. */
export function rasterizeSampledIconForB1(sampled: SampledIconB1, options: IconB1FinalizeOptions): RasterizedIconB1 {
  validateFinalizeOptions(options)
  const base = thresholdSampledIconForB1(sampled, options.threshold)
  const rgba = thickenIcon(base, sampled.width, sampled.height, options.thickening)
  return { rgba, width: sampled.width, height: sampled.height }
}

/** Apply threshold, thickening, and void/edge diagnostics to a pre-sampled icon. */
export function processSampledIconForB1(sampled: SampledIconB1, options: IconB1FinalizeOptions): ProcessedIconB1Raster {
  validateFinalizeOptions(options)
  const { width, height, drawX, drawY, drawW, drawH } = sampled
  const base = thresholdSampledIconForB1(sampled, options.threshold)

  const beforeBitmap = bitmapFromRgba(base)
  const beforeVoids = measureEnclosedWhite(beforeBitmap, width, height)
  let hasInk = false
  let inkTouchesCropEdge = false
  for (let y = 0; y < drawH; y++) {
    for (let x = 0; x < drawW; x++) {
      if (beforeBitmap[(drawY + y) * width + drawX + x] !== 0) continue
      hasInk = true
      if (x === 0 || y === 0 || x === drawW - 1 || y === drawH - 1) inkTouchesCropEdge = true
    }
  }

  const rgba = options.thickening === 0 ? base : thickenIcon(base, width, height, options.thickening, beforeBitmap)
  const bitmap = options.thickening === 0 ? beforeBitmap : bitmapFromRgba(rgba)
  const afterVoids = options.thickening === 0 ? beforeVoids : measureEnclosedWhite(bitmap, width, height)
  return {
    rgba,
    bitmap,
    width,
    height,
    diagnostics: {
      hasInk,
      inkTouchesCropEdge,
      inkTouchesOutputEdge: touchesOutputEdge(bitmap, width, height),
      enclosedVoidsBefore: beforeVoids.count,
      enclosedVoidsAfter: afterVoids.count,
      enclosedVoidPixelsBefore: beforeVoids.pixels,
      enclosedVoidPixelsAfter: afterVoids.pixels,
      reducedVoidPixels: Math.max(0, beforeVoids.pixels - afterVoids.pixels),
      closedVoids: Math.max(0, beforeVoids.count - afterVoids.count),
    },
  }
}

/** Rasterize the original RGBA source for B1 canvas rendering without computing void/edge diagnostics. */
export function rasterizeIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions
): RasterizedIconB1 {
  validateProcessingInput(src, srcW, srcH, options)
  const sampled = sampleIconForB1(src, srcW, srcH, options)
  return rasterizeSampledIconForB1(sampled, options)
}

/** Process the original RGBA source each time; thickening is a square dilation radius in output dots. */
export function processIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions
): ProcessedIconB1Raster {
  validateProcessingInput(src, srcW, srcH, options)
  const sampled = sampleIconForB1(src, srcW, srcH, options)
  return processSampledIconForB1(sampled, options)
}
