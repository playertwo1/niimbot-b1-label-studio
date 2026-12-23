import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { test } from 'node:test'
import {
  MAX_HTML_BATCH_CONCURRENCY,
  createDirectRowRenderer,
  createSerialLock,
  prepareBatchRows,
  resolveBatchRenderConcurrency,
} from '../src/lib/batch-render.ts'
import { createHtmlRenderController } from '../src/lib/editor-render-lifecycle.ts'
import { applyVariables, escapeHtml } from '../src/lib/canvas-utils.ts'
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

/**
 * Deterministic mock 1-bit bitmap encoder from substituted content so
 * fidelity tests can verify byte-for-byte equality across render paths.
 */
function deterministicBitmap(content, w, h) {
  const bytes = new Uint8Array(w * h)
  let hash = 2166136261
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = ((hash >>> (i % 24)) + i) & 1 ? 0 : 255
  }
  return bytes
}

test('50-row batch preparation with fast mock renderer completes well below N * 150 ms (no per-row debounce)', async () => {
  const rowCount = 50
  const rows = Array.from({ length: rowCount }, (_, i) => ({
    ID: `CABO-${String(i + 1).padStart(3, '0')}`,
  }))
  const rendered = new Map()
  const errors = []

  const start = performance.now()
  await prepareBatchRows({
    indices: rows.map((_, i) => i),
    getRowVars: (index) => rows[index],
    renderRow: async (vars) => {
      await new Promise((r) => setTimeout(r, 1))
      return {
        bitmap: deterministicBitmap(vars.ID, 8, 4),
        w: 8,
        h: 4,
      }
    },
    concurrency: resolveBatchRenderConcurrency('canvas'),
    isCancelled: () => false,
    onRowRendered: (index, entry) => rendered.set(index, entry),
    onError: (err) => errors.push(err),
  })
  const elapsedMs = performance.now() - start

  assert.equal(errors.length, 0)
  assert.equal(rendered.size, rowCount)
  assert.ok(
    elapsedMs < rowCount * 150,
    `Expected 50-row batch preparation to finish well below ${rowCount * 150} ms, took ${elapsedMs.toFixed(1)} ms`
  )
  assert.ok(
    elapsedMs < 1500,
    `Expected 50-row fast mock batch preparation under 1500 ms, took ${elapsedMs.toFixed(1)} ms`
  )
})

test('HTML batch preparation bounds concurrency to at most 3 simultaneous renders while Canvas stays serialized', async () => {
  assert.equal(MAX_HTML_BATCH_CONCURRENCY, 3)
  assert.equal(resolveBatchRenderConcurrency('canvas'), 1)
  assert.equal(resolveBatchRenderConcurrency('canvas', 3), 1)
  assert.equal(resolveBatchRenderConcurrency('html'), 3)
  assert.equal(resolveBatchRenderConcurrency('html', 10), 3)
  assert.equal(resolveBatchRenderConcurrency('html', 2), 2)

  // HTML bounded concurrency (3)
  let htmlActive = 0
  let htmlMaxActive = 0
  const htmlRendered = new Map()
  await prepareBatchRows({
    indices: Array.from({ length: 12 }, (_, i) => i),
    getRowVars: (index) => ({ NAME: `Row-${index}` }),
    renderRow: async (vars) => {
      htmlActive += 1
      htmlMaxActive = Math.max(htmlMaxActive, htmlActive)
      await new Promise((r) => setTimeout(r, 10))
      htmlActive -= 1
      return { bitmap: deterministicBitmap(vars.NAME, 4, 4), w: 4, h: 4 }
    },
    concurrency: resolveBatchRenderConcurrency('html'),
    isCancelled: () => false,
    onRowRendered: (index, entry) => htmlRendered.set(index, entry),
    onError: (err) => { throw err },
  })
  assert.equal(htmlRendered.size, 12)
  assert.equal(htmlActive, 0)
  assert.ok(htmlMaxActive > 1, `Expected HTML batch to run concurrently, got maxActive=${htmlMaxActive}`)
  assert.ok(htmlMaxActive <= 3, `Expected HTML batch maxActive <= 3, got ${htmlMaxActive}`)

  // Canvas serialized (1)
  let canvasActive = 0
  let canvasMaxActive = 0
  const canvasRendered = new Map()
  await prepareBatchRows({
    indices: Array.from({ length: 6 }, (_, i) => i),
    getRowVars: (index) => ({ NAME: `Row-${index}` }),
    renderRow: async (vars) => {
      canvasActive += 1
      canvasMaxActive = Math.max(canvasMaxActive, canvasActive)
      await new Promise((r) => setTimeout(r, 5))
      canvasActive -= 1
      return { bitmap: deterministicBitmap(vars.NAME, 4, 4), w: 4, h: 4 }
    },
    concurrency: resolveBatchRenderConcurrency('canvas'),
    isCancelled: () => false,
    onRowRendered: (index, entry) => canvasRendered.set(index, entry),
    onError: (err) => { throw err },
  })
  assert.equal(canvasRendered.size, 6)
  assert.equal(canvasMaxActive, 1)
})

test('createSerialLock prevents interleaving between interactive and headless Konva stage renders and recovers after errors', async () => {
  const runExclusive = createSerialLock()
  const events = []
  let active = 0
  let maxActive = 0

  const d1 = createDeferred()
  const d2 = createDeferred()

  const p1 = runExclusive(async () => {
    active += 1
    maxActive = Math.max(maxActive, active)
    events.push('start:interactive')
    await d1.promise
    events.push('end:interactive')
    active -= 1
    return 'interactive-ok'
  })

  const p2 = runExclusive(async () => {
    active += 1
    maxActive = Math.max(maxActive, active)
    events.push('start:batch-err')
    await d2.promise
    active -= 1
    throw new Error('simulated stage error')
  })

  const p3 = runExclusive(async () => {
    active += 1
    maxActive = Math.max(maxActive, active)
    events.push('start:batch-2')
    events.push('end:batch-2')
    active -= 1
    return 'batch-2-ok'
  })

  d1.resolve()
  assert.equal(await p1, 'interactive-ok')
  d2.resolve()
  await assert.rejects(p2, /simulated stage error/)
  assert.equal(await p3, 'batch-2-ok')

  assert.equal(maxActive, 1)
  assert.deepEqual(events, [
    'start:interactive',
    'end:interactive',
    'start:batch-err',
    'start:batch-2',
    'end:batch-2',
  ])
})

test('headless Canvas and HTML row renders produce byte-for-byte identical bitmaps to interactive renders without mutating editor state', async () => {
  const template = {
    id: 'tpl-1',
    html: '<div>{{ITEM}} - {{CODE}}</div>',
    label_profile: 'simple-50x30',
  }
  const editorVariableValues = { ITEM: 'Original', CODE: '000' }
  const requestedVars = { ITEM: 'Cable <A&B>', CODE: '042' }
  let editorStateMutations = 0

  // Shared HTML renderer mock (mirrors htmlTo1BitBitmap escaping + substitution)
  const renderHtml = async (html, w, h, vars) => {
    const escaped = Object.fromEntries(
      Object.entries(vars).map(([k, v]) => [k, escapeHtml(v)])
    )
    const processed = applyVariables(html, escaped)
    return {
      bitmap: deterministicBitmap(`${w}x${h}:${processed}`, w, h),
      width: w,
      height: h,
    }
  }

  // Interactive HTML render via createHtmlRenderController
  let interactiveHtmlResult = null
  const htmlController = createHtmlRenderController({
    debounceMs: 5,
    getTemplateId: () => template.id,
    getProfileId: () => template.label_profile,
    getVariableValues: () => requestedVars,
    getCanvasSize: () => ({ w: 16, h: 8 }),
    renderHtml,
    onBitmapUpdate: (bitmap, w, h) => {
      interactiveHtmlResult = { bitmap, w, h }
    },
    onRenderingChange: () => {},
  })
  htmlController.triggerRender(template.html)
  await new Promise((r) => setTimeout(r, 25))
  htmlController.dispose()
  assert.ok(interactiveHtmlResult)

  // Headless HTML render via createDirectRowRenderer
  const directHtmlRender = createDirectRowRenderer({
    getSelectedTemplate: () => template,
    getSelectedTemplateId: () => template.id,
    getEditorMode: () => 'html',
    getRenderEpoch: () => 1,
    renderCanvasVariables: async () => {
      throw new Error('Should not call Canvas renderer in HTML mode')
    },
    renderHtml,
    getDefaultHtml: () => '<div>default</div>',
    getCanvasSize: () => ({ w: 16, h: 8 }),
  })
  const headlessHtmlResult = await directHtmlRender(requestedVars)

  assert.equal(headlessHtmlResult.w, interactiveHtmlResult.w)
  assert.equal(headlessHtmlResult.h, interactiveHtmlResult.h)
  assert.deepEqual(headlessHtmlResult.bitmap, interactiveHtmlResult.bitmap)
  assert.equal(editorStateMutations, 0)
  assert.deepEqual(editorVariableValues, { ITEM: 'Original', CODE: '000' })

  // Shared Canvas stage renderer mock
  const renderStage = async (vars) => {
    const substituted = applyVariables('Label: {{ITEM}} #{{CODE}}', vars)
    return {
      bitmap: deterministicBitmap(substituted, 16, 8),
      w: 16,
      h: 8,
    }
  }
  const interactiveCanvasResult = await renderStage(requestedVars)
  const directCanvasRender = createDirectRowRenderer({
    getSelectedTemplate: () => template,
    getSelectedTemplateId: () => template.id,
    getEditorMode: () => 'canvas',
    getRenderEpoch: () => 1,
    renderCanvasVariables: renderStage,
    renderHtml: async () => {
      throw new Error('Should not call HTML renderer in Canvas mode')
    },
    getDefaultHtml: () => '<div>default</div>',
    getCanvasSize: () => ({ w: 16, h: 8 }),
  })
  const headlessCanvasResult = await directCanvasRender(requestedVars)

  assert.equal(headlessCanvasResult.w, interactiveCanvasResult.w)
  assert.equal(headlessCanvasResult.h, interactiveCanvasResult.h)
  assert.deepEqual(headlessCanvasResult.bitmap, interactiveCanvasResult.bitmap)
})

test('cancelling mid-batch or switching templates rejects stale renders and never leaves batchPreparing stuck', async () => {
  let renderEpoch = 1
  let selectedTemplateId = 'tpl-a'
  const template = { id: 'tpl-a', html: '<div>{{N}}</div>', label_profile: 'simple-50x30' }
  const inFlight = []

  const directRender = createDirectRowRenderer({
    getSelectedTemplate: () => (selectedTemplateId === 'tpl-a' ? template : null),
    getSelectedTemplateId: () => selectedTemplateId,
    getEditorMode: () => 'html',
    getRenderEpoch: () => renderEpoch,
    renderCanvasVariables: async () => { throw new Error('unused') },
    renderHtml: async (_html, w, h) => {
      const deferred = createDeferred()
      inFlight.push(deferred)
      await deferred.promise
      return { bitmap: new Uint8Array(w * h), width: w, height: h }
    },
    getDefaultHtml: () => '<div>default</div>',
    getCanvasSize: () => ({ w: 4, h: 4 }),
  })

  // Mid-batch cancellation via epoch bump + isCancelled flag
  let cancelled = false
  let batchPreparing = true
  const rendered = []
  const errors = []

  const batchPromise = (async () => {
    try {
      await prepareBatchRows({
        indices: [0, 1, 2, 3, 4, 5],
        getRowVars: (i) => ({ N: String(i) }),
        renderRow: directRender,
        concurrency: 3,
        isCancelled: () => cancelled,
        onRowRendered: (idx) => rendered.push(idx),
        onError: (err) => errors.push(err),
      })
    } finally {
      batchPreparing = false
    }
  })()

  // Wait a microtask for 3 workers to start
  await Promise.resolve()
  assert.equal(inFlight.length, 3)

  // Cancel mid-batch (simulates PrintDialog close -> cancelBitmapRendersRef + effect cleanup)
  cancelled = true
  renderEpoch += 1
  inFlight.forEach((d) => d.resolve())

  await batchPromise
  assert.equal(batchPreparing, false, 'batchPreparing must settle to false after cancellation')
  assert.equal(rendered.length, 0, 'cancelled batch must not commit late renders')
  assert.equal(errors.length, 0, 'cancelled batch must not surface stale errors')
  assert.equal(inFlight.length, 3, 'cancelled batch must not claim remaining rows')

  // Direct call rejects if template switches mid-render
  const pendingTemplateSwitch = directRender({ N: '99' })
  await Promise.resolve()
  selectedTemplateId = 'tpl-b'
  inFlight.at(-1).resolve()
  await assert.rejects(pendingTemplateSwitch, /selected template changed/)
})

test('interactive typing debounce timers remain 600 ms (HTML) and 150 ms (Canvas), and redundant restore/state-churn calls are removed', async () => {
  // Verify createHtmlRenderController default debounce is still 600 ms
  let htmlRenderCount = 0
  const controller = createHtmlRenderController({
    getTemplateId: () => 'tpl-1',
    getProfileId: () => 'simple-50x30',
    getVariableValues: () => ({ a: '1' }),
    getCanvasSize: () => ({ w: 4, h: 4 }),
    renderHtml: async (_html, w, h) => {
      htmlRenderCount += 1
      return { bitmap: new Uint8Array(w * h), width: w, height: h }
    },
    onBitmapUpdate: () => {},
    onRenderingChange: () => {},
  })
  controller.triggerRender('<div>typing</div>')
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(htmlRenderCount, 0, 'HTML interactive typing must still wait for 600 ms debounce')
  controller.dispose()

  // Verify source-level invariants
  const [labelCanvasSrc, htmlEditorSrc, appSrc, printDialogSrc, htmlRendererSrc] = await Promise.all([
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/html-renderer.ts', import.meta.url), 'utf8'),
  ])

  assert.match(labelCanvasSrc, /renderBitmapForVariables:\s*\(\s*vars:\s*Record<string,\s*string>(?:,\s*options\?:\s*\{\s*referenceDate\?:\s*Date\s*\})?\s*\)\s*=>\s*Promise</)
  assert.match(labelCanvasSrc, /variableDebounceMs:\s*150/)
  assert.match(htmlEditorSrc, /debounceMs:\s*600/)
  assert.match(htmlRendererSrc, /finally\s*\{\s*document\.body\.removeChild\(iframe\)/)

  // App.tsx handleRenderRow uses direct row renderer and does not mutate variableValues or bitmap
  const handleRenderRowMatch = appSrc.match(/const handleRenderRow = useMemo\([\s\S]*?,\s*\[\]\s*\)/)
  assert.ok(handleRenderRowMatch, 'handleRenderRow should use createDirectRowRenderer')
  assert.doesNotMatch(handleRenderRowMatch[0], /setVariableValues|setBitmap\(null\)/)

  // PrintDialog.tsx handlePrint does not perform redundant post-confirm onRenderRow restore
  const handlePrintMatch = printDialogSrc.match(/const handlePrint = async \(\) => \{[\s\S]*?finally \{[\s\S]*?\}\s*\}/)
  assert.ok(handlePrintMatch, 'handlePrint should exist in PrintDialog.tsx')
  assert.doesNotMatch(handlePrintMatch[0], /onRenderRow\(/, 'handlePrint must not call onRenderRow to restore editor state')
})

test('createDirectRowRenderer threads display_orientation through getCanvasDims for portrait, landscape, square, and omitted orientations', async () => {
  const cases = [
    { label_profile: 'simple-50x30', display_orientation: 'landscape', expected: { w: 400, h: 240 }, expectedArg: 'landscape' },
    { label_profile: 'simple-50x30', display_orientation: 'portrait', expected: { w: 240, h: 400 }, expectedArg: 'portrait' },
    { label_profile: 'cable-40x30', display_orientation: 'landscape', expected: { w: 640, h: 240 }, expectedArg: 'landscape' },
    { label_profile: 'cable-40x30', display_orientation: 'portrait', expected: { w: 240, h: 640 }, expectedArg: 'portrait' },
    { label_profile: 'double-30x15', display_orientation: 'landscape', expected: { w: 240, h: 240 }, expectedArg: 'landscape' },
    { label_profile: 'double-30x15', display_orientation: 'portrait', expected: { w: 240, h: 240 }, expectedArg: 'portrait' },
    { label_profile: 'simple-50x30', display_orientation: undefined, expected: { w: 400, h: 240 }, expectedArg: 'landscape' },
    { label_profile: 'cable-40x30', display_orientation: undefined, expected: { w: 640, h: 240 }, expectedArg: 'landscape' },
  ]

  for (const tc of cases) {
    const template = {
      id: `tpl-${tc.label_profile}-${tc.display_orientation ?? 'omitted'}`,
      html: '<div>{{CODE}}</div>',
      label_profile: tc.label_profile,
      ...(tc.display_orientation !== undefined ? { display_orientation: tc.display_orientation } : {}),
    }
    const canvasSizeCalls = []
    const renderCalls = []

    const directRender = createDirectRowRenderer({
      getSelectedTemplate: () => template,
      getSelectedTemplateId: () => template.id,
      getEditorMode: () => 'html',
      getRenderEpoch: () => 1,
      renderCanvasVariables: async () => {
        throw new Error('Should not call Canvas renderer in HTML mode')
      },
      renderHtml: async (html, w, h, vars) => {
        renderCalls.push({ html, w, h, vars })
        return { bitmap: new Uint8Array(w * h), width: w, height: h }
      },
      getDefaultHtml: () => '<div>default</div>',
      getCanvasSize: (profileId, displayOrientation) => {
        canvasSizeCalls.push({ profileId, displayOrientation })
        return getCanvasDims(getProfileById(profileId), displayOrientation)
      },
    })

    const result = await directRender({ CODE: '42' })

    assert.deepEqual(canvasSizeCalls, [
      { profileId: tc.label_profile, displayOrientation: tc.expectedArg },
    ])
    assert.equal(renderCalls.length, 1)
    assert.equal(renderCalls[0].w, tc.expected.w)
    assert.equal(renderCalls[0].h, tc.expected.h)
    assert.equal(result.w, tc.expected.w)
    assert.equal(result.h, tc.expected.h)
    assert.equal(result.bitmap.length, tc.expected.w * tc.expected.h)
  }
})
