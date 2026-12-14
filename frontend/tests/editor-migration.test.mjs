import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  getActivePrintRowFromSelection,
  migrateTsvToCsv,
  parseCSV,
  parseFields,
  quoteField,
  serialize,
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
