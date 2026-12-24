import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import zlib from 'node:zlib'
import { PNG_SIGNATURE, decodePng, encodePng } from '../scripts/png.mjs'
import {
  detectSourceHasAlpha,
  iconToB1Bitmap,
  processIconForB1,
  processSampledIconForB1,
  rasterizeIconForB1,
  rasterizeSampledIconForB1,
  sampleIconForB1,
} from '../src/lib/icon-b1.ts'

const here = dirname(fileURLToPath(import.meta.url))
const source = await readFile(resolve(here, '../src/lib/icon-b1.ts'), 'utf8')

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

function blackBox(bitmap, width = WIDTH) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < bitmap.length; i++) {
    if (bitmap[i] !== 0) continue
    const x = i % width
    const y = Math.floor(i / width)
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
    extra: [
      ['PLTE', Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255])],
      ['tRNS', Buffer.from([128])],
    ],
  })
  assert.deepEqual(decodePng(png).rgba, Uint8Array.from([255, 0, 0, 128, 0, 255, 0, 255, 0, 0, 255, 255]))
})

test('decodePng reads grey+alpha, and RGB with a colour key as transparent', () => {
  const ga = decodePng(buildPng({ width: 1, height: 1, colorType: 4, raw: Buffer.from([0, 100, 50]) }))
  assert.deepEqual(ga.rgba, Uint8Array.from([100, 100, 100, 50]))
  const rgb = decodePng(
    buildPng({
      width: 2,
      height: 1,
      colorType: 2,
      raw: Buffer.from([0, 1, 2, 3, 4, 5, 6]),
      extra: [['tRNS', Buffer.from([0, 1, 0, 2, 0, 3])]],
    })
  )
  assert.deepEqual(rgb.rgba, Uint8Array.from([1, 2, 3, 0, 4, 5, 6, 255]))
})

test('decodePng rejects bad signatures, other bit depths and interlaced files', () => {
  assert.throws(() => decodePng(Buffer.from('not a png at all')), /bad signature/)
  assert.throws(() => decodePng(buildPng({ width: 1, height: 1, bitDepth: 16, colorType: 0, raw: Buffer.from([0, 0, 0]) })), /bit depth 16/)
  assert.throws(() => decodePng(buildPng({ width: 1, height: 1, colorType: 0, interlace: 1, raw: Buffer.from([0, 0]) })), /interlaced/)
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
  assert.deepEqual(
    [...new Set(bitmap)].sort((a, b) => a - b),
    [0, 255]
  )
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

test('PNG transparente mantém a área sem imagem transparente e bitmap com somente 0/255', () => {
  const rgba = new Uint8Array(2 * 2 * 4)
  rgba.set([0, 0, 0, 255], 0)
  const result = processIconForB1(rgba, 2, 2, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 4,
    objectHeight: 2,
    threshold: 128,
    thickening: 0,
  })

  assert.deepEqual([...result.rgba.slice(0, 4)], [255, 255, 255, 0])
  assert.deepEqual([...result.rgba.slice(12, 16)], [255, 255, 255, 0])
  assert.equal(result.rgba[(0 * 4 + 1) * 4 + 3], 255)
  assert.deepEqual(
    [...new Set(result.bitmap)].sort((a, b) => a - b),
    [0, 255]
  )
})

test('recorte normalizado é proporcional, centralizado e exclui pixels fora da região', () => {
  const rgba = solid(4, 2, 255, 255, 255)
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) rgba.set([0, 0, 0, 255], (y * 4 + x) * 4)
  }
  const result = processIconForB1(rgba, 4, 2, {
    crop: { x: 0, y: 0, width: 0.5, height: 1 },
    objectWidth: 8,
    objectHeight: 4,
    threshold: 128,
    thickening: 0,
  })
  const box = blackBox(result.bitmap, 8)

  assert.equal(box.width, 4)
  assert.equal(box.height, 4)
  assert.equal(box.cx, 3.5)
  assert.equal(box.cy, 1.5)
  assert.equal(result.diagnostics.inkTouchesCropEdge, true)
})

test('limiar personalizado separa 127 de 128 sem dithering', () => {
  const rgba = Uint8Array.from([127, 127, 127, 255, 128, 128, 128, 255])
  const result = processIconForB1(rgba, 2, 1, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 2,
    objectHeight: 1,
    threshold: 128,
    thickening: 0,
  })
  assert.deepEqual([...result.bitmap], [0, 255])
})

test('engrossamento usa sempre o original e cresce 0, 1 ou 2 pontos de saída', () => {
  const rgba = solid(5, 5, 255, 255, 255)
  rgba.set([0, 0, 0, 255], (2 * 5 + 2) * 4)
  const process = (thickening) =>
    processIconForB1(rgba, 5, 5, {
      crop: { x: 0, y: 0, width: 1, height: 1 },
      objectWidth: 5,
      objectHeight: 5,
      threshold: 128,
      thickening,
    })
  const thin = process(0)
  const oneDot = process(1)
  const twoDots = process(2)

  assert.equal(thin.bitmap.filter((value) => value === 0).length, 1)
  assert.equal(oneDot.bitmap.filter((value) => value === 0).length, 9)
  assert.equal(twoDots.bitmap.filter((value) => value === 0).length, 25)
})

test('diagnósticos contam redução e fechamento de vazio e detectam tinta na borda', () => {
  const rgba = solid(3, 3, 0, 0, 0)
  rgba.set([255, 255, 255, 255], (1 * 3 + 1) * 4)
  const result = processIconForB1(rgba, 3, 3, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 3,
    objectHeight: 3,
    threshold: 128,
    thickening: 1,
  })

  assert.equal(result.diagnostics.hasInk, true)
  assert.equal(result.diagnostics.inkTouchesCropEdge, true)
  assert.equal(result.diagnostics.inkTouchesOutputEdge, true)
  assert.equal(result.diagnostics.enclosedVoidsBefore, 1)
  assert.equal(result.diagnostics.enclosedVoidPixelsBefore, 1)
  assert.equal(result.diagnostics.enclosedVoidsAfter, 0)
  assert.equal(result.diagnostics.closedVoids, 1)
  assert.equal(result.diagnostics.reducedVoidPixels, 1)
})

test('diagnósticos de arte vazia e totalmente opaca são definidos e finitos', () => {
  const empty = processIconForB1(new Uint8Array(3 * 3 * 4), 3, 3, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 3,
    objectHeight: 3,
    threshold: 128,
    thickening: 2,
  })
  const opaque = processIconForB1(solid(3, 3, 0, 0, 0), 3, 3, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 3,
    objectHeight: 3,
    threshold: 128,
    thickening: 0,
  })

  assert.equal(empty.diagnostics.hasInk, false)
  assert.equal(empty.diagnostics.inkTouchesCropEdge, false)
  assert.equal(empty.diagnostics.enclosedVoidsBefore, 0)
  assert.equal(
    empty.rgba.every((value) => Number.isFinite(value)),
    true
  )
  assert.equal(opaque.diagnostics.hasInk, true)
  assert.equal(opaque.diagnostics.inkTouchesCropEdge, true)
  assert.equal(opaque.diagnostics.inkTouchesOutputEdge, true)
  assert.equal(opaque.diagnostics.enclosedVoidsAfter, 0)
})

test('disco preto preserva proporção 1:1 circular dentro de caixa retangular', () => {
  const d = disc(40)
  const result = processIconForB1(d, 40, 40, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 80,
    objectHeight: 40,
    threshold: 128,
    thickening: 0,
  })
  const box = blackBox(result.bitmap, 80)
  assert.equal(box.width, box.height)
  assert.deepEqual(
    [...new Set(result.bitmap)].sort((a, b) => a - b),
    [0, 255]
  )
})

test('reprocessamento repetido a partir do original é idempotente e não-cumulativo', () => {
  const rgba = solid(10, 10, 255, 255, 255)
  rgba.set([0, 0, 0, 255], (5 * 10 + 5) * 4)
  const opt0 = {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 10,
    objectHeight: 10,
    threshold: 128,
    thickening: 0,
  }
  const opt1 = { ...opt0, thickening: 1 }
  const opt2 = { ...opt0, thickening: 2 }

  const run1 = processIconForB1(rgba, 10, 10, opt1)
  const run2 = processIconForB1(rgba, 10, 10, opt2)
  const runReset = processIconForB1(rgba, 10, 10, opt0)
  const run1Again = processIconForB1(rgba, 10, 10, opt1)

  assert.deepEqual([...run1.bitmap], [...run1Again.bitmap])
  assert.equal(runReset.bitmap.filter((v) => v === 0).length, 1)
  assert.equal(run1.bitmap.filter((v) => v === 0).length, 9)
  assert.equal(run2.bitmap.filter((v) => v === 0).length, 25)
})

test('dimensões do raster e bitmap são exatamente iguais a objectWidth e objectHeight sem extravasar', () => {
  const rgba = solid(20, 20, 0, 0, 0)
  const result = processIconForB1(rgba, 20, 20, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 35,
    objectHeight: 17,
    threshold: 128,
    thickening: 1,
  })
  assert.equal(result.width, 35)
  assert.equal(result.height, 17)
  assert.equal(result.bitmap.length, 35 * 17)
  assert.equal(result.rgba.length, 35 * 17 * 4)
  assert.ok(result.bitmap.every((v) => v === 0 || v === 255))
})

test('rasterizeIconForB1 produz os mesmos pixels RGBA que processIconForB1 em crop, limiar e engrossamento', () => {
  const transparentRing = disc(48)
  for (let y = 16; y < 32; y++) {
    for (let x = 16; x < 32; x++) {
      transparentRing.set([200, 200, 200, 255], (y * 48 + x) * 4)
    }
  }
  const opaqueGradient = new Uint8Array(40 * 30 * 4)
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) {
      const g = Math.floor(((x + y) / 68) * 255)
      opaqueGradient.set([g, g, g, 255], (y * 40 + x) * 4)
    }
  }

  const cases = [
    {
      name: 'transparente com crop completo e thickening 0',
      src: transparentRing,
      srcW: 48,
      srcH: 48,
      options: {
        crop: { x: 0, y: 0, width: 1, height: 1 },
        objectWidth: 32,
        objectHeight: 24,
        threshold: 128,
        thickening: 0,
      },
    },
    {
      name: 'transparente com crop parcial e thickening 1',
      src: transparentRing,
      srcW: 48,
      srcH: 48,
      options: {
        crop: { x: 0.1, y: 0.15, width: 0.75, height: 0.7 },
        objectWidth: 64,
        objectHeight: 48,
        threshold: 210,
        thickening: 1,
      },
    },
    {
      name: 'opaco com limiar baixo e thickening 2',
      src: opaqueGradient,
      srcW: 40,
      srcH: 30,
      options: {
        crop: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
        objectWidth: 45,
        objectHeight: 35,
        threshold: 90,
        thickening: 2,
      },
    },
    {
      name: 'opaco com limiar alto e thickening 0',
      src: opaqueGradient,
      srcW: 40,
      srcH: 30,
      options: {
        crop: { x: 0, y: 0, width: 1, height: 1 },
        objectWidth: 20,
        objectHeight: 20,
        threshold: 220,
        thickening: 0,
      },
    },
  ]

  for (const testCase of cases) {
    const full = processIconForB1(testCase.src, testCase.srcW, testCase.srcH, testCase.options)
    const fast = rasterizeIconForB1(testCase.src, testCase.srcW, testCase.srcH, testCase.options)
    assert.equal(fast.width, full.width, `${testCase.name}: width`)
    assert.equal(fast.height, full.height, `${testCase.name}: height`)
    assert.deepEqual(fast.rgba, full.rgba, `${testCase.name}: rgba`)
    assert.equal('diagnostics' in fast, false, `${testCase.name}: should omit diagnostics`)
    assert.equal('bitmap' in fast, false, `${testCase.name}: should omit bitmap`)
  }
})

test('rasterizeIconForB1 mantém as mesmas validações de entrada de processIconForB1', () => {
  const rgba = solid(4, 4, 0, 0, 0)
  assert.throws(
    () =>
      rasterizeIconForB1(rgba, 4, 4, {
        crop: { x: 0.5, y: 0, width: 0.6, height: 1 },
        objectWidth: 4,
        objectHeight: 4,
        threshold: 128,
        thickening: 0,
      }),
    RangeError
  )
  assert.throws(
    () =>
      rasterizeIconForB1(rgba, 4, 4, {
        crop: { x: 0, y: 0, width: 1, height: 1 },
        objectWidth: 0,
        objectHeight: 4,
        threshold: 128,
        thickening: 0,
      }),
    RangeError
  )
})

test('detectSourceHasAlpha identifica transparência e valida dimensões', () => {
  const opaque = solid(4, 4, 120, 120, 120, 255)
  assert.equal(detectSourceHasAlpha(opaque, 4, 4), false)

  const withLastPixelAlpha = opaque.slice()
  withLastPixelAlpha[withLastPixelAlpha.length - 1] = 254
  assert.equal(detectSourceHasAlpha(withLastPixelAlpha, 4, 4), true)

  assert.throws(() => detectSourceHasAlpha(opaque, 0, 4), RangeError)
  assert.throws(() => detectSourceHasAlpha(opaque.subarray(0, 12), 4, 4), RangeError)
})

test('pipeline em estágios produz rgba, bitmap e diagnósticos idênticos byte a byte a processIconForB1', () => {
  const ringAlpha = disc(48)
  for (let y = 16; y < 32; y++) {
    for (let x = 16; x < 32; x++) {
      ringAlpha.set([255, 255, 255, 255], (y * 48 + x) * 4)
    }
  }
  // Semi-transparent rim to exercise alpha compositing and meanAlpha >= 128 threshold.
  for (let x = 10; x < 38; x++) {
    ringAlpha.set([64, 64, 64, 128], (6 * 48 + x) * 4)
    ringAlpha.set([64, 64, 64, 127], (41 * 48 + x) * 4)
  }

  const opaqueGradient = new Uint8Array(40 * 30 * 4)
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) {
      const g = Math.floor(((x + y) / 68) * 255)
      opaqueGradient.set([g, g, g, 255], (y * 40 + x) * 4)
    }
  }

  const boundaryGrey = Uint8Array.from([127, 127, 127, 255, 128, 128, 128, 255, 129, 129, 129, 255, 0, 0, 0, 255])

  const inputs = [
    {
      name: 'ringAlpha-full',
      src: ringAlpha,
      w: 48,
      h: 48,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      ow: 40,
      oh: 32,
    },
    {
      name: 'ringAlpha-crop',
      src: ringAlpha,
      w: 48,
      h: 48,
      crop: { x: 0.1, y: 0.15, width: 0.75, height: 0.7 },
      ow: 64,
      oh: 48,
    },
    {
      name: 'opaque-full',
      src: opaqueGradient,
      w: 40,
      h: 30,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      ow: 32,
      oh: 24,
    },
    {
      name: 'opaque-crop',
      src: opaqueGradient,
      w: 40,
      h: 30,
      crop: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
      ow: 45,
      oh: 35,
    },
    {
      name: 'boundary-grey',
      src: boundaryGrey,
      w: 4,
      h: 1,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      ow: 4,
      oh: 1,
    },
  ]

  for (const item of inputs) {
    const hasAlpha = detectSourceHasAlpha(item.src, item.w, item.h)
    const sampled = sampleIconForB1(item.src, item.w, item.h, {
      crop: item.crop,
      objectWidth: item.ow,
      objectHeight: item.oh,
      sourceHasAlpha: hasAlpha,
    })

    for (const threshold of [0, 90, 128, 210, 255]) {
      for (const thickening of [0, 1, 2]) {
        const opts = {
          crop: item.crop,
          objectWidth: item.ow,
          objectHeight: item.oh,
          threshold,
          thickening,
        }
        const direct = processIconForB1(item.src, item.w, item.h, opts)
        const staged = processSampledIconForB1(sampled, { threshold, thickening })
        const stagedRaster = rasterizeSampledIconForB1(sampled, { threshold, thickening })

        assert.equal(staged.width, direct.width, `${item.name} t=${threshold} k=${thickening}: width`)
        assert.equal(staged.height, direct.height, `${item.name} t=${threshold} k=${thickening}: height`)
        assert.deepEqual(staged.rgba, direct.rgba, `${item.name} t=${threshold} k=${thickening}: rgba`)
        assert.deepEqual(staged.bitmap, direct.bitmap, `${item.name} t=${threshold} k=${thickening}: bitmap`)
        assert.deepEqual(staged.diagnostics, direct.diagnostics, `${item.name} t=${threshold} k=${thickening}: diagnostics`)
        assert.deepEqual(stagedRaster.rgba, direct.rgba, `${item.name} t=${threshold} k=${thickening}: raster rgba`)

        if (thickening === 0) {
          assert.equal(staged.diagnostics.enclosedVoidsAfter, staged.diagnostics.enclosedVoidsBefore)
          assert.equal(staged.diagnostics.enclosedVoidPixelsAfter, staged.diagnostics.enclosedVoidPixelsBefore)
          assert.equal(staged.diagnostics.reducedVoidPixels, 0)
          assert.equal(staged.diagnostics.closedVoids, 0)
        }
      }
    }
  }
})

test('estágios individuais preservam validações e estrutura sem closure no loop BFS nem dupla varredura com thickening 0', async () => {
  const rgba = solid(4, 4, 0, 0, 0)
  assert.throws(
    () =>
      sampleIconForB1(rgba, 4, 4, {
        crop: { x: 0.5, y: 0, width: 0.6, height: 1 },
        objectWidth: 4,
        objectHeight: 4,
      }),
    RangeError
  )
  const sampled = sampleIconForB1(rgba, 4, 4, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 4,
    objectHeight: 4,
  })
  assert.throws(() => processSampledIconForB1(sampled, { threshold: 256, thickening: 0 }), RangeError)
  assert.throws(() => processSampledIconForB1(sampled, { threshold: 128, thickening: 3 }), RangeError)
  assert.throws(() => rasterizeSampledIconForB1(sampled, { threshold: -1, thickening: 0 }), RangeError)

  // Verify no per-pixel closure inside measureEnclosedWhite BFS loop.
  const measureFnMatch = source.match(/function measureEnclosedWhite[\s\S]*?\n\}/)
  assert.ok(measureFnMatch, 'measureEnclosedWhite must exist')
  assert.doesNotMatch(measureFnMatch[0], /const visit\s*=/, 'measureEnclosedWhite must not allocate per-pixel visit closure')

  // Verify thickening === 0 skips the second measureEnclosedWhite pass.
  assert.match(source, /options\.thickening === 0 \? beforeVoids : measureEnclosedWhite/)

  // Verify IconPrepareModal memoizes sampling separately from thresholding/thickening.
  const modalSource = await readFile(resolve(here, '../src/components/designer/IconPrepareModal.tsx'), 'utf8')
  assert.match(modalSource, /detectSourceHasAlpha\(/)
  assert.match(modalSource, /sampleIconForB1\(/)
  assert.match(modalSource, /processSampledIconForB1\(/)
  assert.doesNotMatch(modalSource, /processIconForB1\(/)
})

test('regressão de desempenho: ajustes de limiar e engrossamento em PNG 2048x2048 ficam bem abaixo do orçamento de 16.67 ms', () => {
  const size = 2048
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255)
  const c = (size - 1) / 2
  const rOuter2 = (size * 0.42) ** 2
  const rInner2 = (size * 0.22) ** 2
  for (let y = 0; y < size; y++) {
    const dy2 = (y - c) ** 2
    for (let x = 0; x < size; x++) {
      const d2 = (x - c) ** 2 + dy2
      if (d2 <= rOuter2 && d2 >= rInner2) {
        const o = (y * size + x) * 4
        rgba[o] = 0
        rgba[o + 1] = 0
        rgba[o + 2] = 0
      }
    }
  }

  const hasAlpha = detectSourceHasAlpha(rgba, size, size)
  assert.equal(hasAlpha, false)
  const sampled = sampleIconForB1(rgba, size, size, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    objectWidth: 200,
    objectHeight: 200,
    sourceHasAlpha: hasAlpha,
  })

  // Warmup
  processSampledIconForB1(sampled, { threshold: 128, thickening: 0 })
  processSampledIconForB1(sampled, { threshold: 128, thickening: 1 })

  const ticks = 20
  const start = performance.now()
  let lastResult = null
  for (let i = 0; i < ticks; i++) {
    lastResult = processSampledIconForB1(sampled, {
      threshold: 100 + i * 4,
      thickening: i % 3,
    })
  }
  const avgMs = (performance.now() - start) / ticks
  assert.ok(lastResult && lastResult.diagnostics.enclosedVoidsBefore >= 1)
  assert.ok(avgMs < 16.67, `expected staged threshold/thickening tick < 16.67 ms, got ${avgMs.toFixed(2)} ms`)
})
