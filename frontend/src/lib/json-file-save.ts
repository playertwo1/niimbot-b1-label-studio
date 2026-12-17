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

export interface SaveJsonFileOptions {
  filename: string
  description: string
}

export interface SaveJsonFileResult {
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

export function downloadJsonFile(data: unknown, filename: string): { filename: string; bytes: number } {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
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

export async function saveJsonFile(
  data: unknown,
  options: SaveJsonFileOptions,
): Promise<SaveJsonFileResult> {
  const { filename, description } = options
  const picker =
    typeof window !== 'undefined'
      ? (window as SaveFilePickerWindow).showSaveFilePicker
      : undefined

  if (typeof picker === 'function') {
    const json = JSON.stringify(data, null, 2)
    const bytes = new Blob([json], { type: 'application/json' }).size
    const fileHandle = await picker.call(window, {
      suggestedName: filename,
      types: [{ description, accept: { 'application/json': ['.json'] } }],
    })
    const writable = await fileHandle.createWritable()
    await writable.write(json)
    await writable.close()
    return { method: 'picker', filename, bytes }
  }

  const { bytes } = downloadJsonFile(data, filename)
  return { method: 'download', filename, bytes }
}
