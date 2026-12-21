import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function loadPureDialogHelpers() {
  const source = await readFile(
    new URL('../src/components/ui/useDialogAccessibility.ts', import.meta.url),
    'utf8'
  )
  const pureSource = source
    .replace(/^import\s+.*from\s+['"][^'"]+['"]\s*$/gm, '')
    .replace(/export function useDialogAccessibility[\s\S]*$/, '')
  const js = transpileModule(pureSource, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}

const {
  pushActiveDialog,
  removeActiveDialog,
  isTopmostDialog,
  hasActiveOverlay,
  shouldIgnoreGlobalShortcut,
  handleDialogKeyDown,
} = await loadPureDialogHelpers()

function makeFakeElement(name, tagName = 'BUTTON') {
  let focused = false
  return {
    name,
    tagName,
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

test('Drawer: registers in activeOverlayStack and blocks all canvas tool shortcuts while open', () => {
  const canvasDiv = makeFakeElement('canvas', 'DIV')
  const drawerId = 'dialog-mobile-drawer'
  const canvasShortcutKeys = ['v', 't', 'r', 'c', 'l', 'q', 'b', 'i', 'Escape']

  assert.equal(hasActiveOverlay(), false)
  for (const key of canvasShortcutKeys) {
    assert.equal(
      shouldIgnoreGlobalShortcut(makeKeyEvent(key, { target: canvasDiv }), canvasDiv),
      false,
      `Shortcut "${key}" should be active before opening drawer`
    )
  }

  pushActiveDialog(drawerId)
  try {
    assert.equal(hasActiveOverlay(), true)
    assert.equal(isTopmostDialog(drawerId), true)
    for (const key of canvasShortcutKeys) {
      assert.equal(
        shouldIgnoreGlobalShortcut(makeKeyEvent(key, { target: canvasDiv }), canvasDiv),
        true,
        `Shortcut "${key}" must be blocked while drawer is open`
      )
    }
  } finally {
    removeActiveDialog(drawerId)
  }

  assert.equal(hasActiveOverlay(), false)
  for (const key of canvasShortcutKeys) {
    assert.equal(
      shouldIgnoreGlobalShortcut(makeKeyEvent(key, { target: canvasDiv }), canvasDiv),
      false,
      `Shortcut "${key}" should resume after closing drawer`
    )
  }
})

test('Drawer: Tab and Shift+Tab wrap focus inside the drawer container', () => {
  const closeBtn = makeFakeElement('close')
  const previewBtn = makeFakeElement('preview')
  const layerBtn = makeFakeElement('layer')
  const container = makeFakeContainer([closeBtn, previewBtn, layerBtn])
  const drawerId = 'dialog-mobile-drawer-trap'

  pushActiveDialog(drawerId)
  try {
    const tabFromLast = makeKeyEvent('Tab', { shiftKey: false })
    assert.equal(
      handleDialogKeyDown(tabFromLast, {
        dialogId: drawerId,
        container,
        activeElement: layerBtn,
        canClose: true,
        onClose: () => {},
      }),
      true
    )
    assert.equal(tabFromLast.defaultPrevented, true)
    assert.equal(closeBtn.isFocused, true)

    closeBtn.resetFocus()
    const shiftTabFromFirst = makeKeyEvent('Tab', { shiftKey: true })
    assert.equal(
      handleDialogKeyDown(shiftTabFromFirst, {
        dialogId: drawerId,
        container,
        activeElement: closeBtn,
        canClose: true,
        onClose: () => {},
      }),
      true
    )
    assert.equal(shiftTabFromFirst.defaultPrevented, true)
    assert.equal(layerBtn.isFocused, true)
  } finally {
    removeActiveDialog(drawerId)
  }
})

test('Drawer + nested modal: Escape closes only the nested modal first, then closes the drawer', () => {
  const drawerId = 'dialog-mobile-drawer-nested'
  const nestedModalId = 'dialog-qr-wizard'
  let drawerClosed = 0
  let nestedClosed = 0

  pushActiveDialog(drawerId)
  pushActiveDialog(nestedModalId)
  try {
    assert.equal(isTopmostDialog(drawerId), false)
    assert.equal(isTopmostDialog(nestedModalId), true)

    // First Escape: drawer ignores because nested modal is topmost
    const firstEscForDrawer = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(firstEscForDrawer, {
        dialogId: drawerId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => { drawerClosed += 1 },
      }),
      false
    )
    assert.equal(drawerClosed, 0)

    // First Escape: nested modal handles it and stops propagation
    const firstEscForNested = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(firstEscForNested, {
        dialogId: nestedModalId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => { nestedClosed += 1 },
      }),
      true
    )
    assert.equal(firstEscForNested.defaultPrevented, true)
    assert.equal(firstEscForNested.propagationStopped, true)
    assert.equal(nestedClosed, 1)
    assert.equal(drawerClosed, 0)

    // Nested modal unmounts
    removeActiveDialog(nestedModalId)
    assert.equal(hasActiveOverlay(), true)
    assert.equal(isTopmostDialog(drawerId), true)

    // Second Escape: drawer closes and stops propagation so canvas tool is not changed
    const secondEsc = makeKeyEvent('Escape')
    assert.equal(
      handleDialogKeyDown(secondEsc, {
        dialogId: drawerId,
        container: null,
        activeElement: null,
        canClose: true,
        onClose: () => { drawerClosed += 1 },
      }),
      true
    )
    assert.equal(secondEsc.defaultPrevented, true)
    assert.equal(secondEsc.propagationStopped, true)
    assert.equal(drawerClosed, 1)
  } finally {
    removeActiveDialog(nestedModalId)
    removeActiveDialog(drawerId)
  }
})

test('Drawer.tsx portals to document.body, uses useDialogAccessibility, and exposes dialog ARIA attributes', async () => {
  const drawerSrc = await readFile(new URL('../src/components/ui/Drawer.tsx', import.meta.url), 'utf8')

  assert.match(drawerSrc, /import\s*\{\s*createPortal\s*\}\s*from\s*'react-dom'/)
  assert.match(drawerSrc, /createPortal\([\s\S]*document\.body\s*\)/)
  assert.match(drawerSrc, /useDialogAccessibility<HTMLDivElement>\(\{[\s\S]*onClose,[\s\S]*canClose,/)
  assert.match(drawerSrc, /role="dialog"/)
  assert.match(drawerSrc, /aria-modal="true"/)
  assert.match(drawerSrc, /aria-labelledby=\{titleId\}/)
  assert.match(drawerSrc, /id=\{titleId\}/)
  assert.match(drawerSrc, /tabIndex=\{-1\}/)
  assert.match(drawerSrc, /type="button"/)
  assert.match(drawerSrc, /aria-label=\{ptBR\.common\.close\}/)
  assert.match(drawerSrc, /z-40/)
  assert.match(drawerSrc, /e\.target === e\.currentTarget && canClose/)
})

test('App.tsx wires mobile toggle ARIA attributes, matchMedia desktop reset, and non-duplicated sidebar content', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const ptBrSrc = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')

  // Toggle button ARIA attributes and no internal (E\d+) roadmap tags across App.tsx, pt-BR.ts, and components
  assert.match(appSrc, /aria-expanded=\{mobilePanelOpen\}/)
  assert.match(appSrc, /aria-controls=\{MOBILE_DRAWER_ID\}/)
  assert.doesNotMatch(appSrc, /\(E\d+\)/)
  assert.doesNotMatch(ptBrSrc, /\(E\d+\)/)

  async function collectComponentSources(dirUrl) {
    const entries = await readdir(dirUrl, { withFileTypes: true })
    const files = []
    for (const entry of entries) {
      const nextUrl = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dirUrl)
      if (entry.isDirectory()) {
        files.push(...(await collectComponentSources(nextUrl)))
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        files.push(nextUrl)
      }
    }
    return files
  }

  const componentFiles = await collectComponentSources(new URL('../src/components/', import.meta.url))
  for (const fileUrl of componentFiles) {
    const src = await readFile(fileUrl, 'utf8')
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    assert.doesNotMatch(stripped, /\(E\d+\)/, `Unexpected roadmap tag in ${fileUrl.pathname}`)
  }

  // Desktop viewport media query resets mobilePanelOpen and uses standard MediaQueryList listeners
  assert.match(appSrc, /window\.matchMedia\('\(min-width: 1024px\)'\)/)
  assert.match(appSrc, /if\s*\(event\.matches\)\s*\{\s*setMobilePanelOpen\(false\)/)
  assert.doesNotMatch(appSrc, /\bmediaQuery\.(addListener|removeListener)\b/)

  // Shared sidebarContent avoids duplicating sidebar panel JSX across mobile and desktop branches
  assert.equal(appSrc.match(/<BitmapPreview\b/g)?.length, 1, 'BitmapPreview should not be duplicated')
  assert.equal(appSrc.match(/<PropertiesPanel\b/g)?.length, 1, 'PropertiesPanel should not be duplicated')
  assert.equal(appSrc.match(/<LayerPanel\b/g)?.length, 1, 'LayerPanel should not be duplicated')

  // Desktop static container and mobile Drawer are mutually exclusive
  assert.match(appSrc, /isDesktopViewport\s*\?\s*\([\s\S]*lg:flex lg:static lg:w-\[280px\][\s\S]*\)\s*:\s*\([\s\S]*mobilePanelOpen\s*&&\s*\([\s\S]*<Drawer/)
})

test('Nested sidebar modals portal to document.body and follow the z-index layer hierarchy', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const drawerSrc = await readFile(new URL('../src/components/ui/Drawer.tsx', import.meta.url), 'utf8')
  const modalSrc = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8')
  const bitmapSrc = await readFile(new URL('../src/components/designer/BitmapPreview.tsx', import.meta.url), 'utf8')
  const qrSrc = await readFile(new URL('../src/components/designer/QrWizard.tsx', import.meta.url), 'utf8')
  const iconPrepareSrc = await readFile(new URL('../src/components/designer/IconPrepareModal.tsx', import.meta.url), 'utf8')
  const feedbackSrc = await readFile(new URL('../src/components/ui/FeedbackOverlay.tsx', import.meta.url), 'utf8')

  // Portals on nested modals
  assert.match(bitmapSrc, /createPortal\([\s\S]*document\.body\s*\)/)
  assert.match(modalSrc, /createPortal\([\s\S]*document\.body\s*\)/)
  assert.match(qrSrc, /<Modal[\s\S]*\bportal\b/)
  assert.match(iconPrepareSrc, /createPortal\([\s\S]*document\.body\s*\)/)

  // Z-index hierarchy: header z-30 < drawer z-40 < standard modals z-50 < IconPrepareModal z-[70] < FeedbackOverlay z-[80]
  assert.match(appSrc, /<header[^>]*z-30/)
  assert.match(drawerSrc, /fixed inset-0 z-40/)
  assert.match(modalSrc, /z-50/)
  assert.match(bitmapSrc, /z-50/)
  assert.match(qrSrc, /import \{ Modal \} from '\.\.\/ui\/Modal'/)
  assert.match(iconPrepareSrc, /z-\[70\]/)
  assert.match(feedbackSrc, /z-\[80\]/)
})
