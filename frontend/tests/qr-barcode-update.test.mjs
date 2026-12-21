import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import {
  applyDynamicImageSwap,
  cloneNodesForHistory,
  createAsyncSrcHistoryTracker,
  createNodeRegenerationController,
  getCodeNodeRegenerationSpec,
} from '../src/lib/editor-render-lifecycle.ts'
import {
  BARCODE_FORMATS,
  applyVariables,
  clampBarcodeFontSize,
  generateBarcodeDataURLAsync,
  generateQRDataURL,
  hasTemplatePlaceholder,
  normalizeBarcodeFormat,
  validateBarcodeContent,
} from '../src/lib/canvas-utils.ts'
import { canPrintBatchReview, prepareBatchRows } from '../src/lib/batch-render.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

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

test('strict barcode print render rejects variable-substituted invalid barcodes, unchanged static invalid barcodes, and unresolved placeholders', async () => {
  const prevDocument = globalThis.document
  const prevXMLSerializer = globalThis.XMLSerializer
  const mockDom = createMockSvgDom()
  globalThis.document = mockDom.document
  globalThis.XMLSerializer = mockDom.XMLSerializer

  async function renderBarcodeNodeForPrint(node, vars, strictBarcodes = true) {
    const resolved = applyVariables(node.content ?? '', vars)
    if (strictBarcodes) {
      if (hasTemplatePlaceholder(resolved)) {
        throw new Error(`Código de barras contém variável não preenchida: ${resolved}`)
      }
      const validation = validateBarcodeContent(resolved, normalizeBarcodeFormat(node.format))
      if (!validation.valid) {
        throw new Error(validation.message)
      }
    }
    if (resolved === (node.content ?? '')) {
      return { swapped: false, resolved }
    }
    let appliedImage = null
    await applyDynamicImageSwap({
      loadDataUrl: () =>
        generateBarcodeDataURLAsync(resolved, node.width, node.height, {
          format: normalizeBarcodeFormat(node.format),
          displayValue: node.displayValue ?? false,
          fontSize: clampBarcodeFontSize(node.fontSize),
        }),
      loadImage: async (dataUrl) => ({ dataUrl }),
      applyImage: (img) => {
        appliedImage = img
      },
      isMounted: () => true,
      onError: () => {},
      fallbackErrorMessage: 'Não foi possível atualizar o código de barras para a prévia.',
      throwOnError: strictBarcodes,
    })
    return { swapped: appliedImage !== null, resolved, appliedImage }
  }

  try {
    // 1. Variable-substituted invalid barcode (EAN13) must reject
    await assert.rejects(
      renderBarcodeNodeForPrint(
        { id: 'bc-var', type: 'barcode', content: '{{ean}}', format: 'EAN13', width: 120, height: 40 },
        { ean: 'NOT-AN-EAN' },
        true
      ),
      /EAN13/
    )

    // 2. Variable-substituted empty barcode must reject
    await assert.rejects(
      renderBarcodeNodeForPrint(
        { id: 'bc-empty', type: 'barcode', content: '{{sku}}', format: 'CODE128', width: 120, height: 40 },
        { sku: '' },
        true
      ),
      /Informe um conteúdo para o código de barras/
    )

    // 3. Unchanged static invalid barcode (resolved === n.content) must still reject in strict mode
    await assert.rejects(
      renderBarcodeNodeForPrint(
        { id: 'bc-static-invalid', type: 'barcode', content: 'INVALID-EAN', format: 'EAN13', width: 120, height: 40 },
        {},
        true
      ),
      /EAN13/
    )

    // 4. Unresolved {{...}} placeholder must reject even on permissive CODE128 format
    await assert.rejects(
      renderBarcodeNodeForPrint(
        { id: 'bc-placeholder', type: 'barcode', content: '{{sku}}', format: 'CODE128', width: 120, height: 40 },
        {},
        true
      ),
      /variável não preenchida.*\{\{sku\}\}/
    )

    // 5. Valid unchanged static barcode succeeds without unnecessary regeneration
    const validStatic = await renderBarcodeNodeForPrint(
      { id: 'bc-valid-static', type: 'barcode', content: '123456789012', format: 'EAN13', width: 120, height: 40 },
      {},
      true
    )
    assert.equal(validStatic.swapped, false)

    // 6. Valid variable-substituted barcode swaps cleanly
    const validSubstituted = await renderBarcodeNodeForPrint(
      { id: 'bc-valid-var', type: 'barcode', content: '{{ean}}', format: 'EAN13', width: 120, height: 40 },
      { ean: '123456789012' },
      true
    )
    assert.equal(validSubstituted.swapped, true)
    assert.ok(validSubstituted.appliedImage.dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'))

    // 7. Non-strict mode (live editor preview) does not throw on invalid or unresolved barcodes
    const livePreviewUnresolved = await renderBarcodeNodeForPrint(
      { id: 'bc-live-placeholder', type: 'barcode', content: '{{sku}}', format: 'CODE128', width: 120, height: 40 },
      {},
      false
    )
    assert.equal(livePreviewUnresolved.swapped, false)
  } finally {
    globalThis.document = prevDocument
    globalThis.XMLSerializer = prevXMLSerializer
  }
})

test('LabelCanvas wires strict barcode validation in renderStageWithVariables and disables it only for live renderBitmap', async () => {
  const source = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  // renderStageWithVariables defaults strictBarcodes to true
  assert.match(source, /const strictBarcodes = options\?\.strictBarcodes \?\? true/)

  // Barcode placeholder + content validation runs before `if (resolved === (n.content ?? '')) return`
  const validationIndex = source.indexOf('if (n.type === \'barcode\' && strictBarcodes)')
  const earlyReturnIndex = source.indexOf('if (resolved === (n.content ?? \'\')) return')
  assert.ok(validationIndex > 0, 'Expected strict barcode validation block in LabelCanvas.tsx')
  assert.ok(earlyReturnIndex > validationIndex, 'Strict barcode validation must run before unchanged-content early return')
  assert.match(
    source.slice(validationIndex, earlyReturnIndex),
    /hasTemplatePlaceholder\(resolved\)[\s\S]*validateBarcodeContent\(resolved,\s*normalizeBarcodeFormat\(n\.format\)\)/
  )

  // Passes throwOnError for barcode nodes only and settles all swaps with Promise.allSettled before rethrowing
  assert.match(source, /throwOnError:\s*n\.type === 'barcode' && strictBarcodes/)
  assert.match(source, /const swapResults = await Promise\.allSettled\(\[\.\.\.qrBarcodeSwaps,\s*\.\.\.preparedImageSwaps\]\)/)
  assert.match(source, /if \(firstRejection\) \{\s*throw firstRejection\.reason/)

  // Live preview renderBitmap opts out of strictBarcodes; print renderBitmapForVariables keeps default strict mode
  assert.match(source, /renderStageWithVariables\(vars,\s*\{\s*strictBarcodes:\s*false\s*\}\)/)
  assert.match(source, /renderStageWithVariables\(requestedVars\)/)
})

test('PrintDialog gates single-mode canPrint on !previewError and includes failing row index in batchError', async () => {
  const source = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8'
  )

  // Single-mode canPrint must explicitly guard on !previewError in addition to reviewBitmap !== null
  const canPrintMatch = source.match(/const canPrint =[\s\S]*?\n\s*:[^\n]+/)
  assert.ok(canPrintMatch, 'Expected canPrint declaration in PrintDialog.tsx')
  assert.match(canPrintMatch[0], /reviewBitmap !== null/)
  assert.match(canPrintMatch[0], /!previewError/)

  // Batch onError uses formatBatchRowError to include the 1-based failing row number
  assert.match(source, /export function formatBatchRowError\(error: unknown, rowIndex: number\): string/)
  assert.match(source, /setBatchError\(formatBatchRowError\(error, index\)\)/)

  // Execute the actual formatBatchRowError implementation from PrintDialog.tsx
  const fnStart = source.indexOf('export function formatBatchRowError(')
  const fnEnd = source.indexOf('function ExpandedBitmapDialog(', fnStart)
  assert.ok(fnStart > 0 && fnEnd > fnStart, 'Expected formatBatchRowError definition in PrintDialog.tsx')
  const fnSource = source.slice(fnStart, fnEnd).replace('export function ', 'function ')
  const compiled = transpileModule(
    `export function loadHelper(ptBR: any, formatUiError: any) {\n${fnSource}\nreturn formatBatchRowError\n}`,
    {
      compilerOptions: {
        module: ModuleKind.ES2022,
        target: ScriptTarget.ES2022,
      },
    }
  ).outputText
  const { loadHelper } = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
  )
  const formatBatchRowError = loadHelper(ptBR, (err, fallback) => {
    const msg = err instanceof Error ? err.message.trim() : typeof err === 'string' ? err.trim() : ''
    return msg || fallback
  })

  // Simulate prepareBatchRows with an invalid barcode on row 2 (index 1)

  let batchError = null
  const rendered = new Map()
  const rows = [{ ean: '123456789012' }, { ean: 'INVALID' }, { ean: '987654321098' }]
  await prepareBatchRows({
    indices: [0, 1, 2],
    getRowVars: (index) => rows[index],
    renderRow: async (vars) => {
      const validation = validateBarcodeContent(vars.ean, 'EAN13')
      if (!validation.valid) {
        throw new Error(validation.message)
      }
      return { bitmap: new Uint8Array([0, 255]), w: 2, h: 1 }
    },
    concurrency: 1,
    isCancelled: () => false,
    onRowRendered: (index, entry) => rendered.set(index, entry),
    onError: (error, index) => {
      batchError = formatBatchRowError(error, index)
    },
  })

  assert.equal(rendered.size, 1)
  assert.equal(batchError, 'Linha 2: Conteúdo inválido para o formato EAN13.')
  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: false,
      batchPreparing: false,
      batchError,
      printing: false,
    }),
    false
  )
  // Fallback when error has no message still identifies the failing row
  assert.equal(formatBatchRowError(new Error(''), 2), 'Não foi possível renderizar a linha 3.')
})
