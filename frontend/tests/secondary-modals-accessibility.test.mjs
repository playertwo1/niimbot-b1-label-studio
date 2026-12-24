import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { getNextTabValue } from '../src/components/ui/TabList.tsx'
import { getFocusableElements } from '../src/components/ui/useDialogAccessibility.ts'

const tabListSource = await readFile(
  new URL('../src/components/ui/TabList.tsx', import.meta.url),
  'utf8'
)

function countLabelBindings(src) {
  const htmlForMatches = Array.from(src.matchAll(/<label\b[^>]*\bhtmlFor=\{([^}]+)\}/g)).map((m) => m[1])
  const idMatches = Array.from(src.matchAll(/<(?:input|select|textarea|Input|Select|Textarea|NumericDraftInput)\b[^>]*\bid=\{([^}]+)\}/g)).map((m) => m[1])
  return { htmlForMatches, idMatches }
}

test('TabList: getNextTabValue handles ArrowRight, ArrowLeft, Home, End, wrap-around, and disabled tabs', () => {
  const tabs = [
    { value: 'url' },
    { value: 'wifi' },
    { value: 'contact' },
  ]

  assert.equal(getNextTabValue(tabs, 'url', 'ArrowRight'), 'wifi')
  assert.equal(getNextTabValue(tabs, 'contact', 'ArrowRight'), 'url')
  assert.equal(getNextTabValue(tabs, 'url', 'ArrowLeft'), 'contact')
  assert.equal(getNextTabValue(tabs, 'wifi', 'ArrowLeft'), 'url')
  assert.equal(getNextTabValue(tabs, 'contact', 'Home'), 'url')
  assert.equal(getNextTabValue(tabs, 'url', 'End'), 'contact')
  assert.equal(getNextTabValue(tabs, 'url', 'Enter'), null)
  assert.equal(getNextTabValue(tabs, 'url', 'Tab'), null)

  const withDisabled = [
    { value: 'export' },
    { value: 'mid', disabled: true },
    { value: 'restore' },
  ]
  assert.equal(getNextTabValue(withDisabled, 'export', 'ArrowRight'), 'restore')
  assert.equal(getNextTabValue(withDisabled, 'restore', 'ArrowLeft'), 'export')
})

test('TabList primitive exposes WAI-ARIA tablist/tab contract and keyboard navigation', () => {
  assert.match(tabListSource, /role="tablist"/)
  assert.match(tabListSource, /aria-label=\{ariaLabel\}/)
  assert.match(tabListSource, /role="tab"/)
  assert.match(tabListSource, /aria-selected=\{isSelected\}/)
  assert.match(tabListSource, /aria-controls=\{tab\.panelId\}/)
  assert.match(tabListSource, /tabIndex=\{isSelected \? 0 : -1\}/)
  assert.match(tabListSource, /focus-visible:ring-2/)
  assert.match(tabListSource, /tabRefs\.current\[nextValue\]\?\.focus\(\)/)
})

test('BackupPanel: keyboard restore trigger is focusable via getFocusableElements and removes focus:ring-0', async () => {
  const src = await readFile(
    new URL('../src/components/settings/BackupPanel.tsx', import.meta.url),
    'utf8'
  )

  // Verify getFocusableElements skips display:none file input but includes visible trigger button
  const hiddenFileInput = {
    tagName: 'INPUT',
    hiddenStyle: true,
    hasAttribute: () => false,
    getAttribute: (name) => (name === 'aria-hidden' ? 'true' : null),
  }
  const triggerButton = {
    tagName: 'BUTTON',
    hiddenStyle: false,
    hasAttribute: () => false,
    getAttribute: () => null,
  }
  const fakeContainer = {
    querySelectorAll: () => [hiddenFileInput, triggerButton],
  }
  const focusable = getFocusableElements(fakeContainer)
  assert.deepEqual(focusable, [triggerButton])

  // BackupPanel uses button trigger calling fileInputRef.current?.click() instead of label[for]
  assert.doesNotMatch(src, /<label\s+htmlFor="restore-file-input"/)
  assert.match(src, /onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/)
  assert.match(src, /type="file"[\s\S]*?aria-hidden="true"[\s\S]*?tabIndex=\{-1\}/)

  // No suppressed focus rings
  assert.doesNotMatch(src, /\bfocus:ring-0\b/, 'BackupPanel must not suppress focus rings with focus:ring-0')
  assert.ok((src.match(/focus-visible:ring-2/g) ?? []).length >= 7, 'Checkboxes, radios, and restore trigger must have visible focus rings')

  // Uses shared TabList and exposes role="tabpanel"
  assert.match(src, /import \{ TabList \} from '\.\.\/ui\/TabList'/)
  assert.match(src, /<TabList\b/)
  assert.equal((src.match(/role="tabpanel"/g) ?? []).length, 2, 'BackupPanel must expose role="tabpanel" for both export and restore panels')

  // Live regions on error and success banners
  assert.equal((src.match(/role="alert"/g) ?? []).length, 4, 'BackupPanel must mark all 4 error banners with role="alert"')
  assert.equal((src.match(/role="status"/g) ?? []).length, 2, 'BackupPanel must mark both success banners with role="status"')
})

test('Modal: supports optional portal rendering to document.body while remaining backward compatible', async () => {
  const src = await readFile(
    new URL('../src/components/ui/Modal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /portal\?: boolean/)
  assert.match(src, /portal = true/)
  assert.match(src, /if \(portal && typeof document !== 'undefined'\)/)
  assert.match(src, /createPortal\(content, document\.body\)/)
  assert.match(src, /onClick=\{\(e\) => \{ if \(e\.target === e\.currentTarget && canClose\) onClose\(\) \}\}/)
  assert.match(src, /ref=\{dialogRef\}[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"[\s\S]*?aria-labelledby=\{titleId\}/)

  // Header close button respects canClose lock with disabled attribute, guarded click, and disabled styling
  assert.match(
    src,
    /<button[\s\S]*?onClick=\{\(\) => \{ if \(canClose\) onClose\(\) \}\}[\s\S]*?disabled=\{!canClose\}[\s\S]*?aria-label=\{ptBR\.common\.close\}[\s\S]*?disabled:opacity-40 disabled:cursor-not-allowed/
  )
})

test('QrWizard: migrates to portaled Modal, TabList, ToggleButton, 11 bound labels, and role="alert"', async () => {
  const src = await readFile(
    new URL('../src/components/designer/QrWizard.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ Modal, ModalActionFooter \} from '\.\.\/ui\/Modal'/)
  assert.match(src, /import \{ TabList \} from '\.\.\/ui\/TabList'/)
  assert.match(src, /import \{ ToggleButton \} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.match(src, /<Modal[\s\S]*?\bportal\b/)
  assert.doesNotMatch(src, /aria-labelledby="qr-wizard-title"/)

  // Mode tabs via TabList + 3 tabpanels
  assert.match(src, /<TabList\b/)
  assert.equal((src.match(/role="tabpanel"/g) ?? []).length, 3, 'QrWizard must expose role="tabpanel" for url, wifi, and contact panels')

  // Wi-Fi password toggle via ToggleButton with dynamic Portuguese aria-label
  assert.match(src, /<ToggleButton[\s\S]*?pressed=\{showPassword\}[\s\S]*?aria-label=\{showPassword \? 'Ocultar senha da rede Wi-Fi' : 'Exibir senha da rede Wi-Fi'\}/)

  // Validation error banner uses role="alert"
  assert.match(src, /role="alert"/)

  // All 11 sibling labels bound via useId-scoped htmlFor/id
  assert.match(src, /\buseId\(\)/)
  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 11, 'QrWizard must bind all 11 form labels with htmlFor')
  for (const idExpr of htmlForMatches) {
    assert.ok(idMatches.includes(idExpr), `QrWizard control with id={${idExpr}} must match label htmlFor`)
  }
})

test('SequenceModal: migrates to Modal, binds all 7 form labels, and marks validation errors with role="alert"', async () => {
  const src = await readFile(
    new URL('../src/components/designer/SequenceModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ Modal, ModalActionFooter \} from '\.\.\/ui\/Modal'/)
  assert.match(src, /<Modal\b/)
  assert.doesNotMatch(src, /aria-labelledby="seq-modal-title"/)
  assert.match(src, /role="alert"/)
  assert.match(src, /\buseId\(\)/)

  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 7, 'SequenceModal must bind all 7 form labels with htmlFor')
  for (const idExpr of htmlForMatches) {
    assert.ok(idMatches.includes(idExpr), `SequenceModal control with id={${idExpr}} must match label htmlFor`)
  }
})

test('DateFieldsModal: migrates to Modal, binds all 6 form labels, and marks validation errors with role="alert"', async () => {
  const src = await readFile(
    new URL('../src/components/designer/DateFieldsModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ Modal, ModalActionFooter \} from '\.\.\/ui\/Modal'/)
  assert.match(src, /<Modal\b/)
  assert.doesNotMatch(src, /aria-labelledby="dates-modal-title"/)
  assert.match(src, /role="alert"/)
  assert.match(src, /\buseId\(\)/)

  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 6, 'DateFieldsModal must bind all 6 form labels with htmlFor')
  for (const idExpr of htmlForMatches) {
    assert.ok(idMatches.includes(idExpr), `DateFieldsModal control with id={${idExpr}} must match label htmlFor`)
  }
})

test('ModalActionFooter: preserves focus-visible:ring-2 and deduplicates cancel/confirm footers across designer modals', async () => {
  const modalSrc = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8')
  const footerBlock = modalSrc.match(/export function ModalActionFooter[\s\S]*$/)?.[0] ?? ''
  assert.ok(footerBlock.length > 0, 'Modal.tsx must export ModalActionFooter')
  assert.match(footerBlock, /cancelLabel = ptBR\.common\.cancel/)
  assert.equal(
    (footerBlock.match(/focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/g) ?? []).length,
    2,
    'ModalActionFooter must keep focus-visible:ring-2 on both cancel and confirm buttons'
  )

  for (const relPath of [
    '../src/components/designer/DateFieldsModal.tsx',
    '../src/components/designer/SequenceModal.tsx',
    '../src/components/designer/QrWizard.tsx',
  ]) {
    const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
    assert.match(src, /<ModalActionFooter\b/, `${relPath} must use ModalActionFooter`)
  }
})

test('MaterialSettingsModal: uses IconButton for all 4 icon actions, live-region roles, and 8 bound form labels', async () => {
  const src = await readFile(
    new URL('../src/components/settings/MaterialSettingsModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.equal((src.match(/<IconButton\b/g) ?? []).length, 4, 'MaterialSettingsModal must use IconButton for error dismiss, edit, duplicate, and delete')
  assert.match(src, /aria-label="Fechar mensagem de erro"/)
  assert.match(src, /aria-label=\{`Editar material \$\{mat\.name\}`\}/)
  assert.match(src, /aria-label=\{`Duplicar material \$\{mat\.name\}`\}/)
  assert.match(src, /aria-label=\{`Excluir material \$\{mat\.name\}`\}/)

  assert.match(src, /role="status"/)
  assert.match(src, /role="alert"/)

  assert.match(src, /\buseId\(\)/)
  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 8, 'MaterialSettingsModal must bind all 8 form labels with htmlFor')
  for (const idExpr of htmlForMatches) {
    assert.ok(idMatches.includes(idExpr), `MaterialSettingsModal control with id={${idExpr}} must match label htmlFor`)
  }
})

test('TemplateVersionsModal: uses IconButton for version delete, role="alert" with retry, and canClose lock', async () => {
  const src = await readFile(
    new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.equal((src.match(/<IconButton\b/g) ?? []).length, 1, 'TemplateVersionsModal must use IconButton for version delete')
  assert.match(src, /aria-label=\{`Excluir versão v\$\{v\.version_number\}`\}/)
  assert.match(src, /role="alert"/)
  assert.match(src, /!loading && !error && versions\.length === 0/)
  assert.match(src, /canClose=\{!actionBusy\}/)
})

test('TemplateDropdown: single gallery trigger, valid composite popover role, bound profile select, and ToggleButtonGroup mode selector', async () => {
  const src = await readFile(
    new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url),
    'utf8'
  )

  // Exactly one gallery trigger inside the dropdown delegating to App.tsx
  assert.equal(
    (src.match(/onOpenGallery\(\)/g) ?? []).length,
    1,
    'TemplateDropdown must render exactly one gallery trigger button'
  )

  // Valid composite popover role instead of invalid role="menu"
  assert.doesNotMatch(src, /role="menu"/)
  assert.match(src, /ref=\{menuRef\}[\s\S]*?role="dialog"[\s\S]*?aria-label=\{ptBR\.templateDropdown\.selectTemplate\}/)

  // Bound profile select label via useId
  assert.match(src, /\buseId\(\)/)
  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 1, 'TemplateDropdown create modal must bind profile select label with htmlFor')
  assert.ok(idMatches.includes(htmlForMatches[0]), 'TemplateDropdown profile select id must match label htmlFor')

  // Mode selector uses ToggleButtonGroup (exposing aria-pressed)
  assert.match(src, /import \{ ToggleButtonGroup \} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.match(src, /<ToggleButtonGroup[\s\S]*?ariaLabel=\{ptBR\.templateDropdown\.modeLabel\}[\s\S]*?value=\{newMode\}/)
})

test('PrintDialog: marks main print error banner with role="alert" and binds variable, density, media type, and quantity labels', async () => {
  const src = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8'
  )

  // Main print error banner uses role="alert"
  assert.match(
    src,
    /\{\(externalPrintError \?\? internalPrintError\) && \(\s*<div[\s\S]*?role="alert"/
  )

  // Variable, density, media type, and quantity labels bound via useId-scoped htmlFor/id
  assert.match(src, /\buseId\(\)/)
  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 4, 'PrintDialog must bind variable, density, media type, and quantity labels with htmlFor')
  for (const idExpr of htmlForMatches) {
    assert.ok(idMatches.includes(idExpr), `PrintDialog control with id={${idExpr}} must match label htmlFor`)
  }
})

test('LabelSettings: uses ToggleButtonGroup for corner style & orientation and binds material select label', async () => {
  const src = await readFile(
    new URL('../src/components/designer/LabelSettings.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ ToggleButtonGroup \} from '\.\.\/ui\/ToggleButtonGroup'/)
  assert.equal((src.match(/<ToggleButtonGroup\b/g) ?? []).length, 2, 'LabelSettings must use ToggleButtonGroup for corner style and orientation')
  assert.match(src, /value=\{cornerStyle\}/)
  assert.match(src, /value=\{displayOrientation\}/)

  assert.match(src, /\buseId\(\)/)
  const { htmlForMatches, idMatches } = countLabelBindings(src)
  assert.equal(htmlForMatches.length, 1, 'LabelSettings must bind material select label with htmlFor')
  assert.ok(idMatches.includes(htmlForMatches[0]), 'LabelSettings material select id must match label htmlFor')
})
