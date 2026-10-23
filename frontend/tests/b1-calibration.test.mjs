import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const loadTs = async (file) => {
  const source = await readFile(resolve(here, '../src/lib', file), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}
const calibration = await loadTs('b1-calibration.ts')
const renderer = await loadTs('label-renderer.ts')
const require = createRequire(import.meta.url)
const QRCode = require('qrcode')

const WIDTH = 400
const HEIGHT = 240
const { bitmap, width, height } = calibration.renderB1Calibration()
const px = (x, y) => bitmap[y * WIDTH + x]
const isBlack = (x, y) => px(x, y) === 0

test('renders a 400x240 bitmap with only black and white', () => {
  assert.equal(width, 400)
  assert.equal(height, 240)
  assert.equal(bitmap.length, WIDTH * HEIGHT)
  assert.deepEqual([...new Set(bitmap)].sort((a, b) => a - b), [0, 255])
})

test('window frame is on columns 8 and 391 and rows 0 and 239, with no ink in columns 7 and 392', () => {
  for (let y = 0; y < HEIGHT; y++) {
    assert.ok(isBlack(8, y) && isBlack(391, y), `frame at row ${y}`)
    assert.equal(px(7, y), 255)
    assert.equal(px(392, y), 255)
  }
  for (let x = 8; x <= 391; x++) {
    assert.ok(isBlack(x, 0) && isBlack(x, 239), `top/bottom frame at column ${x}`)
  }
})

test('mm ticks: row 1 has a tick every 8 px, row 8 only every 40 px', () => {
  for (let x = 8; x <= 391; x++) {
    assert.equal(isBlack(x, 1), (x - 8) % 8 === 0 || x === 391, `row 1 at column ${x}`)
    assert.equal(isBlack(x, 8), (x - 8) % 40 === 0 || x === 391, `row 8 at column ${x}`)
  }
  assert.equal(px(16, 4), 0)
  assert.equal(px(16, 5), 255)
  assert.equal(px(12, 1), 255)
})

test('QR fixture is drawn and no ink falls outside columns 8..391', () => {
  const modules = QRCode.create('B1 50x30 CAL').modules
  const grid = Array.from({ length: modules.size }, (_, y) =>
    Array.from({ length: modules.size }, (_, x) => modules.get(x, y)))
  assert.equal(grid.length, 21)
  const withQr = calibration.renderB1Calibration(grid).bitmap
  assert.notDeepEqual(withQr, bitmap)
  const stray = [...withQr].filter((v, i) => v === 0 && (i % WIDTH < 8 || i % WIDTH > 391))
  assert.equal(stray.length, 0)
})

test('after prepareBitmapForB1 the 384-dot window keeps the frame and the centre cross', () => {
  const prepared = renderer.prepareBitmapForB1(bitmap, WIDTH, HEIGHT, 'top')
  assert.equal(prepared.width, 384)
  assert.equal(prepared.height, 240)
  const at = (x, y) => prepared.bitmap[y * prepared.width + x]
  assert.equal(at(0, 120), 0)
  assert.equal(at(383, 120), 0)
  assert.equal(at(191, 119), 0)
  assert.equal(at(192, 119), 0)
  assert.equal(at(191, 100), 0)
  assert.equal(at(192, 100), 0)
})
