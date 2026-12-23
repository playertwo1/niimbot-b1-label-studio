import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PanelSectionHeading } from '../src/components/ui/PanelSectionHeading.tsx'

async function readSrc(relativePath) {
  return readFile(new URL(`../src/${relativePath}`, import.meta.url), 'utf8')
}

test('PanelSectionHeading: defaults to h2 with panel variant typography', () => {
  const html = renderToStaticMarkup(
    React.createElement(PanelSectionHeading, null, 'Propriedades')
  )
  assert.match(html, /^<h2\b/)
  assert.match(html, /class="[^"]*text-xs[^"]*font-semibold[^"]*uppercase[^"]*tracking-wider[^"]*text-ink-secondary[^"]*"/)
  assert.match(html, />Propriedades<\/h2>$/)
})

test('PanelSectionHeading: supports h3/h4 levels, subsection variant, and text color override', () => {
  const subsectionHtml = renderToStaticMarkup(
    React.createElement(PanelSectionHeading, { as: 'h3', variant: 'subsection', className: 'mb-2 px-1' }, 'Texto')
  )
  assert.match(subsectionHtml, /^<h3\b/)
  assert.match(subsectionHtml, /font-medium/)
  assert.match(subsectionHtml, /text-ink-muted/)
  assert.match(subsectionHtml, /mb-2 px-1/)

  const overrideHtml = renderToStaticMarkup(
    React.createElement(PanelSectionHeading, { as: 'h4', className: 'text-ink-primary' }, 'Prévia do Bitmap')
  )
  assert.match(overrideHtml, /^<h4\b/)
  assert.match(overrideHtml, /text-ink-primary/)
  assert.doesNotMatch(overrideHtml, /text-ink-secondary/)
})

test('App.tsx: renders high-contrast skip link before header and main/aside landmarks in all states', async () => {
  const appSrc = await readSrc('App.tsx')

  const skipLinkIdx = appSrc.indexOf('href="#main-content"')
  const headerIdx = appSrc.indexOf('<header ')
  assert.ok(skipLinkIdx !== -1, 'App.tsx must render skip link targeting #main-content')
  assert.ok(headerIdx !== -1 && skipLinkIdx < headerIdx, 'Skip link must appear before top <header>')
  assert.match(appSrc, /sr-only\s+focus:not-sr-only/)
  assert.match(appSrc, /focus:z-\[100\]/)
  assert.match(appSrc, /Pular para o conteúdo principal/)

  // Loading state and active editor state both render <main id="main-content" tabIndex={-1}>
  const mainMatches = appSrc.match(/<main\s+id="main-content"\s+tabIndex=\{-1\}/g) ?? []
  assert.equal(mainMatches.length, 2, 'App.tsx must render <main id="main-content" tabIndex={-1}> for loading and active editor states')

  // Loading state keeps role="status" on an inner element so it does not override <main>
  assert.doesNotMatch(appSrc, /<main[^>]*role="status"/)

  // Desktop right sidebar is a uniquely labeled <aside>
  assert.match(appSrc, /<aside\s+aria-label="Inspetor de propriedades e camadas"/)
})

test('EmptyWorkspace.tsx: exposes #main-content landmark and PanelSectionHeading h3 for saved templates', async () => {
  const src = await readSrc('components/projects/EmptyWorkspace.tsx')
  assert.match(src, /<main\s+id="main-content"\s+tabIndex=\{-1\}/)
  assert.match(src, /<PanelSectionHeading\s+as="h3"\s+variant="subsection"/)
})

test('ToolSidebar.tsx: exposes uniquely labeled aside landmark', async () => {
  const src = await readSrc('components/designer/ToolSidebar.tsx')
  assert.match(src, /<aside\s+aria-label="Ferramentas de desenho"/)
  assert.match(src, /<\/aside>/)
})

test('Custom modal dialogs do not render nested <header> landmarks', async () => {
  const modalFiles = [
    'components/projects/TemplateGallery.tsx',
    'components/designer/QuickLabelModal.tsx',
    'components/designer/IconPrepareModal.tsx',
    'components/designer/LabelComposeModal.tsx',
  ]

  for (const file of modalFiles) {
    const src = await readSrc(file)
    assert.doesNotMatch(src, /<header\b/, `${file} must not render nested <header> inside dialog`)
  }
})

test('Inspector panels and PrintDialog use PanelSectionHeading with sequential levels', async () => {
  const bitmapSrc = await readSrc('components/designer/BitmapPreview.tsx')
  assert.match(bitmapSrc, /<PanelSectionHeading\b[^>]*>Prévia do Bitmap<\/PanelSectionHeading>/)

  const alignSrc = await readSrc('components/designer/AlignPanel.tsx')
  assert.equal((alignSrc.match(/<PanelSectionHeading\b/g) ?? []).length, 2)

  const docAlignSrc = await readSrc('components/designer/DocAlignPanel.tsx')
  assert.equal((docAlignSrc.match(/<PanelSectionHeading\b/g) ?? []).length, 1)

  const layerSrc = await readSrc('components/designer/LayerPanel.tsx')
  assert.equal((layerSrc.match(/<PanelSectionHeading\b/g) ?? []).length, 1)

  const propsSrc = await readSrc('components/designer/PropertiesPanel.tsx')
  assert.equal((propsSrc.match(/<PanelSectionHeading>/g) ?? []).length, 2, 'PropertiesPanel should have 2 h2 PanelSectionHeading usages')
  assert.equal(
    (propsSrc.match(/<PanelSectionHeading\s+as="h3"\s+variant="subsection">/g) ?? []).length,
    8,
    'PropertiesPanel should have 8 h3 subsection PanelSectionHeading usages'
  )

  const printSrc = await readSrc('components/printer/PrintDialog.tsx')
  assert.equal(
    (printSrc.match(/<PanelSectionHeading\s+as="h3"/g) ?? []).length,
    3,
    'PrintDialog should have 3 h3 PanelSectionHeading usages'
  )
})

test('ConfirmDialog and ExpandedBitmapDialog expose h2 titles without skipping heading levels', async () => {
  const confirmSrc = await readSrc('components/ui/ConfirmDialog.tsx')
  assert.match(confirmSrc, /<h2\s+id=\{titleId\}/)
  assert.doesNotMatch(confirmSrc, /<h3\b/)

  const printSrc = await readSrc('components/printer/PrintDialog.tsx')
  assert.match(printSrc, /<h2\s+id=\{titleId\}\s+className="text-xs font-semibold text-gray-200">\s*Prévia ampliada da etiqueta\s*<\/h2>/)
})
