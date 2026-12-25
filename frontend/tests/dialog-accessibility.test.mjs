import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { pushActiveDialog, removeActiveDialog, isTopmostDialog, handleDialogKeyDown } from '../src/components/ui/useDialogAccessibility.ts'

const hookSource = await readFile(new URL('../src/components/ui/useDialogAccessibility.ts', import.meta.url), 'utf8')

function makeFakeElement(name) {
  let focused = false
  return {
    name,
    hasAttribute: () => false,
    getAttribute: () => null,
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

function makeFakeContainer(children) {
  let focused = false
  return {
    querySelectorAll: () => children,
    contains: (el) => children.includes(el),
    focus() {
      focused = true
    },
    get isFocused() {
      return focused
    },
  }
}

function makeKeyEvent(key, shiftKey = false) {
  return {
    key,
    shiftKey,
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

test('useDialogAccessibility: Tab e Shift+Tab mantêm o foco preso dentro do diálogo', () => {
  const first = makeFakeElement('first')
  const middle = makeFakeElement('middle')
  const last = makeFakeElement('last')
  const container = makeFakeContainer([first, middle, last])
  const dialogId = 'test-trap-dialog'

  pushActiveDialog(dialogId)
  try {
    // Tab on last element wraps to first
    const tabLast = makeKeyEvent('Tab', false)
    assert.equal(
      handleDialogKeyDown(tabLast, {
        dialogId,
        container,
        activeElement: last,
        canClose: true,
        onClose: () => {},
      }),
      true
    )
    assert.equal(tabLast.defaultPrevented, true)
    assert.equal(first.isFocused, true)

    // Shift+Tab on first element wraps to last
    first.resetFocus()
    const shiftTabFirst = makeKeyEvent('Tab', true)
    assert.equal(
      handleDialogKeyDown(shiftTabFirst, {
        dialogId,
        container,
        activeElement: first,
        canClose: true,
        onClose: () => {},
      }),
      true
    )
    assert.equal(shiftTabFirst.defaultPrevented, true)
    assert.equal(last.isFocused, true)

    // Tab on middle element lets browser advance naturally
    const tabMiddle = makeKeyEvent('Tab', false)
    assert.equal(
      handleDialogKeyDown(tabMiddle, {
        dialogId,
        container,
        activeElement: middle,
        canClose: true,
        onClose: () => {},
      }),
      false
    )
    assert.equal(tabMiddle.defaultPrevented, false)
  } finally {
    removeActiveDialog(dialogId)
  }
})

test('useDialogAccessibility: Escape respeita canClose e prioriza o diálogo mais ao topo', () => {
  const parentId = 'test-parent-dialog'
  const childId = 'test-child-dialog'
  let parentClosed = 0
  let childClosed = 0

  pushActiveDialog(parentId)
  pushActiveDialog(childId)
  try {
    assert.equal(isTopmostDialog(parentId), false)
    assert.equal(isTopmostDialog(childId), true)

    // Escape while child is open does not close parent
    const escParent = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(escParent, {
        dialogId: parentId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => {
          parentClosed += 1
        },
      }),
      false
    )
    assert.equal(parentClosed, 0)

    // Escape closes child
    const escChild = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(escChild, {
        dialogId: childId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => {
          childClosed += 1
        },
      }),
      true
    )
    assert.equal(childClosed, 1)

    removeActiveDialog(childId)
    assert.equal(isTopmostDialog(parentId), true)

    // Escape blocked when canClose is false (e.g. printing in progress)
    const escBlocked = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(escBlocked, {
        dialogId: parentId,
        container: null,
        activeElement: null,
        canClose: false,
        onClose: () => {
          parentClosed += 1
        },
      }),
      true
    )
    assert.equal(parentClosed, 0)

    // Escape closes parent when canClose is true
    const escAllowed = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(escAllowed, {
        dialogId: parentId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => {
          parentClosed += 1
        },
      }),
      true
    )
    assert.equal(parentClosed, 1)
  } finally {
    removeActiveDialog(childId)
    removeActiveDialog(parentId)
  }
})

test('Modal compartilhado e diálogos customizados expõem role=dialog, aria-modal, aria-labelledby e botão fechar acessível', async () => {
  const files = [
    '../src/components/ui/Modal.tsx',
    '../src/components/printer/PrintDialog.tsx',
    '../src/components/history/PrintHistory.tsx',
    '../src/components/settings/MaterialSettingsModal.tsx',
    '../src/components/designer/IconModal.tsx',
    '../src/components/designer/FrameModal.tsx',
  ]

  for (const relPath of files) {
    const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
    assert.match(src, /useDialogAccessibility/, `${relPath} deve usar useDialogAccessibility`)
    assert.match(src, /role="dialog"/, `${relPath} deve expor role="dialog"`)
    assert.match(src, /aria-modal="true"/, `${relPath} deve expor aria-modal="true"`)
    assert.match(src, /aria-labelledby=\{titleId\}/, `${relPath} deve referenciar titleId em aria-labelledby`)
    assert.match(src, /id=\{titleId\}/, `${relPath} deve definir id={titleId} no título`)
  }

  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.match(appSrc, /showLabelSettings\s*&&\s*\(\s*<Modal/, 'LabelSettings em App.tsx deve usar o componente Modal')

  const printDialogSrc = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  assert.match(printDialogSrc, /canClose:\s*!printing/, 'PrintDialog deve bloquear Escape durante impressão')
  assert.match(printDialogSrc, /aria-label="Etiqueta anterior"/, 'Seta anterior do carrossel deve ter aria-label')
  assert.match(printDialogSrc, /aria-label="Próxima etiqueta"/, 'Seta próxima do carrossel deve ter aria-label')
  assert.match(printDialogSrc, /aria-label="Expandir prévia da etiqueta"/, 'Prévia unitária deve usar botão com aria-label')
  assert.match(printDialogSrc, /aria-label="Fechar prévia ampliada"/, 'Diálogo de prévia ampliada deve ter botão fechar acessível')
})

test('TemplateDropdown e LayerPanel usam controles semânticos acessíveis por teclado e toque', async () => {
  const dropdownSrc = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')
  const portaledMenuSrc = await readFile(new URL('../src/components/ui/usePortaledMenu.ts', import.meta.url), 'utf8')
  assert.match(dropdownSrc, /aria-expanded=\{open\}/)
  assert.match(dropdownSrc, /aria-haspopup="true"/)
  assert.match(dropdownSrc, /usePortaledMenu\(/)
  assert.match(portaledMenuSrc, /e\.key === 'Escape'/)
  assert.match(dropdownSrc, /group-focus-within:opacity-100/)
  assert.match(dropdownSrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.export\}: \$\{template\.name\}`\}/)
  assert.match(dropdownSrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.rename\}: \$\{template\.name\}`\}/)
  assert.match(dropdownSrc, /aria-label=\{`\$\{ptBR\.templateDropdown\.delete\}: \$\{template\.name\}`\}/)

  const layerPanelSrc = await readFile(new URL('../src/components/designer/LayerPanel.tsx', import.meta.url), 'utf8')
  assert.match(layerPanelSrc, /<ul\s+className="flex flex-col gap-1"/)
  assert.match(layerPanelSrc, /aria-pressed=\{isSelected\}/)
  assert.match(layerPanelSrc, /aria-label=\{`\$\{ptBR\.layerPanel\.moveUp\}: \$\{layerLabel\}`\}/)
  assert.match(layerPanelSrc, /aria-label=\{`\$\{ptBR\.layerPanel\.moveDown\}: \$\{layerLabel\}`\}/)
  assert.match(layerPanelSrc, /draggable/)
})

test('todos os diálogos usam o hook compartilhado e o gatilho é capturado antes do autoFocus', async () => {
  const customHookFiles = [
    'ui/Modal',
    'designer/IconPrepareModal',
    'designer/LabelComposeModal',
    'designer/BitmapPreview',
    'printer/PrintBasketModal',
    'printer/PrinterPanel',
  ]

  for (const name of customHookFiles) {
    const src = await readFile(new URL(`../src/components/${name}.tsx`, import.meta.url), 'utf8')
    assert.match(src, /useDialogAccessibility</, `${name} deve usar o hook`)
    assert.match(src, /ref=\{dialogRef\}/, `${name} deve ligar o dialogRef`)
  }

  const printerPanelSrc = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')
  assert.match(printerPanelSrc, /tabIndex=\{-1\}/, 'PrinterPanel popover deve definir tabIndex={-1}')
  assert.doesNotMatch(printerPanelSrc, /event\.key\s*===\s*'Escape'/, 'PrinterPanel não deve duplicar listener de Escape')
  assert.match(
    printerPanelSrc,
    /focus-visible:ring-2 focus-visible:ring-blue-400/,
    'Botões do popover de PrinterPanel devem exibir anel de foco'
  )

  const bitmapPreviewSrc = await readFile(new URL('../src/components/designer/BitmapPreview.tsx', import.meta.url), 'utf8')
  assert.match(bitmapPreviewSrc, /aria-labelledby=\{titleId\}/, 'ZoomDialog deve referenciar titleId em aria-labelledby')
  assert.match(bitmapPreviewSrc, /id=\{titleId\}/, 'ZoomDialog deve definir id={titleId} no título')
  assert.match(bitmapPreviewSrc, /aria-label="Fechar prévia ampliada"/, 'ZoomDialog deve renderizar botão fechar acessível')
  assert.match(bitmapPreviewSrc, /focus-visible:ring-2/, 'Botão fechar do ZoomDialog deve exibir anel de foco')
  assert.match(bitmapPreviewSrc, /e\.stopPropagation\(\)/, 'ZoomDialog interno deve impedir propagação de clique para o backdrop')

  const sharedModalFiles = ['designer/DateFieldsModal', 'designer/SequenceModal', 'designer/QrWizard']

  for (const name of sharedModalFiles) {
    const src = await readFile(new URL(`../src/components/${name}.tsx`, import.meta.url), 'utf8')
    assert.match(src, /import \{ Modal(?:, ModalActionFooter)? \} from '\.\.\/ui\/Modal'/, `${name} deve importar Modal compartilhado`)
    assert.match(src, /<Modal\b/, `${name} deve renderizar via Modal compartilhado`)
  }

  assert.match(hookSource, /const \[previouslyFocused\] = useState\(/)

  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.ok(
    app.indexOf('<MaterialSettingsModal') > app.indexOf('<LabelSettings'),
    'Materiais abre sobre Ajustes: precisa vir depois no DOM'
  )
  const dropdown = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')
  assert.equal(dropdown.match(/closeMenuForDialog\(\)\r?\n/g)?.length, 4)
})

test('IconModal segue padrão WAI-ARIA de tablist, tabpanels, toggles e botões acessíveis', async () => {
  const src = await readFile(new URL('../src/components/designer/IconModal.tsx', import.meta.url), 'utf8')

  // Stable tab IDs, roving tabIndex, keyboard navigation, and focus rings
  for (const tab of ['curated', 'library', 'chatgpt', 'mine']) {
    assert.match(src, new RegExp(`id="icon-tab-${tab}"`), `Aba ${tab} deve definir id estável`)
    assert.match(src, new RegExp(`tabIndex=\\{activeTab === '${tab}' \\? 0 : -1\\}`), `Aba ${tab} deve usar roving tabIndex`)
    assert.match(
      src,
      new RegExp(`onKeyDown=\\{\\(e\\) => handleTabKeyDown\\(e, '${tab}'\\)\\}`),
      `Aba ${tab} deve tratar navegação por teclado`
    )
  }
  assert.match(src, /event\.key === 'ArrowRight'/)
  assert.match(src, /event\.key === 'ArrowLeft'/)
  assert.match(src, /event\.key === 'Home'/)
  assert.match(src, /event\.key === 'End'/)

  // All 4 tabpanels reference their tab ID via aria-labelledby
  assert.match(src, /id="icon-curated-panel"\s+role="tabpanel"\s+aria-labelledby="icon-tab-curated"/)
  assert.match(src, /id="icon-library-panel"\s+role="tabpanel"\s+aria-labelledby="icon-tab-library"/)
  assert.match(src, /id="icon-chatgpt-panel"\s+role="tabpanel"\s+aria-labelledby="icon-tab-chatgpt"/)
  assert.match(src, /id="my-icons-panel"\s+role="tabpanel"\s+aria-labelledby="icon-tab-mine"/)

  // Shared IconBrowserToolbar exposes aria-pressed and aria-label and is rendered in both curated and library tabs
  assert.equal(src.match(/<IconBrowserToolbar\b/g)?.length, 2)
  assert.match(src, /aria-pressed=\{iconTheme === 'paper'\}/)
  assert.match(src, /aria-pressed=\{iconTheme === 'dark'\}/)
  assert.match(src, /aria-pressed=\{iconGridSize === sz\}/)
  assert.match(src, /aria-pressed=\{curatedCategory === null\}/)
  assert.match(src, /aria-pressed=\{curatedCategory === cat\.name\}/)

  // Search inputs delegate accessible clear-search buttons to shared SearchInput primitive
  assert.equal(src.match(/<SearchInput\b/g)?.length, 2)
  const searchInputSrc = await readFile(new URL('../src/components/ui/SearchInput.tsx', import.meta.url), 'utf8')
  assert.match(searchInputSrc, /clearLabel = ptBR\.common\.clearSearch/)
  assert.match(searchInputSrc, /aria-label=\{clearLabel\}/)
  assert.match(searchInputSrc, /focus-visible:ring-2/)

  // Library category buttons expose type="button" and aria-current
  assert.match(
    src,
    /<button\s+type="button"\s+aria-current=\{isActive \? 'true' : undefined\}\s+onClick=\{\(\) => scrollToCategory\(cat\)\}/
  )
})
