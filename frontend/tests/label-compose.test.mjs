import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLabelCompositionPrompt, hasPngSignature, parseLabelComposition, toLabelCanvasNodeDrafts } from '../src/lib/label-compose.ts'

const dimensions = { width: 400, height: 240 }
const validLayout = {
  version: 1,
  canvas: { width: 400, height: 240 },
  objects: [
    { type: 'icon', description: 'Raio', x: 16, y: 24, width: 64, height: 64 },
    {
      type: 'text',
      x: 96,
      y: 32,
      width: 280,
      height: 48,
      text: 'CARREGADOR',
      fontSize: 32,
      fontStyle: 'bold',
      align: 'left',
    },
  ],
}

test('prompt describes the current profile dimensions and requires separate editable objects', () => {
  const prompt = buildLabelCompositionPrompt({
    description: 'Etiqueta de carregador com raio e texto CARREGADOR',
    profileName: '50×30mm',
    width: 400,
    height: 240,
  })

  assert.ok(prompt.includes('50×30mm'))
  assert.ok(prompt.includes('400 × 240 px'))
  assert.ok(prompt.includes('Etiqueta de carregador com raio e texto CARREGADOR'))
  assert.ok(prompt.includes('type": "icon"'))
  assert.ok(prompt.includes('type": "text"'))
  assert.match(prompt, /PNG separado/)
  assert.match(prompt, /description.*1.*120/i)
  assert.match(prompt, /"description": "Raio"/)
  assert.match(prompt, /Não gere.*imagem completa/i)
  assert.match(prompt, /não desenhe texto.*ícone/i)
})

test('parses strict JSON for editable icon and text objects on the active canvas', () => {
  assert.deepEqual(parseLabelComposition(JSON.stringify(validLayout), dimensions), validLayout)
})

test('converts validated objects to separate canvas image and text nodes', () => {
  const composition = parseLabelComposition(JSON.stringify(validLayout), dimensions)
  const nodes = toLabelCanvasNodeDrafts(composition, ['data:image/png;base64,UE5H'])

  assert.deepEqual(nodes, [
    {
      type: 'image',
      x: 16,
      y: 24,
      width: 64,
      height: 64,
      rotation: 0,
      src: 'data:image/png;base64,UE5H',
      ditherAlgorithm: 'threshold',
      ditherThreshold: 128,
      compositionIcon: true,
    },
    {
      type: 'text',
      x: 96,
      y: 32,
      width: 280,
      height: 48,
      rotation: 0,
      text: 'CARREGADOR',
      fontSize: 32,
      fontStyle: 'bold',
      fontFamily: 'Arial',
      align: 'left',
      fill: '#000000',
      heightMode: 'manual',
    },
  ])
  assert.equal(
    nodes.some((node) => 'id' in node),
    false
  )
})

test('rejects invalid JSON, Markdown fences, and unknown schema fields', () => {
  assert.throws(() => parseLabelComposition('{', dimensions), /JSON inválido/i)
  assert.throws(() => parseLabelComposition(`\`\`\`json\n${JSON.stringify(validLayout)}\n\`\`\``, dimensions), /JSON puro/i)
  assert.throws(() => parseLabelComposition(JSON.stringify({ ...validLayout, extra: true }), dimensions), /campo.*extra/i)
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          objects: [{ ...validLayout.objects[0], src: 'data:image/png;base64,AA==' }],
        }),
        dimensions
      ),
    /campo.*src/i
  )
})

test('rejects unsupported object types, missing fields, wrong value types, and canvas mismatch', () => {
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          objects: [{ type: 'label-image', x: 0, y: 0, width: 40, height: 40 }],
        }),
        dimensions
      ),
    /type.*icon.*text/i
  )
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          objects: [{ type: 'icon', description: 'Raio', x: 0, y: 0, width: 40 }],
        }),
        dimensions
      ),
    /height/i
  )
  const { description: _description, ...iconWithoutDescription } = validLayout.objects[0]
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          objects: [iconWithoutDescription],
        }),
        dimensions
      ),
    /description.*obrigatório/i
  )
  for (const description of ['', ' '.repeat(2), 'x'.repeat(121), 42]) {
    assert.throws(
      () =>
        parseLabelComposition(
          JSON.stringify({
            ...validLayout,
            objects: [{ ...validLayout.objects[0], description }],
          }),
          dimensions
        ),
      /description.*1.*120/i
    )
  }
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          objects: [{ ...validLayout.objects[1], fontSize: '32' }],
        }),
        dimensions
      ),
    /fontSize/i
  )
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          ...validLayout,
          canvas: { width: 384, height: 240 },
        }),
        dimensions
      ),
    /400 × 240/i
  )
})

test('rejects fractional, zero-sized, negative, and out-of-canvas geometry', () => {
  for (const object of [
    { ...validLayout.objects[0], x: 1.5 },
    { ...validLayout.objects[0], width: 0 },
    { ...validLayout.objects[0], y: -1 },
    { ...validLayout.objects[0], x: 380, width: 40 },
    { ...validLayout.objects[0], y: 220, height: 40 },
  ]) {
    assert.throws(
      () =>
        parseLabelComposition(
          JSON.stringify({
            ...validLayout,
            objects: [object],
          }),
          dimensions
        ),
      /inteiro|maiores que zero|negativos|dentro do canvas/i
    )
  }
})

test('caps the number of objects and icon slots', () => {
  const tooManyObjects = Array.from({ length: 21 }, (_, index) => ({
    type: 'text',
    x: 0,
    y: 0,
    width: 40,
    height: 24,
    text: `Linha ${index}`,
    fontSize: 16,
    fontStyle: 'normal',
    align: 'left',
  }))
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          version: 1,
          canvas: dimensions,
          objects: tooManyObjects,
        }),
        dimensions
      ),
    /20 objetos/i
  )

  const tooManyIcons = Array.from({ length: 9 }, () => ({
    type: 'icon',
    description: 'Ícone',
    x: 0,
    y: 0,
    width: 20,
    height: 20,
  }))
  assert.throws(
    () =>
      parseLabelComposition(
        JSON.stringify({
          version: 1,
          canvas: dimensions,
          objects: tooManyIcons,
        }),
        dimensions
      ),
    /8 ícones/i
  )
})

test('rejects descriptions and imported icon slots that do not match the composition', () => {
  assert.throws(
    () =>
      buildLabelCompositionPrompt({
        description: '  ',
        profileName: '50×30mm',
        width: 400,
        height: 240,
      }),
    /descreva/i
  )
  assert.throws(
    () =>
      buildLabelCompositionPrompt({
        description: 'x'.repeat(501),
        profileName: '50×30mm',
        width: 400,
        height: 240,
      }),
    /500 caracteres/i
  )

  const composition = parseLabelComposition(JSON.stringify(validLayout), dimensions)
  assert.throws(() => toLabelCanvasNodeDrafts(composition, []), /exatamente 1 PNG/i)
  assert.throws(
    () => toLabelCanvasNodeDrafts(composition, ['data:image/png;base64,UE5H', 'data:image/png;base64,extra']),
    /exatamente 1 PNG/i
  )
})

test('recognizes PNG files by their signature rather than extension or MIME type', () => {
  assert.equal(hasPngSignature(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
  assert.equal(hasPngSignature(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 0])), false)
  assert.equal(hasPngSignature(Uint8Array.from([137, 80, 78])), false)
})

test('anexa preparação B1 e metadados de ícone pessoal nos drafts de imagem da composição', () => {
  const composition = parseLabelComposition(JSON.stringify(validLayout), dimensions)
  const b1Preparation = { crop: { x: 0, y: 0, width: 1, height: 1 }, threshold: 130, thickening: 1 }
  const iconGeneration = {
    description: 'Raio',
    prompt: 'raio',
    style: 'silhueta',
    simplification: 'alta',
    variation: 1,
  }
  const nodes = toLabelCanvasNodeDrafts(composition, ['data:image/png;base64,UE5H'], [{ b1Preparation, iconGeneration }])

  const imageNode = nodes.find((n) => n.type === 'image')
  assert.ok(imageNode)
  assert.deepEqual(imageNode.b1Preparation, b1Preparation)
  assert.deepEqual(imageNode.iconGeneration, iconGeneration)
  assert.equal(imageNode.compositionIcon, true)
})
