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

test('busca binária em suggestTextFit encontra o mesmo maior tamanho com chamadas logarítmicas a measure', () => {
  const largeTypography = {
    fontSize: 96,
    fontFamily: 'Arial',
    fontStyle: 'normal',
    lineHeightMultiplier: 1.1,
  }
  const text = 'ETIQUETA INDUSTRIAL DE ALTA PRECISAO 2026'
  let calls = 0
  const countingMeasure = (segment, fontSize) => {
    calls += 1
    return Array.from(segment).length * fontSize * 0.52
  }

  const result = suggestTextFit(text, { width: 160, height: 48 }, largeTypography, countingMeasure, 10)
  assert.equal(result.status, 'fit')
  assert.ok(result.fontSize >= 10 && result.fontSize < 96)

  // Verify the chosen size is truly maximal: fontSize + 1 must not fit under the same measure.
  const nextSizeUp = suggestTextFit(
    text,
    { width: 160, height: 48 },
    { ...largeTypography, fontSize: result.fontSize + 1 },
    measureByCharacter,
    result.fontSize + 1,
  )
  // Using the exact same measure function to check maximality:
  const exactNextUp = suggestTextFit(
    text,
    { width: 160, height: 48 },
    { ...largeTypography, fontSize: result.fontSize + 1 },
    (segment, fontSize) => Array.from(segment).length * fontSize * 0.52,
    result.fontSize + 1,
  )
  assert.equal(exactNextUp.status, 'impossible')
  assert.ok(nextSizeUp.status === 'fit' || nextSizeUp.status === 'impossible')

  // Linear scan across ~80 sizes would invoke measure ~2000 times; binary search uses O(log(span)) steps (~8 steps).
  assert.ok(calls < 300, `expected logarithmic measure calls (< 300), got ${calls}`)
})

test('fast path em suggestTextFit testa largestSize primeiro sem busca extra quando já cabe', () => {
  let seenSizes = new Set()
  const result = suggestTextFit(
    'CURTO',
    { width: 400, height: 100 },
    { ...typography, fontSize: 48 },
    (segment, fontSize) => {
      seenSizes.add(fontSize)
      return Array.from(segment).length * fontSize * 0.5
    },
    10,
  )
  assert.equal(result.status, 'fit')
  assert.equal(result.fontSize, 48)
  assert.deepEqual([...seenSizes], [48])
})
