import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { clampRightAlignedDropdownLeft } from '../src/lib/viewport.ts'
import {
  pushActiveOverlay,
  removeActiveOverlay,
  isTopmostOverlay,
  hasActiveOverlay,
  shouldIgnoreGlobalShortcut,
} from '../src/components/ui/useDialogAccessibility.ts'
import { handleMenuKeyDown } from '../src/components/ui/useMenuFocus.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

function readSrc(relPath) {
  return readFile(new URL(relPath, import.meta.url), 'utf8')
}

test('Modal defaults portal = true, preserves portal?: boolean opt-out, and resets whitespace-normal', async () => {
  const modalSrc = await readSrc('../src/components/ui/Modal.tsx')

  assert.match(modalSrc, /portal\?: boolean/)
  assert.match(modalSrc, /portal = true/)
  assert.match(modalSrc, /if \(portal && typeof document !== 'undefined'\)\s*\{\s*return createPortal\(content, document\.body\)/)
  assert.match(modalSrc, /fixed inset-0[^"]*z-50[^"]*whitespace-normal/)
  assert.match(modalSrc, /role="dialog"[\s\S]*?whitespace-normal/)
})

test('PrinterPanel migrates popover to usePortaledMenu with createPortal, viewport-clamped fixed positioning, z-[100], and whitespace-normal', async () => {
  const src = await readSrc('../src/components/printer/PrinterPanel.tsx')

  // Uses shared usePortaledMenu with right alignment and 288px default width
  assert.match(src, /import \{ createPortal \} from 'react-dom'/)
  assert.match(src, /import \{ usePortaledMenu \} from '\.\.\/ui\/usePortaledMenu'/)
  assert.match(src, /usePortaledMenu\(\{\s*align:\s*'right',\s*defaultWidth:\s*288\s*\}\)/)

  // No raw document mousedown/keydown listeners bypassing activeOverlayStack
  assert.doesNotMatch(src, /document\.addEventListener\('mousedown'/)
  assert.doesNotMatch(src, /document\.addEventListener\('keydown'/)

  // Binds containerRef, buttonRef, and menuRef to the required testids
  assert.match(src, /ref=\{containerRef\}[\s\S]*?data-testid="header-printer-panel"/)
  assert.match(src, /ref=\{buttonRef\}[\s\S]*?onClick=\{toggleMenu\}[\s\S]*?data-testid="header-printer-details-toggle"/)
  assert.match(
    src,
    /createPortal\([\s\S]*?ref=\{menuRef\}[\s\S]*?data-testid="printer-details-popover"[\s\S]*?document\.body\s*\)/
  )

  // Fixed viewport-clamped styling, z-[100] above z-40 drawers, responsive width, and whitespace-normal
  assert.match(src, /position:\s*'fixed'/)
  assert.match(src, /zIndex:\s*100/)
  assert.match(src, /z-\[100\]/)
  assert.match(src, /w-\[min\(18rem,calc\(100vw-1rem\)\)\]/)
  assert.match(src, /whitespace-normal/)
})

test('PrinterPanel popover clamps inside 320px to 1440px viewports without horizontal overflow', () => {
  const defaultWidth = 288
  const margin = 8

  for (const viewportWidth of [320, 375, 768, 1024, 1440]) {
    const popoverWidth = Math.min(defaultWidth, viewportWidth - 16)
    for (const anchorRight of [24, 120, Math.floor(viewportWidth / 2), viewportWidth - 12, viewportWidth + 20]) {
      const left = clampRightAlignedDropdownLeft(anchorRight, popoverWidth, viewportWidth, margin)
      assert.ok(left >= margin, `left (${left}) must be >= ${margin} at viewport ${viewportWidth}`)
      assert.ok(
        left + popoverWidth <= viewportWidth - margin,
        `right edge (${left + popoverWidth}) must fit within ${viewportWidth - margin} at viewport ${viewportWidth}`
      )
    }
  }
})

test('PrinterPanel popover overlay stack blocks global Escape tool reset and restores focus on close', () => {
  const popoverOverlayId = 'menu-printer-details-test'
  const canvasDiv = { tagName: 'DIV', hasAttribute: () => false, getAttribute: () => null }

  assert.equal(hasActiveOverlay(), false)
  assert.equal(shouldIgnoreGlobalShortcut({ target: canvasDiv }, canvasDiv), false)

  // Opening popover registers in activeOverlayStack via useMenuFocus
  pushActiveOverlay(popoverOverlayId)
  try {
    assert.equal(hasActiveOverlay(), true)
    assert.equal(isTopmostOverlay(popoverOverlayId), true)

    // Global Escape shortcut in App.tsx is ignored while popover is active
    assert.equal(shouldIgnoreGlobalShortcut({ target: canvasDiv }, canvasDiv), true)

    // Tabbing past the last focusable item returns focus to the trigger and closes
    let triggerFocused = false
    let closed = false
    const closeBtn = { tagName: 'BUTTON', focus() {} }
    const trigger = { focus() { triggerFocused = true } }
    const tabEvent = {
      key: 'Tab',
      shiftKey: false,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() { this.defaultPrevented = true },
      stopPropagation() { this.propagationStopped = true },
    }
    const handled = handleMenuKeyDown(tabEvent, {
      items: [closeBtn],
      activeElement: closeBtn,
      trigger,
      close: () => { closed = true },
      arrows: false,
    })
    assert.equal(handled, true)
    assert.equal(triggerFocused, true)
    assert.equal(closed, true)
  } finally {
    removeActiveOverlay(popoverOverlayId)
  }

  assert.equal(hasActiveOverlay(), false)
})

test('TemplateGallery and LazyModalBoundary portal to document.body with whitespace-normal', async () => {
  const gallerySrc = await readSrc('../src/components/projects/TemplateGallery.tsx')
  const boundarySrc = await readSrc('../src/components/ui/LazyModalBoundary.tsx')

  assert.match(gallerySrc, /import \{ createPortal \} from 'react-dom'/)
  assert.match(gallerySrc, /z-\[60\][^"]*whitespace-normal/)
  assert.match(gallerySrc, /createPortal\(content, document\.body\)/)

  assert.match(boundarySrc, /import \{ createPortal \} from 'react-dom'/)
  assert.equal(
    (boundarySrc.match(/createPortal\(content, document\.body\)/g) ?? []).length,
    2,
    'Both loading and error overlays in LazyModalBoundary must portal to document.body'
  )
  assert.ok(
    (boundarySrc.match(/whitespace-normal/g) ?? []).length >= 2,
    'Both loading and error overlays in LazyModalBoundary must reset whitespace-normal'
  )
})

test('TemplateDropdown hardens Create, Delete, and Rename modals with busy locks, Enter guards, and inline role="alert" errors', async () => {
  const dropdownSrc = await readSrc('../src/components/projects/TemplateDropdown.tsx')
  const appSrc = await readSrc('../src/App.tsx')

  // Delegates gallery to App.tsx single mount
  assert.doesNotMatch(dropdownSrc, /TemplateGallery/)
  assert.match(dropdownSrc, /onOpenGallery\s*:\s*\(\)\s*=>\s*void/)
  assert.match(appSrc, /<TemplateDropdown[\s\S]*?onOpenGallery=\{\(\) => setShowGallery\(true\)\}[\s\S]*?\/>/)

  // Busy states and error states for Create, Delete, and Rename
  assert.match(dropdownSrc, /const \[saving, setSaving\] = useState\(false\)/)
  assert.match(dropdownSrc, /const \[createError, setCreateError\] = useState<string \| null>\(null\)/)
  assert.match(dropdownSrc, /const \[deleting, setDeleting\] = useState\(false\)/)
  assert.match(dropdownSrc, /const \[deleteError, setDeleteError\] = useState<string \| null>\(null\)/)
  assert.match(dropdownSrc, /const \[renaming, setRenaming\] = useState\(false\)/)
  assert.match(dropdownSrc, /const \[renameError, setRenameError\] = useState<string \| null>\(null\)/)

  // canClose locked on all 3 modals
  assert.match(dropdownSrc, /title=\{ptBR\.templateDropdown\.modalNewTitle\}[\s\S]*?canClose=\{!saving\}/)
  assert.match(dropdownSrc, /title=\{ptBR\.templateDropdown\.modalDeleteTitle\}[\s\S]*?canClose=\{!deleting\}/)
  assert.match(dropdownSrc, /title=\{ptBR\.templateDropdown\.modalRenameTitle\}[\s\S]*?canClose=\{!renaming\}/)

  // Enter-key re-submission guarded while busy
  assert.match(dropdownSrc, /if \(e\.key === 'Enter' && !saving\)/)
  assert.match(dropdownSrc, /if \(e\.key === 'Enter' && !renaming\)/)

  // Cancel and primary action buttons disabled while busy
  assert.match(dropdownSrc, /variant="ghost"[\s\S]*?disabled=\{saving\}/)
  assert.match(dropdownSrc, /variant="ghost"[\s\S]*?disabled=\{deleting\}/)
  assert.match(dropdownSrc, /variant="danger"[\s\S]*?disabled=\{deleting\}/)
  assert.match(dropdownSrc, /variant="ghost"[\s\S]*?disabled=\{renaming\}/)
  assert.match(dropdownSrc, /disabled=\{renaming \|\| !renameValue\.trim\(\)\}/)

  // All 3 modals render inline role="alert" error blocks
  assert.equal(
    (dropdownSrc.match(/role="alert"/g) ?? []).length,
    3,
    'Create, Delete, and Rename modals must each render an inline role="alert" error banner'
  )

  // App.tsx handleRenameTemplate awaits persistence before updating state and propagates errors
  assert.match(
    appSrc,
    /const handleRenameTemplate = useCallback\(async \(id: string, name: string\) => \{\s*await db\.updateTemplate\(id, \{ name \}\)\s*setTemplates\(/
  )

  // Localized strings exist in pt-BR dictionary
  assert.equal(typeof ptBR.templateDropdown.deleting, 'string')
  assert.equal(typeof ptBR.templateDropdown.createFailed, 'string')
  assert.equal(typeof ptBR.templateDropdown.deleteFailed, 'string')
})
