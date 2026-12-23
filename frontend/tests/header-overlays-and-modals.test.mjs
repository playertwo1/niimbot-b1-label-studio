import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function readSrc(relativePath) {
  return readFile(new URL(`../src/${relativePath}`, import.meta.url), 'utf8')
}

test('Modal defaults to portal=true and resets whitespace-normal', async () => {
  const src = await readSrc('components/ui/Modal.tsx')
  assert.match(src, /portal = true/)
  assert.match(src, /whitespace-normal/)
  assert.match(src, /createPortal\(content, document\.body\)/)
})

test('PrinterDetailsPopover portals to document.body while preserving useDialogAccessibility and clamping', async () => {
  const src = await readSrc('components/printer/PrinterPanel.tsx')
  assert.match(src, /import \{ createPortal \} from 'react-dom'/)
  assert.match(src, /clampRightAlignedDropdownLeft/)
  assert.match(src, /useDialogAccessibility<HTMLDivElement>/)
  assert.match(src, /ref=\{dialogRef\}/)
  assert.match(src, /tabIndex=\{-1\}/)
  assert.match(src, /z-\[100\]/)
  assert.match(src, /w-\[min\(18rem,calc\(100vw-1rem\)\)\]/)
  assert.match(src, /whitespace-normal/)
  assert.match(src, /break-words/)
  assert.match(src, /popoverElementRef\.current\?\.contains\(target\)/)
  assert.match(src, /createPortal\([\s\S]*?document\.body\)/)
})

test('TemplateGallery and LazyModalBoundary portal to document.body with whitespace-normal', async () => {
  const [gallerySrc, boundarySrc] = await Promise.all([
    readSrc('components/projects/TemplateGallery.tsx'),
    readSrc('components/ui/LazyModalBoundary.tsx'),
  ])

  assert.match(gallerySrc, /import \{ createPortal \} from 'react-dom'/)
  assert.match(gallerySrc, /whitespace-normal/)
  assert.match(gallerySrc, /createPortal\(content, document\.body\)/)

  assert.match(boundarySrc, /import \{ createPortal \} from 'react-dom'/)
  assert.match(boundarySrc, /whitespace-normal/)
  assert.match(boundarySrc, /createPortal\(content, document\.body\)/)
})

test('TemplateDropdown hardens Create, Delete, and Rename modals with pending locks and role="alert" errors', async () => {
  const [dropdownSrc, appSrc] = await Promise.all([
    readSrc('components/projects/TemplateDropdown.tsx'),
    readSrc('App.tsx'),
  ])

  // Single gallery mount delegated to App.tsx
  assert.doesNotMatch(dropdownSrc, /<TemplateGallery\b/)
  assert.match(dropdownSrc, /onOpenGallery:\s*\(\)\s*=>\s*void/)

  // Pending locks on all 3 modals
  assert.match(dropdownSrc, /canClose=\{!saving\}/)
  assert.match(dropdownSrc, /canClose=\{!deleting\}/)
  assert.match(dropdownSrc, /canClose=\{!renaming\}/)

  // Inline role="alert" error banners in all 3 modals
  assert.equal(
    (dropdownSrc.match(/role="alert"/g) ?? []).length,
    3,
    'TemplateDropdown must render role="alert" error banners in Create, Delete, and Rename modals',
  )

  // App.tsx handleRenameTemplate awaits db.updateTemplate before updating state so errors propagate
  assert.match(
    appSrc,
    /const handleRenameTemplate = useCallback\(async \(id: string, name: string\) => \{\s*await db\.updateTemplate\(id, \{ name \}\)\s*setTemplates\(/,
  )
})
