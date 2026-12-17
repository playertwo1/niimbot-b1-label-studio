import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cloneNodesForHistory,
  createAsyncSrcHistoryTracker,
  createNodeRegenerationController,
  getCodeNodeRegenerationSpec,
} from '../src/lib/editor-render-lifecycle.ts'
import { generateQRDataURL } from '../src/lib/canvas-utils.ts'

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
