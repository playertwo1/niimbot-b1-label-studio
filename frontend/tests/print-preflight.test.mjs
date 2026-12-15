import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const rendererSource = await readFile(new URL('../src/lib/label-renderer.ts', import.meta.url), 'utf8')
const rendererJs = transpileModule(rendererSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const rendererUrl = `data:text/javascript;base64,${Buffer.from(rendererJs).toString('base64')}`

const labelTypesSource = await readFile(new URL('../src/types/label.ts', import.meta.url), 'utf8')
const labelTypesJs = transpileModule(labelTypesSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const labelTypesUrl = `data:text/javascript;base64,${Buffer.from(labelTypesJs).toString('base64')}`
const { getProfileById } = await import(labelTypesUrl)

const source = await readFile(new URL('../src/lib/print-preflight.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace("from './label-renderer'", `from '${rendererUrl}'`)
  .replace("from '../types/label'", `from '${labelTypesUrl}'`)
const { getPrintPreflightWarnings } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

function options(overrides = {}) {
  return {
    canvasJson: JSON.stringify({ nodes: [] }),
    bitmap: null,
    bitmapWidth: 0,
    bitmapHeight: 0,
    printDirection: 'top',
    profileId: 'double-30x15',
    ...overrides,
  }
}

function whiteBitmap(width, height) {
  return new Uint8Array(width * height).fill(255)
}

function addHorizontalLine(bitmap, width, xStart, xEnd, y, thickness = 1) {
  for (let row = y; row < y + thickness; row++) {
    for (let x = xStart; x <= xEnd; x++) bitmap[row * width + x] = 0
  }
}

test('avisa quando pixels pretos além da janela 384 são cortados na direção top', () => {
  const bitmap = whiteBitmap(400, 12)
  bitmap[5 * 400] = 0

  const warnings = getPrintPreflightWarnings(options({ bitmap, bitmapWidth: 400, bitmapHeight: 12 }))
  assert.ok(warnings.some((warning) => warning.includes('será cortada')))
})

test('avisa quando pixels pretos além da janela 384 são cortados na direção left', () => {
  const bitmap = whiteBitmap(12, 400)
  bitmap[0] = 0

  const warnings = getPrintPreflightWarnings(options({
    bitmap,
    bitmapWidth: 12,
    bitmapHeight: 400,
    printDirection: 'left',
  }))
  assert.ok(warnings.some((warning) => warning.includes('será cortada')))
})

test('respeita o limite exclusivo de fonte abaixo de 16 px', () => {
  const canvasJson = JSON.stringify({ nodes: [
    { type: 'text', fontSize: 15.99 },
    { type: 'text', fontSize: 16 },
  ] })

  const warnings = getPrintPreflightWarnings(options({ canvasJson }))
  assert.equal(warnings.filter((warning) => warning.includes('16 px')).length, 1)
})

test('avisa para traço de um ponto em ícones gerados ou compostos, mas não em imagem comum', () => {
  const width = 80
  const height = 60
  const canvasJson = JSON.stringify({ nodes: [{
    type: 'image', x: 10, y: 10, width: 40, height: 40, rotation: 0,
    iconGeneration: { description: 'ícone manual', prompt: 'ícone B1' },
  }] })

  const thinBitmap = whiteBitmap(width, height)
  addHorizontalLine(thinBitmap, width, 20, 32, 30)
  const thinWarnings = getPrintPreflightWarnings(options({ canvasJson, bitmap: thinBitmap, bitmapWidth: width, bitmapHeight: height }))
  assert.ok(thinWarnings.some((warning) => warning.includes('(heurística)')))

  const compositionIconJson = JSON.stringify({ nodes: [{
    type: 'image', x: 10, y: 10, width: 40, height: 40, rotation: 0,
    compositionIcon: true,
  }] })
  const compositionIconWarnings = getPrintPreflightWarnings(options({
    canvasJson: compositionIconJson,
    bitmap: thinBitmap,
    bitmapWidth: width,
    bitmapHeight: height,
  }))
  assert.ok(compositionIconWarnings.some((warning) => warning.includes('(heurística)')))

  const thickBitmap = whiteBitmap(width, height)
  addHorizontalLine(thickBitmap, width, 20, 32, 29, 3)
  const thickWarnings = getPrintPreflightWarnings(options({ canvasJson, bitmap: thickBitmap, bitmapWidth: width, bitmapHeight: height }))
  assert.ok(!thickWarnings.some((warning) => warning.includes('(heurística)')))

  const ordinaryImageJson = JSON.stringify({ nodes: [{
    type: 'image', x: 10, y: 10, width: 40, height: 40, rotation: 0,
  }] })
  const ordinaryImageWarnings = getPrintPreflightWarnings(options({
    canvasJson: ordinaryImageJson,
    bitmap: thinBitmap,
    bitmapWidth: width,
    bitmapHeight: height,
  }))
  assert.ok(!ordinaryImageWarnings.some((warning) => warning.includes('(heurística)')))

  const preparedIconJson = JSON.stringify({ nodes: [{
    type: 'image', x: 10, y: 10, width: 40, height: 40, rotation: 0,
    b1Preparation: { crop: { x: 0, y: 0, width: 1, height: 1 }, threshold: 128, thickening: 0 },
  }] })
  const preparedThinWarnings = getPrintPreflightWarnings(options({
    canvasJson: preparedIconJson,
    bitmap: thinBitmap,
    bitmapWidth: width,
    bitmapHeight: height,
  }))
  assert.ok(preparedThinWarnings.some((warning) => warning.includes('(heurística)')))

  const preparedThickWarnings = getPrintPreflightWarnings(options({
    canvasJson: preparedIconJson,
    bitmap: thickBitmap,
    bitmapWidth: width,
    bitmapHeight: height,
  }))
  assert.ok(!preparedThickWarnings.some((warning) => warning.includes('(heurística)')))
})

test('canvas JSON inválido ou legado não interrompe a análise', () => {
  assert.doesNotThrow(() => getPrintPreflightWarnings(options({ canvasJson: '{ canvas inválido' })))
  assert.deepEqual(getPrintPreflightWarnings(options({ canvasJson: '{ canvas inválido' })), [])
})

test('perfil 50×30 registra a calibração medida em pixels e milímetros', () => {
  const profile = getProfileById('simple-50x30')

  assert.deepEqual(profile.canvasSize, { w: 400, h: 240 })
  assert.deepEqual(profile.calibration, {
    labelSizeMm: { width: 50, height: 30 },
    marginsMm: { left: 1, right: 1, top: 0, bottom: 0 },
    printWindowPx: { x: 8, y: 0, width: 384, height: 240 },
    additionalOffsetMm: { x: 0, y: 0 },
  })
})

test('não avisa falta de calibração para simple-50x30 e mantém os demais perfis', () => {
  const calibratedWarnings = getPrintPreflightWarnings(options({ profileId: 'simple-50x30' }))
  assert.ok(!calibratedWarnings.some((warning) => warning.includes('sem calibração no papel')))

  assert.deepEqual(getPrintPreflightWarnings(options({ profileId: 'double-30x15' })), [])
  assert.deepEqual(getPrintPreflightWarnings(options({ profileId: 'cable-40x30' })), [])
})

test('avisa corte quando offset transversal ou de avanço empurra pixels pretos para fora mesmo com largura <= 384', () => {
  // 384x240 label in 'top' direction: no crop at zero offset
  const bitmapTop = whiteBitmap(384, 240)
  bitmapTop[10 * 384 + 2] = 0
  assert.deepEqual(
    getPrintPreflightWarnings(options({ bitmap: bitmapTop, bitmapWidth: 384, bitmapHeight: 240, printDirection: 'top' })),
    [],
  )

  // Positive transverse offset (+4) shifts window to x in [4, 388), cropping pixel at x=2
  const transverseCropTop = getPrintPreflightWarnings(options({
    bitmap: bitmapTop,
    bitmapWidth: 384,
    bitmapHeight: 240,
    printDirection: 'top',
    offsetTransverseDots: 4,
  }))
  assert.ok(transverseCropTop.some((warning) => warning.includes('será cortada')))

  // Positive feed offset (+12) shifts window to y in [12, 252), cropping pixel at y=10
  const feedCropTop = getPrintPreflightWarnings(options({
    bitmap: bitmapTop,
    bitmapWidth: 384,
    bitmapHeight: 240,
    printDirection: 'top',
    offsetFeedDots: 12,
  }))
  assert.ok(feedCropTop.some((warning) => warning.includes('será cortada')))

  // Negative feed offset (-2) shifts window to y in [-2, 238), keeping pixel at (2, 10) intact
  const safeShiftTop = getPrintPreflightWarnings(options({
    bitmap: bitmapTop,
    bitmapWidth: 384,
    bitmapHeight: 240,
    printDirection: 'top',
    offsetTransverseDots: -2,
    offsetFeedDots: -2,
  }))
  assert.equal(safeShiftTop.some((warning) => warning.includes('será cortada')), false)

  // 240x384 label in 'left' direction: transverse is Y, feed is X
  const bitmapLeft = whiteBitmap(240, 384)
  bitmapLeft[380 * 240 + 236] = 0
  assert.deepEqual(
    getPrintPreflightWarnings(options({ bitmap: bitmapLeft, bitmapWidth: 240, bitmapHeight: 384, printDirection: 'left' })),
    [],
  )

  // Negative transverse offset (-6) shifts Y window to [-6, 378), cropping y=380
  const transverseCropLeft = getPrintPreflightWarnings(options({
    bitmap: bitmapLeft,
    bitmapWidth: 240,
    bitmapHeight: 384,
    printDirection: 'left',
    offsetTransverseDots: -6,
  }))
  assert.ok(transverseCropLeft.some((warning) => warning.includes('será cortada')))

  // Negative feed offset (-6) shifts X window to [-6, 234), cropping x=236
  const feedCropLeft = getPrintPreflightWarnings(options({
    bitmap: bitmapLeft,
    bitmapWidth: 240,
    bitmapHeight: 384,
    printDirection: 'left',
    offsetFeedDots: -6,
  }))
  assert.ok(feedCropLeft.some((warning) => warning.includes('será cortada')))
})

test('avalia avisos de corte somente na metade selecionada em printHalf (top e left)', () => {
  // Direction 'top': 400x240 label; top half is y in [0, 120), bottom half is y in [120, 240)
  // 384-dot window on X is [8, 392). Place cropped pixel at x=2 in bottom half (y=180) only.
  const bitmapTop = whiteBitmap(400, 240)
  bitmapTop[180 * 400 + 2] = 0

  assert.ok(
    getPrintPreflightWarnings(options({
      bitmap: bitmapTop,
      bitmapWidth: 400,
      bitmapHeight: 240,
      printDirection: 'top',
      printHalf: 'both',
    })).some((w) => w.includes('será cortada')),
    'both deve avisar corte na metade inferior'
  )
  assert.equal(
    getPrintPreflightWarnings(options({
      bitmap: bitmapTop,
      bitmapWidth: 400,
      bitmapHeight: 240,
      printDirection: 'top',
      printHalf: 'top',
    })).some((w) => w.includes('será cortada')),
    false,
    'top não deve avisar corte que ocorre apenas na metade inferior'
  )
  assert.ok(
    getPrintPreflightWarnings(options({
      bitmap: bitmapTop,
      bitmapWidth: 400,
      bitmapHeight: 240,
      printDirection: 'top',
      printHalf: 'bottom',
    })).some((w) => w.includes('será cortada')),
    'bottom deve avisar corte que ocorre na metade inferior'
  )

  // Direction 'left': 240x400 label; top half is x in [0, 120), bottom half is x in [120, 240)
  // 384-dot window on Y is [8, 392). Place cropped pixel at y=2 in top half (x=30) only.
  const bitmapLeft = whiteBitmap(240, 400)
  bitmapLeft[2 * 240 + 30] = 0

  assert.ok(
    getPrintPreflightWarnings(options({
      bitmap: bitmapLeft,
      bitmapWidth: 240,
      bitmapHeight: 400,
      printDirection: 'left',
      printHalf: 'top',
    })).some((w) => w.includes('será cortada')),
    'top deve avisar corte na metade esquerda/superior em direção left'
  )
  assert.equal(
    getPrintPreflightWarnings(options({
      bitmap: bitmapLeft,
      bitmapWidth: 240,
      bitmapHeight: 400,
      printDirection: 'left',
      printHalf: 'bottom',
    })).some((w) => w.includes('será cortada')),
    false,
    'bottom não deve avisar corte que ocorre apenas na outra metade em direção left'
  )

  // Feed offset (+10) in 'top' direction crops y=4 in top half, but does not crop y=180 in bottom half
  const offsetBitmap = whiteBitmap(384, 240)
  offsetBitmap[4 * 384 + 50] = 0
  assert.ok(
    getPrintPreflightWarnings(options({
      bitmap: offsetBitmap,
      bitmapWidth: 384,
      bitmapHeight: 240,
      printDirection: 'top',
      printHalf: 'top',
      offsetFeedDots: 10,
    })).some((w) => w.includes('será cortada')),
    'top com offsetFeedDots positivo deve avisar corte no topo da metade superior'
  )
  assert.equal(
    getPrintPreflightWarnings(options({
      bitmap: offsetBitmap,
      bitmapWidth: 384,
      bitmapHeight: 240,
      printDirection: 'top',
      printHalf: 'bottom',
      offsetFeedDots: 10,
    })).some((w) => w.includes('será cortada')),
    false,
    'bottom não deve avisar corte ocorrido no topo da metade superior'
  )
})
