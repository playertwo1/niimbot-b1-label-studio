import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { bitmapToPngBase64 } from '../src/lib/bitmap-utils.ts'
import { DEFAULT_PRINT_HISTORY_LIMIT } from '../src/lib/db.ts'

test('bitmapToPngBase64 encodes via async canvas.toBlob when available and falls back to toDataURL', async () => {
  const originalDocument = globalThis.document
  const originalFileReader = globalThis.FileReader
  const originalImageData = globalThis.ImageData
  try {
    globalThis.ImageData = class MockImageData {
      constructor(data, width, height) {
        this.data = data
        this.width = width
        this.height = height
      }
    }
    let toBlobCalls = 0
    let toDataUrlCalls = 0
    const fakeCtx = {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    }

    globalThis.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
        toBlob: (cb) => {
          toBlobCalls += 1
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }))
        },
        toDataURL: () => {
          toDataUrlCalls += 1
          return 'data:image/png;base64,FALLBACK'
        },
      }),
    }

    globalThis.FileReader = class MockFileReader {
      readAsDataURL() {
        this.result = 'data:image/png;base64,iVBORw=='
        this.onload?.()
      }
    }

    const encoded = await bitmapToPngBase64(new Uint8Array([0, 255, 0, 255]), 2, 2)
    assert.equal(encoded, 'iVBORw==')
    assert.equal(toBlobCalls, 1)
    assert.equal(toDataUrlCalls, 0)

    // Fallback path when toBlob returns null
    globalThis.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
        toBlob: (cb) => {
          toBlobCalls += 1
          cb(null)
        },
        toDataURL: () => {
          toDataUrlCalls += 1
          return 'data:image/png;base64,FALLBACK'
        },
      }),
    }

    const fallbackEncoded = await bitmapToPngBase64(new Uint8Array([0, 255, 0, 255]), 2, 2)
    assert.equal(fallbackEncoded, 'FALLBACK')
    assert.equal(toDataUrlCalls, 1)
  } finally {
    globalThis.document = originalDocument
    globalThis.FileReader = originalFileReader
    globalThis.ImageData = originalImageData
  }
})

test('db.savePrintJobs writes all entries in one transaction and trims once, and App.handleBatchPrint defers history writes to finally', async () => {
  const dbSrc = await readFile(new URL('../src/lib/db.ts', import.meta.url), 'utf8')
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.equal(DEFAULT_PRINT_HISTORY_LIMIT, 200)
  assert.match(dbSrc, /async function savePrintJobs\([\s\S]*?records:[\s\S]*?maxRecords: number = DEFAULT_PRINT_HISTORY_LIMIT/)
  assert.match(dbSrc, /const transaction = db\.transaction\('print_history', 'readwrite'\)/)
  assert.match(dbSrc, /trimPrintHistoryStore\(store, maxRecords\)/)

  const batchPrintMatch = appSrc.match(/const handleBatchPrint = useCallback\([\s\S]*?\n  \}, \[/)
  assert.ok(batchPrintMatch, 'expected handleBatchPrint in App.tsx')
  const batchPrint = batchPrintMatch[0]

  // Must not encode PNGs or write to IndexedDB inside the per-row dispatch callback
  const dispatchSection = batchPrint.slice(
    batchPrint.indexOf('await dispatchReviewedBatch('),
    batchPrint.indexOf('} finally {'),
  )
  assert.doesNotMatch(dispatchSection, /bitmapToPngBase64\(/)
  assert.doesNotMatch(dispatchSection, /db\.savePrintJob\(/)
  assert.match(dispatchSection, /pendingHistoryEntries\.push\(/)

  // Must persist newest DEFAULT_PRINT_HISTORY_LIMIT entries in finally via db.savePrintJobs
  const finallySection = batchPrint.slice(batchPrint.indexOf('} finally {'))
  assert.match(finallySection, /pendingHistoryEntries\.slice\(-DEFAULT_PRINT_HISTORY_LIMIT\)/)
  assert.match(finallySection, /bitmapToPngBase64\(/)
  assert.match(finallySection, /db\.savePrintJobs\(/)
})
