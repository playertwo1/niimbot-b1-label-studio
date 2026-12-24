import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

function hexToRgb(hex) {
  const clean = hex.replace(/^#/, '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean
  const num = Number.parseInt(full, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

test('Tailwind tokens: dark-surface ink tokens meet WCAG 2.1 AA (>= 4.5:1) and zIndex supports nested confirm overlays', async () => {
  const configSrc = await readFile(new URL('../tailwind.config.ts', import.meta.url), 'utf8')

  const inkBlock = configSrc.match(/ink:\s*\{([\s\S]*?)\}/)
  assert.ok(inkBlock, 'tailwind.config.ts must define semantic ink color tokens')

  const tokens = Object.fromEntries(Array.from(inkBlock[1].matchAll(/(\w+):\s*'(#[0-9a-fA-F]{3,6})'/g)).map(([, k, v]) => [k, v]))

  assert.ok(tokens.primary, 'ink.primary token must be defined')
  assert.ok(tokens.secondary, 'ink.secondary token must be defined')
  assert.ok(tokens.muted, 'ink.muted token must be defined')

  const darkSurfaces = ['#2a2a2a', '#222222', '#1a1a1a']
  for (const [tokenName, fgHex] of Object.entries(tokens)) {
    for (const bgHex of darkSurfaces) {
      const ratio = contrastRatio(fgHex, bgHex)
      assert.ok(ratio >= 4.5, `ink.${tokenName} (${fgHex}) on ${bgHex} contrast ratio ${ratio.toFixed(2)}:1 must be >= 4.5:1`)
    }
  }

  assert.match(configSrc, /zIndex:\s*\{[\s\S]*confirm:\s*'60'/, 'tailwind.config.ts must define zIndex.confirm above z-50')
})

test('Contrast migration: no text-gray-600 or text-gray-500 in BitmapPreview, PropertiesPanel, PrintBasketModal, or App variables bar', async () => {
  const files = [
    '../src/components/designer/BitmapPreview.tsx',
    '../src/components/designer/PropertiesPanel.tsx',
    '../src/components/printer/PrintBasketModal.tsx',
  ]

  for (const relPath of files) {
    const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /\btext-gray-600\b/, `${relPath} must not use low-contrast text-gray-600`)
    assert.doesNotMatch(src, /\btext-gray-500\b/, `${relPath} must not use low-contrast text-gray-500`)
    assert.match(src, /\btext-ink-(primary|secondary|muted)\b/, `${relPath} must use semantic ink contrast tokens`)
  }

  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const varPaneSection = appSrc.match(/\{\/\*\s*Variable pane\s*\*\/\}[\s\S]*?<\/button>/)
  assert.ok(varPaneSection, 'App.tsx must contain the Variable pane toggle button')
  assert.doesNotMatch(varPaneSection[0], /\btext-gray-[56]00\b/, 'Variables pane toggle must not use text-gray-500 or text-gray-600')
  assert.match(varPaneSection[0], /\btext-ink-(primary|secondary|muted)\b/, 'Variables pane toggle must use semantic AA contrast token')
  assert.match(varPaneSection[0], /aria-expanded=\{varPaneOpen\}/, 'Variables pane toggle must expose aria-expanded={varPaneOpen}')
})

test('Shared primitives: IconButton, ToggleButtonGroup, and ConfirmDialog enforce accessibility contracts', async () => {
  const iconBtnSrc = await readFile(new URL('../src/components/ui/IconButton.tsx', import.meta.url), 'utf8')
  assert.match(iconBtnSrc, /'aria-label':\s*string/, 'IconButton must require aria-label')
  assert.match(iconBtnSrc, /type="button"/, 'IconButton must emit type="button"')
  assert.match(iconBtnSrc, /aria-label=\{ariaLabel\}/, 'IconButton must forward aria-label')

  const toggleSrc = await readFile(new URL('../src/components/ui/ToggleButtonGroup.tsx', import.meta.url), 'utf8')
  assert.match(toggleSrc, /type="button"/, 'ToggleButton must emit type="button"')
  assert.match(toggleSrc, /aria-pressed=\{pressed\}/, 'ToggleButton must emit aria-pressed')
  assert.match(toggleSrc, /export function ToggleButtonGroup/, 'ToggleButtonGroup must be exported')

  const confirmSrc = await readFile(new URL('../src/components/ui/ConfirmDialog.tsx', import.meta.url), 'utf8')
  assert.match(confirmSrc, /createPortal\([\s\S]*document\.body\s*\)/, 'ConfirmDialog must portal to document.body')
  assert.match(confirmSrc, /useDialogAccessibility<HTMLDivElement>/, 'ConfirmDialog must use useDialogAccessibility')
  assert.match(confirmSrc, /role="alertdialog"/, 'ConfirmDialog must expose role="alertdialog"')
  assert.match(confirmSrc, /aria-modal="true"/, 'ConfirmDialog must expose aria-modal="true"')
  assert.match(confirmSrc, /aria-labelledby=\{titleId\}/, 'ConfirmDialog must bind aria-labelledby')
  assert.match(confirmSrc, /z-confirm/, 'ConfirmDialog must use explicit z-confirm layer above z-50')
})

test('Icon-only controls: AlignPanel (8), DocAlignPanel (6), and PrintBasketModal (6) use IconButton with Portuguese aria-label', async () => {
  const alignSrc = await readFile(new URL('../src/components/designer/AlignPanel.tsx', import.meta.url), 'utf8')
  assert.match(alignSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.doesNotMatch(alignSrc, /<button\b/, 'AlignPanel should migrate all icon buttons to IconButton')
  assert.equal((alignSrc.match(/<IconButton\b/g) ?? []).length, 2, 'AlignPanel maps 6 align + 2 distribute entries via IconButton')
  assert.match(alignSrc, /aria-label=\{e\.title\}/)

  const docAlignSrc = await readFile(new URL('../src/components/designer/DocAlignPanel.tsx', import.meta.url), 'utf8')
  assert.match(docAlignSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.doesNotMatch(docAlignSrc, /<button\b/, 'DocAlignPanel should migrate all 6 icon buttons to IconButton')
  assert.match(docAlignSrc, /aria-label=\{e\.title\}/)

  const basketSrc = await readFile(new URL('../src/components/printer/PrintBasketModal.tsx', import.meta.url), 'utf8')
  assert.match(basketSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.equal(
    (basketSrc.match(/<IconButton\b/g) ?? []).length,
    6,
    'PrintBasketModal should use IconButton for close + 5 row icon controls'
  )
  assert.match(basketSrc, /aria-label=\{`Diminuir quantidade de \$\{item\.templateName\}`\}/)
  assert.match(basketSrc, /aria-label=\{`Aumentar quantidade de \$\{item\.templateName\}`\}/)
  assert.match(basketSrc, /aria-label=\{`Mover \$\{item\.templateName\} para cima`\}/)
  assert.match(basketSrc, /aria-label=\{`Mover \$\{item\.templateName\} para baixo`\}/)
  assert.match(basketSrc, /aria-label=\{`Remover \$\{item\.templateName\} da cesta`\}/)
})

test('Toggle groups: ToolSidebar, PropertiesPanel, and PrintDialog emit type="button" and aria-pressed via shared primitives', async () => {
  const toolSidebarSrc = await readFile(new URL('../src/components/designer/ToolSidebar.tsx', import.meta.url), 'utf8')
  assert.match(toolSidebarSrc, /import \{ ToggleButtonGroup[\s\S]*\} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.match(toolSidebarSrc, /<ToggleButtonGroup\b/)
  const toolMatches = toolSidebarSrc.match(/\{\s*value:\s*'(select|text|rect|circle|line|frame|qr|barcode|image|icon)'/g) ?? []
  assert.equal(toolMatches.length, 10, 'ToolSidebar must configure all 10 tools in ToggleButtonGroup')

  const propsSrc = await readFile(new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url), 'utf8')
  assert.match(propsSrc, /import \{ ToggleButton, ToggleButtonGroup \} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.equal((propsSrc.match(/<ToggleButton\b/g) ?? []).length, 2, 'PropertiesPanel must use ToggleButton for Bold and Italic')
  assert.equal(
    (propsSrc.match(/<ToggleButtonGroup\b/g) ?? []).length,
    5,
    'PropertiesPanel must use ToggleButtonGroup for align, heightMode, verticalAlign, QR errorCorrection, and ditherAlgorithm'
  )

  const printDialogSrc = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  assert.match(printDialogSrc, /import \{ ToggleButtonGroup \} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.match(printDialogSrc, /<ToggleButtonGroup[\s\S]*value=\{printHalf\}/, 'PrintDialog printHalf buttons must use ToggleButtonGroup')
})

test('PrintBasketModal: replaces broken z-60 ConfirmOverlay and native confirm() with portaled ConfirmDialog', async () => {
  const basketSrc = await readFile(new URL('../src/components/printer/PrintBasketModal.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(basketSrc, /\bz-60\b/, 'PrintBasketModal must not contain invalid z-60 class')
  assert.doesNotMatch(basketSrc, /\b(?:window\.)?confirm\s*\(/, 'PrintBasketModal must not call native confirm()')
  assert.match(basketSrc, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.equal(
    (basketSrc.match(/<ConfirmDialog\b/g) ?? []).length,
    2,
    'PrintBasketModal must render ConfirmDialog for both print and clear actions'
  )
})

test('Localization: PropertiesPanel uses ptBR for empty-selection and multi-selection messages with no English strings', async () => {
  const propsSrc = await readFile(new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url), 'utf8')
  const ptBrSrc = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')

  assert.doesNotMatch(propsSrc, /Select an element to edit its properties/)
  assert.doesNotMatch(propsSrc, /elements selected\. Use the align panel above/)
  assert.doesNotMatch(propsSrc, /Properties \(\{selectedObject\.length\}\)/)
  assert.match(propsSrc, /ptBR\.properties\.emptySelection/)
  assert.match(propsSrc, /ptBR\.properties\.multiSelectionTitle\(selectedObject\.length\)/)
  assert.match(propsSrc, /ptBR\.properties\.multiSelectionHint\(selectedObject\.length\)/)
  assert.match(ptBrSrc, /emptySelection:\s*'Selecione um elemento para editar as propriedades'/)
})

test('Tailwind semantic contrast tokens: accent, border-control, and focus meet WCAG 2.2 AA ratios', async () => {
  const configSrc = await readFile(new URL('../tailwind.config.ts', import.meta.url), 'utf8')

  const accentBlock = configSrc.match(/accent:\s*\{([\s\S]*?)\}/)
  assert.ok(accentBlock, 'tailwind.config.ts must define structured semantic accent tokens')
  const accentTokens = Object.fromEntries(Array.from(accentBlock[1].matchAll(/(\w+):\s*'(#[0-9a-fA-F]{3,6})'/g)).map(([, k, v]) => [k, v]))

  assert.equal(accentTokens.DEFAULT, '#2563eb', 'accent.DEFAULT must be #2563eb')
  assert.equal(accentTokens.hover, '#1d4ed8', 'accent.hover must be #1d4ed8')
  assert.equal(accentTokens.fg, '#60a5fa', 'accent.fg must be #60a5fa')

  // Primary button white text on accent rest and hover (>= 4.5:1)
  assert.ok(contrastRatio('#ffffff', accentTokens.DEFAULT) >= 4.5, 'white on accent.DEFAULT must be >= 4.5:1')
  assert.ok(contrastRatio('#ffffff', accentTokens.hover) >= 4.5, 'white on accent.hover must be >= 4.5:1')

  // Accent foreground text on dark surfaces (>= 4.5:1)
  for (const bgHex of ['#2a2a2a', '#222222', '#1a1a1a']) {
    assert.ok(contrastRatio(accentTokens.fg, bgHex) >= 4.5, `accent.fg on ${bgHex} must be >= 4.5:1`)
  }

  // Control border and focus ring tokens (>= 3.0:1 non-text contrast)
  const borderBlock = configSrc.match(/borderColor:\s*\{([\s\S]*?)\}/)
  assert.ok(borderBlock, 'tailwind.config.ts must define borderColor semantic tokens')
  const borderTokens = Object.fromEntries(Array.from(borderBlock[1].matchAll(/(\w+):\s*'(#[0-9a-fA-F]{3,6})'/g)).map(([, k, v]) => [k, v]))
  assert.equal(borderTokens.control, '#808080', 'borderColor.control must be #808080')
  assert.equal(borderTokens.focus, '#60a5fa', 'borderColor.focus must be #60a5fa')

  for (const bgHex of ['#2a2a2a', '#1a1a1a']) {
    assert.ok(contrastRatio(borderTokens.control, bgHex) >= 3.0, `border-control on ${bgHex} must be >= 3.0:1`)
    assert.ok(contrastRatio(borderTokens.focus, bgHex) >= 3.0, `border-focus on ${bgHex} must be >= 3.0:1`)
  }
})

test('CodeMirror HtmlEditor: applies WCAG AA contrast overrides over oneDark (#282c34)', async () => {
  const htmlEditorSrc = await readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8')
  assert.match(htmlEditorSrc, /Prec\.high\(editorLayoutTheme\)/, 'HtmlEditor must layer gutter theme with Prec.high')
  assert.match(
    htmlEditorSrc,
    /Prec\.high\(syntaxHighlighting\(editorContrastHighlightStyle\)\)/,
    'HtmlEditor must layer syntax highlight overrides with Prec.high'
  )
  assert.match(htmlEditorSrc, /#9da5b4/, 'HtmlEditor gutters must use #9da5b4')
  assert.match(htmlEditorSrc, /#9aa2b1/, 'HtmlEditor comments must use #9aa2b1')
  assert.match(htmlEditorSrc, /#f07178/, 'HtmlEditor HTML tags must use #f07178')

  const cmBg = '#282c34'
  assert.ok(contrastRatio('#9da5b4', cmBg) >= 4.5, 'CodeMirror gutter #9da5b4 on #282c34 must be >= 4.5:1')
  assert.ok(contrastRatio('#9aa2b1', cmBg) >= 4.5, 'CodeMirror comment #9aa2b1 on #282c34 must be >= 4.5:1')
  assert.ok(contrastRatio('#f07178', cmBg) >= 4.5, 'CodeMirror tag #f07178 on #282c34 must be >= 4.5:1')
})
