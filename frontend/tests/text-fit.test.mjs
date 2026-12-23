import assert from 'node:assert/strict'
import { test } from 'node:test'
import { suggestTextFit } from '../src/lib/text-fit.ts'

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

test('respeita minFontSize personalizado para auto-shrink abaixo de 16 px', () => {
  const text = 'PRODUTOESPECIAL2026'
  // Box 115x20 px: at 16 px only 1 line fits vertically (2*16=32>20) and 19*16*0.5=152>115 -> impossible;
  // at 10 px, 19*10*0.5=95<=115 and height 10<=20 -> fits!
  const defaultResult = suggestTextFit(text, { width: 115, height: 20 }, typography, measureByCharacter)
  assert.equal(defaultResult.status, 'impossible')
  assert.equal(defaultResult.minimumFontSize, 16)

  const autoShrinkResult = suggestTextFit(
    text,
    { width: 115, height: 20 },
    typography,
    measureByCharacter,
    10,
  )
  assert.equal(autoShrinkResult.status, 'fit')
  assert.ok(autoShrinkResult.fontSize >= 10 && autoShrinkResult.fontSize < 16)

  const stillTooSmall = suggestTextFit(
    text,
    { width: 40, height: 15 },
    typography,
    measureByCharacter,
    10,
  )
  assert.equal(stillTooSmall.status, 'impossible')
  assert.equal(stillTooSmall.minimumFontSize, 10)
})
