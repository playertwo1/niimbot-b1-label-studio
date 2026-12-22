import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ptBR } from '../src/i18n/pt-BR.ts'
import { formatDocumentTitle } from '../src/hooks/useDocumentTitle.ts'

test('index.html declares pt-BR language and localized Brazilian Portuguese title', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')

  assert.match(html, /<html\s+lang="pt-BR">/i, 'index.html deve declarar lang="pt-BR"')
  assert.doesNotMatch(html, /<html\s+lang="en">/i, 'index.html não deve declarar lang="en"')
  assert.match(
    html,
    /<title>Editor de Etiquetas Niimbot<\/title>/,
    'index.html deve definir o título padrão em português'
  )
  assert.doesNotMatch(
    html,
    /<title>Niimbot Label Designer<\/title>/,
    'index.html não deve manter o título estático em inglês'
  )
})

test('formatDocumentTitle formats titles across all five routes', () => {
  // Home route: /
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: false, templateName: null }),
    'Editor de Etiquetas Niimbot'
  )

  // Editor route: /edit/:templateId
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: false, templateName: 'Etiqueta Produto' }),
    'Etiqueta Produto — Editor de Etiquetas Niimbot'
  )

  // Preview route: /edit/:templateId/preview
  assert.equal(
    formatDocumentTitle({ isPreview: true, isPrint: false, templateName: 'Etiqueta Produto' }),
    'Prévia: Etiqueta Produto — Editor de Etiquetas Niimbot'
  )

  // Print route with template: /edit/:templateId/print
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: true, templateName: 'Etiqueta Produto' }),
    'Imprimir: Etiqueta Produto — Editor de Etiquetas Niimbot'
  )

  // Print route without template: /print
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: true, templateName: null }),
    'Imprimir — Editor de Etiquetas Niimbot'
  )
})

test('formatDocumentTitle handles template renames, whitespace, empty names, and loading states', () => {
  // Rename updates title immediately
  const initialTitle = formatDocumentTitle({
    isPreview: false,
    isPrint: false,
    templateName: 'Lote Janeiro',
  })
  const renamedTitle = formatDocumentTitle({
    isPreview: false,
    isPrint: false,
    templateName: 'Lote Fevereiro',
  })
  assert.equal(initialTitle, 'Lote Janeiro — Editor de Etiquetas Niimbot')
  assert.equal(renamedTitle, 'Lote Fevereiro — Editor de Etiquetas Niimbot')
  assert.notEqual(initialTitle, renamedTitle)

  // Trims surrounding whitespace without leaving extra spaces
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: false, templateName: '  Etiqueta A  ' }),
    'Etiqueta A — Editor de Etiquetas Niimbot'
  )
  assert.equal(
    formatDocumentTitle({ isPreview: true, isPrint: false, templateName: '  Etiqueta A  ' }),
    'Prévia: Etiqueta A — Editor de Etiquetas Niimbot'
  )
  assert.equal(
    formatDocumentTitle({ isPreview: false, isPrint: true, templateName: '  Etiqueta A  ' }),
    'Imprimir: Etiqueta A — Editor de Etiquetas Niimbot'
  )

  // Blank or whitespace-only names fall back cleanly with no stray separator
  for (const blankName of ['', '   ', '\t\n', null, undefined]) {
    assert.equal(
      formatDocumentTitle({ isPreview: false, isPrint: false, templateName: blankName }),
      ptBR.documentTitle.home
    )
    assert.equal(
      formatDocumentTitle({ isPreview: true, isPrint: false, templateName: blankName }),
      'Prévia — Editor de Etiquetas Niimbot'
    )
    assert.equal(
      formatDocumentTitle({ isPreview: false, isPrint: true, templateName: blankName }),
      'Imprimir — Editor de Etiquetas Niimbot'
    )
  }
})

test('App.tsx wires useDocumentTitle with route flags and selectedTemplate?.name', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.match(appSource, /import\s+\{\s*useDocumentTitle\s*\}\s+from\s+['"]\.\/hooks\/useDocumentTitle['"]/)
  assert.match(
    appSource,
    /useDocumentTitle\(\{\s*isPreview,\s*isPrint,\s*templateName:\s*selectedTemplate\?\.name,\s*\}\)/
  )
})
