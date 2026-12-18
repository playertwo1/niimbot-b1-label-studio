import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cloneNodesForHistory,
  createAsyncSrcHistoryTracker,
  createNodeRegenerationController,
  getCodeNodeRegenerationSpec,
} from '../src/lib/editor-render-lifecycle.ts'
import {
  BARCODE_FORMATS,
  clampBarcodeFontSize,
  generateBarcodeDataURLAsync,
  generateQRDataURL,
  normalizeBarcodeFormat,
  validateBarcodeContent,
} from '../src/lib/canvas-utils.ts'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('createNodeRegenerationController discards stale out-of-order resolutions while isolating sibling nodes', async () => {
  const controller = createNodeRegenerationController({ debounceMs: 0 })
  const qrFirst = createDeferred()
  const qrSecond = createDeferred()
  const barcodeFirst = createDeferred()

  const applied = []

  controller.schedule(
    'qr-1',
    () => qrFirst.promise,
    (src) => applied.push({ id: 'qr-1', src })
  )
  controller.schedule(
    'qr-1',
    () => qrSecond.promise,
    (src) => applied.push({ id: 'qr-1', src })
  )
  controller.schedule(
    'bc-1',
    () => barcodeFirst.promise,
    (src) => applied.push({ id: 'bc-1', src })
  )

  // Newer QR resolves first
  qrSecond.resolve('data:image/png;base64,qr-v2')
  await Promise.resolve()
  await Promise.resolve()

  // Older QR resolves late and MUST be discarded
  qrFirst.resolve('data:image/png;base64,qr-v1-stale')
  await Promise.resolve()
  await Promise.resolve()

  // Independent barcode node resolves normally
  barcodeFirst.resolve('data:image/svg+xml,bc-v1')
  await Promise.resolve()
  await Promise.resolve()

  assert.deepEqual(applied, [
    { id: 'qr-1', src: 'data:image/png;base64,qr-v2' },
    { id: 'bc-1', src: 'data:image/svg+xml,bc-v1' },
  ])

  controller.dispose()
})

test('createNodeRegenerationController debounces rapid keystroke bursts into one generation with latest content', async () => {
  const controller = createNodeRegenerationController({ debounceMs: 25 })
  const calls = []
  const applied = []

  for (const text of ['h', 'he', 'hel', 'hell', 'hello']) {
    controller.schedule(
      'qr-1',
      async () => {
        calls.push(text)
        return `data:image/png;base64,${text}`
      },
      (src) => applied.push(src)
    )
  }

  assert.equal(controller.getPendingCount(), 1)
  assert.equal(calls.length, 0)

  await new Promise((r) => setTimeout(r, 50))

  assert.deepEqual(calls, ['hello'])
  assert.deepEqual(applied, ['data:image/png;base64,hello'])
  assert.equal(controller.getPendingCount(), 0)

  controller.dispose()
})

test('getCodeNodeRegenerationSpec merges combined size patches and skips unchanged PropertiesPanel patches', () => {
  const qrNode = {
    id: 'qr-1',
    type: 'qr',
    x: 10,
    y: 10,
    width: 80,
    height: 80,
    rotation: 0,
    content: 'https://example.com',
    errorCorrectionLevel: 'M',
    src: 'data:image/png;base64,old-qr',
  }

  // PropertiesPanel sends width, height, content, errorCorrectionLevel on position/rotation edits
  const positionOnlyPatch = {
    x: 42,
    y: 18,
    rotation: 90,
    width: 80,
    height: 80,
    content: 'https://example.com',
    errorCorrectionLevel: 'M',
  }
  assert.equal(getCodeNodeRegenerationSpec(qrNode, positionOnlyPatch), null)

  // QrWizard.onApply sends content + new width + new height in one combined patch
  const wizardSpec = getCodeNodeRegenerationSpec(qrNode, {
    content: 'WIFI:T:WPA;S:Lab;P:secret;;',
    width: 140,
    height: 140,
  })
  assert.deepEqual(wizardSpec, {
    type: 'qr',
    content: 'WIFI:T:WPA;S:Lab;P:secret;;',
    width: 140,
    height: 140,
    errorCorrectionLevel: 'M',
  })

  // Changing only errorCorrectionLevel triggers regeneration with current dimensions
  const eclSpec = getCodeNodeRegenerationSpec(qrNode, { errorCorrectionLevel: 'H' })
  assert.deepEqual(eclSpec, {
    type: 'qr',
    content: 'https://example.com',
    width: 80,
    height: 80,
    errorCorrectionLevel: 'H',
  })

  // Barcode node: unchanged fields skip regeneration; size or content changes regenerate with fresh dimensions
  const barcodeNode = {
    id: 'bc-1',
    type: 'barcode',
    x: 5,
    y: 5,
    width: 120,
    height: 40,
    rotation: 0,
    content: 'ABC-123',
    src: 'data:image/svg+xml,old-bc',
  }
  assert.equal(
    getCodeNodeRegenerationSpec(barcodeNode, {
      x: 20,
      width: 120,
      height: 40,
      content: 'ABC-123',
    }),
    null
  )
  assert.deepEqual(
    getCodeNodeRegenerationSpec(barcodeNode, {
      content: 'XYZ-999',
      width: 180,
      height: 60,
    }),
    {
      type: 'barcode',
      content: 'XYZ-999',
      width: 180,
      height: 60,
    }
  )

  // Non-code nodes never regenerate
  assert.equal(
    getCodeNodeRegenerationSpec({ id: 'txt-1', type: 'text' }, { content: 'abc', width: 200 }),
    null
  )
})

test('createNodeRegenerationController catches empty QR and invalid CODE128 errors while preserving prior src', async () => {
  const caughtErrors = []
  let unhandledRejection = null
  const onUnhandled = (reason) => {
    unhandledRejection = reason
  }
  process.on('unhandledRejection', onUnhandled)

  try {
    const controller = createNodeRegenerationController({
      debounceMs: 0,
      onError: (nodeId, error) => caughtErrors.push({ nodeId, message: error instanceof Error ? error.message : String(error) }),
    })

    let qrSrc = 'data:image/png;base64,prior-valid-qr'
    let barcodeSrc = 'data:image/svg+xml,prior-valid-barcode'

    // Empty QR content rejects in generateQRDataURL
    controller.schedule(
      'qr-1',
      () => generateQRDataURL('', 80, 'M'),
      (src) => {
        qrSrc = src
      }
    )

    // Empty or non-CODE128 barcode input throws inside JsBarcode
    controller.schedule(
      'bc-1',
      async () => {
        throw new Error('"🚀" is not a valid input for CODE128')
      },
      (src) => {
        barcodeSrc = src
      }
    )

    await new Promise((r) => setTimeout(r, 20))

    assert.equal(unhandledRejection, null, 'errors must be caught and never become unhandled rejections')
    assert.equal(qrSrc, 'data:image/png;base64,prior-valid-qr')
    assert.equal(barcodeSrc, 'data:image/svg+xml,prior-valid-barcode')
    assert.equal(caughtErrors.length, 2)
    assert.deepEqual(
      caughtErrors.map((e) => e.nodeId).sort(),
      ['bc-1', 'qr-1']
    )

    // Subsequent valid edit still succeeds after error
    controller.schedule(
      'bc-1',
      async () => 'data:image/svg+xml,recovered-barcode',
      (src) => {
        barcodeSrc = src
      }
    )
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(barcodeSrc, 'data:image/svg+xml,recovered-barcode')

    controller.dispose()
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('createNodeRegenerationController cancels pending timers and ignores late completions on delete, prune, and unmount', async () => {
  const controller = createNodeRegenerationController({ debounceMs: 25 })
  const applied = []
  let executed = 0

  // Pending timer cancelled before debounce fires (delete)
  controller.schedule(
    'qr-deleted',
    async () => {
      executed += 1
      return 'should-not-run'
    },
    (src) => applied.push(src)
  )
  controller.cancel('qr-deleted')
  assert.equal(controller.getPendingCount(), 0)

  // In-flight promise invalidated by prune
  const immediateController = createNodeRegenerationController({ debounceMs: 0 })
  const inFlight = createDeferred()
  immediateController.schedule(
    'qr-pruned',
    () => inFlight.promise,
    (src) => applied.push(src)
  )
  immediateController.prune(['other-node'])
  inFlight.resolve('late-after-prune')

  // In-flight promise invalidated by unmount (dispose)
  const unmountDeferred = createDeferred()
  immediateController.schedule(
    'qr-unmount',
    () => unmountDeferred.promise,
    (src) => applied.push(src)
  )
  immediateController.dispose()
  unmountDeferred.resolve('late-after-unmount')

  await new Promise((r) => setTimeout(r, 45))

  assert.equal(executed, 0)
  assert.deepEqual(applied, [])

  // Remounting re-enables scheduling (React StrictMode compatibility)
  immediateController.mount()
  immediateController.schedule(
    'qr-remount',
    async () => 'after-remount',
    (src) => applied.push(src)
  )
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(applied, ['after-remount'])

  controller.dispose()
  immediateController.dispose()
})

test('createAsyncSrcHistoryTracker skips history for async-only updates, refreshes active snapshot, and preserves batched user edits', () => {
  const initialNodes = [
    { id: 'qr-1', type: 'qr', x: 10, y: 10, width: 80, height: 80, content: 'v1', src: 'src-v1' },
    { id: 'bc-1', type: 'barcode', x: 10, y: 100, width: 120, height: 40, content: 'b1', src: 'bc-v1' },
    { id: 'txt-1', type: 'text', x: 10, y: 160, width: 100, text: 'hello' },
  ]

  const history = [cloneNodesForHistory(initialNodes)]
  let historyIndex = 0
  let nodes = initialNodes
  const tracker = createAsyncSrcHistoryTracker(initialNodes)

  const commit = (nextNodes) => {
    nodes = nextNodes
    if (tracker.consumeHistorySkip(nodes)) {
      history[historyIndex] = tracker.syncActiveHistorySnapshot(history[historyIndex], nodes)
      return false
    }
    history.splice(historyIndex + 1)
    history.push(cloneNodesForHistory(nodes))
    historyIndex = history.length - 1
    return true
  }

  // 1. User edits QR content -> pushes history entry
  const afterContentEdit = nodes.map((n) => (n.id === 'qr-1' ? { ...n, content: 'v2' } : n))
  assert.equal(commit(afterContentEdit), true)
  assert.equal(history.length, 2)
  assert.equal(history[1][0].content, 'v2')
  assert.equal(history[1][0].src, 'src-v1')

  // 2. Async src arrives alone -> skips pushing history, updates active snapshot src
  const afterAsyncSrc = tracker.applyAsyncSrc(nodes, 'qr-1', 'src-v2')
  assert.equal(commit(afterAsyncSrc), false)
  assert.equal(history.length, 2, 'async-only src update must not push a duplicate history entry')
  assert.equal(history[1][0].src, 'src-v2', 'active history snapshot must be updated with fresh src')

  // 3. Two async src updates batched together (with StrictMode double-invocation) -> still skips history
  tracker.applyAsyncSrc(nodes, 'qr-1', 'src-v3') // simulated StrictMode 1st pass (discarded)
  const batchAsync1 = tracker.applyAsyncSrc(nodes, 'qr-1', 'src-v3') // 2nd pass
  tracker.applyAsyncSrc(batchAsync1, 'bc-1', 'bc-v2') // simulated StrictMode 1st pass (discarded)
  const batchAsync2 = tracker.applyAsyncSrc(batchAsync1, 'bc-1', 'bc-v2') // 2nd pass
  assert.equal(commit(batchAsync2), false)
  assert.equal(history.length, 2)
  assert.equal(history[1][0].src, 'src-v3')
  assert.equal(history[1][1].src, 'bc-v2')

  // 4. User edit FIRST, then async src update batched in the SAME render -> user edit MUST be recorded
  const batchedUserFirst = nodes.map((n) => (n.id === 'txt-1' ? { ...n, text: 'updated' } : n))
  const batchedThenAsync = tracker.applyAsyncSrc(batchedUserFirst, 'qr-1', 'src-v4')
  assert.equal(commit(batchedThenAsync), true, 'batched user edit before async src must push history')
  assert.equal(history.length, 3)
  assert.equal(history[2][2].text, 'updated')
  assert.equal(history[2][0].src, 'src-v4')

  // 5. Async src update FIRST, then user edit batched in the SAME render -> user edit MUST be recorded
  const batchedAsyncFirst = tracker.applyAsyncSrc(nodes, 'qr-1', 'src-v5')
  const batchedThenUser = batchedAsyncFirst.map((n) => (n.id === 'txt-1' ? { ...n, text: 'again' } : n))
  assert.equal(commit(batchedThenUser), true, 'batched user edit after async src must push history')
  assert.equal(history.length, 4)
  assert.equal(history[3][2].text, 'again')
  assert.equal(history[3][0].src, 'src-v5')
})

function createMockSvgDom() {
  class MockElement {
    constructor(tagName) {
      this.tagName = tagName
      this.nodeName = tagName
      this.attributes = new Map()
      this.children = []
      this.style = {}
      this.textContent = ''
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value))
    }
    setAttributeNS(_ns, name, value) {
      this.attributes.set(name, String(value))
    }
    hasAttribute(name) {
      return this.attributes.has(name)
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null
    }
    appendChild(child) {
      this.children.push(child)
      return child
    }
    removeChild(child) {
      const idx = this.children.indexOf(child)
      if (idx !== -1) this.children.splice(idx, 1)
      return child
    }
    get firstChild() {
      return this.children[0] ?? null
    }
    toSvgString() {
      const attrs = Array.from(this.attributes.entries())
        .map(([k, v]) => ` ${k}="${v}"`)
        .join('')
      const inner =
        this.children.map((c) => (typeof c === 'string' ? c : c.toSvgString())).join('') +
        (this.textContent || '')
      return `<${this.tagName}${attrs}>${inner}</${this.tagName}>`
    }
  }

  return {
    document: {
      createElementNS(_ns, tagName) {
        return new MockElement(tagName)
      },
      createElement(tagName) {
        if (tagName === 'canvas') {
          return {
            getContext() {
              return {
                font: '',
                measureText(text) {
                  return { width: String(text).length * 8 }
                },
              }
            },
          }
        }
        return new MockElement(tagName)
      },
      createTextNode(text) {
        return String(text)
      },
    },
    XMLSerializer: class {
      serializeToString(node) {
        return node.toSvgString()
      }
    },
  }
}

test('getCodeNodeRegenerationSpec regenerates barcode on format, displayValue, and fontSize edits while skipping unchanged defaults', () => {
  const legacyBarcode = {
    id: 'bc-legacy',
    type: 'barcode',
    x: 10,
    y: 10,
    width: 120,
    height: 40,
    rotation: 0,
    content: '123456789012',
    src: 'data:image/svg+xml,old',
  }

  // Legacy node receiving position patch with default values must NOT regenerate
  assert.equal(
    getCodeNodeRegenerationSpec(legacyBarcode, {
      x: 25,
      width: 120,
      height: 40,
      content: '123456789012',
      format: 'CODE128',
      displayValue: false,
      fontSize: 12,
    }),
    null
  )

  // Format change triggers regeneration
  assert.deepEqual(getCodeNodeRegenerationSpec(legacyBarcode, { format: 'EAN13' }), {
    type: 'barcode',
    content: '123456789012',
    width: 120,
    height: 40,
    format: 'EAN13',
  })

  // displayValue change triggers regeneration
  assert.deepEqual(getCodeNodeRegenerationSpec(legacyBarcode, { displayValue: true }), {
    type: 'barcode',
    content: '123456789012',
    width: 120,
    height: 40,
    displayValue: true,
  })

  // fontSize change triggers regeneration
  assert.deepEqual(getCodeNodeRegenerationSpec(legacyBarcode, { fontSize: 18 }), {
    type: 'barcode',
    content: '123456789012',
    width: 120,
    height: 40,
    fontSize: 18,
  })
})

test('validateBarcodeContent validates formats, rejects invalid inputs, and handles template placeholders', () => {
  assert.ok(BARCODE_FORMATS.length >= 20, 'should expose standard JsBarcode formats')
  assert.equal(normalizeBarcodeFormat('EAN13'), 'EAN13')
  assert.equal(normalizeBarcodeFormat('UNKNOWN_FMT'), 'CODE128')
  assert.equal(clampBarcodeFontSize(undefined), 12)
  assert.equal(clampBarcodeFontSize(4), 8)
  assert.equal(clampBarcodeFontSize(64), 32)
  assert.equal(clampBarcodeFontSize(16), 16)

  assert.equal(validateBarcodeContent('ABC-123', 'CODE128').valid, true)
  assert.equal(validateBarcodeContent('123456789012', 'EAN13').valid, true)
  assert.equal(validateBarcodeContent('123456789012', 'UPC').valid, true)
  assert.equal(validateBarcodeContent('ABC123', 'CODE39').valid, true)
  assert.equal(validateBarcodeContent('A1234B', 'codabar').valid, true)

  const invalidEan = validateBarcodeContent('NOT-DIGITS', 'EAN13')
  assert.equal(invalidEan.valid, false)
  assert.equal(invalidEan.reason, 'invalid')

  const emptyResult = validateBarcodeContent('', 'CODE128')
  assert.equal(emptyResult.valid, false)
  assert.equal(emptyResult.reason, 'empty')

  // Template placeholders are allowed during editing when allowPlaceholders is true
  assert.equal(
    validateBarcodeContent('{{barcode}}', 'EAN13', { allowPlaceholders: true }).valid,
    true
  )
  // Unresolved placeholders fail strict validation during preview/generation
  assert.equal(validateBarcodeContent('{{barcode}}', 'EAN13').valid, false)
})

test('generateBarcodeDataURLAsync applies defaults and custom options and preserves prior src on invalid format input', async () => {
  const prevDocument = globalThis.document
  const prevXMLSerializer = globalThis.XMLSerializer
  const mockDom = createMockSvgDom()
  globalThis.document = mockDom.document
  globalThis.XMLSerializer = mockDom.XMLSerializer

  try {
    // Defaults: CODE128, displayValue: false (no <text> caption)
    const defaultUrl = await generateBarcodeDataURLAsync('ABC-123', 120, 40)
    assert.ok(defaultUrl.startsWith('data:image/svg+xml;charset=utf-8,'))
    const defaultSvg = decodeURIComponent(defaultUrl.replace('data:image/svg+xml;charset=utf-8,', ''))
    assert.ok(defaultSvg.includes('shape-rendering="crispEdges"'))
    assert.equal(defaultSvg.includes('<text'), false, 'caption should be hidden by default')

    // Custom options: EAN13, displayValue: true, fontSize: 16
    const customUrl = await generateBarcodeDataURLAsync('123456789012', 120, 40, {
      format: 'EAN13',
      displayValue: true,
      fontSize: 16,
    })
    const customSvg = decodeURIComponent(customUrl.replace('data:image/svg+xml;charset=utf-8,', ''))
    assert.ok(customSvg.includes('<text'), 'caption should be rendered when displayValue is true')
    assert.ok(customSvg.includes('font-size="16"'), 'caption should apply custom fontSize')

    // Font size clamping above max (32)
    const clampedUrl = await generateBarcodeDataURLAsync('ABC-123', 120, 40, {
      format: 'CODE128',
      displayValue: true,
      fontSize: 99,
    })
    const clampedSvg = decodeURIComponent(clampedUrl.replace('data:image/svg+xml;charset=utf-8,', ''))
    assert.ok(clampedSvg.includes('font-size="32"'), 'fontSize should clamp to 32')

    // Invalid input for EAN13 rejects and preserves prior src via regeneration controller
    let currentSrc = customUrl
    const errors = []
    const controller = createNodeRegenerationController({
      debounceMs: 0,
      onError: (nodeId, err) => errors.push({ nodeId, message: err instanceof Error ? err.message : String(err) }),
    })

    controller.schedule(
      'bc-1',
      () => generateBarcodeDataURLAsync('INVALID-EAN', 120, 40, { format: 'EAN13', displayValue: true, fontSize: 14 }),
      (src) => {
        currentSrc = src
      }
    )

    await new Promise((r) => setTimeout(r, 20))
    assert.equal(currentSrc, customUrl, 'prior valid SVG src must be preserved on invalid input')
    assert.equal(errors.length, 1)
    assert.equal(errors[0].nodeId, 'bc-1')
    assert.ok(errors[0].message.includes('EAN13'))
    controller.dispose()
  } finally {
    globalThis.document = prevDocument
    globalThis.XMLSerializer = prevXMLSerializer
  }
})
