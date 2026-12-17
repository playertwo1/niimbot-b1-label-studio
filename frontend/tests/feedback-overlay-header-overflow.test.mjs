import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

async function loadViewportModule() {
  const source = await readFile(new URL('../src/lib/viewport.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`)
}

test('clampDropdownLeft keeps dropdown inside viewport with >= 8px margin on 360px, 768px, and 1280px', async () => {
  const { clampDropdownLeft } = await loadViewportModule()

  // Narrow 360px viewport: 360px menu constrained to 344px should sit at left=8
  assert.equal(clampDropdownLeft(200, 360, 360, 8), 8)
  assert.equal(clampDropdownLeft(0, 344, 360, 8), 8)

  // Right-edge trigger on 768px viewport with 360px menu
  const left768 = clampDropdownLeft(600, 360, 768, 8)
  assert.equal(left768, 768 - 360 - 8)
  assert.ok(left768 >= 8)
  assert.ok(left768 + 360 <= 768 - 8)

  // Right-edge trigger on 1280px viewport with 360px menu
  const left1280 = clampDropdownLeft(1100, 360, 1280, 8)
  assert.equal(left1280, 1280 - 360 - 8)
  assert.ok(left1280 >= 8)
  assert.ok(left1280 + 360 <= 1280 - 8)

  // Normal left-aligned trigger on 1280px viewport stays aligned
  assert.equal(clampDropdownLeft(180, 360, 1280, 8), 180)
})

test('clampRightAlignedDropdownLeft aligns right edge while staying inside viewport', async () => {
  const { clampRightAlignedDropdownLeft } = await loadViewportModule()

  // Trigger right at 1268 on 1280px viewport with 224px menu
  assert.equal(clampRightAlignedDropdownLeft(1268, 224, 1280, 8), 1044)

  // Trigger near left edge on 360px viewport clamps to 8px
  assert.equal(clampRightAlignedDropdownLeft(100, 224, 360, 8), 8)

  // Trigger past right edge on 360px viewport clamps to 360 - 224 - 8 = 128
  assert.equal(clampRightAlignedDropdownLeft(400, 224, 360, 8), 128)
})

test('FeedbackOverlay uses ARIA live regions and accessible dismiss button', async () => {
  const source = await readFile(new URL('../src/components/ui/FeedbackOverlay.tsx', import.meta.url), 'utf8')

  assert.match(source, /role="alert"/)
  assert.match(source, /aria-live="assertive"/)
  assert.match(source, /role="status"/)
  assert.match(source, /aria-live="polite"/)
  assert.match(source, /onClick=\{onDismissError\}/)
  assert.match(source, /aria-label=\{ptBR\.common\.close\}/)
})

test('HeaderOverflowMenu closes on outside click, Escape, and action selection', async () => {
  const source = await readFile(new URL('../src/components/ui/HeaderOverflowMenu.tsx', import.meta.url), 'utf8')
  const hookSource = await readFile(new URL('../src/components/ui/usePortaledMenu.ts', import.meta.url), 'utf8')

  assert.match(source, /role="menu"/)
  assert.match(source, /role="menuitem"/)
  assert.match(source, /aria-haspopup="menu"/)
  assert.match(source, /usePortaledMenu\(\{\s*align:\s*'right',\s*defaultWidth:\s*224,\s*arrows:\s*true\s*\}\)/)
  assert.match(source, /max-w-\[calc\(100vw-16px\)\]/)
  assert.doesNotMatch(source, /addEventListener\('(resize|scroll|mousedown|keydown)'/)

  assert.match(hookSource, /clampRightAlignedDropdownLeft/)
  assert.match(hookSource, /e\.key === 'Escape'/)
  assert.match(hookSource, /document\.addEventListener\('mousedown'/)
  assert.match(hookSource, /window\.addEventListener\('resize'/)
  assert.match(hookSource, /window\.addEventListener\('scroll',\s*handleScrollOrResize,\s*true\)/)
})

test('App.tsx renders FeedbackOverlay outside header, groups actions in Mais menu, clears timers, and keeps secondary toolbar compact', async () => {
  const source = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  // Header uses responsive layout without scrollbar-none clipping and removes M4 badge
  assert.match(source, /<header[^>]*min-w-0\s+whitespace-nowrap/)
  assert.doesNotMatch(source, />M4<\/span>/)

  // FeedbackOverlay rendered outside </header>
  const headerCloseIdx = source.indexOf('</header>')
  const feedbackIdx = source.indexOf('<FeedbackOverlay')
  assert.ok(headerCloseIdx > 0 && feedbackIdx > headerCloseIdx, 'FeedbackOverlay must be rendered outside <header>')

  // Timer cleanup for toast and printSuccess
  assert.match(source, /toastTimeoutRef/)
  assert.match(source, /printSuccessTimeoutRef/)
  assert.match(source, /clearTimeout\(toastTimeoutRef\.current\)/)
  assert.match(source, /clearTimeout\(printSuccessTimeoutRef\.current\)/)

  // All six utility actions plus mobile gallery/quick-label actions grouped in overflowMenuItems
  for (const id of ['gallery', 'quick-label', 'save-file', 'versions', 'label-settings', 'materials', 'history', 'backup']) {
    assert.match(source, new RegExp(`id:\\s*'${id}'`))
  }

  // Secondary toolbar stays single-row below sm and wraps cleanly on sm+
  assert.match(source, /flex flex-nowrap sm:flex-wrap items-center gap-0\.5 sm:gap-x-2 sm:gap-y-1\.5/)
})

test('hasTemplateVariablesContent returns false for empty templates and true when variables, rows, or CSV text exist', async () => {
  const source = await readFile(new URL('../src/lib/variable-csv.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  const { hasTemplateVariablesContent } = await import(
    `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`
  )

  assert.equal(hasTemplateVariablesContent({ variables: [], print_rows: [], variable_text: null }), false)
  assert.equal(hasTemplateVariablesContent({ variables: [], print_rows: [], variable_text: '   \n  ' }), false)
  assert.equal(hasTemplateVariablesContent({ variables: [{ name: 'nome', type: 'text', default: '' }], print_rows: [], variable_text: '' }), true)
  assert.equal(hasTemplateVariablesContent({ variables: [], print_rows: [{ nome: 'A' }], variable_text: '' }), true)
  assert.equal(hasTemplateVariablesContent({ variables: [], print_rows: [], variable_text: 'nome,codigo\nA,001' }), true)
})

test('TemplateDropdown clamps horizontal position, constrains width, and places ID copy inside dropdown menu', async () => {
  const source = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')
  const hookSource = await readFile(new URL('../src/components/ui/usePortaledMenu.ts', import.meta.url), 'utf8')

  assert.match(source, /usePortaledMenu\(\{\s*align:\s*'left',\s*defaultWidth:\s*360\s*\}\)/)
  assert.match(source, /max-w-\[calc\(100vw-16px\)\]/)
  assert.doesNotMatch(source, /addEventListener\('(resize|scroll|mousedown|keydown)'/)
  assert.match(hookSource, /clampDropdownLeft/)

  // Template ID copy button appears after `{open && createPortal(` (inside dropdown menu), not inline next to trigger
  const openIdx = source.indexOf('{open && createPortal(')
  const copyIdx = source.indexOf('navigator.clipboard.writeText(selectedTemplate.id)')
  assert.ok(openIdx > 0 && copyIdx > openIdx, 'Template ID copy action must be inside the dropdown menu')
})

test('PrintHistory drawer includes max-w-full for narrow mobile viewports', async () => {
  const source = await readFile(new URL('../src/components/history/PrintHistory.tsx', import.meta.url), 'utf8')
  assert.match(source, /w-\[400px\]\s+max-w-full/)
})

test('menus em portal gerenciam o foco e o aviso fica fora da barra de impressão', async () => {
  const read = (path) => readFile(new URL(`../src/components/${path}`, import.meta.url), 'utf8')
  assert.match(await read('ui/usePortaledMenu.ts'), /useMenuFocus\(open, menuRef, buttonRef/)
  assert.match(await read('projects/TemplateDropdown.tsx'), /usePortaledMenu\(/)
  assert.match(await read('ui/HeaderOverflowMenu.tsx'), /usePortaledMenu\(/)
  assert.match(await read('ui/FeedbackOverlay.tsx'), /fixed bottom-3 right-3/)
})
