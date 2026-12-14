import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

async function loadPtBrModule() {
  const source = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`)
}

test('mode switching is idempotent, accessible, localized, and cleans up timers', async () => {
  const [appSource, { ptBR }] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    loadPtBrModule(),
  ])

  // Localized mode switch notices exist in pt-BR dictionary
  assert.equal(typeof ptBR.messages.modeSwitchToHtml, 'string')
  assert.equal(typeof ptBR.messages.modeSwitchToCanvas, 'string')
  assert.ok(ptBR.messages.modeSwitchToHtml.length > 0)
  assert.ok(ptBR.messages.modeSwitchToCanvas.length > 0)

  // handleSwitchMode accepts targetMode and returns early when already in targetMode
  const switchModeMatch = appSource.match(
    /const handleSwitchMode = useCallback\(\(targetMode:\s*'canvas'\s*\|\s*'html'\)\s*=>\s*\{([\s\S]*?)\n  \}, \[editorMode, selectedTemplateId, selectedTemplate\]\)/
  )
  assert.ok(switchModeMatch, 'Expected handleSwitchMode callback in App.tsx')
  const switchModeBody = switchModeMatch[1]
  assert.match(switchModeBody, /targetMode === editorMode\)\s*return/)

  // handleSwitchMode updates both editorMode and templates so selectedTemplate.mode stays in sync
  assert.match(switchModeBody, /setEditorMode\(targetMode\)/)
  assert.match(
    switchModeBody,
    /setTemplates\(\(prev\)\s*=>\s*prev\.map\(\(t\)\s*=>\s*t\.id === selectedTemplateId \? \{ \.\.\.t, mode: targetMode \} : t\)\s*\)/
  )
  assert.match(switchModeBody, /db\.saveDraft\(selectedTemplateId,\s*\{\s*mode:\s*targetMode\s*\}\)/)

  // handleSaveTemplate persists selectedTemplate.mode via db.updateTemplate
  const saveMatch = appSource.match(
    /const handleSaveTemplate = useCallback\(async \(\) => \{([\s\S]*?)\n  \}, \[selectedTemplateId, selectedTemplate, showToast\]\)/
  )
  assert.ok(saveMatch, 'Expected handleSaveTemplate callback in App.tsx')
  assert.match(saveMatch[1], /mode:\s*selectedTemplate\.mode/)
  assert.match(saveMatch[1], /db\.updateTemplate\(selectedTemplateId,\s*patch\)/)

  // Uses localized ptBR strings rather than untranslated English notices
  assert.match(appSource, /ptBR\.messages\.modeSwitchToHtml/)
  assert.match(appSource, /ptBR\.messages\.modeSwitchToCanvas/)
  assert.doesNotMatch(appSource, /Switching to HTML mode will not carry over canvas elements\./)
  assert.doesNotMatch(appSource, /Switching to Canvas mode will not carry over HTML content\./)

  // Mode switch notice timer is tracked via ref and cleared on repeat switches and unmount
  assert.match(appSource, /const modeSwitchNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout>\s*\|\s*null>\(null\)/)
  const clearMatches = appSource.match(/clearTimeout\(modeSwitchNoticeTimeoutRef\.current\)/g) ?? []
  assert.ok(
    clearMatches.length >= 2,
    `Expected modeSwitchNoticeTimeoutRef to be cleared on repeat switches and unmount, found ${clearMatches.length} calls`
  )

  // Canvas and HTML mode buttons have type="button", aria-pressed, and explicit targetMode callbacks
  assert.match(
    appSource,
    /<button[\s\S]*?type="button"[\s\S]*?aria-pressed=\{editorMode === 'canvas'\}[\s\S]*?onClick=\{\(\) => handleSwitchMode\('canvas'\)\}[\s\S]*?>\s*Canvas\s*<\/button>/
  )
  assert.match(
    appSource,
    /<button[\s\S]*?type="button"[\s\S]*?aria-pressed=\{editorMode === 'html'\}[\s\S]*?onClick=\{\(\) => handleSwitchMode\('html'\)\}[\s\S]*?>\s*HTML\s*<\/button>/
  )
})

test('layer reordering inverts indices only once in LayerPanel and guards bounds in LabelCanvas', async () => {
  const [layerPanelSource, labelCanvasSource] = await Promise.all([
    readFile(new URL('../src/components/designer/LayerPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
  ])

  // LayerPanel performs the single display-to-array conversion
  assert.match(layerPanelSource, /const actualFrom = nodes\.length - 1 - draggedIndex/)
  assert.match(layerPanelSource, /const actualTo = nodes\.length - 1 - targetIndex/)
  assert.match(layerPanelSource, /onReorder\(actualFrom,\s*actualTo\)/)

  // LabelCanvasHandle.reorderNodes uses actual array indices (fromIndex, toIndex)
  assert.match(labelCanvasSource, /reorderNodes:\s*\(fromIndex:\s*number,\s*toIndex:\s*number\)\s*=>\s*void/)

  // Extract reorderNodes implementation from LabelCanvas.tsx and verify no duplicate inversion + bounds guard
  const implMatch = labelCanvasSource.match(/reorderNodes\(fromIndex:\s*number,\s*toIndex:\s*number\)\s*\{([\s\S]*?)\n      \},/)
  assert.ok(implMatch, 'Expected reorderNodes(fromIndex, toIndex) implementation in LabelCanvas.tsx')
  const implBody = implMatch[1]

  assert.doesNotMatch(implBody, /len\s*-\s*1\s*-/)
  assert.doesNotMatch(implBody, /nodesRef\.current\.length\s*-\s*1/)
  assert.match(implBody, /fromIndex === toIndex/)
  assert.match(implBody, /fromIndex < 0/)
  assert.match(implBody, /toIndex < 0/)
  assert.match(implBody, /fromIndex >= prev\.length/)
  assert.match(implBody, /toIndex >= prev\.length/)

  // Behavioral check: simulate LayerPanel display inversion + LabelCanvas reorderNodes
  const applyReorder = (nodes, fromIndex, toIndex) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= nodes.length ||
      toIndex >= nodes.length
    ) {
      return nodes
    }
    const next = [...nodes]
    const [item] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, item)
    return next
  }

  const initial = ['bottom', 'middle', 'top'] // displayed as ['top', 'middle', 'bottom']
  // Dragging 'top' (display index 0) onto 'bottom' (display index 2)
  const actualFrom = initial.length - 1 - 0
  const actualTo = initial.length - 1 - 2
  const reordered = applyReorder(initial, actualFrom, actualTo)
  assert.deepEqual(reordered, ['top', 'bottom', 'middle'])
  assert.deepEqual([...reordered].reverse(), ['middle', 'bottom', 'top'])

  // Equal and out-of-bounds indices return original array reference unchanged
  assert.equal(applyReorder(initial, 1, 1), initial)
  assert.equal(applyReorder(initial, -1, 1), initial)
  assert.equal(applyReorder(initial, 0, 5), initial)
})

test('failed template save retains draft, keeps isDirty true, and uses localized saved toast on success', async () => {
  const [appSource, { ptBR }] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    loadPtBrModule(),
  ])

  const saveMatch = appSource.match(/const handleSaveTemplate = useCallback\(async \(\) => \{([\s\S]*?)\n  \}, \[selectedTemplateId, selectedTemplate, showToast\]\)/)
  assert.ok(saveMatch, 'Expected handleSaveTemplate callback in App.tsx')
  const saveBody = saveMatch[1]

  const earlyReturnIdx = saveBody.indexOf('if (!saved) return')
  const createVersionIdx = saveBody.indexOf('db.createTemplateVersion(')
  const deleteDraftIdx = saveBody.indexOf('db.deleteDraft(')
  const clearDirtyIdx = saveBody.indexOf('setIsDirty(false)')
  const showToastIdx = saveBody.indexOf('showToast(ptBR.common.saved)')

  assert.ok(earlyReturnIdx > 0, 'handleSaveTemplate must return early when saved is null')
  assert.ok(createVersionIdx > earlyReturnIdx, 'createTemplateVersion must run only after saved check')
  assert.ok(deleteDraftIdx > earlyReturnIdx, 'deleteDraft must run only after saved check')
  assert.ok(clearDirtyIdx > earlyReturnIdx, 'setIsDirty(false) must run only after saved check')
  assert.ok(showToastIdx > earlyReturnIdx, 'showToast(ptBR.common.saved) must run only after saved check')
  assert.doesNotMatch(saveBody, /showToast\(['"]Saved['"]\)/)
  assert.equal(ptBR.common.saved, 'Salvo')
})

test('TemplateDropdown reports localized import errors and App.tsx wires onImportError to setError', async () => {
  const [dropdownSource, appSource, { ptBR }] = await Promise.all([
    readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    loadPtBrModule(),
  ])

  // Localized import error messages exist
  assert.equal(typeof ptBR.templateDropdown.importInvalidFile, 'string')
  assert.equal(typeof ptBR.templateDropdown.importFailed, 'string')
  assert.ok(ptBR.templateDropdown.importInvalidFile.length > 0)
  assert.ok(ptBR.templateDropdown.importFailed.length > 0)

  // TemplateDropdown exposes optional onImportError prop and invokes it on schema + parse failures
  assert.match(dropdownSource, /onImportError\?:\s*\(message:\s*string\)\s*=>\s*void/)
  assert.match(dropdownSource, /if\s*\(fileInputRef\.current\)\s*fileInputRef\.current\.value\s*=\s*''/)
  assert.match(dropdownSource, /onImportError\?\.\(ptBR\.templateDropdown\.importInvalidFile\)/)
  assert.match(dropdownSource, /onImportError\?\.\(ptBR\.templateDropdown\.importFailed\)/)

  // App.tsx wires onImportError={setError} on TemplateDropdown
  assert.match(appSource, /<TemplateDropdown[\s\S]*?onImportError=\{setError\}[\s\S]*?\/>/)
})

test('template loading state renders a centered role="status" indicator with localized loading text', async () => {
  const [appSource, { ptBR }] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    loadPtBrModule(),
  ])

  assert.match(
    appSource,
    /\{templateLoading\s*\?\s*\(\s*<div[\s\S]*?role="status"[\s\S]*?flex-1 flex items-center justify-center[\s\S]*?>\s*\{ptBR\.common\.loading\}\s*<\/div>\s*\)\s*:\s*editorMode === 'canvas'/
  )
  assert.equal(ptBR.common.loading, 'Carregando…')
})
