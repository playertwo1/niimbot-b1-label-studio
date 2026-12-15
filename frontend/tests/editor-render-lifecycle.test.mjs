import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyDynamicImageSwap,
  cloneNodesForHistory,
  createHtmlRenderController,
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
  assert.equal(
    renderingStates.at(-1),
    true,
    'stale render completion must not clear rendering state while newer render is active'
  )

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
  assert.equal(
    renderingStates.length,
    stateCountBeforeDispose,
    'post-unmount render must not update rendering state'
  )

  // Triggering after dispose must be ignored
  controller.triggerRender('<div>after unmount</div>')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(renderCalls.length, 1)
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
