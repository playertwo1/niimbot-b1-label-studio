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
