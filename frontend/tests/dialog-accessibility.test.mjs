import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const hookSource = await readFile(
  new URL('../src/components/ui/useDialogAccessibility.ts', import.meta.url),
  'utf8'
)
// Strip react import so pure helpers can be evaluated directly in node:test without JSX/React runtime overhead
const pureHookSource = hookSource
  .replace(/^import\s+.*from\s+'react'\s*$/m, '')
  .replace(/export function useDialogAccessibility[\s\S]*$/, '')

const hookJs = transpileModule(pureHookSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const {
  pushActiveDialog,
  removeActiveDialog,
  isTopmostDialog,
  handleDialogKeyDown,
} = await import(`data:text/javascript;base64,${Buffer.from(hookJs).toString('base64')}`)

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
        onClose: () => { parentClosed += 1 },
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
        onClose: () => { childClosed += 1 },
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
        onClose: () => { parentClosed += 1 },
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
        onClose: () => { parentClosed += 1 },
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
  assert.match(dropdownSrc, /aria-expanded=\{open\}/)
  assert.match(dropdownSrc, /aria-haspopup="true"/)
  assert.match(dropdownSrc, /e\.key === 'Escape'/)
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

test('Modais, gavetas e TemplateDropdown evitam corte vertical e overflow horizontal em desktops menores', async () => {
  const modalSrc = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8')
  assert.match(modalSrc, /max-h-\[calc\(100dvh-2rem\)\]/)
  assert.match(modalSrc, /flex flex-col overflow-hidden/)
  assert.match(modalSrc, /overflow-y-auto/)

  const backupSrc = await readFile(new URL('../src/components/settings/BackupPanel.tsx', import.meta.url), 'utf8')
  assert.match(backupSrc, /dialogClassName="max-w-lg"/)
  assert.doesNotMatch(backupSrc, /sm:min-w-\[440px\]/)

  const versionsSrc = await readFile(new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url), 'utf8')
  assert.match(versionsSrc, /dialogClassName="max-w-xl"/)
  assert.doesNotMatch(versionsSrc, /sm:min-w-\[480px\]/)

  const dropdownSrc = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')
  assert.match(dropdownSrc, /whitespace-normal/)
  assert.match(dropdownSrc, /border-t border-white\/10 flex flex-col/)
  assert.match(dropdownSrc, /maxHeight:\s*`calc\(100dvh - \$\{dropdownPos\.top \+ 8\}px\)`/)

  const historySrc = await readFile(new URL('../src/components/history/PrintHistory.tsx', import.meta.url), 'utf8')
  assert.match(historySrc, /w-\[400px\] max-w-full/)
})