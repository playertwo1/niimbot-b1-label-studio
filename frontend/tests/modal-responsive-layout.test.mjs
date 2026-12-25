import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('Modal supports size presets, bounded flex-column scrolling, title truncation, and pinned footer', async () => {
  const source = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8')

  // Size presets
  assert.match(source, /xs:\s*'max-w-xs'/)
  assert.match(source, /sm:\s*'max-w-sm'/)
  assert.match(source, /md:\s*'max-w-md'/)
  assert.match(source, /lg:\s*'max-w-lg'/)
  assert.match(source, /xl:\s*'max-w-xl'/)

  // Backdrop padding and bounded flex-column dialog shell
  assert.match(source, /fixed inset-0 bg-black\/60 flex items-center justify-center p-4 z-50/)
  assert.match(source, /flex flex-col max-h-\[calc\(100dvh-2rem\)\] overflow-hidden/)

  // Non-shrinking header with truncated title
  assert.match(source, /border-b border-white\/10 shrink-0/)
  assert.match(source, /min-w-0 truncate/)

  // Scrollable body preserving bodyClassName overrides
  assert.match(source, /min-h-0 flex-1 overflow-y-auto \$\{bodyClassName\}/)

  // Optional pinned footer bar
  assert.match(source, /footer\?: ReactNode/)
  assert.match(source, /shrink-0 border-t border-white\/10 px-5 py-3/)
})

test('BackupPanel uses Modal size="lg", fluid width, and pinned footer without rigid min-w', async () => {
  const source = await readFile(new URL('../src/components/settings/BackupPanel.tsx', import.meta.url), 'utf8')

  assert.match(
    source,
    /<Modal title="Backup e Restauração" onClose=\{onClose\} size="lg" footer=\{modalFooter\} canClose=\{!busyRestore && !busyExport\}>/
  )
  assert.doesNotMatch(source, /min-w-\[340px\]/)
  assert.doesNotMatch(source, /sm:min-w-\[440px\]/)
  assert.match(source, /flex flex-col gap-3 text-xs w-full/)
})

test('TemplateVersionsModal uses Modal size="lg", wrapping rows, and pinned footer without rigid min-w', async () => {
  const source = await readFile(new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url), 'utf8')

  assert.match(source, /size="lg"/)
  assert.match(source, /footer=\{/)
  assert.doesNotMatch(source, /min-w-\[340px\]/)
  assert.doesNotMatch(source, /sm:min-w-\[480px\]/)
  assert.match(source, /flex flex-col gap-3 text-xs w-full/)
  assert.match(source, /flex flex-wrap items-start justify-between gap-2/)
})

test('IconModal tablist supports horizontal scrolling with single-line non-shrinking tabs', async () => {
  const source = await readFile(new URL('../src/components/designer/IconModal.tsx', import.meta.url), 'utf8')

  assert.match(source, /overflow-x-auto" role="tablist"/)
  const tabMatches = source.match(/role="tab"[\s\S]*?whitespace-nowrap shrink-0/g) ?? []
  assert.equal(tabMatches.length, 4, 'All 4 IconModal tabs must have whitespace-nowrap shrink-0')
})

test('IconModal wires curated grid size/theme, clips dialog overflow, and adapts library layout on mobile', async () => {
  const source = await readFile(new URL('../src/components/designer/IconModal.tsx', import.meta.url), 'utf8')

  // Dialog shell clips overflow
  assert.match(source, /role="dialog"[\s\S]*?className="[^"]*overflow-hidden[^"]*"/)

  // Curated grid binds iconGridSize and iconTheme without altering black SVG output
  assert.match(source, /buildVirtualCuratedIconLayout\(curatedFiltered,\s*curatedViewport\.width,\s*iconGridSize\)/)
  assert.match(source, /CURATED_PREVIEW_SIZE_CLASSES\[iconGridSize\]/)
  assert.match(source, /iconTheme === 'paper'[\s\S]*?\[&>svg\]:invert/)

  // Shared IconBrowserToolbar wraps with responsive search minimum width and is used in the library panel
  assert.match(source, /function IconBrowserToolbar[\s\S]*?flex flex-wrap items-center/)
  assert.match(source, /function IconBrowserToolbar[\s\S]*?min-w-full sm:min-w-\[200px\]/)
  assert.match(source, /id="icon-library-panel"[\s\S]*?<IconBrowserToolbar/)

  // Library body stacks vertically on mobile and uses w-48 sidebar on md+
  assert.match(source, /flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden/)
  assert.match(source, /w-full shrink-0 border-b border-white\/10[\s\S]*?overflow-x-auto md:w-48 md:border-b-0 md:border-r/)
})
