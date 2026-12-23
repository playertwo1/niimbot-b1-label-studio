import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  appendMissingCsvHeaders,
  decodeCsvFileBytes,
  detectCsvDelimiter,
  extractTemplatePlaceholders,
  normalizeTabularToCsv,
  parseCsvWithIndex,
} from '../src/lib/variable-csv.ts'

test('detectCsvDelimiter detects comma, semicolon (pt-BR decimals), and tab delimiters', () => {
  assert.equal(detectCsvDelimiter('nome,preco\nCafé,12.90'), ',')
  assert.equal(detectCsvDelimiter('nome;preco\nCafé;12,90\nChá;8,50'), ';')
  assert.equal(detectCsvDelimiter('nome\tpreco\nCafé\t12,90\nChá\t8,50'), '\t')
  assert.equal(detectCsvDelimiter('\uFEFFnome;preco\nCafé;12,90'), ';')
})

test('normalizeTabularToCsv converts TSV and semicolon CSV to RFC 4180 CSV with proper quoting', () => {
  const tsv = 'nome\tpreco\tobs\nCafé, Especial\t12,90\t"Forte"'
  const tsvRes = normalizeTabularToCsv(tsv)
  assert.equal(tsvRes.converted, true)
  assert.equal(tsvRes.delimiter, '\t')
  assert.equal(tsvRes.text, 'nome,preco,obs\n"Café, Especial","12,90",Forte')

  const semi = 'produto;preco\nVela Aromática;29,90\nSabonete;14,50'
  const semiRes = normalizeTabularToCsv(semi)
  assert.equal(semiRes.converted, true)
  assert.equal(semiRes.delimiter, ';')
  assert.equal(semiRes.text, 'produto,preco\nVela Aromática,"29,90"\nSabonete,"14,50"')

  const parsed = parseCsvWithIndex(semiRes.text)
  assert.deepEqual(parsed.printRows, [
    { produto: 'Vela Aromática', preco: '29,90' },
    { produto: 'Sabonete', preco: '14,50' },
  ])

  // Standard comma CSV is untouched
  const plain = 'nome,codigo\nProduto A,001'
  const plainRes = normalizeTabularToCsv(plain)
  assert.equal(plainRes.converted, false)
  assert.equal(plainRes.delimiter, ',')
  assert.equal(plainRes.text, plain)
})

test('decodeCsvFileBytes strips UTF-8 BOM and falls back to Windows-1252 on invalid UTF-8 bytes', () => {
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('nome;preço\nCafé;12,90')])
  assert.equal(decodeCsvFileBytes(utf8Bom), 'nome;preço\nCafé;12,90')

  // Windows-1252 encoded "Ação;Café" (ç = 0xE7, ã = 0xE3, é = 0xE9)
  const win1252 = new Uint8Array([0x41, 0xe7, 0xe3, 0x6f, 0x3b, 0x43, 0x61, 0x66, 0xe9])
  assert.equal(decodeCsvFileBytes(win1252), 'Ação;Café')
})

test('parseCsvWithIndex tracks mismatchedColumnRows alongside invalidTimesRows in a single pass', () => {
  const csv = 'nome,codigo,$times\nProd A,001,2\nProd B,002\nProd C,003,abc,extra'
  const parsed = parseCsvWithIndex(csv)
  assert.deepEqual(parsed.mismatchedColumnRows, [2, 3])
  assert.deepEqual(parsed.invalidTimesRows, [3])
})

test('extractTemplatePlaceholders extracts unique placeholders from canvas and HTML while ignoring {{now}}', () => {
  const canvasJson = JSON.stringify({
    version: 1,
    nodes: [
      { id: '1', type: 'text', text: '{{produto}} - {{now}} - {{now+30d|DD/MM/YYYY}}' },
      { id: '2', type: 'qr', content: 'https://ex.com/{{codigo}}?p={{produto}}' },
      { id: '3', type: 'barcode', content: '{{ean}}' },
    ],
  })
  assert.deepEqual(extractTemplatePlaceholders({ mode: 'canvas', canvasJson }), ['produto', 'codigo', 'ean'])

  const html = '<div>{{titulo}} <span>{{lote}}</span> {{now}} {{titulo}}</div>'
  assert.deepEqual(extractTemplatePlaceholders({ mode: 'html', html }), ['titulo', 'lote'])
})

test('appendMissingCsvHeaders appends missing placeholder columns cleanly', () => {
  assert.equal(appendMissingCsvHeaders('', ['nome', 'codigo']), 'nome,codigo')
  assert.equal(appendMissingCsvHeaders('nome\nCafé', ['preco', 'lote']), 'nome,preco,lote\nCafé')
  assert.equal(appendMissingCsvHeaders('nome', ['preco']), 'nome,preco')
})

test('VariableList renders paste handler and inline validation bar without altering active-csv-row-highlight', async () => {
  const src = await readFile(new URL('../src/components/designer/VariableList.tsx', import.meta.url), 'utf8')
  assert.match(src, /onPaste=\{handlePaste\}/)
  assert.match(src, /data-testid="active-csv-row-highlight"/)
  assert.match(src, /data-testid="csv-validation-bar"/)
  assert.match(src, /data-testid="csv-add-missing-columns-btn"/)
})
