import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { serializeRowsToCsv } from '../src/lib/variable-csv.ts'

const source = await readFile(new URL('../src/lib/sequence-generator.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const {
  MAX_SEQUENCE_COUNT,
  applySequenceToRows,
  formatSequenceValue,
  generateSequenceValues,
  previewSequence,
  validateSequenceOptions,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('gera sequência padrão CABO-001 a CABO-050 com zeros à esquerda e sufixo opcional', () => {
  const opts = {
    targetVariable: 'codigo',
    prefix: 'CABO-',
    suffix: '',
    start: 1,
    step: 1,
    count: 50,
    minDigits: 3,
  }

  const validation = validateSequenceOptions(opts)
  assert.equal(validation.valid, true)
  assert.equal(validation.errors.length, 0)

  const preview = previewSequence(opts)
  assert.equal(preview.first, 'CABO-001')
  assert.equal(preview.last, 'CABO-050')
  assert.equal(preview.count, 50)

  const values = generateSequenceValues(opts)
  assert.equal(values.length, 50)
  assert.equal(values[0], 'CABO-001')
  assert.equal(values[1], 'CABO-002')
  assert.equal(values[49], 'CABO-050')
})

test('incremento maior que um e sufixo de lote', () => {
  const opts = {
    targetVariable: 'item',
    prefix: 'LOTE-',
    suffix: '-X',
    start: 10,
    step: 5,
    count: 4,
    minDigits: 2,
  }

  const values = generateSequenceValues(opts)
  assert.deepEqual(values, ['LOTE-10-X', 'LOTE-15-X', 'LOTE-20-X', 'LOTE-25-X'])
})

test('validação bloqueia início negativo, incremento zero ou negativo, quantidade zero ou acima do limite', () => {
  // Início negativo
  const v1 = validateSequenceOptions({ targetVariable: 'x', start: -1, step: 1, count: 10, minDigits: 0 })
  assert.equal(v1.valid, false)
  assert.ok(v1.errors.some(e => e.includes('negativo')))

  // Incremento zero
  const v2 = validateSequenceOptions({ targetVariable: 'x', start: 1, step: 0, count: 10, minDigits: 0 })
  assert.equal(v2.valid, false)
  assert.ok(v2.errors.some(e => e.includes('incremento')))

  // Incremento negativo
  const v3 = validateSequenceOptions({ targetVariable: 'x', start: 1, step: -2, count: 10, minDigits: 0 })
  assert.equal(v3.valid, false)
  assert.ok(v3.errors.some(e => e.includes('incremento')))

  // Quantidade zero
  const v4 = validateSequenceOptions({ targetVariable: 'x', start: 1, step: 1, count: 0, minDigits: 0 })
  assert.equal(v4.valid, false)
  assert.ok(v4.errors.some(e => e.includes('quantidade')))

  // Quantidade acima do limite (1001)
  const v5 = validateSequenceOptions({ targetVariable: 'x', start: 1, step: 1, count: 1001, minDigits: 0 })
  assert.equal(v5.valid, false)
  assert.ok(v5.errors.some(e => e.includes('1000')))

  // Variável vazia
  const v6 = validateSequenceOptions({ targetVariable: '', start: 1, step: 1, count: 10, minDigits: 0 })
  assert.equal(v6.valid, false)
  assert.ok(v6.errors.some(e => e.includes('variável')))

  // Variável com caracteres proibidos
  const v7 = validateSequenceOptions({ targetVariable: 'var name with spaces!', start: 1, step: 1, count: 10, minDigits: 0 })
  assert.equal(v7.valid, false)
  assert.ok(v7.errors.some(e => e.includes('inválidos')))
})

test('validação detecta e bloqueia overflow numérico além dos limites seguros de inteiros', () => {
  const opts = {
    targetVariable: 'overflow_test',
    start: Number.MAX_SAFE_INTEGER - 10,
    step: 5,
    count: 10,
    minDigits: 0,
  }

  const v = validateSequenceOptions(opts)
  assert.equal(v.valid, false)
  assert.ok(v.errors.some(e => e.includes('overflow')))
})

test('fronteira do limite máximo de 1.000 itens é aceita com sucesso', () => {
  const opts = {
    targetVariable: 'serial',
    prefix: 'SN-',
    start: 1,
    step: 1,
    count: 1000,
    minDigits: 4,
  }

  const v = validateSequenceOptions(opts)
  assert.equal(v.valid, true)

  const preview = previewSequence(opts)
  assert.equal(preview.first, 'SN-0001')
  assert.equal(preview.last, 'SN-1000')
  assert.equal(preview.count, 1000)
})

test('aplicar em modo replace substitui as linhas existentes preservando colunas adicionais', () => {
  const existingRows = [
    { codigo: 'VELHO-1', local: 'Sala A' },
    { codigo: 'VELHO-2', local: 'Sala B' },
  ]
  const seqValues = ['CABO-001', 'CABO-002', 'CABO-003']

  const result = applySequenceToRows(existingRows, seqValues, 'codigo', 'replace', { local: 'Padrão' })
  assert.equal(result.length, 3)
  assert.equal(result[0].codigo, 'CABO-001')
  assert.equal(result[0].local, 'Padrão')
  assert.equal(result[2].codigo, 'CABO-003')
})

test('aplicar em modo append adiciona ao final das linhas existentes', () => {
  const existingRows = [
    { codigo: 'CABO-001' },
    { codigo: 'CABO-002' },
  ]
  const seqValues = ['CABO-003', 'CABO-004']

  const result = applySequenceToRows(existingRows, seqValues, 'codigo', 'append')
  assert.equal(result.length, 4)
  assert.equal(result[0].codigo, 'CABO-001')
  assert.equal(result[1].codigo, 'CABO-002')
  assert.equal(result[2].codigo, 'CABO-003')
  assert.equal(result[3].codigo, 'CABO-004')
  // Linhas originais não foram mutadas
  assert.equal(existingRows.length, 2)
})

test('serialização em formato CSV RFC4180 preserva vírgulas e aspas', () => {
  const varNames = ['codigo', 'descricao']
  const rows = [
    { codigo: 'CABO-001', descricao: 'Cabo USB, Tipo C' },
    { codigo: 'CABO-002', descricao: 'Cabo "Especial"' },
  ]

  const csv = serializeRowsToCsv(varNames, rows)
  assert.equal(
    csv,
    'codigo,descricao\nCABO-001,"Cabo USB, Tipo C"\nCABO-002,"Cabo ""Especial"""',
  )
})
