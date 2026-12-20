import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import React from 'react'
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const printDialogSource = await readFile(
  new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
  'utf8',
)

// Extract the self-contained pure helpers and BatchRowSelectionList from PrintDialog.tsx
// so unit tests execute the actual implementation directly.
const helpersStart = printDialogSource.indexOf('export interface ClearableCanvas')
const helpersEnd = printDialogSource.indexOf('function sameVariableValues(')
assert.ok(helpersStart > 0 && helpersEnd > helpersStart, 'Expected batch preview helpers and BatchRowSelectionList in PrintDialog.tsx')

const extractedBlock = `
interface BatchRowSelectionListProps {
  rowSummaries: readonly string[]
  selectedRowIndices: ReadonlySet<number>
  carouselIndex: number
  printing: boolean
  onSelectRow: (index: number) => void
  onToggleRow: (index: number) => void
}
export function loadModule(React: any, memo: any) {
${printDialogSource.slice(helpersStart, helpersEnd).replaceAll('export interface ', 'interface ').replaceAll('export function ', 'function ')}
  return {
    clearCarouselCanvas,
    isActiveCarouselLoading,
    canExpandBatchPreview,
    getNextExpandedState,
    BatchRowSelectionList,
  }
}
`

const compiledHelpers = transpileModule(extractedBlock, {
  compilerOptions: {
    module: ModuleKind.ES2022,
    target: ScriptTarget.ES2022,
    jsx: JsxEmit.React,
  },
}).outputText

const { loadModule } = await import(
  `data:text/javascript;base64,${Buffer.from(compiledHelpers).toString('base64')}`,
)

const {
  clearCarouselCanvas,
  isActiveCarouselLoading,
  canExpandBatchPreview,
  getNextExpandedState,
  BatchRowSelectionList,
} = loadModule(React, React.memo)

test('BatchRowSelectionList separates row preview button from print checkbox with independent handlers and a11y attributes', () => {
  const selectedCalls = []
  const toggledCalls = []
  const selectedRowIndices = new Set([0, 2])

  const tree = BatchRowSelectionList.type({
    rowSummaries: ['ITEM=Cabo A', 'ITEM=Cabo B', 'ITEM=Cabo C'],
    selectedRowIndices,
    carouselIndex: 1,
    printing: false,
    onSelectRow: (i) => selectedCalls.push(i),
    onToggleRow: (i) => toggledCalls.push(i),
  })

  assert.equal(tree.type, 'div')
  const rows = React.Children.toArray(tree.props.children)
  assert.equal(rows.length, 3)

  rows.forEach((rowElement, i) => {
    // Must be a container div, never a wrapping <label>
    assert.equal(rowElement.type, 'div')
    assert.equal(rowElement.props.onClick, undefined)

    const [checkbox, previewButton] = React.Children.toArray(rowElement.props.children)

    // Independent checkbox control
    assert.equal(checkbox.type, 'input')
    assert.equal(checkbox.props.type, 'checkbox')
    assert.equal(checkbox.props['aria-label'], `Selecionar linha ${i + 1} para impressão`)
    assert.equal(checkbox.props.checked, selectedRowIndices.has(i))
    assert.equal(checkbox.props.disabled, false)
    assert.match(checkbox.props.className, /focus-visible:ring-blue-400/)

    // Independent sibling preview button
    assert.equal(previewButton.type, 'button')
    assert.equal(previewButton.props.type, 'button')
    assert.equal(previewButton.props['aria-current'], i === 1 ? 'true' : undefined)
    assert.equal(previewButton.props.disabled, false)
    assert.match(previewButton.props.className, /focus-visible:ring-blue-400/)
  })

  // Clicking row 2's preview button updates carousel selection without toggling checkbox
  const [, row2Button] = React.Children.toArray(rows[2].props.children)
  row2Button.props.onClick()
  assert.deepEqual(selectedCalls, [2])
  assert.deepEqual(toggledCalls, [])

  // Toggling row 1's checkbox updates selected rows without changing carousel index
  const [row1Checkbox] = React.Children.toArray(rows[1].props.children)
  row1Checkbox.props.onChange()
  assert.deepEqual(selectedCalls, [2])
  assert.deepEqual(toggledCalls, [1])
})

test('isActiveCarouselLoading shows loading for selected rows while batchPreparing is active and hides when ready or errored', () => {
  const readyEntry = { bitmap: new Uint8Array([0, 255]), w: 2, h: 1 }

  // Selected row still being rendered by prepareBatchRows -> loading overlay visible
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: undefined,
      carouselLoading: false,
      isSelectedRow: true,
      batchPreparing: true,
      batchError: null,
    }),
    true,
  )

  // Selected row once bitmap is ready -> loading overlay hidden
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: readyEntry,
      carouselLoading: false,
      isSelectedRow: true,
      batchPreparing: true,
      batchError: null,
    }),
    false,
  )

  // Selected row when batch preparation failed -> loading overlay hidden
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: undefined,
      carouselLoading: false,
      isSelectedRow: true,
      batchPreparing: true,
      batchError: 'Falha ao renderizar linha 2',
    }),
    false,
  )

  // Selected row when batch preparation finished without producing a bitmap -> not loading
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: undefined,
      carouselLoading: false,
      isSelectedRow: true,
      batchPreparing: false,
      batchError: null,
    }),
    false,
  )

  // Unselected row loading on demand -> loading overlay visible
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: undefined,
      carouselLoading: true,
      isSelectedRow: false,
      batchPreparing: false,
      batchError: null,
    }),
    true,
  )

  // Unselected row not loading (e.g. failed) -> loading overlay hidden
  assert.equal(
    isActiveCarouselLoading({
      activeCarouselEntry: undefined,
      carouselLoading: false,
      isSelectedRow: false,
      batchPreparing: true,
      batchError: null,
    }),
    false,
  )
})

test('clearCarouselCanvas clears existing 2D context pixels before resetting canvas dimensions and inline styles', () => {
  const clearCalls = []
  const mockCanvas = {
    width: 400,
    height: 240,
    style: { width: '400px', height: '240px' },
    getContext(id) {
      assert.equal(id, '2d')
      return {
        clearRect: (x, y, w, h) => clearCalls.push({ x, y, w, h }),
      }
    },
  }

  clearCarouselCanvas(mockCanvas)

  assert.deepEqual(clearCalls, [{ x: 0, y: 0, w: 400, h: 240 }])
  assert.equal(mockCanvas.width, 0)
  assert.equal(mockCanvas.height, 0)
  assert.equal(mockCanvas.style.width, '')
  assert.equal(mockCanvas.style.height, '')

  // Gracefully resets dimensions even if 2D context is unavailable
  const noCtxCanvas = {
    width: 120,
    height: 60,
    style: { width: '120px', height: '60px' },
    getContext: () => null,
  }
  clearCarouselCanvas(noCtxCanvas)
  assert.equal(noCtxCanvas.width, 0)
  assert.equal(noCtxCanvas.height, 0)
  assert.equal(noCtxCanvas.style.width, '')
  assert.equal(noCtxCanvas.style.height, '')
})

test('canExpandBatchPreview and getNextExpandedState block opening ExpandedBitmapDialog when no bitmap is ready and always allow closing', () => {
  const readyEntry = { bitmap: new Uint8Array([0]), w: 1, h: 1 }

  assert.equal(canExpandBatchPreview(undefined), false)
  assert.equal(canExpandBatchPreview(null), false)
  assert.equal(canExpandBatchPreview(readyEntry), true)

  // Batch mode: cannot open without activeCarouselEntry
  assert.equal(
    getNextExpandedState({
      expanded: false,
      isBatchMode: true,
      activeCarouselEntry: undefined,
      reviewBitmap: new Uint8Array([0]),
    }),
    false,
  )

  // Batch mode: opens when activeCarouselEntry is ready
  assert.equal(
    getNextExpandedState({
      expanded: false,
      isBatchMode: true,
      activeCarouselEntry: readyEntry,
      reviewBitmap: null,
    }),
    true,
  )

  // Always allows closing when already expanded
  assert.equal(
    getNextExpandedState({
      expanded: true,
      isBatchMode: true,
      activeCarouselEntry: undefined,
      reviewBitmap: null,
    }),
    false,
  )

  // Single-label mode preserves gating on reviewBitmap
  assert.equal(
    getNextExpandedState({
      expanded: false,
      isBatchMode: false,
      activeCarouselEntry: undefined,
      reviewBitmap: null,
    }),
    false,
  )
  assert.equal(
    getNextExpandedState({
      expanded: false,
      isBatchMode: false,
      activeCarouselEntry: undefined,
      reviewBitmap: new Uint8Array([0]),
    }),
    true,
  )
})

test('PrintDialog wires canvas clearing, derived loading overlay, expand button gating, unavailable state, and modal auto-close', () => {
  // Canvas effect clears carouselCanvasRef when activeCarouselEntry is absent
  assert.match(
    printDialogSource,
    /\/\/ Draw carousel bitmap onto canvas[\s\S]*?if \(!activeCarouselEntry\) \{\s*clearCarouselCanvas\(carouselCanvasRef\.current\)\s*return\s*\}/,
  )

  // Expanded modal auto-closes if activeCarouselEntry becomes unavailable while open
  assert.match(
    printDialogSource,
    /\/\/ Expanded modal: carousel bitmap[\s\S]*?if \(!activeCarouselEntry\) \{\s*setExpanded\(false\)\s*return\s*\}/,
  )
  assert.match(
    printDialogSource,
    /\{expanded && \(!isBatchMode \|\| batchPreviewReady\) && \(\s*<ExpandedBitmapDialog/,
  )

  // Batch preview button is disabled when !batchPreviewReady, conditionally applies cursor-zoom-in,
  // and shows Gerando prévia… or Prévia indisponível inside the preview frame
  assert.match(
    printDialogSource,
    /<button[\s\S]*?disabled=\{!batchPreviewReady\}[\s\S]*?batchPreviewReady \? 'cursor-zoom-in' : 'cursor-default'[\s\S]*?aria-label=\{`Expandir prévia da linha \$\{carouselIndex \+ 1\}`\}/,
  )
  assert.match(
    printDialogSource,
    /\{activeCarouselLoading \? \([\s\S]*?Gerando prévia…[\s\S]*?\) : !batchPreviewReady \? \([\s\S]*?Prévia indisponível[\s\S]*?\) : null\}/,
  )
})
