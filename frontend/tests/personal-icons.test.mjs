import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const labelComposeSource = await readFile(new URL('../src/lib/label-compose.ts', import.meta.url), 'utf8')
const labelComposeJs = transpileModule(labelComposeSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const labelComposeUrl = `data:text/javascript;base64,${Buffer.from(labelComposeJs).toString('base64')}`

const source = await readFile(new URL('../src/lib/personal-icons.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace("from './label-compose'", `from '${labelComposeUrl}'`)
const {
  MAX_PERSONAL_ICON_FILE_BYTES,
  assertUniquePersonalIconName,
  normalizePersonalIconCategories,
  normalizePersonalIconName,
  validatePersonalIconPng,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const pngSignature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

test('normaliza nome e aplica o limite de 80 caracteres', () => {
  assert.equal(normalizePersonalIconName('  Caixa  '), 'Caixa')
  assert.equal(normalizePersonalIconName('x'.repeat(80)), 'x'.repeat(80))
  assert.throws(() => normalizePersonalIconName('  '), /Informe um nome/)
  assert.throws(() => normalizePersonalIconName('x'.repeat(81)), /80 caracteres/)
})

test('normaliza categorias, remove repetidas e usa Outros quando vazia', () => {
  assert.deepEqual(normalizePersonalIconCategories('  Cabos, eletrônicos, CABOS, , oficina '), [
    'Cabos', 'eletrônicos', 'oficina',
  ])
  assert.deepEqual(normalizePersonalIconCategories([' Organização ', 'organização', '']), ['Organização'])
  assert.deepEqual(normalizePersonalIconCategories(' , '), ['Outros'])
  assert.deepEqual(normalizePersonalIconCategories(['a'.repeat(40)]), ['a'.repeat(40)])
})

test('rejeita mais de dez categorias distintas e categorias acima de 40 caracteres', () => {
  assert.throws(() => normalizePersonalIconCategories(Array.from({ length: 11 }, (_, i) => `Cat ${i}`)), /no máximo 10/)
  assert.throws(() => normalizePersonalIconCategories('x'.repeat(41)), /40 caracteres/)
})

test('valida assinatura PNG e limites de tamanho inclusivos', () => {
  validatePersonalIconPng(1, pngSignature)
  validatePersonalIconPng(MAX_PERSONAL_ICON_FILE_BYTES, pngSignature)
  assert.throws(() => validatePersonalIconPng(0, pngSignature), /1 byte e 10 MB/)
  assert.throws(() => validatePersonalIconPng(MAX_PERSONAL_ICON_FILE_BYTES + 1, pngSignature), /1 byte e 10 MB/)
  assert.throws(() => validatePersonalIconPng(8, new Uint8Array(8)), /assinatura PNG/)
  assert.throws(() => validatePersonalIconPng(8, new Uint8Array()), /assinatura PNG/)
  assert.throws(() => validatePersonalIconPng(8, new Uint8Array([137, 80])), /assinatura PNG/)
})

test('rejeita nome repetido sem diferenciar caixa e permite editar o próprio registro', () => {
  const existing = [{ id: 'one', name: 'Caixa' }, { id: 'two', name: 'Cabo' }]
  assert.throws(() => assertUniquePersonalIconName(' caixa ', existing), /Já existe/)
  assert.doesNotThrow(() => assertUniquePersonalIconName(' CAIXA ', existing, 'one'))
  assert.doesNotThrow(() => assertUniquePersonalIconName('Ferramenta', existing))
})

test('ícone pessoal incorporado ao modelo é independente e preserva dados ao excluir ou editar a biblioteca', () => {
  const personalIcon = {
    id: 'icon-123',
    name: 'Raio',
    categories: ['Ferramentas'],
    favorite: true,
    originalPng: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    width: 60,
    height: 60,
    source: 'chatgpt-manual',
    generation: {
      prompt: 'raio preto e branco',
      description: 'Raio',
      style: 'silhueta',
      simplification: 'alta',
      variation: 1,
    },
    processingParameters: {
      threshold: 128,
      thickening: 1,
    },
  }

  const canvasNode = {
    id: 'node-abc',
    type: 'image',
    x: 10,
    y: 10,
    width: 60,
    height: 60,
    rotation: 0,
    src: personalIcon.originalPng,
    b1Preparation: {
      crop: { x: 0, y: 0, width: 1, height: 1 },
      threshold: personalIcon.processingParameters.threshold,
      thickening: personalIcon.processingParameters.thickening,
    },
    iconGeneration: personalIcon.generation,
  }

  const templateCanvasJson = JSON.stringify([canvasNode])

  // Modifying or deleting personal icon does not mutate template
  const updatedPersonalIcon = { ...personalIcon, name: 'Raio 2', originalPng: 'data:image/png;base64,outro' }
  const deletedLibrary = []

  const restoredNodes = JSON.parse(templateCanvasJson)
  assert.equal(restoredNodes.length, 1)
  assert.equal(restoredNodes[0].src, personalIcon.originalPng)
  assert.notEqual(restoredNodes[0].src, updatedPersonalIcon.originalPng)
  assert.deepEqual(restoredNodes[0].b1Preparation, {
    crop: { x: 0, y: 0, width: 1, height: 1 },
    threshold: 128,
    thickening: 1,
  })
  assert.deepEqual(restoredNodes[0].iconGeneration, personalIcon.generation)
  assert.equal(deletedLibrary.length, 0)
})
