import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  bitmapToPngBlob,
  buildLabelPngFilename,
  downloadPngBlob,
  savePngFile,
} from '../src/lib/png-file-save.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

async function withMockBrowserEnv({ hasWindow = true, showSaveFilePicker, toBlobImpl } = {}, fn) {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document
  const originalImageData = globalThis.ImageData
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalSetTimeout = globalThis.setTimeout

  const events = []
  const createdBlobs = []
  const createdLinks = []
  const createdCanvases = []
  const revokedUrls = []
  const scheduledTimers = []

  URL.createObjectURL = (blob) => {
    createdBlobs.push(blob)
    const url = `blob:mock-png-${createdBlobs.length}`
    events.push(`createObjectURL:${url}`)
    return url
  }
  URL.revokeObjectURL = (url) => {
    revokedUrls.push(url)
    events.push(`revokeObjectURL:${url}`)
  }

  globalThis.ImageData = class MockImageData {
    constructor(data, width, height) {
      this.data = data
      this.width = width
      this.height = height
    }
  }

  const fakeDocument = {
    body: {
      append(node) {
        events.push(`append:${node.download}`)
      },
    },
    createElement(tag) {
      if (tag === 'a') {
        const link = {
          href: '',
          download: '',
          click() {
            events.push(`click:${link.download}`)
          },
          remove() {
            events.push(`remove:${link.download}`)
          },
        }
        createdLinks.push(link)
        return link
      }
      if (tag === 'canvas') {
        const putCalls = []
        const canvas = {
          width: 0,
          height: 0,
          putCalls,
          getContext(kind) {
            assert.equal(kind, '2d')
            return {
              putImageData(imageData, dx, dy) {
                putCalls.push({ imageData, dx, dy })
              },
            }
          },
          toBlob(callback, type) {
            if (toBlobImpl) {
              toBlobImpl(callback, type, canvas)
              return
            }
            const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
            callback(new Blob([bytes], { type: type ?? 'image/png' }))
          },
        }
        createdCanvases.push(canvas)
        return canvas
      }
      throw new Error(`Unexpected tag: ${tag}`)
    },
  }

  const mockSetTimeout = (callback, delay) => {
    scheduledTimers.push({ callback, delay })
    events.push(`setTimeout:${delay}`)
    return scheduledTimers.length
  }

  globalThis.document = fakeDocument
  globalThis.setTimeout = mockSetTimeout

  if (hasWindow) {
    const fakeWindow = {
      setTimeout: mockSetTimeout,
    }
    if (showSaveFilePicker !== undefined) {
      fakeWindow.showSaveFilePicker = showSaveFilePicker
    }
    globalThis.window = fakeWindow
  } else {
    delete globalThis.window
  }

  try {
    return await fn({
      events,
      createdBlobs,
      createdLinks,
      createdCanvases,
      revokedUrls,
      scheduledTimers,
    })
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = originalWindow
    }
    if (originalDocument === undefined) {
      delete globalThis.document
    } else {
      globalThis.document = originalDocument
    }
    if (originalImageData === undefined) {
      delete globalThis.ImageData
    } else {
      globalThis.ImageData = originalImageData
    }
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    globalThis.setTimeout = originalSetTimeout
  }
}

test('buildLabelPngFilename sanitizes invalid characters and handles single vs batch rows', () => {
  assert.equal(buildLabelPngFilename('Etiqueta Café 50x30'), 'Etiqueta Café 50x30.png')
  assert.equal(buildLabelPngFilename('  Lote: A/B*C?"<D>|E\\F  '), 'Lote_ A_B_C___D__E_F.png')
  assert.equal(buildLabelPngFilename('etiqueta.PNG'), 'etiqueta.png')
  assert.equal(buildLabelPngFilename('   '), 'etiqueta.png')
  assert.equal(buildLabelPngFilename('...'), 'etiqueta.png')

  // Single-row mode omits row suffix
  assert.equal(
    buildLabelPngFilename('Produto', { printCount: 1, activePrintRow: 0 }),
    'Produto.png',
  )

  // Multi-row batch appends 1-based row suffix
  assert.equal(
    buildLabelPngFilename('Produto: Especial/01', { printCount: 5, activePrintRow: 0 }),
    'Produto_ Especial_01-linha-1.png',
  )
  assert.equal(
    buildLabelPngFilename('Produto', { printCount: 5, activePrintRow: 2 }),
    'Produto-linha-3.png',
  )
  assert.equal(
    buildLabelPngFilename('Produto', { printCount: 3, activePrintRow: -1 }),
    'Produto-linha-1.png',
  )
})

test('bitmapToPngBlob renders exact 1-bit bitmap at native resolution and encodes image/png', async () => {
  const bitmap = new Uint8Array([0, 255, 255, 0])
  await withMockBrowserEnv({}, async ({ createdCanvases }) => {
    const blob = await bitmapToPngBlob(bitmap, 2, 2)
    assert.equal(blob.type, 'image/png')
    assert.equal(blob.size, 8)
    assert.equal(createdCanvases.length, 1)
    assert.equal(createdCanvases[0].width, 2)
    assert.equal(createdCanvases[0].height, 2)
    assert.equal(createdCanvases[0].putCalls.length, 1)

    const { imageData, dx, dy } = createdCanvases[0].putCalls[0]
    assert.equal(dx, 0)
    assert.equal(dy, 0)
    assert.equal(imageData.width, 2)
    assert.equal(imageData.height, 2)
    // Pixel 0 = black (0), Pixel 1 = white (255), Pixel 2 = white (255), Pixel 3 = black (0)
    assert.deepEqual(
      Array.from(imageData.data),
      [
        0, 0, 0, 255,
        255, 255, 255, 255,
        255, 255, 255, 255,
        0, 0, 0, 255,
      ],
    )
  })
})

test('bitmapToPngBlob rejects invalid dimensions, mismatched length, or null toBlob output', async () => {
  await assert.rejects(() => bitmapToPngBlob(new Uint8Array(4), 0, 2), RangeError)
  await assert.rejects(() => bitmapToPngBlob(new Uint8Array(3), 2, 2), RangeError)

  await withMockBrowserEnv(
    {
      toBlobImpl(callback) {
        callback(null)
      },
    },
    async () => {
      await assert.rejects(
        () => bitmapToPngBlob(new Uint8Array([0, 255]), 2, 1),
        /Não foi possível gerar a imagem PNG/,
      )
    },
  )
})

test('savePngFile writes PNG blob via showSaveFilePicker when available', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
  const blob = new Blob([pngBytes], { type: 'image/png' })

  let pickerThis = null
  let pickerOptions = null
  const writtenChunks = []
  let closed = false

  await withMockBrowserEnv(
    {
      showSaveFilePicker(options) {
        pickerThis = this
        pickerOptions = options
        return Promise.resolve({
          async createWritable() {
            return {
              async write(chunk) {
                writtenChunks.push(chunk)
              },
              async close() {
                closed = true
              },
            }
          },
        })
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      const result = await savePngFile(blob, {
        filename: 'etiqueta.png',
        description: 'Imagem PNG',
      })

      assert.equal(pickerThis, globalThis.window)
      assert.deepEqual(pickerOptions, {
        suggestedName: 'etiqueta.png',
        types: [{ description: 'Imagem PNG', accept: { 'image/png': ['.png'] } }],
      })
      assert.equal(writtenChunks.length, 1)
      assert.equal(writtenChunks[0], blob)
      assert.equal(closed, true)
      assert.deepEqual(result, {
        method: 'picker',
        filename: 'etiqueta.png',
        bytes: blob.size,
      })
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('savePngFile propagates AbortError without falling back to blob download', async () => {
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        throw new DOMException('The user aborted a request.', 'AbortError')
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      await assert.rejects(
        () => savePngFile(blob, { filename: 'aborted.png', description: 'Imagem PNG' }),
        (err) => err instanceof DOMException && err.name === 'AbortError',
      )
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('savePngFile propagates non-abort picker errors without falling back to blob download', async () => {
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        throw new Error('Disk full')
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      await assert.rejects(
        () => savePngFile(blob, { filename: 'failed.png', description: 'Imagem PNG' }),
        (err) => err instanceof Error && err.message === 'Disk full',
      )
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('savePngFile falls back to blob download with 1000 ms URL revocation when picker is unavailable', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const blob = new Blob([pngBytes], { type: 'image/png' })

  await withMockBrowserEnv({}, async ({ events, createdBlobs, createdLinks, revokedUrls, scheduledTimers }) => {
    const result = await savePngFile(blob, {
      filename: 'fallback.png',
      description: 'Imagem PNG',
    })

    assert.deepEqual(result, {
      method: 'download',
      filename: 'fallback.png',
      bytes: blob.size,
    })
    assert.equal(createdBlobs.length, 1)
    assert.equal(createdBlobs[0], blob)
    assert.equal(createdLinks.length, 1)
    assert.equal(createdLinks[0].download, 'fallback.png')
    assert.equal(createdLinks[0].href, 'blob:mock-png-1')
    assert.deepEqual(events, [
      'createObjectURL:blob:mock-png-1',
      'append:fallback.png',
      'click:fallback.png',
      'remove:fallback.png',
      'setTimeout:1000',
    ])
    assert.deepEqual(revokedUrls, [])
    assert.equal(scheduledTimers.length, 1)
    assert.equal(scheduledTimers[0].delay, 1000)

    scheduledTimers[0].callback()
    assert.deepEqual(revokedUrls, ['blob:mock-png-1'])
  })
})

test('savePngFile guards undefined window and falls back to blob download', async () => {
  const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
  await withMockBrowserEnv({ hasWindow: false }, async ({ createdLinks, revokedUrls, scheduledTimers }) => {
    const result = await savePngFile(blob, {
      filename: 'no-window.png',
      description: 'Imagem PNG',
    })

    assert.equal(result.method, 'download')
    assert.equal(result.filename, 'no-window.png')
    assert.equal(result.bytes, blob.size)
    assert.equal(createdLinks.length, 1)
    assert.equal(scheduledTimers.length, 1)
    assert.equal(scheduledTimers[0].delay, 1000)
    scheduledTimers[0].callback()
    assert.deepEqual(revokedUrls, ['blob:mock-png-1'])
  })
})

test('downloadPngBlob triggers direct blob download even when showSaveFilePicker exists', async () => {
  let pickerCalled = false
  const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })

  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        pickerCalled = true
        throw new Error('Should not be called')
      },
    },
    async ({ createdLinks, revokedUrls, scheduledTimers }) => {
      const result = downloadPngBlob(blob, 'direct.png')
      assert.equal(pickerCalled, false)
      assert.deepEqual(result, { filename: 'direct.png', bytes: blob.size })
      assert.equal(createdLinks.length, 1)
      assert.equal(createdLinks[0].download, 'direct.png')
      scheduledTimers[0].callback()
      assert.deepEqual(revokedUrls, ['blob:mock-png-1'])
    },
  )
})

test('PNG export UI copy and wiring exist in pt-BR, BitmapPreview, and App', async () => {
  assert.equal(ptBR.header.exportPng, 'Exportar PNG')
  assert.ok(ptBR.header.exportPngTitle.includes('PNG'))
  assert.equal(ptBR.bitmapPreview.exportPng, 'Exportar PNG')
  assert.ok(ptBR.bitmapPreview.exportPngTitle.includes('203 DPI'))
  assert.equal(ptBR.messages.pngFileDescription, 'Imagem PNG')
  assert.ok(ptBR.messages.labelPngSaved.includes('PNG'))
  assert.ok(ptBR.messages.labelPngDownloadStarted.includes('PNG'))
  assert.ok(ptBR.messages.exportLabelPngFailed.includes('PNG'))

  const bitmapPreviewSrc = await readFile(
    new URL('../src/components/designer/BitmapPreview.tsx', import.meta.url),
    'utf8',
  )
  assert.match(bitmapPreviewSrc, /onExportPng\?:/)
  assert.match(bitmapPreviewSrc, /disabled=\{!printBitmap\}/)
  assert.match(bitmapPreviewSrc, /disabled=\{!canExportPng\}/)
  assert.equal(
    (bitmapPreviewSrc.match(/ptBR\.bitmapPreview\.exportPng\b/g) ?? []).length,
    2,
    'BitmapPreview should render Exportar PNG in both the panel and ZoomDialog',
  )

  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.match(appSrc, /const handleExportLabelPng = useCallback\(/)
  assert.match(appSrc, /id:\s*'export-png'/)
  assert.match(appSrc, /onExportPng=\{handleExportLabelPng\}/)
  const saveFileIdx = appSrc.indexOf("id: 'save-file'")
  const exportPngIdx = appSrc.indexOf("id: 'export-png'")
  assert.ok(
    saveFileIdx > 0 && exportPngIdx > saveFileIdx,
    'export-png menu item should appear below save-file in HeaderOverflowMenu',
  )
})
