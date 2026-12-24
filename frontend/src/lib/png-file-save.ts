import { bitmapToCanvas } from './label-renderer'

interface SaveFilePickerOptions {
  suggestedName?: string
  types?: Array<{
    description?: string
    accept: Record<string, string[]>
  }>
}

interface SaveFilePickerHandle {
  createWritable: () => Promise<{
    write: (data: string | Blob | ArrayBuffer) => Promise<void>
    close: () => Promise<void>
  }>
}

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<SaveFilePickerHandle>
}

export interface BuildLabelPngFilenameOptions {
  printCount?: number
  activePrintRow?: number
}

export interface SavePngFileOptions {
  filename: string
  description: string
}

export interface SavePngFileResult {
  method: 'picker' | 'download'
  filename: string
  bytes: number
}

function scheduleUrlRevoke(url: string): void {
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return
  }
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function buildLabelPngFilename(
  templateName: string,
  options: BuildLabelPngFilenameOptions = {},
): string {
  const withoutExt = templateName.trim().replace(/\.png$/i, '')
  const sanitized = withoutExt
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .replace(/^\.+$/, '')
  const safeName = sanitized || 'etiqueta'

  const printCount = options.printCount ?? 1
  if (printCount > 1) {
    const rawRow = options.activePrintRow ?? 0
    const rowNumber = (Number.isFinite(rawRow) && rawRow >= 0 ? Math.floor(rawRow) : 0) + 1
    return `${safeName}-linha-${rowNumber}.png`
  }

  return `${safeName}.png`
}

export async function bitmapToPngBlob(
  bitmap: Uint8Array,
  width: number,
  height: number,
): Promise<Blob> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Dimensões do bitmap inválidas para exportação PNG.')
  }
  if (bitmap.length !== width * height) {
    throw new RangeError('Tamanho do bitmap incompatível com as dimensões informadas.')
  }

  const canvas = bitmapToCanvas(bitmap, width, height)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Não foi possível gerar a imagem PNG da etiqueta.'))
        return
      }
      resolve(blob)
    }, 'image/png')
  })
}

export function downloadPngBlob(blob: Blob, filename: string): { filename: string; bytes: number } {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  scheduleUrlRevoke(url)
  return { filename, bytes: blob.size }
}

export async function savePngFile(
  blob: Blob,
  options: SavePngFileOptions,
): Promise<SavePngFileResult> {
  const { filename, description } = options
  const picker =
    typeof window !== 'undefined'
      ? (window as SaveFilePickerWindow).showSaveFilePicker
      : undefined

  if (typeof picker === 'function') {
    const fileHandle = await picker.call(window, {
      suggestedName: filename,
      types: [{ description, accept: { 'image/png': ['.png'] } }],
    })
    const writable = await fileHandle.createWritable()
    await writable.write(blob)
    await writable.close()
    return { method: 'picker', filename, bytes: blob.size }
  }

  const { bytes } = downloadPngBlob(blob, filename)
  return { method: 'download', filename, bytes }
}
