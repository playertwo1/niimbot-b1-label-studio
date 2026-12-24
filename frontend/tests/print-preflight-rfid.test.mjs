import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  createPrintPreflightContext,
  getPrintPreflightWarnings,
  getRfidPreflightWarnings,
  hasRfidDimensionMismatch,
} from '../src/lib/print-preflight.ts'
import { formatInlineCustomProfileId, getProfileById } from '../src/types/label.ts'
import { getPrintDialogRenderProfileKey } from '../src/components/printer/printDialogUtils.ts'
import { createLoaderScope } from './helpers/module-overrides.mjs'
import * as reactShim from './helpers/react-hooks-shim.mjs'

test('getRfidPreflightWarnings emits dimension mismatch warning when roll differs from profile', () => {
  const warnings = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 40, paperHeightMm: 20, remainingPaper: 50 },
    requestedLabelCount: 1,
  })
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /40×20 mm/)
  assert.match(warnings[0], /50×30 mm/)
})

test('hasRfidDimensionMismatch accepts direct match, rotated match, and 0.5mm tolerance boundary', () => {
  const profile50x30 = getProfileById('simple-50x30')

  // Exact match
  assert.equal(
    hasRfidDimensionMismatch(profile50x30, {
      tagPresent: true,
      paperWidthMm: 50,
      paperHeightMm: 30,
    }),
    false
  )
  // Rotated match (30x50 vs 50x30)
  assert.equal(
    hasRfidDimensionMismatch(profile50x30, {
      tagPresent: true,
      paperWidthMm: 30,
      paperHeightMm: 50,
    }),
    false
  )
  // Within 0.5 mm tolerance boundary
  assert.equal(
    hasRfidDimensionMismatch(profile50x30, {
      tagPresent: true,
      paperWidthMm: 50.5,
      paperHeightMm: 29.5,
    }),
    false
  )
  // Outside 0.5 mm tolerance boundary
  assert.equal(
    hasRfidDimensionMismatch(profile50x30, {
      tagPresent: true,
      paperWidthMm: 50.6,
      paperHeightMm: 30,
    }),
    true
  )
  // Missing tag -> never a mismatch
  assert.equal(
    hasRfidDimensionMismatch(profile50x30, {
      tagPresent: false,
      paperWidthMm: 40,
      paperHeightMm: 20,
    }),
    false
  )
})

test('getRfidPreflightWarnings notes composite layout for double/cable profiles', () => {
  const cableProfile = getProfileById('cable-40x30')
  const warnings = getRfidPreflightWarnings({
    profileId: cableProfile.id,
    labelProfile: cableProfile,
    rfid: { tagPresent: true, paperWidthMm: 40, paperHeightMm: 20, remainingPaper: 20 },
    requestedLabelCount: 1,
  })
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /perfil composto/i)
})

test('getRfidPreflightWarnings flags single and batch supply shortfalls and ignores exact/sufficient counts', () => {
  // Single shortfall: 10 requested, 8 remaining
  const singleShortfall = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 8 },
    requestedLabelCount: 10,
  })
  assert.equal(singleShortfall.length, 1)
  assert.match(singleShortfall[0], /10 etiquetas/)
  assert.match(singleShortfall[0], /8 restantes/)

  // Batch shortfall with 0 remaining
  const zeroRemaining = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 0 },
    requestedLabelCount: 15,
  })
  assert.equal(zeroRemaining.length, 1)
  assert.match(zeroRemaining[0], /0 etiquetas restantes/)

  // Exact match: 8 requested, 8 remaining -> no warning
  const exactSupply = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 8 },
    requestedLabelCount: 8,
  })
  assert.deepEqual(exactSupply, [])
})

test('createPrintPreflightContext and getPrintPreflightWarnings remain backward-compatible when RFID is omitted', () => {
  const profile40x30Id = formatInlineCustomProfileId(40, 30, 'top', 1)
  const ctx = createPrintPreflightContext({
    canvasJson: null,
    printDirection: 'top',
    profileId: profile40x30Id,
  })
  assert.deepEqual(ctx.getWarnings({ bitmap: null, bitmapWidth: 0, bitmapHeight: 0 }), [])

  const withRfid = getPrintPreflightWarnings({
    canvasJson: null,
    printDirection: 'top',
    profileId: profile40x30Id,
    bitmap: null,
    bitmapWidth: 0,
    bitmapHeight: 0,
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 2 },
    requestedLabelCount: 5,
  })
  assert.equal(withRfid.length, 2)
})

test('PrinterPanel inline variant and PrintDialog wire RFID dimensions, refresh, and guarded inline apply-size', async () => {
  const [printerSrc, printDialogSrc] = await Promise.all([
    readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(printerSrc, /data-testid="inline-printer-rfid-size"/)
  assert.match(printerSrc, /data-testid="inline-refresh-rfid-btn"/)
  assert.match(printerSrc, /isSupplyInsufficient/)
  assert.match(printDialogSrc, /data-testid="print-dialog-apply-rfid-size-btn"/)
  assert.match(printDialogSrc, /!bitmapLocked &&[\s\S]*?labelProfile\.type === 'simple'/)
})

test('getPrintDialogRenderProfileKey changes when profile id, canvas dimensions, or print direction changes', () => {
  const baseProfile = { id: 'simple-50x30', canvasSize: { w: 400, h: 240 } }
  const baseKey = getPrintDialogRenderProfileKey(baseProfile, 'top')

  assert.equal(baseKey, getPrintDialogRenderProfileKey({ id: 'simple-50x30', canvasSize: { w: 400, h: 240 } }, 'top'))
  assert.notEqual(baseKey, getPrintDialogRenderProfileKey({ id: 'custom-40x20-top', canvasSize: { w: 400, h: 240 } }, 'top'))
  assert.notEqual(baseKey, getPrintDialogRenderProfileKey({ id: 'simple-50x30', canvasSize: { w: 320, h: 240 } }, 'top'))
  assert.notEqual(baseKey, getPrintDialogRenderProfileKey({ id: 'simple-50x30', canvasSize: { w: 400, h: 160 } }, 'top'))
  assert.notEqual(baseKey, getPrintDialogRenderProfileKey(baseProfile, 'left'))
})

const labelUrl = new URL('../src/types/label.ts', import.meta.url).href
const printDialogScope = await createLoaderScope(
  {
    react: new URL('./helpers/react-hooks-shim.mjs', import.meta.url).href,
    'react/jsx-runtime': new URL('./helpers/react-jsx-runtime-shim.mjs', import.meta.url).href,
    'react-dom': new URL('./helpers/react-dom-shim.mjs', import.meta.url).href,
    '@mmote/niimbluelib': new URL('./helpers/niimbluelib-stub.mjs', import.meta.url).href,
    [labelUrl]: labelUrl,
    [new URL('../src/components/ui/useDialogAccessibility.ts', import.meta.url).href]: new URL(
      './helpers/dialog-a11y-shim.mjs',
      import.meta.url
    ).href,
  },
  import.meta.url
)

const { PrintDialog } = await printDialogScope.import('../src/components/printer/PrintDialog.tsx', import.meta.url)

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createPrintDialogHarness() {
  const stores = new Map()
  function renderTree(node, path = 'root') {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
      return node
    }
    if (Array.isArray(node)) {
      return node.map((child, i) => renderTree(child, `${path}.${i}`))
    }
    if (typeof node.type === 'function') {
      const key = `${path}:${node.type.name || 'anon'}`
      if (!stores.has(key)) {
        stores.set(key, { values: {}, ids: {}, effects: {}, deferEffects: true })
      }
      reactShim.__beginRender(stores.get(key))
      const rendered = node.type(node.props || {})
      return renderTree(rendered, key)
    }
    const children = Array.isArray(node.props?.children)
      ? node.props.children.map((child, i) => renderTree(child, `${path}.${i}`))
      : node.props?.children !== undefined
        ? renderTree(node.props.children, `${path}.c`)
        : node.props?.children
    return { ...node, props: { ...(node.props || {}), children } }
  }

  return {
    render(props) {
      return renderTree({ type: PrintDialog, props })
    },
    flushEffects() {
      for (const store of stores.values()) {
        reactShim.__flushEffects(store)
      }
    },
    unmount() {
      for (const store of stores.values()) {
        reactShim.__unmount(store)
      }
    },
  }
}

function collectNodes(node, predicate, out = []) {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return out
  }
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.props?.children !== undefined) {
    collectNodes(node.props.children, predicate, out)
  }
  return out
}

function getTextContent(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(getTextContent).join('')
  return getTextContent(node.props?.children)
}

function makeBitmap(w, h, fillByte) {
  const bitmap = new Uint8Array(w * h)
  bitmap.fill(fillByte)
  return { bitmap, w, h }
}

function makeBaseTemplate(profileId) {
  return {
    id: 'tpl-rfid-test',
    name: 'Etiqueta RFID',
    mode: 'canvas',
    label_profile: profileId,
    display_orientation: 'landscape',
    canvas_json: null,
    html: null,
    density: 3,
    variables: [{ name: 'ITEM', default: 'A1' }],
  }
}

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve()
  }
}

test('PrintDialog single mode disables canPrint immediately on profile change, ignores stale renders, and prints fresh bitmap', async () => {
  const profile50x30 = getProfileById('simple-50x30')
  const profile40x20 = getProfileById(formatInlineCustomProfileId(40, 20, 'top', 1))
  const profile30x15 = getProfileById(formatInlineCustomProfileId(30, 15, 'top', 1))

  const scheduledTimers = []
  const origSetTimeout = globalThis.setTimeout
  const origClearTimeout = globalThis.clearTimeout
  globalThis.setTimeout = (fn) => {
    const entry = { fn, cleared: false }
    scheduledTimers.push(entry)
    return entry
  }
  globalThis.clearTimeout = (entry) => {
    if (entry && typeof entry === 'object') entry.cleared = true
  }

  const pendingRenders = []
  const submittedPrints = []
  const onRenderRow = (vars) => {
    const deferred = createDeferred()
    pendingRenders.push({ vars, deferred })
    return deferred.promise
  }
  const harness = createPrintDialogHarness()

  try {
    const makeProps = (profile, overrides = {}) => ({
      template: makeBaseTemplate(profile.id),
      currentBitmap: makeBitmap(profile50x30.canvasSize.w, profile50x30.canvasSize.h, 1).bitmap,
      bitmapWidth: profile50x30.canvasSize.w,
      bitmapHeight: profile50x30.canvasSize.h,
      labelProfile: profile,
      printerStatus: { connected: true, connecting: false, printerName: 'B1', transport: 'ble' },
      printerTelemetry: {
        rfid: {
          tagPresent: true,
          paperWidthMm: 40,
          paperHeightMm: 20,
          remainingPaper: 50,
          consumablesType: 1,
        },
      },
      initialVariableValues: { ITEM: 'A1' },
      onRenderRow,
      onPrint: async (_vars, _opts, reviewedContent) => {
        submittedPrints.push(reviewedContent)
      },
      onClose: () => {},
      ...overrides,
    })

    const getPrintButton = (tree) => {
      const buttons = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n).trim() === 'Imprimir')
      assert.equal(buttons.length, 1, 'Expected single Imprimir button')
      return buttons[0]
    }

    // 1. Initial mount with 50x30 profile
    let tree = harness.render(makeProps(profile50x30))
    harness.flushEffects()
    assert.equal(scheduledTimers.length, 1)
    scheduledTimers[0].fn()
    assert.equal(pendingRenders.length, 1)
    pendingRenders[0].deferred.resolve(makeBitmap(400, 240, 11))
    await flushMicrotasks()

    tree = harness.render(makeProps(profile50x30))
    assert.equal(getPrintButton(tree).props.disabled, false, 'canPrint should be true after initial render')

    // 2. Profile updates to 40x20 while mounted: MUST disable Imprimir on the very first render (before effects)
    tree = harness.render(makeProps(profile40x20))
    assert.equal(getPrintButton(tree).props.disabled, true, 'canPrint must become false immediately on first render after profile change')

    // Flush effects -> schedules 40x20 render
    harness.flushEffects()
    assert.equal(scheduledTimers.length, 2)
    scheduledTimers[1].fn()
    assert.equal(pendingRenders.length, 2)

    // 3. Rapid second profile change to 30x15 before 40x20 resolves
    tree = harness.render(makeProps(profile30x15))
    assert.equal(getPrintButton(tree).props.disabled, true)
    harness.flushEffects()
    assert.equal(scheduledTimers.length, 3)
    scheduledTimers[2].fn()
    assert.equal(pendingRenders.length, 3)

    // Stale 40x20 render resolves first -> must be ignored and keep canPrint false
    pendingRenders[1].deferred.resolve(makeBitmap(320, 160, 22))
    await flushMicrotasks()
    tree = harness.render(makeProps(profile30x15))
    assert.equal(getPrintButton(tree).props.disabled, true, 'Stale profile render must not enable canPrint')

    // Latest 30x15 render resolves -> enables Imprimir and submits fresh 30x15 bitmap
    pendingRenders[2].deferred.resolve(makeBitmap(240, 120, 33))
    await flushMicrotasks()
    tree = harness.render(makeProps(profile30x15))
    const printBtn = getPrintButton(tree)
    assert.equal(printBtn.props.disabled, false, 'canPrint should re-enable once latest profile bitmap resolves')

    await printBtn.props.onClick()
    assert.equal(submittedPrints.length, 1)
    assert.equal(submittedPrints[0].width, 240)
    assert.equal(submittedPrints[0].height, 120)
    assert.equal(submittedPrints[0].bitmap[0], 33)

    // 4. bitmapLocked reviews remain printable without triggering onRenderRow
    const lockedHarness = createPrintDialogHarness()
    const lockedRenderCountBefore = pendingRenders.length
    let lockedTree = lockedHarness.render(makeProps(profile50x30, { bitmapLocked: true }))
    lockedHarness.flushEffects()
    assert.equal(getPrintButton(lockedTree).props.disabled, false)
    lockedTree = lockedHarness.render(makeProps(profile40x20, { bitmapLocked: true }))
    lockedHarness.flushEffects()
    assert.equal(getPrintButton(lockedTree).props.disabled, false)
    assert.equal(pendingRenders.length, lockedRenderCountBefore)
    lockedHarness.unmount()
  } finally {
    harness.unmount()
    globalThis.setTimeout = origSetTimeout
    globalThis.clearTimeout = origClearTimeout
  }
})

test('PrintDialog batch mode invalidates caches on profile change, cancels in-flight renders, and preserves row selections and carousel index', async () => {
  const profile50x30 = getProfileById('simple-50x30')
  const profile40x20 = getProfileById(formatInlineCustomProfileId(40, 20, 'top', 1))
  const profile30x15 = getProfileById(formatInlineCustomProfileId(30, 15, 'top', 1))
  const printRows = [{ ITEM: 'R1' }, { ITEM: 'R2' }, { ITEM: 'R3' }]

  const renderCalls = []
  const submittedBatches = []
  let activeProfileId = profile50x30.id
  const onRenderRow = (vars) => {
    const deferred = createDeferred()
    renderCalls.push({ profileId: activeProfileId, item: vars.ITEM, deferred })
    return deferred.promise
  }
  const harness = createPrintDialogHarness()

  try {
    const makeProps = (profile) => {
      activeProfileId = profile.id
      return {
        template: makeBaseTemplate(profile.id),
        currentBitmap: null,
        bitmapWidth: profile.canvasSize.w,
        bitmapHeight: profile.canvasSize.h,
        labelProfile: profile,
        printRows,
        batchRenderConcurrency: 3,
        printerStatus: { connected: true, connecting: false, printerName: 'B1', transport: 'ble' },
        onRenderRow,
        onPrint: async () => {},
        onBatchPrint: async (rows) => {
          submittedBatches.push(rows)
        },
        onClose: () => {},
      }
    }

    const getBatchPrintButton = (tree) => {
      const buttons = collectNodes(tree, (n) => n.type === 'button' && /Imprimir \d+ etiquetas?/.test(getTextContent(n)))
      assert.equal(buttons.length, 1, 'Expected single batch print button')
      return buttons[0]
    }
    const getRowCheckboxes = (tree) => collectNodes(tree, (n) => n.type === 'input' && n.props?.type === 'checkbox')
    const getExpandButton = (tree, rowNumber) => {
      const buttons = collectNodes(tree, (n) => n.type === 'button' && n.props?.['aria-label'] === `Expandir prévia da linha ${rowNumber}`)
      assert.equal(buttons.length, 1, `Expected expand button for row ${rowNumber}`)
      return buttons[0]
    }
    const getRowPreviewButton = (tree, rowNumber) => {
      const buttons = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n).includes(`Linha ${rowNumber}:`))
      assert.equal(buttons.length, 1, `Expected preview button for row ${rowNumber}`)
      return buttons[0]
    }

    // 1. Initial mount with 50x30 profile renders all 3 selected rows
    let tree = harness.render(makeProps(profile50x30))
    harness.flushEffects()
    assert.equal(renderCalls.length, 3)
    for (const call of renderCalls) {
      call.deferred.resolve(makeBitmap(400, 240, 10))
    }
    await flushMicrotasks()

    tree = harness.render(makeProps(profile50x30))
    assert.equal(getBatchPrintButton(tree).props.disabled, false)

    // 2. Uncheck row 2 (index 1) and move carousel to row 2 (index 1)
    getRowCheckboxes(tree)[1].props.onChange()
    getRowPreviewButton(tree, 2).props.onClick()
    tree = harness.render(makeProps(profile50x30))
    harness.flushEffects()
    assert.deepEqual(
      getRowCheckboxes(tree).map((cb) => cb.props.checked),
      [true, false, true]
    )
    assert.equal(getExpandButton(tree, 2).props.disabled, false)

    // 3. Profile changes to 40x20: first render MUST immediately disable printing and hide stale carousel preview
    // while preserving selectedRowIndices ({0, 2}) and carouselIndex (1)
    tree = harness.render(makeProps(profile40x20))
    assert.equal(
      getBatchPrintButton(tree).props.disabled,
      true,
      'Batch canPrint must become false immediately on first render after profile change'
    )
    assert.equal(getExpandButton(tree, 2).props.disabled, true, 'Stale carousel preview must be cleared immediately on profile change')
    assert.deepEqual(
      getRowCheckboxes(tree).map((cb) => cb.props.checked),
      [true, false, true],
      'Row selections must be preserved when labelProfile changes'
    )

    // Flush effects -> triggers carousel render for unselected row 2 AND batch prep for selected rows 1 & 3
    const callsBefore40x20 = renderCalls.length
    harness.flushEffects()
    const calls40x20 = renderCalls.slice(callsBefore40x20)
    assert.deepEqual(
      calls40x20.map((c) => c.item).sort(),
      ['R1', 'R2', 'R3'],
      'Should re-render unselected active carousel row and all selected batch rows for new profile'
    )

    // 4. Rapid second profile change to 30x15 before 40x20 renders finish
    tree = harness.render(makeProps(profile30x15))
    assert.equal(getBatchPrintButton(tree).props.disabled, true)
    const callsBefore30x15 = renderCalls.length
    harness.flushEffects()
    const calls30x15 = renderCalls.slice(callsBefore30x15)
    assert.deepEqual(calls30x15.map((c) => c.item).sort(), ['R1', 'R2', 'R3'])

    // Stale 40x20 renders resolve -> must be discarded by cancelled batch prep and incremented carousel request id
    for (const call of calls40x20) {
      call.deferred.resolve(makeBitmap(320, 160, 20))
    }
    await flushMicrotasks()
    tree = harness.render(makeProps(profile30x15))
    assert.equal(getBatchPrintButton(tree).props.disabled, true, 'Stale batch renders must not enable printing')
    assert.equal(getExpandButton(tree, 2).props.disabled, true, 'Stale carousel render must not populate preview')

    // Latest 30x15 renders resolve -> re-enables printing and carousel preview with fresh bitmaps
    for (const call of calls30x15) {
      call.deferred.resolve(makeBitmap(240, 120, 30))
    }
    await flushMicrotasks()
    tree = harness.render(makeProps(profile30x15))
    const batchPrintBtn = getBatchPrintButton(tree)
    assert.equal(batchPrintBtn.props.disabled, false, 'Batch canPrint should re-enable once fresh bitmaps resolve')
    assert.equal(getExpandButton(tree, 2).props.disabled, false, 'Unselected carousel row should have fresh preview')
    assert.deepEqual(
      getRowCheckboxes(tree).map((cb) => cb.props.checked),
      [true, false, true],
      'Row selections must remain preserved after re-render completes'
    )

    await batchPrintBtn.props.onClick()
    assert.equal(submittedBatches.length, 1)
    assert.equal(submittedBatches[0].length, 2)
    assert.deepEqual(
      submittedBatches[0].map((r) => r.variables.ITEM),
      ['R1', 'R3']
    )
    assert.deepEqual(
      submittedBatches[0].map((r) => [r.width, r.height, r.bitmap[0]]),
      [
        [240, 120, 30],
        [240, 120, 30],
      ]
    )
  } finally {
    harness.unmount()
  }
})
