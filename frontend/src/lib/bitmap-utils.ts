import { bitmapToCanvas } from './label-renderer'

const CORRUPT_SAVED_IMAGE_ERROR =
  'Não foi possível decodificar a imagem salva desta impressão. A imagem pode estar corrompida.'

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function bitmapToPngBase64(
  bitmap: Uint8Array,
  width: number,
  height: number
): Promise<string> {
  const canvas = bitmapToCanvas(bitmap, width, height)
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((result) => resolve(result), 'image/png')
      } catch {
        resolve(null)
      }
    })
    if (blob) {
      return blobToBase64(blob)
    }
  }
  const dataUrl = canvas.toDataURL('image/png')
  return dataUrl.replace(/^data:image\/png;base64,/, '')
}

export function rgbaTo1BitBitmap(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Dimensões da imagem inválidas.')
  }
  if (rgba.length !== width * height * 4) {
    throw new RangeError('Dados de pixel incompatíveis com as dimensões da imagem.')
  }
  const bitmap = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const alpha = rgba[i * 4 + 3] / 255
    const luminance = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
    const gray = luminance * alpha + 255 * (1 - alpha)
    bitmap[i] = gray < 128 ? 0 : 255
  }
  return bitmap
}

export async function pngBase64To1BitBitmap(
  pngBase64: string
): Promise<{ bitmap: Uint8Array; width: number; height: number }> {
  const trimmed = typeof pngBase64 === 'string' ? pngBase64.trim() : ''
  const rawBase64 = trimmed.replace(/^data:image\/png;base64,/i, '')
  if (!rawBase64) {
    throw new Error(CORRUPT_SAVED_IMAGE_ERROR)
  }

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    throw new Error(CORRUPT_SAVED_IMAGE_ERROR)
  }

  const dataUrl = `data:image/png;base64,${rawBase64}`
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error(CORRUPT_SAVED_IMAGE_ERROR))
    el.src = dataUrl
  })

  const width = img.naturalWidth || img.width
  const height = img.naturalHeight || img.height
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(CORRUPT_SAVED_IMAGE_ERROR)
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error(CORRUPT_SAVED_IMAGE_ERROR)
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  const bitmap = rgbaTo1BitBitmap(data, width, height)

  return { bitmap, width, height }
}

