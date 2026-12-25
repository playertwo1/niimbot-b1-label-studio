import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  pushActiveOverlay,
  removeActiveOverlay,
  isTopmostOverlay,
  hasActiveOverlay,
  pushActiveDialog,
  removeActiveDialog,
  isTopmostDialog,
  shouldIgnoreGlobalShortcut,
  handleDialogKeyDown,
} from '../src/components/ui/useDialogAccessibility.ts'
import { handleMenuKeyDown } from '../src/components/ui/useMenuFocus.ts'

function makeFakeElement(name, opts = {}) {
  let focused = false
  const attrs = opts.attrs ?? {}
  return {
    name,
    tagName: opts.tagName ?? 'BUTTON',
    isContentEditable: opts.isContentEditable ?? false,
    hasAttribute: (attr) => Object.prototype.hasOwnProperty.call(attrs, attr),
    getAttribute: (attr) => (Object.prototype.hasOwnProperty.call(attrs, attr) ? attrs[attr] : null),
    closest: (selector) => {
      if (opts.insideCodeEditor && selector === '.cm-editor') return {}
      if (opts.insideContentEditable && selector.includes('contenteditable')) return {}
      return null
    },
    focus() {
      focused = true
    },
    get isFocused() {
      return focused
    },
    resetFocus() {
      focused = false
    },
  }
}

function makeKeyEvent(key, { shiftKey = false, target = null } = {}) {
  return {
    key,
    shiftKey,
    target,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopPropagation() {
      this.propagationStopped = true
    },
  }
}

test('shared overlay registry tracks dialogs and menus in one stack', () => {
  assert.equal(hasActiveOverlay(), false)

  pushActiveOverlay('menu-1')
  assert.equal(hasActiveOverlay(), true)
  assert.equal(isTopmostOverlay('menu-1'), true)

  pushActiveDialog('dialog-1')
  assert.equal(hasActiveOverlay(), true)
  assert.equal(isTopmostOverlay('menu-1'), false)
  assert.equal(isTopmostOverlay('dialog-1'), true)
  assert.equal(isTopmostDialog('dialog-1'), true)

  // Re-pushing an existing overlay moves it to the top without duplicating
  pushActiveOverlay('menu-1')
  assert.equal(isTopmostOverlay('menu-1'), true)
  assert.equal(isTopmostDialog('dialog-1'), false)

  removeActiveOverlay('menu-1')
  assert.equal(hasActiveOverlay(), true)
  assert.equal(isTopmostDialog('dialog-1'), true)

  removeActiveDialog('dialog-1')
  assert.equal(hasActiveOverlay(), false)
  assert.equal(isTopmostOverlay('dialog-1'), false)
})

test('shouldIgnoreGlobalShortcut blocks when any overlay is active and resumes after close', () => {
  const canvasDiv = makeFakeElement('canvas', { tagName: 'DIV' })
  const event = makeKeyEvent('Delete', { target: canvasDiv })

  assert.equal(shouldIgnoreGlobalShortcut(event, canvasDiv), false)

  pushActiveOverlay('menu-overflow')
  try {
    assert.equal(shouldIgnoreGlobalShortcut(event, canvasDiv), true)
  } finally {
    removeActiveOverlay('menu-overflow')
  }

  assert.equal(shouldIgnoreGlobalShortcut(event, canvasDiv), false)

  pushActiveDialog('dialog-quick-label')
  try {
    assert.equal(shouldIgnoreGlobalShortcut(event, canvasDiv), true)
  } finally {
    removeActiveDialog('dialog-quick-label')
  }

  assert.equal(shouldIgnoreGlobalShortcut(event, canvasDiv), false)
})

test('shouldIgnoreGlobalShortcut detects editable targets and activeElement including CodeMirror', () => {
  const neutralDiv = makeFakeElement('canvas', { tagName: 'DIV' })
  const input = makeFakeElement('input', { tagName: 'INPUT' })
  const textarea = makeFakeElement('textarea', { tagName: 'TEXTAREA' })
  const select = makeFakeElement('select', { tagName: 'SELECT' })
  const editableTrue = makeFakeElement('editable', { tagName: 'DIV', isContentEditable: true })
  const editableAttr = makeFakeElement('editable-attr', {
    tagName: 'DIV',
    attrs: { contenteditable: '' },
  })
  const editableFalse = makeFakeElement('editable-false', {
    tagName: 'DIV',
    attrs: { contenteditable: 'false' },
  })
  const codeEditorChild = makeFakeElement('cm-editor', { tagName: 'DIV', insideCodeEditor: true })

  // Editable event.target
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: input }), neutralDiv), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: textarea }), neutralDiv), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: select }), neutralDiv), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: editableTrue }), neutralDiv), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: editableAttr }), neutralDiv), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('i', { target: codeEditorChild }), neutralDiv), true)

  // Editable activeElement even when event.target is neutral
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('Delete', { target: neutralDiv }), input), true)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('Delete', { target: neutralDiv }), codeEditorChild), true)

  // Non-editable elements and contenteditable="false" do not block global shortcuts
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('Delete', { target: editableFalse }), editableFalse), false)
  assert.equal(shouldIgnoreGlobalShortcut(makeKeyEvent('Delete', { target: neutralDiv }), neutralDiv), false)
})

test('handleMenuKeyDown stops propagation on arrow/Home/End navigation and Tab exit', () => {
  const trigger = makeFakeElement('trigger')
  const itemA = makeFakeElement('itemA')
  const itemB = makeFakeElement('itemB')
  const itemC = makeFakeElement('itemC')
  const items = [itemA, itemB, itemC]
  let closeCount = 0

  // ArrowDown moves focus and stops propagation
  const down = makeKeyEvent('ArrowDown')
  assert.equal(
    handleMenuKeyDown(down, {
      items,
      activeElement: itemA,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: true,
    }),
    true
  )
  assert.equal(down.defaultPrevented, true)
  assert.equal(down.propagationStopped, true)
  assert.equal(itemB.isFocused, true)

  // ArrowUp wraps from first to last and stops propagation
  itemB.resetFocus()
  const up = makeKeyEvent('ArrowUp')
  assert.equal(
    handleMenuKeyDown(up, {
      items,
      activeElement: itemA,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: true,
    }),
    true
  )
  assert.equal(up.defaultPrevented, true)
  assert.equal(up.propagationStopped, true)
  assert.equal(itemC.isFocused, true)

  // Home and End jump to ends and stop propagation
  itemC.resetFocus()
  const home = makeKeyEvent('Home')
  assert.equal(
    handleMenuKeyDown(home, {
      items,
      activeElement: itemB,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: true,
    }),
    true
  )
  assert.equal(home.defaultPrevented, true)
  assert.equal(home.propagationStopped, true)
  assert.equal(itemA.isFocused, true)

  itemA.resetFocus()
  const end = makeKeyEvent('End')
  assert.equal(
    handleMenuKeyDown(end, {
      items,
      activeElement: itemA,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: true,
    }),
    true
  )
  assert.equal(end.defaultPrevented, true)
  assert.equal(end.propagationStopped, true)
  assert.equal(itemC.isFocused, true)

  // Arrows disabled (TemplateDropdown): arrow keys are ignored by menu handler
  const downNoArrows = makeKeyEvent('ArrowDown')
  assert.equal(
    handleMenuKeyDown(downNoArrows, {
      items,
      activeElement: itemA,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: false,
    }),
    false
  )
  assert.equal(downNoArrows.defaultPrevented, false)
  assert.equal(downNoArrows.propagationStopped, false)

  // Shift+Tab leaves menu, prevents default, stops propagation, focuses trigger, and closes
  const shiftTab = makeKeyEvent('Tab', { shiftKey: true })
  assert.equal(
    handleMenuKeyDown(shiftTab, {
      items,
      activeElement: itemA,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: true,
    }),
    true
  )
  assert.equal(shiftTab.defaultPrevented, true)
  assert.equal(shiftTab.propagationStopped, true)
  assert.equal(trigger.isFocused, true)
  assert.equal(closeCount, 1)

  // Forward Tab on last item leaves menu without preventing default, stops propagation, and closes
  trigger.resetFocus()
  const forwardTab = makeKeyEvent('Tab', { shiftKey: false })
  assert.equal(
    handleMenuKeyDown(forwardTab, {
      items,
      activeElement: itemC,
      trigger,
      close: () => {
        closeCount += 1
      },
      arrows: false,
    }),
    true
  )
  assert.equal(forwardTab.defaultPrevented, false)
  assert.equal(forwardTab.propagationStopped, true)
  assert.equal(trigger.isFocused, true)
  assert.equal(closeCount, 2)
})

test('Escape closes only topmost overlay and stops propagation when dialog is stacked above menu', () => {
  let dialogClosed = 0
  pushActiveOverlay('menu-1')
  pushActiveDialog('dialog-top')
  try {
    const esc = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(esc, {
        dialogId: 'dialog-top',
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => {
          dialogClosed += 1
        },
      }),
      true
    )
    assert.equal(esc.defaultPrevented, true)
    assert.equal(esc.propagationStopped, true)
    assert.equal(dialogClosed, 1)
    assert.equal(isTopmostOverlay('menu-1'), false)
  } finally {
    removeActiveDialog('dialog-top')
    assert.equal(isTopmostOverlay('menu-1'), true)
    removeActiveOverlay('menu-1')
  }
})

test('App and LabelCanvas share shouldIgnoreGlobalShortcut and LabelCanvas is single owner of Delete/Backspace', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const canvasSrc = await readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8')

  assert.match(appSrc, /import\s*\{\s*shouldIgnoreGlobalShortcut\s*\}\s*from\s*'\.\/components\/ui\/useDialogAccessibility'/)
  assert.match(appSrc, /if\s*\(shouldIgnoreGlobalShortcut\(e\)\)\s*return/)
  assert.doesNotMatch(appSrc, /e\.key === 'Delete'\s*\|\|\s*e\.key === 'Backspace'/)
  const appKeyDownBlock =
    appSrc.match(/const handleKeyDown = \(e: KeyboardEvent\) => \{[\s\S]*?window\.addEventListener\('keydown', handleKeyDown\)/)?.[0] ?? ''
  assert.ok(appKeyDownBlock.length > 0, 'App.tsx deve definir handleKeyDown')
  assert.doesNotMatch(appKeyDownBlock, /deleteSelected/)

  assert.match(canvasSrc, /import\s*\{\s*shouldIgnoreGlobalShortcut\s*\}\s*from\s*'\.\.\/ui\/useDialogAccessibility'/)
  assert.match(canvasSrc, /if\s*\(shouldIgnoreGlobalShortcut\(e\)\)\s*return/)
  assert.match(canvasSrc, /if\s*\(e\.key === 'Delete'\s*\|\|\s*e\.key === 'Backspace'\)/)
  assert.match(canvasSrc, /deleteSelectedInternal\(\)/)
})

test('portaled menus register in overlay stack, stop Escape propagation, and expose valid popover roles', async () => {
  const overflowSrc = await readFile(new URL('../src/components/ui/HeaderOverflowMenu.tsx', import.meta.url), 'utf8')
  const dropdownSrc = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')
  const portaledMenuSrc = await readFile(new URL('../src/components/ui/usePortaledMenu.ts', import.meta.url), 'utf8')
  const menuFocusSrc = await readFile(new URL('../src/components/ui/useMenuFocus.ts', import.meta.url), 'utf8')

  assert.match(menuFocusSrc, /pushActiveOverlay\(overlayId\)/)
  assert.match(menuFocusSrc, /removeActiveOverlay\(overlayId\)/)
  assert.match(menuFocusSrc, /e\.stopPropagation\(\)/)

  assert.match(portaledMenuSrc, /useMenuFocus\(open, menuRef, buttonRef/)
  assert.match(
    portaledMenuSrc,
    /isTopmostOverlay\(menuOverlayId\)/,
    'usePortaledMenu deve respeitar o overlay no topo ao pressionar Escape'
  )
  assert.match(portaledMenuSrc, /e\.stopPropagation\(\)/, 'usePortaledMenu deve chamar e.stopPropagation() no Escape')

  assert.match(overflowSrc, /role="menu"/, 'HeaderOverflowMenu deve expor role="menu"')
  assert.doesNotMatch(dropdownSrc, /role="menu"/, 'TemplateDropdown não deve usar role="menu" no popover composto')
  assert.match(
    dropdownSrc,
    /role="dialog"[\s\S]*?aria-label=\{ptBR\.templateDropdown\.selectTemplate\}/,
    'TemplateDropdown deve expor role="dialog" rotulado no popover composto'
  )

  for (const [name, src] of [
    ['HeaderOverflowMenu', overflowSrc],
    ['TemplateDropdown', dropdownSrc],
  ]) {
    assert.match(src, /usePortaledMenu\(/, `${name} deve usar o hook compartilhado usePortaledMenu`)
    assert.doesNotMatch(src, /addEventListener\('(resize|scroll|mousedown|keydown)'/, `${name} não deve duplicar listeners de menu`)
  }

  const propertiesSrc = await readFile(new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url), 'utf8')
  const quickInsertBlock = propertiesSrc.match(/function DateTokenQuickInsert[\s\S]*?(?=\nexport function PropertiesPanel)/)?.[0] ?? ''
  assert.ok(quickInsertBlock.length > 0, 'PropertiesPanel deve definir DateTokenQuickInsert')
  assert.match(quickInsertBlock, /usePortaledMenu\(\{\s*align:\s*'right',\s*defaultWidth:\s*224,\s*arrows:\s*true,?\s*\}\)/)
  assert.match(quickInsertBlock, /createPortal\(menuNode,\s*document\.body\)/)
  assert.doesNotMatch(quickInsertBlock, /addEventListener\('(mousedown|keydown)'/)
})

test('pushing a menu overlay above a dialog overlay lets Escape dismiss only the menu while the dialog stays open', () => {
  pushActiveDialog('drawer-base')
  pushActiveOverlay('date-token-menu')
  try {
    assert.equal(isTopmostDialog('drawer-base'), false, 'Dialog under a portaled menu must not be topmost')
    assert.equal(isTopmostOverlay('date-token-menu'), true, 'Portaled menu pushed above dialog must be topmost')

    let drawerClosed = 0
    const esc = makeKeyEvent('Escape')
    const handledByDrawer = handleDialogKeyDown(esc, {
      dialogId: 'drawer-base',
      container: null,
      activeElement: null,
      canClose: true,
      onClose: () => {
        drawerClosed += 1
      },
    })
    assert.equal(handledByDrawer, false, 'Drawer Escape handler must ignore Escape while a menu overlay is above it')
    assert.equal(drawerClosed, 0)
  } finally {
    removeActiveOverlay('date-token-menu')
    assert.equal(isTopmostDialog('drawer-base'), true, 'After menu closes, drawer becomes topmost again')
    removeActiveDialog('drawer-base')
  }
})

test('TemplateGallery e QuickLabelModal usam useDialogAccessibility sem listener customizado de keydown', async () => {
  const gallerySrc = await readFile(new URL('../src/components/projects/TemplateGallery.tsx', import.meta.url), 'utf8')
  const quickSrc = await readFile(new URL('../src/components/designer/QuickLabelModal.tsx', import.meta.url), 'utf8')

  assert.match(gallerySrc, /useDialogAccessibility<HTMLElement>\(\{[\s\S]*onClose,[\s\S]*canClose:\s*!busyKey/)
  assert.match(gallerySrc, /aria-labelledby=\{titleId\}/)
  assert.match(gallerySrc, /id=\{titleId\}/)
  assert.doesNotMatch(gallerySrc, /addEventListener\('keydown'/)

  assert.match(quickSrc, /useDialogAccessibility<HTMLElement>\(\{[\s\S]*onClose:\s*requestClose,[\s\S]*canClose:\s*!isCreating/)
  assert.match(quickSrc, /aria-labelledby=\{titleId\}/)
  assert.match(quickSrc, /id=\{titleId\}/)
  assert.doesNotMatch(quickSrc, /addEventListener\('keydown'/)
})

test('DateTokenQuickInsert reuses usePortaledMenu (useMenuFocus + isTopmostOverlay) and labels role="menu"', async () => {
  const propertiesSrc = await readFile(new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url), 'utf8')
  const portaledMenuSrc = await readFile(new URL('../src/components/ui/usePortaledMenu.ts', import.meta.url), 'utf8')

  assert.match(propertiesSrc, /import\s*\{\s*usePortaledMenu\s*\}\s*from\s*'\.\.\/ui\/usePortaledMenu'/)

  const dateTokenBlock = propertiesSrc.match(/function DateTokenQuickInsert[\s\S]*?(?=export function PropertiesPanel)/)?.[0] ?? ''
  assert.ok(dateTokenBlock.length > 0, 'PropertiesPanel must define DateTokenQuickInsert')
  assert.match(dateTokenBlock, /usePortaledMenu\(\{\s*align:\s*'right',\s*defaultWidth:\s*224,\s*arrows:\s*true,?\s*\}\)/)
  assert.match(dateTokenBlock, /<button[\s\S]*?ref=\{buttonRef\}/)
  assert.match(
    dateTokenBlock,
    /<div[\s\S]*?ref=\{menuRef\}[\s\S]*?role="menu"[\s\S]*?aria-label=\{ptBR\.properties\.text\.insertDateTokenAriaLabel\}/
  )
  assert.match(
    portaledMenuSrc,
    /if \(e\.key === 'Escape' && isTopmostOverlay\(menuOverlayId\)\)[\s\S]*?e\.preventDefault\(\)[\s\S]*?e\.stopPropagation\(\)[\s\S]*?setOpen\(false\)[\s\S]*?buttonRef\.current\?\.focus\(\)/
  )
})
