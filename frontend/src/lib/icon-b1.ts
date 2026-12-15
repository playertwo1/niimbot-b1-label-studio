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

function validateProcessingInput(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions,
): void {
  if (!Number.isSafeInteger(srcW) || !Number.isSafeInteger(srcH) || srcW < 1 || srcH < 1 ||
    !Number.isSafeInteger(srcW * srcH * 4) || src.length < srcW * srcH * 4) {
    throw new RangeError('O PNG original precisa ter dimensões RGBA válidas.')
  }
  const { crop, objectWidth, objectHeight, threshold, thickening } = options
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) ||
    crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0 ||
    crop.x + crop.width > 1 || crop.y + crop.height > 1) {
    throw new RangeError('O recorte precisa estar normalizado entre 0 e 1 e dentro do PNG.')
  }
  if (!Number.isSafeInteger(objectWidth) || !Number.isSafeInteger(objectHeight) || objectWidth < 1 || objectHeight < 1 ||
    !Number.isSafeInteger(objectWidth * objectHeight * 4)) {
    throw new RangeError('O tamanho final do ícone precisa usar pixels inteiros positivos.')
  }
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
    throw new RangeError('O limiar precisa ser um inteiro entre 0 e 255.')
  }
  if (thickening !== 0 && thickening !== 1 && thickening !== 2) {
    throw new RangeError('O engrossamento precisa ser 0, 1 ou 2 pontos.')
  }
}

function bitmapFromRgba(rgba: Uint8ClampedArray): Uint8Array {
  const bitmap = new Uint8Array(rgba.length / 4).fill(255)
  for (let i = 0; i < bitmap.length; i++) {
    const offset = i * 4
    if (rgba[offset + 3] > 0 && rgba[offset] === 0) bitmap[i] = 0
  }
  return bitmap
}

function thickenIcon(rgba: Uint8ClampedArray, width: number, height: number, radius: number): Uint8ClampedArray {
  if (radius === 0) return rgba
  const result = rgba.slice()
  const sourceBitmap = bitmapFromRgba(rgba)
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
    const y = Math.floor(index / width)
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
      const y = Math.floor(index / width)
      const visit = (next: number) => {
        if (bitmap[next] !== 255 || visited[next]) return
        visited[next] = 1
        queue[tail++] = next
      }
      if (x > 0) visit(index - 1)
      if (x + 1 < width) visit(index + 1)
      if (y > 0) visit(index - width)
      if (y + 1 < height) visit(index + width)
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

function rasterizeBaseIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions,
): {
  base: Uint8ClampedArray
  width: number
  height: number
  drawX: number
  drawY: number
  drawW: number
  drawH: number
} {
  validateProcessingInput(src, srcW, srcH, options)
  const { crop, objectWidth: width, objectHeight: height, threshold } = options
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
  let sourceHasAlpha = false
  for (let i = 3; i < srcW * srcH * 4; i += 4) {
    if (src[i] < 255) { sourceHasAlpha = true; break }
  }
  const backgroundAlpha = sourceHasAlpha ? 0 : 255
  const base = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4
    base[offset] = 255
    base[offset + 1] = 255
    base[offset + 2] = 255
    base[offset + 3] = backgroundAlpha
  }

  for (let y = 0; y < drawH; y++) {
    const [sourceY0, sourceY1] = sourceRange(y, cropH, drawH)
    for (let x = 0; x < drawW; x++) {
      const [sourceX0, sourceX1] = sourceRange(x, cropW, drawW)
      let luminance = 0
      let alpha = 0
      let samples = 0
      for (let sy = sourceY0; sy < sourceY1; sy++) {
        for (let sx = sourceX0; sx < sourceX1; sx++) {
          const offset = ((cropY0 + sy) * srcW + cropX0 + sx) * 4
          const a = src[offset + 3] / 255
          const luma = 0.299 * src[offset] + 0.587 * src[offset + 1] + 0.114 * src[offset + 2]
          luminance += luma * a + 255 * (1 - a)
          alpha += src[offset + 3]
          samples += 1
        }
      }
      const target = ((drawY + y) * width + drawX + x) * 4
      const hasPixel = !sourceHasAlpha || alpha / samples >= 128
      // A pure grey at the threshold can land a few ulps below it because
      // the luminance coefficients sum to 0.9999999999999999 in JS.
      const value = luminance / samples < threshold - 1e-9 ? 0 : 255
      base[target] = value
      base[target + 1] = value
      base[target + 2] = value
      base[target + 3] = hasPixel ? 255 : 0
      if (!hasPixel) {
        base[target] = 255
        base[target + 1] = 255
        base[target + 2] = 255
      }
    }
  }

  return { base, width, height, drawX, drawY, drawW, drawH }
}

/** Rasterize the original RGBA source for B1 canvas rendering without computing void/edge diagnostics. */
export function rasterizeIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions,
): RasterizedIconB1 {
  const { base, width, height } = rasterizeBaseIconForB1(src, srcW, srcH, options)
  const rgba = thickenIcon(base, width, height, options.thickening)
  return { rgba, width, height }
}

/** Process the original RGBA source each time; thickening is a square dilation radius in output dots. */
export function processIconForB1(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: IconB1ProcessingOptions,
): ProcessedIconB1Raster {
  const { base, width, height, drawX, drawY, drawW, drawH } = rasterizeBaseIconForB1(src, srcW, srcH, options)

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

  const rgba = thickenIcon(base, width, height, options.thickening)
  const bitmap = bitmapFromRgba(rgba)
  const afterVoids = measureEnclosedWhite(bitmap, width, height)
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
