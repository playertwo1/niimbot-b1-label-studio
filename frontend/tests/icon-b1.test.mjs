import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import zlib from 'node:zlib'
import ts from 'typescript'
import { PNG_SIGNATURE, decodePng, encodePng } from '../scripts/png.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = await readFile(resolve(here, '../src/lib/icon-b1.ts'), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { iconToB1Bitmap } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

const WIDTH = 400
const HEIGHT = 240

const solid = (w, h, r, g, b, a = 255) => {
  const data = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([r, g, b, a], i * 4)
  return data
}

// Opaque black disc on a transparent background.
const disc = (size) => {
  const data = new Uint8Array(size * size * 4)
  const c = (size - 1) / 2
  const r = size * 0.45
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if ((x - c) ** 2 + (y - c) ** 2 <= r * r) data.set([0, 0, 0, 255], (y * size + x) * 4)
    }
  }
  return data
}

function blackBox(bitmap) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < bitmap.length; i++) {
    if (bitmap[i] !== 0) continue
    const x = i % WIDTH
    const y = Math.floor(i / WIDTH)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return {
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  }
}

// Minimal PNG writer for decoder tests: lets a test pick any colour type, bit depth, filter bytes or chunk.
function pngChunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

function buildPng({ width, height, bitDepth = 8, colorType, interlace = 0, raw, extra = [] }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = bitDepth
  ihdr[9] = colorType
  ihdr[12] = interlace
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    ...extra.map(([type, data]) => pngChunk(type, data)),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

// Forward filter, one filter type per row, so the decoder must undo all five.
function filterRows(types, pixels, width, height, bpp) {
  const stride = width * bpp
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = types[y]
    for (let x = 0; x < stride; x++) {
      const cur = pixels[y * stride + x]
      const a = x >= bpp ? pixels[y * stride + x - bpp] : 0
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const c = x >= bpp && y > 0 ? pixels[(y - 1) * stride + x - bpp] : 0
      const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][types[y]]
      raw[y * (stride + 1) + 1 + x] = (cur - predictor) & 0xff
    }
  }
  return raw
}

test('PNG round trip gives back grey as R=G=B with A=255, and RGBA unchanged', () => {
  const grey = Uint8Array.from([0, 64, 128, 255, 10, 20])
  const back = decodePng(encodePng(3, 2, 1, grey))
  assert.equal(back.width, 3)
  assert.equal(back.height, 2)
  const expected = new Uint8Array(6 * 4)
  grey.forEach((g, i) => expected.set([g, g, g, 255], i * 4))
  assert.deepEqual(back.rgba, expected)

  const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 8, 7, 6])
  assert.deepEqual(decodePng(encodePng(2, 2, 4, rgba)).rgba, rgba)
})

test('decodePng undoes filters 0 to 4 on different rows', () => {
  const width = 5
  const height = 5
  const pixels = new Uint8Array(width * height * 4)
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37 + (i >> 3) * 11) & 0xff
  const raw = filterRows([0, 1, 2, 3, 4], pixels, width, height, 4)
  const png = buildPng({ width, height, colorType: 6, raw })
  assert.deepEqual(decodePng(png).rgba, pixels)
})

test('decodePng expands palette entries and tRNS alpha', () => {
  const png = buildPng({
    width: 3,
    height: 1,
    colorType: 3,
    raw: Buffer.from([0, 0, 1, 2]),
    extra: [['PLTE', Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255])], ['tRNS', Buffer.from([128])]],
  })
  assert.deepEqual(decodePng(png).rgba, Uint8Array.from([255, 0, 0, 128, 0, 255, 0, 255, 0, 0, 255, 255]))
})

test('decodePng reads grey+alpha, and RGB with a colour key as transparent', () => {
  const ga = decodePng(buildPng({ width: 1, height: 1, colorType: 4, raw: Buffer.from([0, 100, 50]) }))
  assert.deepEqual(ga.rgba, Uint8Array.from([100, 100, 100, 50]))
  const rgb = decodePng(buildPng({
    width: 2,
    height: 1,
    colorType: 2,
    raw: Buffer.from([0, 1, 2, 3, 4, 5, 6]),
    extra: [['tRNS', Buffer.from([0, 1, 0, 2, 0, 3])]],
  }))
  assert.deepEqual(rgb.rgba, Uint8Array.from([1, 2, 3, 0, 4, 5, 6, 255]))
})

test('decodePng rejects bad signatures, other bit depths and interlaced files', () => {
  assert.throws(() => decodePng(Buffer.from('not a png at all')), /bad signature/)
  assert.throws(
    () => decodePng(buildPng({ width: 1, height: 1, bitDepth: 16, colorType: 0, raw: Buffer.from([0, 0, 0]) })),
    /bit depth 16/
  )
  assert.throws(
    () => decodePng(buildPng({ width: 1, height: 1, colorType: 0, interlace: 1, raw: Buffer.from([0, 0]) })),
    /interlaced/
  )
})

test('a transparent source gives an all-white 400x240 bitmap', () => {
  const { bitmap, width, height } = iconToB1Bitmap(new Uint8Array(50 * 30 * 4), 50, 30)
  assert.equal(width, 400)
  assert.equal(height, 240)
  assert.equal(bitmap.length, WIDTH * HEIGHT)
  assert.ok(bitmap.every((v) => v === 255))
})

test('output holds only 0 and 255', () => {
  const { bitmap } = iconToB1Bitmap(disc(300), 300, 300)
  assert.deepEqual([...new Set(bitmap)].sort((a, b) => a - b), [0, 255])
})

test('a 200x100 black rectangle keeps 2:1 proportion and is centred', () => {
  const box = blackBox(iconToB1Bitmap(solid(200, 100, 0, 0, 0), 200, 100).bitmap)
  assert.ok(Math.abs(box.width - 2 * box.height) <= 1, `${box.width}x${box.height}`)
  assert.ok(Math.abs(box.cx - 199.5) <= 1, `cx ${box.cx}`)
  assert.ok(Math.abs(box.cy - 119.5) <= 1, `cy ${box.cy}`)
})

test('a black disc stays round', () => {
  const box = blackBox(iconToB1Bitmap(disc(300), 300, 300).bitmap)
  assert.ok(Math.abs(box.width - box.height) <= 1, `${box.width}x${box.height}`)
})

test('ink stays inside the 16 px margin, and columns 0..7 and 392..399 stay white', () => {
  const sources = [
    [disc(300), 300, 300],
    [solid(200, 100, 0, 0, 0), 200, 100],
    [solid(1000, 10, 0, 0, 0), 1000, 10],
    [solid(7, 900, 0, 0, 0), 7, 900],
  ]
  for (const [data, w, h] of sources) {
    const { bitmap } = iconToB1Bitmap(data, w, h)
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (bitmap[y * WIDTH + x] !== 0) continue
        const inside = x >= 24 && x <= 375 && y >= 16 && y <= 223
        assert.ok(inside, `black at column ${x}, row ${y} for ${w}x${h}`)
      }
      for (const x of [...Array(8).keys(), ...Array.from({ length: 8 }, (_, i) => 392 + i)]) {
        assert.equal(bitmap[y * WIDTH + x], 255, `column ${x} row ${y}`)
      }
    }
  }
})

test('threshold is 128: grey 127 composites to black and grey 129 to white', () => {
  const dark = iconToB1Bitmap(solid(352, 208, 127, 127, 127), 352, 208).bitmap
  const light = iconToB1Bitmap(solid(352, 208, 129, 129, 129), 352, 208).bitmap
  assert.equal(dark.filter((v) => v === 0).length, 352 * 208)
  assert.equal(new Set(light).size, 1)
  assert.equal(light[120 * WIDTH + 200], 255)
})
