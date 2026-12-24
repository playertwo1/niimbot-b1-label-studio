import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  applyDynamicImageSwap,
  cloneNodesForHistory,
  createCanvasRenderController,
  createHtmlRenderController,
  createNodeRefRegistry,
  loadImageElement,
} from '../src/lib/editor-render-lifecycle.ts'
import { getCanvasDims, getProfileById } from '../src/types/label.ts'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('loadImageElement settles with rejection when img.onerror fires', async () => {
  await assert.rejects(
    loadImageElement(
      'data:image/png;base64,broken',
      () => {
        const fakeImg = {
          onload: null,
          onerror: null,
          _src: '',
          set src(value) {
            this._src = value
            queueMicrotask(() => this.onerror?.())
          },
          get src() {
            return this._src
          },
        }
        return fakeImg
      },
      'Falha ao carregar QR'
    ),
    /Falha ao carregar QR/
  )
})

test('failed QR/barcode image swap reports error, keeps previous image, and does not deadlock sibling swaps or finally cleanup', async () => {
  const originalQrImg = { tag: 'original-qr' }
  const originalBarcodeImg = { tag: 'original-barcode' }
  const nextBarcodeImg = { tag: 'next-barcode' }

  const qrKonvaNode = { image: originalQrImg }
  const barcodeKonvaNode = { image: originalBarcodeImg }
  const imgRestores = []
  const errors = []
  let layersRestored = false
  let rendering = true

  const swaps = [
    applyDynamicImageSwap({
      loadDataUrl: async () => 'data:image/png;base64,corrupt-qr',
      loadImage: (dataUrl) =>
        loadImageElement(
          dataUrl,
          () => ({
            onload: null,
            onerror: null,
            set src(_) {
              queueMicrotask(() => this.onerror?.())
            },
            get src() {
              return ''
            },
          }),
          'Não foi possível atualizar o QR code para a prévia.'
        ),
      applyImage: (img) => {
        imgRestores.push({ node: qrKonvaNode, original: qrKonvaNode.image })
        qrKonvaNode.image = img
      },
      isMounted: () => true,
      onError: (msg) => errors.push(msg),
      fallbackErrorMessage: 'Não foi possível atualizar o QR code para a prévia.',
    }),
    applyDynamicImageSwap({
      loadDataUrl: async () => 'data:image/png;base64,valid-barcode',
      loadImage: (dataUrl) =>
        loadImageElement(
          dataUrl,
          () => ({
            onload: null,
            onerror: null,
            tag: nextBarcodeImg.tag,
            set src(_) {
              queueMicrotask(() => this.onload?.())
            },
            get src() {
              return ''
            },
          }),
          'Não foi possível atualizar o código de barras para a prévia.'
        ),
      applyImage: (img) => {
        imgRestores.push({ node: barcodeKonvaNode, original: barcodeKonvaNode.image })
        barcodeKonvaNode.image = img
      },
      isMounted: () => true,
      onError: (msg) => errors.push(msg),
      fallbackErrorMessage: 'Não foi possível atualizar o código de barras para a prévia.',
    }),
  ]

  try {
    const results = await Promise.all(swaps)
    assert.deepEqual(results, [false, true])
    assert.equal(qrKonvaNode.image, originalQrImg, 'failed QR node keeps previous valid image')
    assert.equal(barcodeKonvaNode.image.tag, nextBarcodeImg.tag, 'sibling barcode swap succeeds')
  } finally {
    imgRestores.forEach(({ node, original }) => {
      node.image = original
    })
    layersRestored = true
    rendering = false
  }

  assert.equal(errors.length, 1)
  assert.match(errors[0], /QR code/)
  assert.equal(qrKonvaNode.image, originalQrImg)
  assert.equal(barcodeKonvaNode.image, originalBarcodeImg)
  assert.equal(layersRestored, true)
  assert.equal(rendering, false)
})

test('applyDynamicImageSwap ignores image application and errors after unmount', async () => {
  let mounted = true
  const deferredUrl = createDeferred()
  let applied = false
  const errors = []

  const swapPromise = applyDynamicImageSwap({
    loadDataUrl: () => deferredUrl.promise,
    loadImage: async () => ({ tag: 'late-img' }),
    applyImage: () => {
      applied = true
    },
    isMounted: () => mounted,
    onError: (msg) => errors.push(msg),
    fallbackErrorMessage: 'fallback',
  })

  mounted = false
  deferredUrl.resolve('data:image/png;base64,late')
  const result = await swapPromise

  assert.equal(result, false)
  assert.equal(applied, false)
  assert.equal(errors.length, 0)
})

test('cloneNodesForHistory shares immutable base64 src references while isolating line.points and nested metadata', () => {
  const bigBase64Src = 'data:image/png;base64,' + 'A'.repeat(2048)
  const nodes = [
    {
      id: 'img-1',
      type: 'image',
      x: 10,
      y: 20,
      width: 60,
      height: 60,
      rotation: 0,
      src: bigBase64Src,
      b1Preparation: {
        crop: { x: 1, y: 2, width: 30, height: 40 },
        threshold: 128,
        thickening: 1,
      },
      iconGeneration: { prompt: 'cat' },
    },
    {
      id: 'qr-1',
      type: 'qr',
      x: 80,
      y: 20,
      width: 50,
      height: 50,
      rotation: 0,
      content: '{{url}}',
      src: bigBase64Src,
    },
    {
      id: 'line-1',
      type: 'line',
      x: 0,
      y: 0,
      points: [0, 0, 100, 0],
      stroke: '#000000',
      strokeWidth: 2,
      draggable: true,
      rotation: 0,
    },
  ]

  const snapshot = cloneNodesForHistory(nodes)

  assert.notEqual(snapshot, nodes)
  assert.notEqual(snapshot[0], nodes[0])
  assert.notEqual(snapshot[2], nodes[2])

  // Immutable base64 strings are shared by reference
  assert.strictEqual(snapshot[0].src, nodes[0].src)
  assert.strictEqual(snapshot[1].src, nodes[1].src)

  // Mutating line.points or nested metadata in original does not mutate snapshot
  nodes[2].points.push(200, 50)
  nodes[2].points[0] = 99
  nodes[0].b1Preparation.crop.width = 999
  nodes[0].iconGeneration.prompt = 'dog'

  assert.deepEqual(snapshot[2].points, [0, 0, 100, 0])
  assert.equal(snapshot[0].b1Preparation.crop.width, 30)
  assert.equal(snapshot[0].iconGeneration.prompt, 'cat')
})

test('createHtmlRenderController reads latest props and drops stale out-of-order renders', async () => {
  let templateId = 'tpl-1'
  let profileId = '50x30'
  let variableValues = { name: 'Initial' }

  const renderCalls = []
  const bitmapUpdates = []
  const renderingStates = []

  const controller = createHtmlRenderController({
    debounceMs: 5,
    getTemplateId: () => templateId,
    getProfileId: () => profileId,
    getVariableValues: () => variableValues,
    getCanvasSize: (id) => (id === '50x30' ? { w: 384, h: 240 } : { w: 200, h: 100 }),
    renderHtml: (html, w, h, vars) => {
      const deferred = createDeferred()
      renderCalls.push({ html, w, h, vars, deferred })
      return deferred.promise
    },
    onBitmapUpdate: (bitmap, w, h, ctx) => {
      bitmapUpdates.push({ bitmap, w, h, ctx })
    },
    onRenderingChange: (isRendering) => {
      renderingStates.push(isRendering)
    },
  })

  // Trigger first render, let debounce fire so render #1 is in-flight
  controller.triggerRender('<div>v1</div>')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(renderCalls.length, 1)
  assert.equal(renderCalls[0].w, 384)
  assert.deepEqual(renderCalls[0].vars, { name: 'Initial' })

  // Switch template, profile, and variables, then trigger render #2 while render #1 is still pending
  templateId = 'tpl-2'
  profileId = '30x15'
  variableValues = { name: 'Updated' }
  controller.triggerRender('<div>v2</div>')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(renderCalls.length, 2)
  assert.equal(renderCalls[1].w, 200)
  assert.deepEqual(renderCalls[1].vars, { name: 'Updated' })

  // Resolve render #1 LATE (out-of-order): must be discarded and must NOT set rendering=false
  renderCalls[0].deferred.resolve({ bitmap: new Uint8Array([1]), width: 384, height: 240 })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(bitmapUpdates.length, 0, 'stale render must not emit onBitmapUpdate')
  assert.equal(renderingStates.at(-1), true, 'stale render completion must not clear rendering state while newer render is active')

  // Resolve render #2: must emit update with current context and clear rendering=false
  renderCalls[1].deferred.resolve({ bitmap: new Uint8Array([2]), width: 200, height: 100 })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(bitmapUpdates.length, 1)
  assert.deepEqual(bitmapUpdates[0].ctx, {
    templateId: 'tpl-2',
    variableValues: { name: 'Updated' },
  })
  assert.equal(bitmapUpdates[0].w, 200)
  assert.equal(renderingStates.at(-1), false)

  controller.dispose()
})

test('createHtmlRenderController drops post-unmount completions and cancels pending timers', async () => {
  const renderCalls = []
  const bitmapUpdates = []
  const renderingStates = []

  const controller = createHtmlRenderController({
    debounceMs: 5,
    getTemplateId: () => 'tpl-1',
    getProfileId: () => '50x30',
    getVariableValues: () => ({ a: '1' }),
    getCanvasSize: () => ({ w: 384, h: 240 }),
    renderHtml: (html, w, h, vars) => {
      const deferred = createDeferred()
      renderCalls.push({ html, w, h, vars, deferred })
      return deferred.promise
    },
    onBitmapUpdate: (bitmap, w, h, ctx) => {
      bitmapUpdates.push({ bitmap, w, h, ctx })
    },
    onRenderingChange: (isRendering) => {
      renderingStates.push(isRendering)
    },
  })

  // Start a render and wait for it to enter in-flight state
  controller.triggerRender('<div>before unmount</div>')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(renderCalls.length, 1)
  const stateCountBeforeDispose = renderingStates.length

  // Dispose (unmount) while render is in-flight
  controller.dispose()

  // Resolve in-flight render after unmount
  renderCalls[0].deferred.resolve({ bitmap: new Uint8Array([9]), width: 384, height: 240 })
  await Promise.resolve()
  await Promise.resolve()

  assert.equal(bitmapUpdates.length, 0, 'post-unmount render must not emit bitmap')
  assert.equal(renderingStates.length, stateCountBeforeDispose, 'post-unmount render must not update rendering state')

  // Triggering after dispose must be ignored
  controller.triggerRender('<div>after unmount</div>')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(renderCalls.length, 1)
})

test('createNodeRefRegistry keeps stable callback identity across renders and evicts removed node IDs', () => {
  const nodeMap = new Map()
  const registry = createNodeRefRegistry(nodeMap)

  const cbA1 = registry.getRefCallback('node-a')
  const cbB1 = registry.getRefCallback('node-b')

  // Simulate attaching Konva nodes (including ImageNode useEffect([shapeRef]))
  const konvaA = { id: 'node-a' }
  const konvaB = { id: 'node-b' }
  cbA1(konvaA)
  cbB1(konvaB)
  assert.strictEqual(nodeMap.get('node-a'), konvaA)
  assert.strictEqual(nodeMap.get('node-b'), konvaB)

  // Consecutive pan/zoom renders request callbacks for unchanged node IDs
  const cbA2 = registry.getRefCallback('node-a')
  const cbB2 = registry.getRefCallback('node-b')
  assert.strictEqual(cbA1, cbA2, 'unchanged node ID must keep identical ref callback across renders')
  assert.strictEqual(cbB1, cbB2, 'ImageNode shapeRef must stay stable so ref effect does not re-run')
  assert.equal(registry.getCallbackCount(), 2)

  // Remove node-b from active nodes -> React detaches ref with null, then prune evicts cached callback
  cbB2(null)
  assert.equal(nodeMap.has('node-b'), false)
  registry.prune(['node-a'])
  assert.equal(registry.getCallbackCount(), 1)

  // node-a callback is still the exact same function; re-adding node-b gets a fresh callback
  assert.strictEqual(registry.getRefCallback('node-a'), cbA1)
  const cbB3 = registry.getRefCallback('node-b')
  assert.notStrictEqual(cbB3, cbB1, 'evicted node ID should not retain stale callback')

  // clear() empties all cached callbacks on unmount
  registry.clear()
  assert.equal(registry.getCallbackCount(), 0)
})

test('createCanvasRenderController runs one initial render after fonts.ready and coalesces a 30-tick burst into one emit and render', async () => {
  const fontsDeferred = createDeferred()
  let renderCount = 0
  let canvasChangeCount = 0
  const order = []

  const controller = createCanvasRenderController({
    nodeDebounceMs: 25,
    variableDebounceMs: 15,
    layoutDebounceMs: 10,
    getFontsReady: () => fontsDeferred.promise,
    onEmitCanvasChange: () => {
      canvasChangeCount += 1
      order.push('emit')
    },
    renderBitmap: () => {
      renderCount += 1
      order.push('render')
    },
  })

  // Mounting waits for fonts.ready before executing the single initial render pass
  controller.mount()
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(renderCount, 0, 'initial render must wait for document.fonts.ready to settle')
  assert.equal(canvasChangeCount, 0, 'initial emit must wait for document.fonts.ready to settle')

  fontsDeferred.resolve()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(renderCount, 1, 'mount must execute exactly one initial renderBitmap pass')
  assert.equal(canvasChangeCount, 1, 'mount emits initial canvas snapshot once for LayerPanel sync')
  assert.deepEqual(order, ['emit', 'render'])

  // 30-tick nudge burst must NOT emit synchronously and must coalesce into ONE emit + ONE renderBitmap
  order.length = 0
  for (let i = 0; i < 30; i += 1) {
    controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  }
  assert.equal(canvasChangeCount, 1, '30-tick burst must not emit onEmitCanvasChange synchronously')
  assert.equal(renderCount, 1, 'renderBitmap must remain debounced until timer fires')
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(canvasChangeCount, 2, '30-tick burst must coalesce into one debounced onEmitCanvasChange call')
  assert.equal(renderCount, 2, '30-tick burst must coalesce into one debounced renderBitmap call')
  assert.deepEqual(order, ['emit', 'render'], 'onEmitCanvasChange must run before renderBitmap inside debounce timer')

  // Pending canvas change flag is preserved across non-emitting variables/layout resets
  order.length = 0
  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  controller.scheduleChange({ reason: 'variables' })
  controller.scheduleChange({ reason: 'layout' })
  assert.equal(canvasChangeCount, 2, 'subsequent variables/layout resets must keep emit debounced')
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(canvasChangeCount, 3, 'pendingCanvasChange must survive non-emitting variables/layout resets')
  assert.equal(renderCount, 3, 'coalesced node/variable/layout burst must trigger one renderBitmap call')
  assert.deepEqual(order, ['emit', 'render'])

  // Variable-only change does not emit onEmitCanvasChange
  controller.scheduleChange({ reason: 'variables' })
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(renderCount, 4)
  assert.equal(canvasChangeCount, 3)

  // Dispose immediately after node change drops pending emit and cancels pending renderBitmap
  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  assert.equal(canvasChangeCount, 3, 'pending node change must not have emitted before dispose')
  controller.dispose()
  assert.equal(controller.flushCanvasChange(), false, 'flushCanvasChange after dispose must return false')
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(renderCount, 4, 'disposed controller must cancel pending render')
  assert.equal(canvasChangeCount, 3, 'dispose must drop pending canvas change without emitting')

  // Subsequent changes after dispose are ignored
  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(renderCount, 4, 'post-dispose scheduleChange must not trigger renderBitmap')
  assert.equal(canvasChangeCount, 3, 'post-dispose scheduleChange must not trigger onEmitCanvasChange')
})

test('createCanvasRenderController flushCanvasChange emits once, deduplicates against debounce timer, and returns false when idle', async () => {
  let renderCount = 0
  let canvasChangeCount = 0

  const controller = createCanvasRenderController({
    nodeDebounceMs: 25,
    onEmitCanvasChange: () => {
      canvasChangeCount += 1
    },
    renderBitmap: () => {
      renderCount += 1
    },
  })

  controller.mount()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(canvasChangeCount, 1)
  assert.equal(renderCount, 1)

  // Idle flush is a no-op
  assert.equal(controller.flushCanvasChange(), false)
  assert.equal(canvasChangeCount, 1)

  // Pending node change flushes immediately and clears flag
  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  assert.equal(canvasChangeCount, 1)
  assert.equal(controller.flushCanvasChange(), true)
  assert.equal(canvasChangeCount, 2, 'flushCanvasChange must emit pending change immediately')

  // Repeated flush is a no-op
  assert.equal(controller.flushCanvasChange(), false, 'second flushCanvasChange must not double-emit')
  assert.equal(canvasChangeCount, 2)

  // Pending debounce timer still renders bitmap without re-emitting onEmitCanvasChange
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(canvasChangeCount, 2, 'debounce timer must not double-emit after flushCanvasChange')
  assert.equal(renderCount, 2, 'debounce timer must still run renderBitmap after flushCanvasChange')

  controller.dispose()
})

test('createCanvasRenderController cancels initial mount render if disposed before fonts.ready settles', async () => {
  const fontsDeferred = createDeferred()
  let renderCount = 0
  let canvasChangeCount = 0

  const controller = createCanvasRenderController({
    getFontsReady: () => fontsDeferred.promise,
    onEmitCanvasChange: () => {
      canvasChangeCount += 1
    },
    renderBitmap: () => {
      renderCount += 1
    },
  })

  controller.mount()
  controller.dispose()
  fontsDeferred.resolve()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(renderCount, 0, 'post-dispose fonts.ready resolution must not trigger renderBitmap')
  assert.equal(canvasChangeCount, 0, 'post-dispose fonts.ready resolution must not trigger onEmitCanvasChange')
})

test('createCanvasRenderController skips renderBitmap and avoids double emit if onEmitCanvasChange disposes controller re-entrantly', async () => {
  let renderCount = 0
  let canvasChangeCount = 0

  const controller = createCanvasRenderController({
    nodeDebounceMs: 10,
    onEmitCanvasChange: () => {
      canvasChangeCount += 1
      if (canvasChangeCount === 2) {
        controller.dispose()
        assert.equal(controller.flushCanvasChange(), false, 're-entrant flush after dispose must not double-emit')
      }
    },
    renderBitmap: () => {
      renderCount += 1
    },
  })

  controller.mount()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(canvasChangeCount, 1)
  assert.equal(renderCount, 1)

  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  assert.equal(canvasChangeCount, 1, 'emit must wait for debounce timer')
  await new Promise((r) => setTimeout(r, 25))
  assert.equal(canvasChangeCount, 2, 'debounced onEmitCanvasChange must fire once before re-entrant dispose')
  assert.equal(renderCount, 1, 're-entrant dispose inside debounced onEmitCanvasChange must skip renderBitmap')
})

test('createCanvasRenderController re-entrant flushCanvasChange inside onEmitCanvasChange does not double-emit and dispose cancels timer', async () => {
  let renderCount = 0
  let canvasChangeCount = 0

  const controller = createCanvasRenderController({
    nodeDebounceMs: 15,
    onEmitCanvasChange: () => {
      canvasChangeCount += 1
      if (canvasChangeCount === 2) {
        assert.equal(controller.flushCanvasChange(), false, 're-entrant flush must not double-emit')
        controller.dispose()
      }
    },
    renderBitmap: () => {
      renderCount += 1
    },
  })

  controller.mount()
  await Promise.resolve()
  await Promise.resolve()

  controller.scheduleChange({ reason: 'nodes', emitCanvasChange: true })
  assert.equal(controller.flushCanvasChange(), true)
  assert.equal(canvasChangeCount, 2)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(renderCount, 1, 're-entrant dispose inside flushCanvasChange must cancel pending renderBitmap')
})

test('createHtmlRenderController uses updated displayOrientation via getCanvasDims across orientation toggles', async () => {
  let profileId = 'simple-50x30'
  let displayOrientation = 'landscape'
  const renderCalls = []
  const bitmapUpdates = []

  const controller = createHtmlRenderController({
    debounceMs: 5,
    getTemplateId: () => 'tpl-orient',
    getProfileId: () => profileId,
    getVariableValues: () => ({ label: 'Test' }),
    getCanvasSize: (id) => getCanvasDims(getProfileById(id), displayOrientation),
    renderHtml: async (html, w, h, vars) => {
      renderCalls.push({ html, w, h, vars })
      return { bitmap: new Uint8Array(w * h), width: w, height: h }
    },
    onBitmapUpdate: (bitmap, w, h, ctx) => {
      bitmapUpdates.push({ length: bitmap.length, w, h, ctx })
    },
    onRenderingChange: () => {},
  })

  const steps = [
    { nextProfile: 'simple-50x30', nextOrientation: 'landscape', expected: { w: 400, h: 240 } },
    { nextProfile: 'simple-50x30', nextOrientation: 'portrait', expected: { w: 240, h: 400 } },
    { nextProfile: 'cable-40x30', nextOrientation: 'portrait', expected: { w: 240, h: 640 } },
    { nextProfile: 'cable-40x30', nextOrientation: 'landscape', expected: { w: 640, h: 240 } },
    { nextProfile: 'double-30x15', nextOrientation: 'portrait', expected: { w: 240, h: 240 } },
  ]

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    profileId = step.nextProfile
    displayOrientation = step.nextOrientation
    controller.triggerRender(`<div>step-${i}</div>`)
    await new Promise((r) => setTimeout(r, 25))

    assert.equal(renderCalls.length, i + 1)
    assert.equal(renderCalls[i].w, step.expected.w)
    assert.equal(renderCalls[i].h, step.expected.h)
    assert.equal(bitmapUpdates.length, i + 1)
    assert.equal(bitmapUpdates[i].w, step.expected.w)
    assert.equal(bitmapUpdates[i].h, step.expected.h)
    assert.equal(bitmapUpdates[i].length, step.expected.w * step.expected.h)
  }

  controller.dispose()
})

test('applyDynamicImageSwap rethrows caught Error or fallbackErrorMessage when throwOnError is true', async () => {
  const errors = []
  const explicitError = new Error('Conteúdo inválido para o formato EAN13.')

  await assert.rejects(
    applyDynamicImageSwap({
      loadDataUrl: async () => {
        throw explicitError
      },
      loadImage: async () => ({ tag: 'never' }),
      applyImage: () => {
        assert.fail('applyImage must not run when loadDataUrl rejects')
      },
      isMounted: () => true,
      onError: (msg) => errors.push(msg),
      fallbackErrorMessage: 'Falha padrão no código de barras.',
      throwOnError: true,
    }),
    (err) => err === explicitError
  )
  assert.deepEqual(errors, ['Conteúdo inválido para o formato EAN13.'])

  // Non-Error throw wraps fallbackErrorMessage in an Error
  await assert.rejects(
    applyDynamicImageSwap({
      loadDataUrl: async () => {
        throw 'unexpected-string-error'
      },
      loadImage: async () => ({ tag: 'never' }),
      applyImage: () => {
        assert.fail('applyImage must not run on non-Error throw')
      },
      isMounted: () => true,
      onError: (msg) => errors.push(msg),
      fallbackErrorMessage: 'Não foi possível atualizar o código de barras para a prévia.',
      throwOnError: true,
    }),
    {
      name: 'Error',
      message: 'Não foi possível atualizar o código de barras para a prévia.',
    }
  )
  assert.equal(errors[1], 'Não foi possível atualizar o código de barras para a prévia.')

  // loadImage rejection also propagates when throwOnError is true
  await assert.rejects(
    applyDynamicImageSwap({
      loadDataUrl: async () => 'data:image/svg+xml;charset=utf-8,corrupt',
      loadImage: (dataUrl) =>
        loadImageElement(
          dataUrl,
          () => ({
            onload: null,
            onerror: null,
            set src(_) {
              queueMicrotask(() => this.onerror?.())
            },
            get src() {
              return ''
            },
          }),
          'Não foi possível atualizar o código de barras para a prévia.'
        ),
      applyImage: () => {
        assert.fail('applyImage must not run when loadImage rejects')
      },
      isMounted: () => true,
      onError: (msg) => errors.push(msg),
      fallbackErrorMessage: 'Não foi possível atualizar o código de barras para a prévia.',
      throwOnError: true,
    }),
    /Não foi possível atualizar o código de barras para a prévia\./
  )
})

test('strict barcode swap rejection waits for slower sibling swap via Promise.allSettled so finally restores all nodes cleanly', async () => {
  const originalQrImg = { tag: 'original-qr' }
  const originalBarcodeImg = { tag: 'original-barcode' }
  const nextQrImg = { tag: 'next-qr' }

  const qrKonvaNode = { image: originalQrImg }
  const barcodeKonvaNode = { image: originalBarcodeImg }
  const imgRestores = []
  const slowQrDeferred = createDeferred()
  let finallyRan = false

  const barcodeSwap = applyDynamicImageSwap({
    loadDataUrl: async () => {
      throw new Error('Conteúdo inválido para o formato EAN13.')
    },
    loadImage: async () => ({ tag: 'never' }),
    applyImage: () => {},
    isMounted: () => true,
    onError: () => {},
    fallbackErrorMessage: 'fallback',
    throwOnError: true,
  })

  const qrSwap = applyDynamicImageSwap({
    loadDataUrl: () => slowQrDeferred.promise,
    loadImage: async () => nextQrImg,
    applyImage: (img) => {
      imgRestores.push({ node: qrKonvaNode, original: qrKonvaNode.image })
      qrKonvaNode.image = img
    },
    isMounted: () => true,
    onError: () => {},
    fallbackErrorMessage: 'fallback-qr',
    throwOnError: false,
  })

  // Resolve the slower sibling QR swap after the barcode swap has already rejected
  setTimeout(() => {
    assert.equal(finallyRan, false, 'finally must not run before slower sibling swaps settle')
    slowQrDeferred.resolve('data:image/png;base64,slow-qr')
  }, 15)

  await assert.rejects(
    (async () => {
      try {
        const results = await Promise.allSettled([barcodeSwap, qrSwap])
        const firstRejection = results.find((r) => r.status === 'rejected')
        if (firstRejection) {
          throw firstRejection.reason
        }
      } finally {
        imgRestores.forEach(({ node, original }) => {
          node.image = original
        })
        finallyRan = true
      }
    })(),
    /Conteúdo inválido para o formato EAN13\./
  )

  assert.equal(finallyRan, true)
  assert.equal(imgRestores.length, 1, 'slow sibling swap must have completed before restore')
  assert.equal(qrKonvaNode.image, originalQrImg, 'slow sibling QR node must be restored to original image')
  assert.equal(barcodeKonvaNode.image, originalBarcodeImg, 'failed barcode node keeps original image')
})

test('LabelCanvas exposes flushCanvasChange and App flushes pending JSON at lifecycle boundaries without flushing on delete or revert', async () => {
  const [labelCanvasSrc, appSrc] = await Promise.all([
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(labelCanvasSrc, /flushCanvasChange:\s*\(\)\s*=>\s*string\s*\|\s*null/)
  assert.match(labelCanvasSrc, /flushCanvasChange\(\)\s*\{[\s\S]*?renderControllerRef\.current\?\.flushCanvasChange\(\)/)

  // Flush before draftQueue.flush in unmount, persistCurrentDraftRef, handleSwitchMode, and template selection switches
  assert.match(appSrc, /return \(\) => \{\s*canvasRef\.current\?\.flushCanvasChange\(\)\s*void draftQueue\.flush\(\)/)
  assert.match(
    appSrc,
    /persistCurrentDraftRef\.current = async \(\) => \{[\s\S]*?canvasRef\.current\?\.flushCanvasChange\(\)\s*await draftQueue\.flush\(currentId\)/
  )
  assert.match(
    appSrc,
    /const handleSwitchMode = useCallback\([\s\S]*?canvasRef\.current\?\.flushCanvasChange\(\)[\s\S]*?void draftQueue\.flush\(selectedTemplateId\)/
  )
  assert.match(
    appSrc,
    /const handleSelectTemplate = useCallback\([\s\S]*?canvasRef\.current\?\.flushCanvasChange\(\)[\s\S]*?void draftQueue\.flush\(currentId\)/
  )
  assert.match(appSrc, /onSelectTemplate=\{handleSelectTemplate\}/)
  assert.match(appSrc, /onOpenTemplate=\{\(id\) => \{\s*handleSelectTemplate\(id\)/)

  // Flush and use returned JSON immediately in save, file export, basket, and PrintDialog open
  assert.match(
    appSrc,
    /const handleSaveTemplate = useCallback\(async \(\) => \{[\s\S]*?const flushedCanvasJson = canvasRef\.current\?\.flushCanvasChange\(\) \?\? null[\s\S]*?canvas_json:\s*flushedCanvasJson \?\? selectedTemplate\.canvas_json/
  )
  assert.match(
    appSrc,
    /const handleSaveTemplateFile = useCallback\(async \(\) => \{[\s\S]*?const flushedCanvasJson = canvasRef\.current\?\.flushCanvasChange\(\) \?\? null[\s\S]*?saveJsonFile\(templateToSave,/
  )
  assert.match(
    appSrc,
    /const handleAddToBasket = useCallback\(async \(\) => \{[\s\S]*?const flushedCanvasJson = canvasRef\.current\?\.flushCanvasChange\(\) \?\? null[\s\S]*?templateSnapshot\.canvas_json/
  )
  assert.match(
    appSrc,
    /const handleOpenPrintDialog = useCallback\(\(\) => \{\s*canvasRef\.current\?\.flushCanvasChange\(\)\s*setShowPrintDialog\(true\)/
  )

  // Delete and revert must NOT call flushCanvasChange
  const deleteMatch = appSrc.match(
    /const handleDeleteTemplate = useCallback\(\s*async \(id: string\) => \{([\s\S]*?)\n {2}\},\s*\[[^\]]*\]\s*\)/
  )
  assert.ok(deleteMatch, 'Expected handleDeleteTemplate in App.tsx')
  assert.doesNotMatch(deleteMatch[1], /flushCanvasChange/)

  const revertMatch = appSrc.match(/const handleRevertTemplate = useCallback\(\s*async \(\) => \{([\s\S]*?)\n {2}\},\s*\[[^\]]*\]\s*\)/)
  assert.ok(revertMatch, 'Expected handleRevertTemplate in App.tsx')
  assert.doesNotMatch(revertMatch[1], /flushCanvasChange/)
})
