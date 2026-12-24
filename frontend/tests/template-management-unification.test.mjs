import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ptBR } from '../src/i18n/pt-BR.ts'

const readSrc = (relPath) => readFile(new URL(`../src/${relPath}`, import.meta.url), 'utf8')

test('TemplateGallery orders saved templates before starters, provides 3-option source filter, dynamic NEW_TEMPLATE_IDS count, and saved management actions', async () => {
  const gallerySrc = await readSrc('components/projects/TemplateGallery.tsx')
  const appSrc = await readSrc('App.tsx')

  // Saved templates appear ahead of built-in starters in Todos
  assert.match(gallerySrc, /return \[\.\.\.saved, \.\.\.builtIn\]/)

  // Three-option source filter with localized labels and counts
  assert.match(gallerySrc, /data-testid="gallery-source-filter"/)
  assert.match(gallerySrc, /ptBR\.templateGallery\.sourceAll/)
  assert.match(gallerySrc, /ptBR\.templateGallery\.sourceSaved/)
  assert.match(gallerySrc, /ptBR\.templateGallery\.sourceStarters/)
  assert.equal(ptBR.templateGallery.sourceAll, 'Todos')
  assert.equal(ptBR.templateGallery.sourceSaved, 'Meus modelos')
  assert.equal(ptBR.templateGallery.sourceStarters, 'Exemplos prontos')

  // Active source filter count uses solid white text on bg-accent for WCAG AA contrast (>= 4.5:1)
  assert.doesNotMatch(gallerySrc, /text-white\/90/)
  assert.match(
    gallerySrc,
    /data-testid="gallery-source-filter"[\s\S]*?<span className=\{`text-\[10px\] \$\{active \? 'text-white' : 'text-ink-muted'\}`\}>\s*\(\{option\.count\}\)\s*<\/span>/,
  )

  // Dynamic NEW_TEMPLATE_IDS.size in active filter summary (no hardcoded 4)
  assert.doesNotMatch(gallerySrc, /✨ 4 Novos Modelos/)
  assert.match(gallerySrc, /ptBR\.templateGallery\.newModelsSummary\(NEW_TEMPLATE_IDS\.size\)/)

  // Saved template card management actions: rename, export JSON, delete with confirmation and inline error handling
  assert.match(gallerySrc, /onRenameTemplate\?:\s*\(id:\s*string,\s*name:\s*string\)\s*=>\s*Promise<void>/)
  assert.match(gallerySrc, /onDeleteTemplate\?:\s*\(id:\s*string\)\s*=>\s*Promise<void>/)
  assert.match(gallerySrc, /downloadJsonFile\(target,\s*`\$\{target\.name\}\.json`\)/)
  assert.match(gallerySrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.rename\}: \$\{entry\.name\}`\}/)
  assert.match(gallerySrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.export\}: \$\{entry\.name\}`\}/)
  assert.match(gallerySrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.delete\}: \$\{entry\.name\}`\}/)
  assert.match(gallerySrc, /ptBR\.templateGallery\.deleteConfirmMessage\(deleteTarget\.name\)/)

  // App.tsx wires rename and delete callbacks to TemplateGallery and uses unified gallery labels
  assert.match(appSrc, /onRenameTemplate=\{handleRenameTemplate\}/)
  assert.match(appSrc, /onDeleteTemplate=\{handleDeleteTemplate\}/)
  assert.match(appSrc, /ptBR\.header\.galleryButton/)
})

test('TemplateDropdown adds quick-filter search, hides raw UUIDs in rows, and moves ID copy to secondary footer utility button', async () => {
  const dropdownSrc = await readSrc('components/projects/TemplateDropdown.tsx')

  // Quick-filter input filtering by name or category
  assert.match(dropdownSrc, /data-testid="template-dropdown-search"/)
  assert.match(dropdownSrc, /ptBR\.templateDropdown\.searchPlaceholder/)
  assert.match(dropdownSrc, /data-testid="template-dropdown-no-results"/)
  assert.match(dropdownSrc, /`\$\{template\.name\} \$\{category\}`\.toLocaleLowerCase\('pt-BR'\)\.includes\(normalized\)/)

  // Raw template.id is no longer rendered inside list rows
  assert.doesNotMatch(dropdownSrc, /<span[^>]*font-mono[^>]*>\{template\.id\}<\/span>/)
  assert.match(dropdownSrc, /\{categoryLabel\} · \{profileLabel\}/)

  // Active template ID copy is in the footer after importTemplate, preserving clipboard copy and polite announce
  const importIdx = dropdownSrc.indexOf('ptBR.templateDropdown.importTemplate')
  const copyBtnIdx = dropdownSrc.indexOf('data-testid="template-dropdown-copy-id-btn"')
  assert.ok(importIdx > 0 && copyBtnIdx > importIdx, 'Copy ID button must appear in the footer after Import Template')
  assert.match(dropdownSrc, /navigator\.clipboard\s*\.writeText\(selectedTemplate\.id\)/)
  assert.match(dropdownSrc, /announce\(ptBR\.templateDropdown\.copied,\s*'polite'\)/)

  // Unified gallery trigger label
  assert.match(dropdownSrc, /ptBR\.templateDropdown\.openGallery/)
})
