import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { computeLayerDropReorder } from '../src/components/designer/layerPanelUtils.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

function applyReorder(nodes, move) {
  if (!move) return [...nodes]
  const next = [...nodes]
  const [moved] = next.splice(move.fromIndex, 1)
  next.splice(move.toIndex, 0, moved)
  return next
}

test('computeLayerDropReorder places downward drags on the exact side of the drop indicator', () => {
  // nodes: [A, B, C, D] -> displayed: [D(0), C(1), B(2), A(3)]
  const nodes = ['A', 'B', 'C', 'D']

  // Drag D(0) to top half of B(2) -> displayed: [C, D, B, A] -> nodes: [A, B, D, C]
  const downTop = computeLayerDropReorder(nodes.length, 0, 2, 'top')
  assert.deepEqual(downTop, { fromIndex: 3, toIndex: 2 })
  assert.deepEqual(applyReorder(nodes, downTop).reverse(), ['C', 'D', 'B', 'A'])

  // Drag D(0) to bottom half of B(2) -> displayed: [C, B, D, A] -> nodes: [A, D, B, C]
  const downBottom = computeLayerDropReorder(nodes.length, 0, 2, 'bottom')
  assert.deepEqual(downBottom, { fromIndex: 3, toIndex: 1 })
  assert.deepEqual(applyReorder(nodes, downBottom).reverse(), ['C', 'B', 'D', 'A'])

  // Drag D(0) to bottom half of A(3) -> displayed: [C, B, A, D] -> nodes: [D, A, B, C]
  const downToEnd = computeLayerDropReorder(nodes.length, 0, 3, 'bottom')
  assert.deepEqual(downToEnd, { fromIndex: 3, toIndex: 0 })
  assert.deepEqual(applyReorder(nodes, downToEnd).reverse(), ['C', 'B', 'A', 'D'])
})

test('computeLayerDropReorder places upward drags on the exact side of the drop indicator', () => {
  // nodes: [A, B, C, D] -> displayed: [D(0), C(1), B(2), A(3)]
  const nodes = ['A', 'B', 'C', 'D']

  // Drag A(3) to top half of C(1) -> displayed: [D, A, C, B] -> nodes: [B, C, A, D]
  const upTop = computeLayerDropReorder(nodes.length, 3, 1, 'top')
  assert.deepEqual(upTop, { fromIndex: 0, toIndex: 2 })
  assert.deepEqual(applyReorder(nodes, upTop).reverse(), ['D', 'A', 'C', 'B'])

  // Drag A(3) to bottom half of C(1) -> displayed: [D, C, A, B] -> nodes: [B, A, C, D]
  const upBottom = computeLayerDropReorder(nodes.length, 3, 1, 'bottom')
  assert.deepEqual(upBottom, { fromIndex: 0, toIndex: 1 })
  assert.deepEqual(applyReorder(nodes, upBottom).reverse(), ['D', 'C', 'A', 'B'])

  // Drag A(3) to top half of D(0) -> displayed: [A, D, C, B] -> nodes: [B, C, D, A]
  const upToStart = computeLayerDropReorder(nodes.length, 3, 0, 'top')
  assert.deepEqual(upToStart, { fromIndex: 0, toIndex: 3 })
  assert.deepEqual(applyReorder(nodes, upToStart).reverse(), ['A', 'D', 'C', 'B'])
})

test('computeLayerDropReorder returns null for adjacent neighbor no-op edges and self drops', () => {
  // Dragging D(0) to top of C(1) keeps D above C -> no-op
  assert.equal(computeLayerDropReorder(4, 0, 1, 'top'), null)
  // Dragging C(1) to bottom of D(0) keeps C below D -> no-op
  assert.equal(computeLayerDropReorder(4, 1, 0, 'bottom'), null)
  // Dragging C(1) to top of B(2) keeps C above B -> no-op
  assert.equal(computeLayerDropReorder(4, 1, 2, 'top'), null)
  // Dragging B(2) to bottom of C(1) keeps B below C -> no-op
  assert.equal(computeLayerDropReorder(4, 2, 1, 'bottom'), null)
  // Dropping onto self -> no-op
  assert.equal(computeLayerDropReorder(4, 1, 1, 'top'), null)
  assert.equal(computeLayerDropReorder(4, 1, 1, 'bottom'), null)
  // Single item -> no-op
  assert.equal(computeLayerDropReorder(1, 0, 0, 'top'), null)
})

test('LayerPanel wires onMoveToFront/onMoveToBack, disables boundary buttons, and localizes pt-BR labels', async () => {
  const src = await readFile(new URL('../src/components/designer/LayerPanel.tsx', import.meta.url), 'utf8')

  assert.equal(typeof ptBR.layerPanel.moveToFront, 'string')
  assert.equal(typeof ptBR.layerPanel.moveToBack, 'string')

  assert.match(src, /onMoveToFront,[\s\S]*?onMoveToBack,/)
  assert.match(
    src,
    /aria-label=\{`\$\{ptBR\.layerPanel\.moveToFront\}: \$\{layerLabel\}`\}[\s\S]*?disabled=\{isFirst\}[\s\S]*?onClick=\{\(\) => onMoveToFront\(node\.id\)\}/
  )
  assert.match(
    src,
    /aria-label=\{`\$\{ptBR\.layerPanel\.moveUp\}: \$\{layerLabel\}`\}[\s\S]*?disabled=\{isFirst\}[\s\S]*?onClick=\{\(\) => onMoveForward\(node\.id\)\}/
  )
  assert.match(
    src,
    /aria-label=\{`\$\{ptBR\.layerPanel\.moveDown\}: \$\{layerLabel\}`\}[\s\S]*?disabled=\{isLast\}[\s\S]*?onClick=\{\(\) => onMoveBackward\(node\.id\)\}/
  )
  assert.match(
    src,
    /aria-label=\{`\$\{ptBR\.layerPanel\.moveToBack\}: \$\{layerLabel\}`\}[\s\S]*?disabled=\{isLast\}[\s\S]*?onClick=\{\(\) => onMoveToBack\(node\.id\)\}/
  )
  assert.match(src, /disabled:opacity-40 disabled:cursor-not-allowed/)
  assert.match(src, /focus-visible:ring-2 focus-visible:ring-blue-400/)
})

test('LabelCanvas emits onNodesChange synchronously on node updates and App wires setCanvasNodes directly', async () => {
  const canvasSrc = await readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8')
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.match(canvasSrc, /onNodesChange\?:\s*\(nodes:\s*NodeConfig\[\]\)\s*=>\s*void/)
  assert.match(canvasSrc, /const onNodesChangeRef = useRef\(onNodesChange\)/)
  assert.match(canvasSrc, /useEffect\(\(\) => \{\s*onNodesChangeRef\.current\?\.\(nodes\)\s*\}, \[nodes\]\)/)

  assert.match(appSrc, /onNodesChange=\{setCanvasNodes\}/)
  const handleCanvasChangeBlock = appSrc.match(/const handleCanvasChange = useCallback\([\s\S]*?\n {2}\}, \[/)
  assert.ok(handleCanvasChangeBlock, 'expected handleCanvasChange callback in App.tsx')
  assert.doesNotMatch(handleCanvasChangeBlock[0], /setCanvasNodes\(/)
})

test('consecutive layer reorders operate on the updated node order without stale indices', () => {
  // nodes: [A, B, C, D] -> displayed: [D(0), C(1), B(2), A(3)]
  let nodes = ['A', 'B', 'C', 'D']

  // First drag: D(0) to bottom of C(1) -> displayed: [C, D, B, A] -> nodes: [A, B, D, C]
  const firstMove = computeLayerDropReorder(nodes.length, 0, 1, 'bottom')
  assert.deepEqual(firstMove, { fromIndex: 3, toIndex: 2 })
  nodes = applyReorder(nodes, firstMove)
  assert.deepEqual(nodes, ['A', 'B', 'D', 'C'])

  // Immediate second drag on updated order: D(1) to bottom of A(3) -> displayed: [C, B, A, D] -> nodes: [D, A, B, C]
  const secondMove = computeLayerDropReorder(nodes.length, 1, 3, 'bottom')
  assert.deepEqual(secondMove, { fromIndex: 2, toIndex: 0 })
  nodes = applyReorder(nodes, secondMove)
  assert.deepEqual(nodes, ['D', 'A', 'B', 'C'])
})
