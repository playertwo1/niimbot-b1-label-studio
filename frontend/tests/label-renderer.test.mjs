import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const rendererSource = await readFile(resolve(here, '../src/lib/label-renderer.ts'), 'utf8')
const rendererJs = ts.transpileModule(rendererSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const renderer = await import(`data:text/javascript;base64,${Buffer.from(rendererJs).toString('base64')}`)
const require = createRequire(import.meta.url)
const { ImageEncoder, PageColorType } = require('@mmote/niimbluelib')
const QRCode = require('qrcode')

const WIDTH = 400
const HEIGHT = 240
const whiteFixture = () => new Uint8Array(WIDTH * HEIGHT).fill(255)

function setPixel(bitmap, x, y, value = 0, width = WIDTH) {
  bitmap[y * width + x] = value
}

function makeGrid() {
  const bitmap = whiteFixture()
  for (let x = 0; x < WIDTH; x += 20) {
    for (let y = 0; y < HEIGHT; y++) setPixel(bitmap, x, y, 0)
  }
  for (let y = 0; y < HEIGHT; y += 20) {
    for (let x = 0; x < WIDTH; x++) setPixel(bitmap, x, y, 0)
  }
  return bitmap
}

function makeCircle() {
  const bitmap = whiteFixture()
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if ((x - 200) ** 2 + (y - 120) ** 2 <= 32 ** 2) setPixel(bitmap, x, y, 0)
    }
  }
  return bitmap
}

function makeSilhouette() {
  const bitmap = whiteFixture()
  for (let y = 70; y < 180; y++) {
    const halfWidth = y < 100 ? 18 + (y - 70) : y < 140 ? 48 : 70
    for (let x = 200 - halfWidth; x <= 200 + halfWidth; x++) setPixel(bitmap, x, y, 0)
  }
  for (let y = 50; y < 85; y++) {
    const halfWidth = Math.floor((y - 50) * 0.55)
    for (let x = 200 - halfWidth; x <= 200 + halfWidth; x++) setPixel(bitmap, x, y, 0)
  }
  return bitmap
}

function makeText() {
  const bitmap = whiteFixture()
  const glyphs = [
    ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  ]
  let startX = 174
  for (const glyph of glyphs) {
    glyph.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx++) {
        if (row[gx] === '1') {
          for (let sy = 0; sy < 3; sy++) {
            for (let sx = 0; sx < 3; sx++) setPixel(bitmap, startX + gx * 3 + sx, 108 + gy * 3 + sy, 0)
          }
        }
      }
    })
    startX += 21
  }
  return bitmap
}

function makeQr() {
  const bitmap = whiteFixture()
  const qr = QRCode.create('B1 G0 FIXTURE')
  const moduleScale = 3
  const quietZone = 4
  const size = (qr.modules.size + quietZone * 2) * moduleScale
  const startX = Math.floor((WIDTH - size) / 2)
  const startY = Math.floor((HEIGHT - size) / 2)
  for (let y = 0; y < qr.modules.size; y++) {
    for (let x = 0; x < qr.modules.size; x++) {
      if (!qr.modules.get(x, y)) continue
      for (let sy = 0; sy < moduleScale; sy++) {
        for (let sx = 0; sx < moduleScale; sx++) {
          setPixel(bitmap, startX + (x + quietZone) * moduleScale + sx, startY + (y + quietZone) * moduleScale + sy, 0)
        }
      }
    }
  }
  return bitmap
}

function makeHighOccupancy() {
  const bitmap = whiteFixture()
  for (let y = 12; y < HEIGHT - 12; y++) {
    for (let x = 8; x < WIDTH - 8; x++) setPixel(bitmap, x, y, 0)
  }
  return bitmap
}

const fixtures = {
  grid: makeGrid(),
  circle: makeCircle(),
  silhouette: makeSilhouette(),
  text: makeText(),
  qr: makeQr(),
  highBlackOccupancy: makeHighOccupancy(),
}

function canvasFromBitmap(bitmap, width, height) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < bitmap.length; i++) {
    const value = bitmap[i]
    data[i * 4] = value
    data[i * 4 + 1] = value
    data[i * 4 + 2] = value
    data[i * 4 + 3] = 255
  }
  return {
    width,
    height,
    getContext: () => ({ getImageData: () => ({ data, width, height }) }),
  }
}

test('400x240 fixtures crop to the centered 384x240 area and encode at no more than 384 dots', async (t) => {
  for (const [name, fixture] of Object.entries(fixtures)) {
    await t.test(name, () => {
      const prepared = renderer.prepareBitmapForB1(fixture, WIDTH, HEIGHT, 'top')
      assert.equal(prepared.width, 384)
      assert.equal(prepared.height, 240)
      const values = [...new Set(prepared.bitmap)]
      assert.equal(values.length, 2)
      assert.ok(values.includes(0) && values.includes(255))
      const encoded = ImageEncoder.encodeCanvas(canvasFromBitmap(prepared.bitmap, prepared.width, prepared.height), PageColorType.SingleColor, 'top')
      assert.equal(encoded.cols, 384)
      assert.ok(encoded.cols <= renderer.B1_MAX_PRINT_WIDTH)
    })
  }
})

test('center crop removes 8 dots on both sides without scaling or changing circle proportions', () => {
  const prepared = renderer.prepareBitmapForB1(makeCircle(), WIDTH, HEIGHT, 'top')
  const blackBounds = { minX: 384, maxX: -1, minY: HEIGHT, maxY: -1 }
  for (let y = 0; y < prepared.height; y++) {
    for (let x = 0; x < prepared.width; x++) {
      if (prepared.bitmap[y * prepared.width + x] === 0) {
        blackBounds.minX = Math.min(blackBounds.minX, x)
        blackBounds.maxX = Math.max(blackBounds.maxX, x)
        blackBounds.minY = Math.min(blackBounds.minY, y)
        blackBounds.maxY = Math.max(blackBounds.maxY, y)
      }
    }
  }
  assert.equal(blackBounds.maxX - blackBounds.minX, blackBounds.maxY - blackBounds.minY)
})

test('grayscale source values become only black or white', () => {
  const source = new Uint8Array([0, 64, 127, 128, 200, 255])
  const prepared = renderer.prepareBitmapForB1(source, source.length, 1, 'top')
  assert.deepEqual([...prepared.bitmap], [0, 0, 0, 255, 255, 255])
})

test('crop offset is 8 dots and preserves the source pixels in the selected window', () => {
  const fixture = whiteFixture()
  setPixel(fixture, 7, 120, 0)
  setPixel(fixture, 8, 120, 0)
  setPixel(fixture, 391, 120, 0)
  setPixel(fixture, 392, 120, 0)
  const prepared = renderer.prepareBitmapForB1(fixture, WIDTH, HEIGHT, 'top')
  assert.equal(prepared.bitmap[120 * 384], 0)
  assert.equal(prepared.bitmap[120 * 384 + 383], 0)
  assert.equal(prepared.bitmap[120 * 384 + 1], 255)
  assert.equal(prepared.bitmap[120 * 384 + 382], 255)
})

test('portrait orientation crops the transverse height before the encoder rotates left', () => {
  const width = 240
  const height = 400
  const fixture = new Uint8Array(width * height).fill(255)
  fixture[8 * width + 120] = 0
  fixture[391 * width + 120] = 0
  const prepared = renderer.prepareBitmapForB1(fixture, width, height, 'left')
  assert.equal(prepared.width, 240)
  assert.equal(prepared.height, 384)
  const encoded = ImageEncoder.encodeCanvas(canvasFromBitmap(prepared.bitmap, prepared.width, prepared.height), PageColorType.SingleColor, 'left')
  assert.equal(encoded.cols, 384)
  assert.equal(encoded.rows, 240)
})

test('transparent source pixels composite to white before 1-bit thresholding', () => {
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 0,
    0, 0, 0, 255,
    255, 255, 255, 128,
  ])
  const previousDocument = globalThis.document
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => ({ data: rgba }),
      }),
    }),
  }
  try {
    const result = renderer.canvasTo1BitBitmap({}, 3, 1)
    assert.deepEqual([...result.bitmap], [255, 0, 255])
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('canvasTo1BitBitmap reads matching-size canvas directly with willReadFrequently and composites alpha on fast path', () => {
  // 4 pixels:
  // 0: transparent black -> composited 255 -> 255 (white)
  // 1: 50% opaque black (alpha=128) -> 0*(128/255) + 255*(127/255) = 127 < 128 -> 0 (black)
  // 2: ~49% opaque black (alpha=127) -> 255*(128/255) = 128 >= 128 -> 255 (white)
  // 3: opaque dark gray (100,100,100,255) -> 100 < 128 -> 0 (black)
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 0,
    0, 0, 0, 128,
    0, 0, 0, 127,
    100, 100, 100, 255,
  ])
  let contextArgs = null
  let getImageDataArgs = null
  const mockCanvas = {
    width: 4,
    height: 1,
    getContext: (type, options) => {
      contextArgs = { type, options }
      return {
        getImageData: (x, y, w, h) => {
          getImageDataArgs = { x, y, w, h }
          return { data: rgba }
        },
      }
    },
  }

  const previousDocument = globalThis.document
  globalThis.document = {
    createElement: () => {
      throw new Error('createElement should not be called for matching-size canvases')
    },
  }
  try {
    const result = renderer.canvasTo1BitBitmap(mockCanvas, 4, 1)
    assert.deepEqual(contextArgs, { type: '2d', options: { willReadFrequently: true } })
    assert.deepEqual(getImageDataArgs, { x: 0, y: 0, w: 4, h: 1 })
    assert.equal(result.width, 4)
    assert.equal(result.height, 1)
    assert.deepEqual([...result.bitmap], [255, 0, 255, 0])
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('canvasTo1BitBitmap reuses scratch canvas with willReadFrequently and clears before drawImage on mismatched sizes', () => {
  let createCount = 0
  let scratchContextArgs = null
  const operations = []
  let nextRgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])

  const scratch = {
    width: 0,
    height: 0,
    getContext: (type, options) => {
      scratchContextArgs = { type, options }
      return {
        clearRect: (x, y, w, h) => operations.push(['clearRect', x, y, w, h]),
        drawImage: (src, x, y, w, h) => operations.push(['drawImage', src.id, x, y, w, h]),
        getImageData: (x, y, w, h) => {
          operations.push(['getImageData', x, y, w, h])
          return { data: nextRgba }
        },
      }
    },
  }

  const previousDocument = globalThis.document
  globalThis.document = {
    createElement: (tag) => {
      assert.equal(tag, 'canvas')
      createCount += 1
      return scratch
    },
  }
  try {
    const src1 = { id: 'src1', width: 4, height: 2 }
    const first = renderer.canvasTo1BitBitmap(src1, 2, 1)
    assert.deepEqual([...first.bitmap], [0, 255])
    assert.equal(scratch.width, 2)
    assert.equal(scratch.height, 1)

    nextRgba = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255])
    const src2 = { id: 'src2', width: 6, height: 3 }
    const second = renderer.canvasTo1BitBitmap(src2, 2, 1)
    assert.deepEqual([...second.bitmap], [255, 0])

    nextRgba = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
      0, 0, 0, 255,
      255, 255, 255, 255,
    ])
    const src3 = { id: 'src3', width: 8, height: 4 }
    const third = renderer.canvasTo1BitBitmap(src3, 2, 2)
    assert.deepEqual([...third.bitmap], [0, 255, 0, 255])
    assert.equal(scratch.width, 2)
    assert.equal(scratch.height, 2)

    assert.equal(createCount, 1)
    assert.deepEqual(scratchContextArgs, { type: '2d', options: { willReadFrequently: true } })
    assert.deepEqual(operations, [
      ['clearRect', 0, 0, 2, 1],
      ['drawImage', 'src1', 0, 0, 2, 1],
      ['getImageData', 0, 0, 2, 1],
      ['clearRect', 0, 0, 2, 1],
      ['drawImage', 'src2', 0, 0, 2, 1],
      ['getImageData', 0, 0, 2, 1],
      ['clearRect', 0, 0, 2, 2],
      ['drawImage', 'src3', 0, 0, 2, 2],
      ['getImageData', 0, 0, 2, 2],
    ])
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('canvasTo1BitBitmap applies custom threshold regions and dithering algorithms accurately', () => {
  const makeGrayCanvas = (values, width, height) => {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < values.length; i++) {
      const v = values[i]
      data[i * 4] = v
      data[i * 4 + 1] = v
      data[i * 4 + 2] = v
      data[i * 4 + 3] = 255
    }
    return {
      width,
      height,
      getContext: () => ({ getImageData: () => ({ data }) }),
    }
  }

  // Custom threshold region: gray=150 is white under default threshold (128), black under threshold=200
  const thresholdCanvas = makeGrayCanvas([150, 150, 150, 150], 4, 1)
  const thresholded = renderer.canvasTo1BitBitmap(thresholdCanvas, 4, 1, [
    { x: 1, y: 0, w: 2, h: 1, algorithm: 'threshold', threshold: 200 },
  ])
  assert.deepEqual([...thresholded.bitmap], [255, 0, 0, 255])

  // Floyd-Steinberg dithering on uniform mid-gray 4x4 image produces a mix of black and white pixels
  const midGray = Array(16).fill(128)
  const fsResult = renderer.canvasTo1BitBitmap(makeGrayCanvas(midGray, 4, 4), 4, 4, [
    { x: 0, y: 0, w: 4, h: 4, algorithm: 'floyd-steinberg', threshold: 128 },
  ])
  assert.ok(fsResult.bitmap.includes(0) && fsResult.bitmap.includes(255))

  // Atkinson dithering on uniform mid-gray 4x4 image produces a mix of black and white pixels
  const atkinsonResult = renderer.canvasTo1BitBitmap(makeGrayCanvas(midGray, 4, 4), 4, 4, [
    { x: 0, y: 0, w: 4, h: 4, algorithm: 'atkinson', threshold: 128 },
  ])
  assert.ok(atkinsonResult.bitmap.includes(0) && atkinsonResult.bitmap.includes(255))

  // Ordered (Bayer 4x4) dithering on 4x4 region: luminance 128/255 (~0.502) > bayer/16 for 9 of 16 entries
  const orderedResult = renderer.canvasTo1BitBitmap(makeGrayCanvas(midGray, 4, 4), 4, 4, [
    { x: 0, y: 0, w: 4, h: 4, algorithm: 'ordered', threshold: 128 },
  ])
  const whiteCount = orderedResult.bitmap.filter((v) => v === 255).length
  assert.equal(whiteCount, 9)
})

test('cropping is idempotent and preserves a one-bit bitmap', () => {
  const once = renderer.prepareBitmapForB1(makeGrid(), WIDTH, HEIGHT, 'top')
  const twice = renderer.prepareBitmapForB1(once.bitmap, once.width, once.height, 'top')
  assert.deepEqual(twice, once)
})

test('bitmap length must match its declared dimensions', () => {
  assert.throws(() => renderer.prepareBitmapForB1(new Uint8Array(10), 4, 4, 'top'), RangeError)
})

const halfFixture = Uint8Array.from({ length: 16 }, (_, index) => index)

test('top direction selects each half by rows from the prepared bitmap', async (t) => {
  await t.test('top rows', () => {
    const selected = renderer.selectBitmapHalfForB1(halfFixture, 4, 4, 'top', 'top')
    assert.deepEqual(selected, { bitmap: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]), width: 4, height: 2 })
  })
  await t.test('bottom rows', () => {
    const selected = renderer.selectBitmapHalfForB1(halfFixture, 4, 4, 'top', 'bottom')
    assert.deepEqual(selected, { bitmap: Uint8Array.from([8, 9, 10, 11, 12, 13, 14, 15]), width: 4, height: 2 })
  })
})

test('left direction selects each half by columns from the prepared bitmap', async (t) => {
  await t.test('top columns', () => {
    const selected = renderer.selectBitmapHalfForB1(halfFixture, 4, 4, 'left', 'top')
    assert.deepEqual(selected, { bitmap: Uint8Array.from([0, 1, 4, 5, 8, 9, 12, 13]), width: 2, height: 4 })
  })
  await t.test('bottom columns', () => {
    const selected = renderer.selectBitmapHalfForB1(halfFixture, 4, 4, 'left', 'bottom')
    assert.deepEqual(selected, { bitmap: Uint8Array.from([2, 3, 6, 7, 10, 11, 14, 15]), width: 2, height: 4 })
  })
})

test('getB1PrepareOptionsFromMaterial maps material offsets and defaults missing or non-finite values to 0', () => {
  assert.deepEqual(renderer.getB1PrepareOptionsFromMaterial(null), {
    offsetTransverseDots: 0,
    offsetFeedDots: 0,
  })
  assert.deepEqual(renderer.getB1PrepareOptionsFromMaterial(undefined), {
    offsetTransverseDots: 0,
    offsetFeedDots: 0,
  })
  assert.deepEqual(renderer.getB1PrepareOptionsFromMaterial({ offset_x_dots: 6, offset_y_dots: -10 }), {
    offsetTransverseDots: 6,
    offsetFeedDots: -10,
  })
  assert.deepEqual(renderer.getB1PrepareOptionsFromMaterial({ offset_x_dots: 2.6, offset_y_dots: -1.4 }), {
    offsetTransverseDots: 3,
    offsetFeedDots: -1,
  })
  assert.deepEqual(renderer.getB1PrepareOptionsFromMaterial({ offset_x_dots: Number.NaN, offset_y_dots: Number.POSITIVE_INFINITY }), {
    offsetTransverseDots: 0,
    offsetFeedDots: 0,
  })
})

test('prepareBitmapForB1 sanitizes fractional and non-finite offsets to finite integer dots', () => {
  const width = 10
  const height = 10
  const source = new Uint8Array(width * height).fill(255)
  source[4 * width + 5] = 0

  // Fractional offsets 1.6 -> 2 (transverse/x) and 1.2 -> 1 (feed/y) in 'top' direction
  const shiftedTop = renderer.prepareBitmapForB1(source, width, height, 'top', {
    offsetTransverseDots: 1.6,
    offsetFeedDots: 1.2,
  })
  assert.equal(shiftedTop.bitmap[3 * width + 3], 0)
  assert.equal(shiftedTop.bitmap.filter((v) => v === 0).length, 1)

  // Fractional offsets in 'left' direction: transverse shifts y (2), feed shifts x (1)
  const shiftedLeft = renderer.prepareBitmapForB1(source, width, height, 'left', {
    offsetTransverseDots: 1.6,
    offsetFeedDots: 1.2,
  })
  assert.equal(shiftedLeft.bitmap[2 * width + 4], 0)
  assert.equal(shiftedLeft.bitmap.filter((v) => v === 0).length, 1)

  // Non-finite offsets fall back to 0 without losing pixels
  const fallback = renderer.prepareBitmapForB1(source, width, height, 'top', {
    offsetTransverseDots: Number.NaN,
    offsetFeedDots: Number.NEGATIVE_INFINITY,
  })
  assert.equal(fallback.bitmap[4 * width + 5], 0)
})

test('prepareB1PrintBitmap produces byte-identical calibrated bitmaps across preview, print, history, and half selection', () => {
  const source = whiteFixture()
  setPixel(source, 100, 50, 0)
  setPixel(source, 250, 180, 0)

  const material = { offset_x_dots: 8, offset_y_dots: -4 }
  const calibration = renderer.getB1PrepareOptionsFromMaterial(material)
  assert.deepEqual(calibration, { offsetTransverseDots: 8, offsetFeedDots: -4 })

  const full = renderer.prepareB1PrintBitmap({
    bitmap: source,
    width: WIDTH,
    height: HEIGHT,
    printDirection: 'top',
    printHalf: 'both',
    calibration,
  })
  const expected = renderer.prepareBitmapForB1(source, WIDTH, HEIGHT, 'top', {
    offsetTransverseDots: 8,
    offsetFeedDots: -4,
  })
  assert.equal(full.width, 384)
  assert.equal(full.height, 240)
  assert.deepEqual(full.bitmap, expected.bitmap)
  // baseCropStart = 8, + offsetTransverseDots (8) = 16 -> x=100 maps to x=84; y=50 with offsetFeedDots=-4 maps to y=54
  assert.equal(full.bitmap[54 * 384 + 84], 0)
  assert.equal(full.bitmap[184 * 384 + 234], 0)

  // Half selection operates on the calibrated bitmap
  const topHalf = renderer.prepareB1PrintBitmap({
    bitmap: source,
    width: WIDTH,
    height: HEIGHT,
    printDirection: 'top',
    printHalf: 'top',
    calibration,
  })
  const bottomHalf = renderer.prepareB1PrintBitmap({
    bitmap: source,
    width: WIDTH,
    height: HEIGHT,
    printDirection: 'top',
    printHalf: 'bottom',
    calibration,
  })
  assert.equal(topHalf.height, 120)
  assert.equal(bottomHalf.height, 120)
  assert.equal(topHalf.bitmap[54 * 384 + 84], 0)
  assert.equal(bottomHalf.bitmap[(184 - 120) * 384 + 234], 0)

  // Zero-offset fallback when no material is active preserves centered crop
  const noMaterial = renderer.prepareB1PrintBitmap({
    bitmap: source,
    width: WIDTH,
    height: HEIGHT,
    printDirection: 'top',
    calibration: renderer.getB1PrepareOptionsFromMaterial(null),
  })
  const centered = renderer.prepareBitmapForB1(source, WIDTH, HEIGHT, 'top')
  assert.deepEqual(noMaterial.bitmap, centered.bitmap)
})

test('TypeScript rejects prepareB1PrintBitmap calls that omit calibration or either offset field', () => {
  const rendererPath = resolve(here, '../src/lib/label-renderer.ts')
  const virtualFile = resolve(here, '../src/lib/__calibration-contract-check.ts')
  const checkSource = `
    import { prepareB1PrintBitmap } from './label-renderer'
    const bmp = new Uint8Array(16)
    // Valid call
    prepareB1PrintBitmap({ bitmap: bmp, width: 4, height: 4, printDirection: 'top', calibration: { offsetTransverseDots: 0, offsetFeedDots: 0 } })
    // Missing calibration
    prepareB1PrintBitmap({ bitmap: bmp, width: 4, height: 4, printDirection: 'top' })
    // Missing offsetFeedDots
    prepareB1PrintBitmap({ bitmap: bmp, width: 4, height: 4, printDirection: 'top', calibration: { offsetTransverseDots: 4 } })
    // Missing offsetTransverseDots
    prepareB1PrintBitmap({ bitmap: bmp, width: 4, height: 4, printDirection: 'top', calibration: { offsetFeedDots: -2 } })
  `

  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noEmit: true,
  }
  const host = ts.createCompilerHost(options)
  const originalGetSourceFile = host.getSourceFile.bind(host)
  host.getSourceFile = (fileName, languageVersion) => {
    if (resolve(fileName) === virtualFile) {
      return ts.createSourceFile(fileName, checkSource, languageVersion)
    }
    return originalGetSourceFile(fileName, languageVersion)
  }
  const originalFileExists = host.fileExists.bind(host)
  host.fileExists = (fileName) => resolve(fileName) === virtualFile || originalFileExists(fileName)

  const program = ts.createProgram([rendererPath, virtualFile], options, host)
  const diagnostics = ts.getPreEmitDiagnostics(program, program.getSourceFile(virtualFile))
  const messages = diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))

  assert.equal(diagnostics.length, 3, `Expected 3 TypeScript errors, got: ${messages.join(' | ')}`)
  assert.ok(messages.some((m) => m.includes("Property 'calibration' is missing")))
  assert.ok(messages.some((m) => m.includes("Property 'offsetFeedDots' is missing")))
  assert.ok(messages.some((m) => m.includes("Property 'offsetTransverseDots' is missing")))
})

test('production surfaces route through prepareB1PrintBitmap and handleSaveTemplate persists material_config_id', async () => {
  const productionFiles = [
    '../src/App.tsx',
    '../src/components/designer/BitmapPreview.tsx',
    '../src/components/printer/PrintDialog.tsx',
    '../src/components/printer/PrintBasketModal.tsx',
    '../src/lib/printer-client.ts',
  ]

  for (const relPath of productionFiles) {
    const content = await readFile(resolve(here, relPath), 'utf8')
    assert.ok(content.includes('prepareB1PrintBitmap('), `${relPath} must call prepareB1PrintBitmap`)
    assert.ok(!content.includes('prepareBitmapForB1('), `${relPath} must not bypass prepareB1PrintBitmap`)
    assert.ok(!content.includes('selectBitmapHalfForB1('), `${relPath} must not call selectBitmapHalfForB1 directly`)
  }

  const appSource = await readFile(resolve(here, '../src/App.tsx'), 'utf8')
  const saveBlockMatch = appSource.match(/const handleSaveTemplate = useCallback\([\s\S]*?db\.updateTemplate\(selectedTemplateId, patch\)/)
  assert.ok(saveBlockMatch, 'handleSaveTemplate must exist in App.tsx')
  assert.ok(
    saveBlockMatch[0].includes('material_config_id: selectedTemplate.material_config_id ?? null'),
    'handleSaveTemplate must persist material_config_id in template save patch'
  )
})
