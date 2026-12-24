import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  FORM_CONTROL_BASE_CLASS,
  FORM_CONTROL_FOCUS_CLASS,
  FORM_CONTROL_SIZE_CLASSES,
  DIALOG_FOCUS_FALLBACK_CLASS,
} from '../src/components/ui/formControlStyles.ts'

const SRC_DIR = fileURLToPath(new URL('../src', import.meta.url))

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
  return 0.2126 * r + 0.7152 * g + 0.7222 * 0 + 0.0722 * b
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

async function collectTsxFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const results = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...(await collectTsxFiles(fullPath)))
    } else if (entry.name.endsWith('.tsx')) {
      results.push(fullPath)
    }
  }
  return results
}

test('Global stylesheet defines @layer base :focus-visible outline with >= 3:1 contrast on dark surfaces', async () => {
  const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.match(css, /@layer\s+base\s*\{[\s\S]*?:focus-visible\s*\{[\s\S]*?outline:\s*2px\s+solid\s+#60a5fa;[\s\S]*?outline-offset:\s*2px;/i)

  for (const bg of ['#2a2a2a', '#1a1a1a', '#111111']) {
    const ratio = contrastRatio('#60a5fa', bg)
    assert.ok(ratio >= 3.0, `#60a5fa on ${bg} contrast (${ratio.toFixed(2)}:1) must be >= 3:1`)
  }
})

test('Shared form primitives expose 2px blue-400 focus-visible ring, forced-colors transparent outline fallback, and compact sizes', async () => {
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:outline\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:outline-2\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:outline-transparent\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:ring-2\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:ring-blue-400\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:ring-offset-1\b/)
  assert.match(FORM_CONTROL_FOCUS_CLASS, /focus-visible:ring-offset-\[#1a1a1a\]/)
  assert.doesNotMatch(FORM_CONTROL_FOCUS_CLASS, /outline-none/)
  assert.match(FORM_CONTROL_BASE_CLASS, /bg-\[#1a1a1a\]/)
  assert.match(FORM_CONTROL_SIZE_CLASSES.sm, /py-1/)
  assert.match(FORM_CONTROL_SIZE_CLASSES.sm, /text-xs/)
  assert.match(FORM_CONTROL_SIZE_CLASSES.md, /py-1\.5/)
  assert.match(FORM_CONTROL_SIZE_CLASSES.md, /text-sm/)
  assert.match(DIALOG_FOCUS_FALLBACK_CLASS, /focus-visible:ring-2\b/)
  assert.match(DIALOG_FOCUS_FALLBACK_CLASS, /focus-visible:outline-transparent\b/)

  for (const file of ['Input.tsx', 'Select.tsx', 'Textarea.tsx', 'NumericDraftInput.tsx']) {
    const src = await readFile(new URL(`../src/components/ui/${file}`, import.meta.url), 'utf8')
    assert.match(src, /FORM_CONTROL_FOCUS_CLASS/, `${file} must apply shared FORM_CONTROL_FOCUS_CLASS`)
    assert.match(src, /FORM_CONTROL_SIZE_CLASSES/, `${file} must support compact/default size variants`)
    assert.doesNotMatch(src, /focus:outline-none/, `${file} must not strip focus outline with focus:outline-none`)
  }
})

test('IconModal migrates read-only prompt textarea and search/prompt controls to shared form primitives', async () => {
  const src = await readFile(new URL('../src/components/designer/IconModal.tsx', import.meta.url), 'utf8')
  assert.match(src, /import \{ SearchInput \} from '\.\.\/ui\/SearchInput'/)
  assert.match(src, /import \{ Select \} from '\.\.\/ui\/Select'/)
  assert.match(src, /import \{ Textarea \} from '\.\.\/ui\/Textarea'/)
  assert.match(src, /Prompt em português[\s\S]*?<Textarea[\s\S]*?readOnly[\s\S]*?value=\{prompt\}/)
  assert.doesNotMatch(src, /<textarea\b/)
  assert.doesNotMatch(src, /<select\b/)
  assert.doesNotMatch(src, /focus:outline-none/)
})

test('BitmapPreview ZoomDialog includes a focusable close button and visible fallback dialog focus ring', async () => {
  const src = await readFile(new URL('../src/components/designer/BitmapPreview.tsx', import.meta.url), 'utf8')
  assert.match(src, /function ZoomDialog/)
  assert.match(src, /aria-labelledby=\{titleId\}/)
  assert.match(src, /aria-label="Fechar prévia ampliada"/)
  assert.match(src, /Fechar ×/)
  assert.match(src, /focus-visible:ring-2 focus-visible:ring-blue-400/)
  assert.doesNotMatch(src, /focus:outline-none/)
})

test('Migrated 15 form components and focusable dialogs contain zero focus:outline-none or outline-none without focus-visible:ring-2', async () => {
  const migratedFormFiles = [
    'components/designer/PropertiesPanel.tsx',
    'components/designer/QrWizard.tsx',
    'components/designer/SequenceModal.tsx',
    'components/settings/MaterialSettingsModal.tsx',
    'components/designer/DateFieldsModal.tsx',
    'components/printer/PrintDialog.tsx',
    'components/designer/IconModal.tsx',
    'components/designer/CustomLabelSizeEditor.tsx',
    'components/projects/TemplateGallery.tsx',
    'components/designer/QuickLabelModal.tsx',
    'components/designer/LabelSettings.tsx',
    'components/designer/LabelComposeModal.tsx',
    'components/designer/FrameModal.tsx',
    'components/projects/TemplateDropdown.tsx',
    'components/ui/Input.tsx',
    'components/ui/Select.tsx',
    'components/ui/Textarea.tsx',
    'components/ui/NumericDraftInput.tsx',
    'components/designer/BitmapPreview.tsx',
    'components/designer/VariableList.tsx',
  ]

  for (const rel of migratedFormFiles) {
    const src = await readFile(path.join(SRC_DIR, rel), 'utf8')
    const lines = src.split(/\r?\n/)
    lines.forEach((line, index) => {
      if (/(?:focus:outline-none|\boutline-none\b)/.test(line) && !/focus-visible:ring-2/.test(line)) {
        assert.fail(`${rel}:${index + 1} uses outline-none without focus-visible:ring-2: ${line.trim()}`)
      }
    })
  }

  // Verify no tabIndex={-1} dialog container across the entire frontend suppresses focus without focus-visible:ring-2
  const allTsxFiles = await collectTsxFiles(SRC_DIR)
  for (const filePath of allTsxFiles) {
    const src = await readFile(filePath, 'utf8')
    const dialogBlocks = src.matchAll(/role="(?:dialog|alertdialog)"[\s\S]{0,400}?>/g)
    for (const match of dialogBlocks) {
      const block = match[0]
      if (/focus:outline-none/.test(block) && !/focus-visible:ring-2/.test(block)) {
        assert.fail(`${path.relative(SRC_DIR, filePath)} dialog container strips focus without focus-visible:ring-2`)
      }
    }
  }
})
