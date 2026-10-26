import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/text-fit.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText.replace(
  "konva/lib/shapes/Text",
  import.meta.resolve('konva/lib/shapes/Text.js'),
)
const { suggestTextFit } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const typography = {
  fontSize: 24,
  fontFamily: 'Arial',
  fontStyle: 'normal',
  lineHeightMultiplier: 1,
}
const measureByCharacter = (text, fontSize) => Array.from(text).length * fontSize * 0.5

test('preserva acentos e quebras manuais sem convertê-los em quebras sugeridas', () => {
  const text = 'Árvore 50×30\r\nCaixa'
  const result = suggestTextFit(text, { width: 300, height: 60 }, typography, measureByCharacter)

  assert.equal(result.status, 'fit')
  assert.equal(result.originalText, text)
  assert.deepEqual(result.lineBreakOffsets, [])
  assert.equal(result.lineCount, 2)
})

test('sugere quebra em texto longo e mantém a string integral', () => {
  const text = 'CABO USB-C 65 W'
  const result = suggestTextFit(text, { width: 84, height: 120 }, typography, measureByCharacter)

  assert.equal(result.status, 'fit')
  assert.equal(result.originalText, text)
  assert.ok(result.lineBreakOffsets.length > 0)
  assert.ok(result.lineBreakOffsets.every((offset) => offset > 0 && offset < text.length))
})

test('retorna impossible no piso de 16 px sem alterar palavra longa', () => {
  const text = 'SUPERCALIFRAGILISTIC'
  const result = suggestTextFit(text, { width: 12, height: 80 }, typography, measureByCharacter)

  assert.equal(result.status, 'impossible')
  assert.equal(result.minimumFontSize, 16)
  assert.equal(result.originalText, text)
})

test('rejeita região inválida e converte falha de medição em resultado explícito', () => {
  assert.equal(
    suggestTextFit('Teste', { width: 0, height: 20 }, typography, measureByCharacter).status,
    'invalid-input',
  )

  const failed = suggestTextFit('Teste', { width: 100, height: 40 }, typography, () => Number.NaN)
  assert.equal(failed.status, 'measurement-error')
  assert.equal(failed.originalText, 'Teste')
})
