import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  getActivePrintRowFromIndex,
  getActivePrintRowFromSelection,
  getCsvRowLineBounds,
  getCsvRowLineBoundsFromIndex,
  migrateTsvToCsv,
  parseCSV,
  parseCsvWithIndex,
  parseFields,
  quoteField,
  serialize,
  serializeRowsToCsv,
} from '../src/lib/variable-csv.ts'

test('getActivePrintRowFromSelection maps header and data lines to 0-based activePrintRow', () => {
  const csv = 'produto,preco,lote\nCafe,19.90,L01\nCha,12.50,L02\nBolo,25.00,L03'

  // Line 0 (header): positions 0..18 -> clamped to row 0
  assert.equal(getActivePrintRowFromSelection(csv, 0), 0)
  assert.equal(getActivePrintRowFromSelection(csv, 7), 0)
  assert.equal(getActivePrintRowFromSelection(csv, 18), 0)

  // Line 1 (first data row: "Cafe,19.90,L01"): starts at index 19 -> row 0
  assert.equal(getActivePrintRowFromSelection(csv, 19), 0)
  assert.equal(getActivePrintRowFromSelection(csv, 25), 0)
  assert.equal(getActivePrintRowFromSelection(csv, 33), 0)

  // Line 2 (second data row: "Cha,12.50,L02"): starts at index 34 -> row 1
  assert.equal(getActivePrintRowFromSelection(csv, 34), 1)
  assert.equal(getActivePrintRowFromSelection(csv, 40), 1)
  assert.equal(getActivePrintRowFromSelection(csv, 47), 1)

  // Line 3 (third data row: "Bolo,25.00,L03"): starts at index 48 -> row 2
  assert.equal(getActivePrintRowFromSelection(csv, 48), 2)
  assert.equal(getActivePrintRowFromSelection(csv, csv.length), 2)
})

test('getActivePrintRowFromSelection handles empty text, CRLF, and out-of-range offsets', () => {
  assert.equal(getActivePrintRowFromSelection('', 0), 0)
  assert.equal(getActivePrintRowFromSelection('', 5), 0)
  assert.equal(getActivePrintRowFromSelection('a,b\n1,2\n3,4', -10), 0)
  assert.equal(getActivePrintRowFromSelection('a,b\n1,2\n3,4', 999), 1)

  const crlf = 'nome,qtd\r\nItem A,1\r\nItem B,2\r\nItem C,3'
  assert.equal(getActivePrintRowFromSelection(crlf, 0), 0)
  assert.equal(getActivePrintRowFromSelection(crlf, crlf.indexOf('Item A')), 0)
  assert.equal(getActivePrintRowFromSelection(crlf, crlf.indexOf('Item B')), 1)
  assert.equal(getActivePrintRowFromSelection(crlf, crlf.indexOf('Item C')), 2)
})

test('CSV parsing, quoting, serialization, and TSV migration round-trip cleanly', () => {
  assert.equal(quoteField('plain'), 'plain')
  assert.equal(quoteField('a,b'), '"a,b"')
  assert.equal(quoteField('say "hi"'), '"say ""hi"""')

  assert.deepEqual(parseFields('a,"b,c","d""e",f'), ['a', 'b,c', 'd"e', 'f'])

  const migrated = migrateTsvToCsv('nome\tpreco\nCafe\t10\nCha\t8')
  assert.equal(migrated, 'nome,preco\nCafe,10\nCha,8')
  assert.equal(migrateTsvToCsv('nome,preco\nCafe,10'), 'nome,preco\nCafe,10')

  const parsed = parseCSV('nome,descricao\n"Cafe, Especial","Torra ""Media"""\nCha,Verde')
  assert.deepEqual(parsed.variables, [
    { name: 'nome', type: 'text', default: '' },
    { name: 'descricao', type: 'text', default: '' },
  ])
  assert.deepEqual(parsed.values, {
    nome: 'Cafe, Especial',
    descricao: 'Torra "Media"',
  })
  assert.equal(parsed.printRows.length, 2)
  assert.equal(
    serialize(parsed.variables, parsed.printRows),
    'nome,descricao\n"Cafe, Especial","Torra ""Media"""\nCha,Verde'
  )
})

test('parseFields handles trailing quoted fields without phantom columns while preserving trailing commas', () => {
  assert.deepEqual(parseFields('a,"b,c"'), ['a', 'b,c'])
  assert.deepEqual(parseFields('"only"'), ['only'])
  assert.deepEqual(parseFields('a,"b""c"'), ['a', 'b"c'])
  assert.deepEqual(parseFields('a,b,'), ['a', 'b', ''])
  assert.deepEqual(parseFields('a,"b,c",'), ['a', 'b,c', ''])
  assert.deepEqual(parseFields('""'), [''])
  assert.deepEqual(parseFields(''), [''])
})

test('quoteField and serializeRowsToCsv quote carriage returns and round-trip multiline quoted CSV', () => {
  assert.equal(quoteField('line1\rline2'), '"line1\rline2"')
  assert.equal(quoteField('line1\r\nline2'), '"line1\r\nline2"')
  assert.equal(quoteField('line1\nline2'), '"line1\nline2"')

  const varNames = ['nome', 'endereco']
  const rows = [
    { nome: 'Cafe "A"', endereco: 'Rua 1, 100\nSala 2' },
    { nome: 'Cha', endereco: 'Av. Central\rBloco B' },
  ]
  const csv = serializeRowsToCsv(varNames, rows)
  assert.equal(
    csv,
    'nome,endereco\n"Cafe ""A""","Rua 1, 100\nSala 2"\nCha,"Av. Central\rBloco B"'
  )

  const parsed = parseCSV(csv)
  assert.deepEqual(parsed.printRows, rows)
  assert.equal(serialize(parsed.variables, parsed.printRows), csv)
  assert.equal(serializeRowsToCsv(varNames, []), 'nome,endereco')
})

test('parseCSV handles Windows CRLF pastes, empty CRLF lines, and unclosed trailing quotes gracefully', () => {
  const crlfWithBlanks = 'nome,descricao\r\n\r\nCafe,"Torra, Media"\r\n\r\nCha,Verde\r\n'
  const parsed = parseCSV(crlfWithBlanks)
  assert.deepEqual(
    parsed.variables.map((v) => v.name),
    ['nome', 'descricao']
  )
  assert.deepEqual(parsed.printRows, [
    { nome: 'Cafe', descricao: 'Torra, Media' },
    { nome: 'Cha', descricao: 'Verde' },
  ])
  assert.deepEqual(parsed.values, { nome: 'Cafe', descricao: 'Torra, Media' })

  // Unclosed trailing quote during live typing should not throw or freeze
  const liveTyping = 'nome,nota\nCafe,"Linha 1\nLinha 2'
  const partial = parseCSV(liveTyping)
  assert.deepEqual(partial.printRows, [{ nome: 'Cafe', nota: 'Linha 1\nLinha 2' }])
})

test('getActivePrintRowFromSelection and getCsvRowLineBounds track multiline quoted rows and blank lines', () => {
  const csv = [
    'nome,endereco',
    '"Cafe","Rua 1',
    'Sala 2',
    'Bloco A"',
    '',
    'Cha,Centro',
  ].join('\n')

  // Header -> clamped to row 0
  assert.equal(getActivePrintRowFromSelection(csv, 0), 0)
  assert.equal(getActivePrintRowFromSelection(csv, csv.indexOf('endereco')), 0)

  // Every physical line inside row 0 maps to active row 0
  assert.equal(getActivePrintRowFromSelection(csv, csv.indexOf('"Cafe"')), 0)
  assert.equal(getActivePrintRowFromSelection(csv, csv.indexOf('Sala 2')), 0)
  assert.equal(getActivePrintRowFromSelection(csv, csv.indexOf('Bloco A"')), 0)

  // Row 1 ("Cha,Centro") starts after the multiline row and blank line -> maps to row 1
  assert.equal(getActivePrintRowFromSelection(csv, csv.indexOf('Cha,Centro')), 1)
  assert.equal(getActivePrintRowFromSelection(csv, csv.length), 1)
  assert.equal(getActivePrintRowFromSelection(csv, csv.length + 100), 1)

  // Physical line bounds for highlight positioning
  assert.deepEqual(getCsvRowLineBounds(csv, 0), { startLine: 1, lineCount: 3 })
  assert.deepEqual(getCsvRowLineBounds(csv, 1), { startLine: 5, lineCount: 1 })
  // Clamping out-of-range row indices
  assert.deepEqual(getCsvRowLineBounds(csv, -1), { startLine: 1, lineCount: 3 })
  assert.deepEqual(getCsvRowLineBounds(csv, 99), { startLine: 5, lineCount: 1 })
  // Empty CSV fallback
  assert.deepEqual(getCsvRowLineBounds('', 0), { startLine: 1, lineCount: 1 })
})

test('App.tsx lazy-loads HtmlEditor inside Suspense and guards .cm-editor shortcuts', async () => {
  const [appSource, dialogA11ySource] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/ui/useDialogAccessibility.ts', import.meta.url), 'utf8'),
  ])

  assert.doesNotMatch(
    appSource,
    /import\s+\{\s*HtmlEditor\s*\}\s+from\s+['"]\.\/components\/designer\/HtmlEditor['"]/,
    'HtmlEditor must not be statically imported in App.tsx'
  )
  assert.match(
    appSource,
    /const\s+HtmlEditor\s*=\s*lazy\(\(\)\s*=>\s*import\(['"]\.\/components\/designer\/HtmlEditor['"]\)/,
    'HtmlEditor must be lazily imported in App.tsx'
  )
  assert.match(
    appSource,
    /<Suspense[\s\S]*?<HtmlEditor/,
    'HtmlEditor must be wrapped in a Suspense boundary'
  )
  assert.match(appSource, /shouldIgnoreGlobalShortcut\(e\)/)
  assert.doesNotMatch(appSource, /\.monaco-editor/)
  assert.match(dialogA11ySource, /\.closest\('\.cm-editor'\)/)
  assert.doesNotMatch(dialogA11ySource, /\.monaco-editor/)
})

test('LabelCanvas, VariableList, and HtmlEditor have zero Monaco references and use CodeMirror/textarea', async () => {
  const [labelCanvasSource, variableListSource, htmlEditorSource] = await Promise.all([
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/VariableList.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(labelCanvasSource, /shouldIgnoreGlobalShortcut\(e\)/)
  assert.doesNotMatch(labelCanvasSource, /\.monaco-editor/)

  assert.match(variableListSource, /<textarea\b/)
  assert.doesNotMatch(variableListSource, /monaco-editor/)

  assert.match(htmlEditorSource, /@codemirror\/lang-html/)
  assert.match(htmlEditorSource, /@codemirror\/theme-one-dark/)
  assert.match(htmlEditorSource, /EditorView\.lineWrapping/)
  assert.doesNotMatch(htmlEditorSource, /monaco-editor/)
})

test('parseCsvWithIndex, getActivePrintRowFromIndex, and getCsvRowLineBoundsFromIndex match legacy helpers across edge cases', () => {
  const cases = [
    '',
    'nome,preco',
    'nome,preco\n',
    'nome,preco\r\n\r\n',
    'nome,descricao\r\n\r\nCafe,"Torra, ""Media"""\r\n\r\nCha,Verde\r\n',
    'nome,nota\nCafe,"Linha 1\nLinha 2',
    'nome,obs\n"A"stray,"B""C"tail\nD,E',
    [
      'nome,endereco',
      '"Cafe","Rua 1',
      'Sala 2',
      'Bloco A"',
      '',
      '',
      'Cha,"Av. Central\rBloco B"',
      '',
      'Bolo,"Sem, aspas ""extra"""',
    ].join('\n'),
  ]

  for (const csv of cases) {
    const indexed = parseCsvWithIndex(csv)
    const legacy = parseCSV(csv)

    assert.deepEqual(indexed.variables, legacy.variables)
    assert.deepEqual(indexed.values, legacy.values)
    assert.deepEqual(indexed.printRows, legacy.printRows)
    assert.equal(indexed.dataRows.length, legacy.printRows.length)

    // Independent linear-scan reference matching the original algorithm
    const linearActiveRow = (offset) => {
      if (indexed.dataRows.length === 0) return 0
      const clamped = Math.max(0, Math.min(offset, csv.length))
      let activeIndex = 0
      for (let i = 0; i < indexed.dataRows.length; i++) {
        if (clamped >= indexed.dataRows[i].startOffset) {
          activeIndex = i
        } else {
          break
        }
      }
      return activeIndex
    }

    // Verify every offset from -2 to csv.length + 2 (including header, blank lines, and EOF)
    for (let offset = -2; offset <= csv.length + 2; offset++) {
      const expected = linearActiveRow(offset)
      assert.equal(
        getActivePrintRowFromIndex(indexed, offset),
        expected,
        `Binary search mismatch at offset ${offset} for CSV: ${JSON.stringify(csv)}`
      )
      assert.equal(
        getActivePrintRowFromSelection(csv, offset),
        expected,
        `Legacy helper mismatch at offset ${offset} for CSV: ${JSON.stringify(csv)}`
      )
    }

    // Verify line bounds for out-of-range and in-range row indices
    for (let rowIndex = -2; rowIndex <= indexed.dataRows.length + 2; rowIndex++) {
      assert.deepEqual(
        getCsvRowLineBoundsFromIndex(indexed, rowIndex),
        getCsvRowLineBounds(csv, rowIndex),
        `Bounds mismatch at rowIndex ${rowIndex}`
      )
    }
  }
})

test('getActivePrintRowFromIndex binary search matches every boundary across a multi-row CSV with blank lines', () => {
  const lines = ['id,nome,obs']
  for (let i = 0; i < 64; i++) {
    if (i % 7 === 0) {
      lines.push('')
    }
    lines.push(`${i},"Item ""${i}""","Linha A\nLinha B ${i}"`)
  }
  const csv = lines.join('\n')
  const indexed = parseCsvWithIndex(csv)

  assert.equal(indexed.dataRows.length, 64)
  assert.equal(indexed.printRows[0].nome, 'Item "0"')
  assert.equal(indexed.printRows[0].obs, 'Linha A\nLinha B 0')
  assert.equal(getActivePrintRowFromIndex(indexed, -100), 0)
  assert.equal(getActivePrintRowFromIndex(indexed, 0), 0)
  assert.equal(getActivePrintRowFromIndex(indexed, csv.length + 50), 63)

  for (let i = 0; i < indexed.dataRows.length; i++) {
    const row = indexed.dataRows[i]
    const midOffset = Math.floor((row.startOffset + row.endOffset) / 2)
    assert.equal(getActivePrintRowFromIndex(indexed, row.startOffset), i)
    assert.equal(getActivePrintRowFromIndex(indexed, midOffset), i)
    assert.equal(getActivePrintRowFromIndex(indexed, row.endOffset), i)
    if (i > 0) {
      assert.equal(getActivePrintRowFromIndex(indexed, row.startOffset - 1), i - 1)
    }
    assert.deepEqual(getCsvRowLineBoundsFromIndex(indexed, i), {
      startLine: row.startLine,
      lineCount: row.lineCount,
    })
  }
})

test('VariableList memoizes the parsed CSV index with useMemo instead of reparsing in render', async () => {
  const variableListSource = await readFile(
    new URL('../src/components/designer/VariableList.tsx', import.meta.url),
    'utf8'
  )

  assert.match(variableListSource, /useMemo\(\(\)\s*=>\s*getOrParseIndex\(text\),\s*\[text\]\)/)
  assert.match(variableListSource, /parseCsvWithIndex\(/)
  assert.match(variableListSource, /getActivePrintRowFromIndex\(/)
  assert.match(variableListSource, /getCsvRowLineBoundsFromIndex\(parsedIndex,\s*clampedActiveRow\)/)
  assert.doesNotMatch(variableListSource, /getCsvRowLineBounds\(/)
})
