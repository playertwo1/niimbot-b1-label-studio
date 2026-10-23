import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/icon-prompt.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const { attachIconGenerationMetadata, buildIconPrompt, createIconGenerationMetadata } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const baseOptions = {
  description: 'uma caixa de ferramentas',
  style: 'silhueta',
  simplification: 'alta',
}

test('gera prompt em português com as restrições de impressão B1', () => {
  const prompt = buildIconPrompt({ ...baseOptions, variation: 1 })

  for (const phrase of [
    'UMA única imagem',
    'exatamente UM ícone',
    'fundo branco puro e liso (#FFFFFF)',
    'preto puro (#000000)',
    'alto contraste',
    '1-bit a 203 DPI',
    'traços grossos',
    'vazios amplos',
    'Não inclua texto, letras, palavras, números, emoji, cenário, moldura',
    'Não use tons de cinza',
    'Não crie uma grade, colagem ou múltiplas opções',
  ]) {
    assert.ok(prompt.includes(phrase), `prompt deve conter: ${phrase}`)
  }
  assert.ok(prompt.includes('silhueta sólida'))
  assert.ok(prompt.includes('alta simplificação'))
})

test('normaliza controles, escapa aspas e barras e valida a descrição', () => {
  const prompt = buildIconPrompt({
    ...baseOptions,
    description: '  caixa "azul"\n\u0000 pequena  ',
    variation: 1,
  })

  assert.ok(prompt.includes('“caixa \\"azul\\" pequena”'))
  assert.throws(() => buildIconPrompt({ ...baseOptions, description: '  ', variation: 1 }), /Descreva o objeto/)
  assert.throws(() => buildIconPrompt({ ...baseOptions, description: 'x'.repeat(121), variation: 1 }), /120 caracteres/)
  assert.throws(() => buildIconPrompt({ ...baseOptions, style: 'foto', variation: 1 }), /inválida/)
})

test('as três variações mudam a direção visual e preservam o objeto', () => {
  const prompts = ([1, 2, 3]).map((variation) =>
    buildIconPrompt({ ...baseOptions, variation }),
  )

  assert.equal(new Set(prompts).size, 3)
  assert.ok(prompts.every((prompt) => prompt.includes('uma caixa de ferramentas')))
  assert.ok(prompts[0].includes('de frente'))
  assert.ok(prompts[1].includes('de perfil ou em ângulo de três quartos'))
  assert.ok(prompts[2].includes('composição geométrica vertical ou diagonal'))
})

test('associa e preserva prompt e parâmetros no nó de imagem serializado', () => {
  const metadata = createIconGenerationMetadata({ ...baseOptions, variation: 2 })
  assert.ok(metadata)
  assert.equal(metadata.description, baseOptions.description)
  assert.equal(metadata.style, baseOptions.style)
  assert.equal(metadata.simplification, baseOptions.simplification)
  assert.equal(metadata.variation, 2)
  assert.ok(metadata.prompt.includes('de perfil ou em ângulo de três quartos'))

  const imageNode = attachIconGenerationMetadata({
    id: 'image-1', type: 'image', x: 10, y: 20, width: 30, height: 40, rotation: 0, src: 'data:image/png;base64,AA==',
  }, metadata)
  const saved = JSON.parse(JSON.stringify({ version: 1, nodes: [imageNode] }))
  assert.deepEqual(saved.nodes[0].iconGeneration, metadata)
})

test('não anexa metadata em imports normais, outros nós ou descrição vazia', () => {
  const imageNode = { id: 'image-1', type: 'image', src: 'data:image/png;base64,AA==' }
  const textNode = { id: 'text-1', type: 'text', text: 'Rótulo' }
  const metadata = createIconGenerationMetadata({ ...baseOptions, variation: 1 })

  assert.equal(attachIconGenerationMetadata(imageNode), imageNode)
  assert.equal(attachIconGenerationMetadata(textNode, metadata), textNode)
  assert.equal(createIconGenerationMetadata({ ...baseOptions, description: '   ', variation: 1 }), undefined)
})
