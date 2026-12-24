import test from 'node:test'
import assert from 'node:assert/strict'
import { getLabelAreas } from '../src/lib/label-areas.ts'
import { insertBackground, insertFrame, isDecorationId, placeInAreas } from '../src/lib/decoration-layers.ts'
import { getProfileById } from '../src/types/label.ts'

const simple = getProfileById('simple-50x30')
const double = getProfileById('double-30x15')
const cable = getProfileById('cable-40x30')

const rect = (id, x = 0, y = 0) => ({
  id,
  type: 'rect',
  x,
  y,
  width: 10,
  height: 10,
  rotation: 0,
  fill: '',
  stroke: '#000',
  strokeWidth: 1,
})
const ids = (nodes) => nodes.map((n) => n.id)

test('áreas: simple é o canvas inteiro nas duas orientações', () => {
  assert.deepEqual(getLabelAreas(simple, 'landscape'), [{ x: 0, y: 0, width: 400, height: 240 }])
  assert.deepEqual(getLabelAreas(simple, 'portrait'), [{ x: 0, y: 0, width: 240, height: 400 }])
})

test('áreas: double empilha em paisagem (top) e fica lado a lado em retrato (left)', () => {
  assert.deepEqual(getLabelAreas(double, 'landscape'), [
    { x: 0, y: 0, width: 240, height: 120 },
    { x: 0, y: 120, width: 240, height: 120 },
  ])
  // canvas quadrado: retrato troca a direção de impressão para 'left'
  assert.deepEqual(getLabelAreas(double, 'portrait'), [
    { x: 0, y: 0, width: 120, height: 240 },
    { x: 120, y: 0, width: 120, height: 240 },
  ])
})

test('áreas: cable não inclui a haste', () => {
  assert.deepEqual(getLabelAreas(cable, 'landscape'), [
    { x: 0, y: 0, width: 320, height: 120 },
    { x: 0, y: 120, width: 320, height: 120 },
  ])
  assert.deepEqual(getLabelAreas(cable, 'portrait'), [
    { x: 0, y: 320, width: 120, height: 320 },
    { x: 120, y: 320, width: 120, height: 320 },
  ])
})

test('placeInAreas chama create por área e desloca os nós', () => {
  const calls = []
  const areas = getLabelAreas(double, 'landscape')
  const nodes = placeInAreas(areas, (w, h) => {
    calls.push([w, h])
    return [rect(`frame-${calls.length}`, 4, 6)]
  })
  assert.deepEqual(calls, [
    [240, 120],
    [240, 120],
  ])
  assert.deepEqual(
    nodes.map((n) => [n.x, n.y]),
    [
      [4, 6],
      [4, 126],
    ]
  )
})

test('insertBackground põe o fundo no início e substitui o anterior', () => {
  const existing = [rect('background-old'), rect('frame-a'), rect('text-1')]
  const result = insertBackground(existing, [rect('background-new')])
  assert.deepEqual(ids(result), ['background-new', 'frame-a', 'text-1'])
  assert.deepEqual(ids(existing), ['background-old', 'frame-a', 'text-1'])
})

test('insertFrame entra depois dos fundos e antes do resto', () => {
  const existing = [rect('background-1'), rect('text-1'), rect('text-2')]
  const result = insertFrame(existing, [rect('frame-x'), rect('frame-y')])
  assert.deepEqual(ids(result), ['background-1', 'frame-x', 'frame-y', 'text-1', 'text-2'])
  assert.deepEqual(ids(insertFrame([rect('text-1')], [rect('frame-x')])), ['frame-x', 'text-1'])
})

test('insertFrame garante prefixo frame- em todos os nós', () => {
  const result = insertFrame([], [rect('frame-a'), rect('outer'), rect('x1')])
  assert.deepEqual(ids(result), ['frame-a', 'frame-outer', 'frame-x1'])
  assert.ok(result.every((n) => n.id.startsWith('frame-')))
})

test('fundo inserido depois da moldura continua atrás dela', () => {
  const withFrame = insertFrame([rect('text-1')], [rect('frame-a')])
  const result = insertBackground(withFrame, [rect('background-n')])
  assert.deepEqual(ids(result), ['background-n', 'frame-a', 'text-1'])
})

test('isDecorationId', () => {
  assert.equal(isDecorationId('background-abc'), true)
  assert.equal(isDecorationId('frame-abc'), true)
  assert.equal(isDecorationId('text-abc'), false)
  assert.equal(isDecorationId('my-background-1'), false)
})
