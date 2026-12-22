import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import React from 'react'
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import {
  CSV_TIMES_COLUMN,
  MAX_BATCH_ROW_COPIES,
  computeEffectiveRowCopies,
  extractBatchRowCopies,
  parseCSV,
  parseCsvWithIndex,
  parseRowTimesValue,
  serialize,
} from '../src/lib/variable-csv.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('parseCsvWithIndex recognizes $times column, excludes it from template variables/values, and parses per-row copies', () => {
  const csv = [
    'nome,codigo,$times',
    'Café Arábica,CAF-001,3',
    'Chá Verde,CHA-002,0',
    'Açúcar Mascavo,ACU-003,5',
  ].join('\n')

  const parsed = parseCsvWithIndex(csv)

  assert.equal(parsed.hasTimesColumn, true)
  assert.deepEqual(parsed.variables.map((v) => v.name), ['nome', 'codigo'])
  assert.equal('$times' in parsed.values, false)
  assert.deepEqual(parsed.values, { nome: 'Café Arábica', codigo: 'CAF-001' })
  assert.deepEqual(parsed.rowCopies, [3, 0, 5])
  assert.deepEqual(parsed.invalidTimesRows, [])
  assert.equal(parsed.printRows.length, 3)
  assert.equal(parsed.printRows[0][CSV_TIMES_COLUMN], '3')
  assert.equal(parsed.printRows[1][CSV_TIMES_COLUMN], '0')
  assert.equal(parsed.printRows[2][CSV_TIMES_COLUMN], '5')

  // serialize roundtrip preserves $times column intact
  assert.equal(serialize(parsed.variables, parsed.printRows), csv)

  // parseCSV mirrors parseCsvWithIndex metadata
  const parsedSimple = parseCSV(csv)
  assert.deepEqual(parsedSimple.rowCopies, [3, 0, 5])
  assert.equal(parsedSimple.hasTimesColumn, true)
  assert.deepEqual(parsedSimple.invalidTimesRows, [])
})

test('parseCsvWithIndex defaults missing/blank $times to 1 and warns on negative or non-numeric values', () => {
  const csv = [
    'item,$times',
    'Sem valor,',
    'Espaços,   ',
    'Negativo,-2',
    'Texto,abc',
    'Decimal,2.5',
    'Zero,0',
    'Excesso,1500',
  ].join('\n')

  const parsed = parseCsvWithIndex(csv)

  assert.equal(parsed.hasTimesColumn, true)
  assert.deepEqual(parsed.variables.map((v) => v.name), ['item'])
  assert.deepEqual(parsed.rowCopies, [1, 1, 1, 1, 1, 0, MAX_BATCH_ROW_COPIES])
  assert.deepEqual(parsed.invalidTimesRows, [3, 4, 5])

  // Preflight warning names affected 1-based row numbers
  const warning = ptBR.printDialog.invalidTimesWarning(parsed.invalidTimesRows)
  assert.match(warning, /3, 4, 5/)
  assert.match(warning, /\$times/)
  assert.match(ptBR.printDialog.invalidTimesWarning([2]), /linha 2/)
})

test('parseCsvWithIndex remains backward-compatible for CSVs without $times', () => {
  const csv = 'nome,codigo\nCafé,001\nChá,002'
  const parsed = parseCsvWithIndex(csv)

  assert.equal(parsed.hasTimesColumn, false)
  assert.deepEqual(parsed.rowCopies, [1, 1])
  assert.deepEqual(parsed.invalidTimesRows, [])
  assert.deepEqual(parsed.variables.map((v) => v.name), ['nome', 'codigo'])
  assert.equal(serialize(parsed.variables, parsed.printRows), csv)
})

test('parseRowTimesValue, extractBatchRowCopies, and computeEffectiveRowCopies enforce multiplier math and 999 clamp', () => {
  assert.deepEqual(parseRowTimesValue(undefined), { copies: 1, isInvalid: false })
  assert.deepEqual(parseRowTimesValue(''), { copies: 1, isInvalid: false })
  assert.deepEqual(parseRowTimesValue('0'), { copies: 0, isInvalid: false })
  assert.deepEqual(parseRowTimesValue(' 4 '), { copies: 4, isInvalid: false })
  assert.deepEqual(parseRowTimesValue('-1'), { copies: 1, isInvalid: true })
  assert.deepEqual(parseRowTimesValue('abc'), { copies: 1, isInvalid: true })
  assert.deepEqual(parseRowTimesValue('9999'), { copies: 999, isInvalid: false })

  // Global multiplier math
  assert.equal(computeEffectiveRowCopies(3, 2), 6)
  assert.equal(computeEffectiveRowCopies(2, 2), 4)
  assert.equal(computeEffectiveRowCopies(0, 2, false), 0)
  assert.equal(computeEffectiveRowCopies(0, 2, true), 2)
  assert.equal(computeEffectiveRowCopies(50, 99), MAX_BATCH_ROW_COPIES)

  const extracted = extractBatchRowCopies([
    { nome: 'A', $times: '3' },
    { nome: 'B', $times: '0' },
    { nome: 'C', $times: '2' },
  ])
  assert.equal(extracted.hasTimesColumn, true)
  assert.deepEqual(extracted.rowCopies, [3, 0, 2])
  assert.deepEqual(extracted.invalidTimesRows, [])

  const totalWithMultiplier2 = extracted.rowCopies
    .map((c) => computeEffectiveRowCopies(c, 2))
    .reduce((sum, n) => sum + n, 0)
  assert.equal(totalWithMultiplier2, 10)
})

test('BatchRowSelectionList renders per-row copy badges and dims skipped 0x rows', async () => {
  const printDialogSource = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8',
  )
  const helpersStart = printDialogSource.indexOf('export interface ClearableCanvas')
  const helpersEnd = printDialogSource.indexOf('function sameVariableValues(')
  assert.ok(helpersStart > 0 && helpersEnd > helpersStart)

  const extractedBlock = `
interface BatchRowSelectionListProps {
  rowSummaries: readonly string[]
  rowEffectiveCopies?: readonly number[]
  showCopyBadges?: boolean
  skipCopyBadgeLabel?: string
  selectedRowIndices: ReadonlySet<number>
  carouselIndex: number
  printing: boolean
  onSelectRow: (index: number) => void
  onToggleRow: (index: number) => void
}
export function loadModule(React: any, memo: any) {
${printDialogSource.slice(helpersStart, helpersEnd).replaceAll('export interface ', 'interface ').replaceAll('export function ', 'function ')}
  return { BatchRowSelectionList }
}
`
  const compiled = transpileModule(extractedBlock, {
    compilerOptions: {
      module: ModuleKind.ES2022,
      target: ScriptTarget.ES2022,
      jsx: JsxEmit.React,
    },
  }).outputText

  const { loadModule } = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`,
  )
  const { BatchRowSelectionList } = loadModule(React, React.memo)

  const tree = BatchRowSelectionList.type({
    rowSummaries: ['nome=Café Arábica', 'nome=Chá Verde', 'nome=Açúcar Mascavo'],
    rowEffectiveCopies: [6, 0, 4],
    showCopyBadges: true,
    skipCopyBadgeLabel: ptBR.printDialog.skipCopyBadge,
    selectedRowIndices: new Set([0, 2]),
    carouselIndex: 0,
    printing: false,
    onSelectRow: () => {},
    onToggleRow: () => {},
  })

  const rows = React.Children.toArray(tree.props.children)
  assert.equal(rows.length, 3)

  const [row0Cb, , row0Badge] = React.Children.toArray(rows[0].props.children)
  assert.equal(row0Cb.props.checked, true)
  assert.equal(row0Badge.props.children, '6×')

  const [row1Cb, row1Btn, row1Badge] = React.Children.toArray(rows[1].props.children)
  assert.equal(row1Cb.props.checked, false)
  assert.equal(row1Badge.props.children, '0× · ignorar')
  const [row1LabelSpan, row1SummarySpan] = React.Children.toArray(row1Btn.props.children)
  assert.match(row1LabelSpan.props.className, /text-gray-500/)
  assert.match(row1SummarySpan.props.className, /text-gray-500/)

  const [row2Cb, , row2Badge] = React.Children.toArray(rows[2].props.children)
  assert.equal(row2Cb.props.checked, true)
  assert.equal(row2Badge.props.children, '4×')
})

test('PrintDialog and App wire batch copies-per-row input, $times warnings, per-copy progress, and physical label totals', async () => {
  const dialogSource = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8',
  )
  const appSource = await readFile(
    new URL('../src/App.tsx', import.meta.url),
    'utf8',
  )

  // Quantity input stays visible in batch mode with copiesPerRow label and $times hint
  assert.match(dialogSource, /isBatchMode \? ptBR\.printDialog\.copiesPerRow : 'Quantidade'/)
  assert.match(dialogSource, /ptBR\.printDialog\.timesFromCsvHint/)
  assert.match(dialogSource, /ptBR\.printDialog\.batchSummary\(selectedRows\.length, printRows\.length, totalBatchLabels\)/)
  assert.match(dialogSource, /ptBR\.printDialog\.printBatchButton\(totalBatchLabels\)/)
  assert.match(dialogSource, /ptBR\.printDialog\.invalidTimesWarning\(invalidTimesRows\)/)

  // Batch mode does not hardcode quantity to 1 and enables printingCopy progress
  assert.doesNotMatch(dialogSource, /quantity:\s*isBatchMode\s*\?\s*1\s*:\s*quantity/)
  assert.doesNotMatch(dialogSource, /!isBatchMode && \(printProgress\.totalPages/)
  assert.match(dialogSource, /ptBR\.printDialog\.printingCopy\(printProgress\.page, printProgress\.totalPages\)/)

  // App.tsx reports totalLabels and completedLabels for batch success and cancellation
  assert.match(appSource, /completedLabels \+= rowOptions\.quantity/)
  assert.match(appSource, /ptBR\.messages\.batchPrintCancelled\(completedLabels, totalLabels\)/)
  assert.match(appSource, /ptBR\.messages\.batchPrintSuccess\(totalLabels, printerName\)/)
})
