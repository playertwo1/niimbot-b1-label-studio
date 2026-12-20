import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const backupPanelSource = await readFile(
  new URL('../src/components/settings/BackupPanel.tsx', import.meta.url),
  'utf8',
)

test('BackupPanel: styles replace submit button as danger and gates replace restore behind ConfirmDialog', () => {
  assert.match(backupPanelSource, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.match(backupPanelSource, /variant=\{restoreMode === 'replace' \? 'danger' : 'primary'\}/)
  assert.match(backupPanelSource, /onClick=\{handleRequestRestore\}/)

  // handleRequestRestore opens ConfirmDialog for replace mode and executes directly for add-copies
  assert.match(
    backupPanelSource,
    /const handleRequestRestore = \(\) => \{[\s\S]*?if \(restoreMode === 'replace'\) \{[\s\S]*?setConfirmReplaceOpen\(true\)[\s\S]*?return[\s\S]*?\}[\s\S]*?void handleExecuteRestore\(\)/,
  )

  // ConfirmDialog uses danger variant, busyRestore lock, and shows local counts + loaded filename
  assert.match(
    backupPanelSource,
    /<ConfirmDialog[\s\S]*?title="Confirmar substituição total"[\s\S]*?confirmVariant="danger"[\s\S]*?canClose=\{!busyRestore\}[\s\S]*?onConfirm=\{\(\) => void handleExecuteRestore\(\)\}/,
  )
  assert.match(backupPanelSource, /exportSummary\.templatesCount/)
  assert.match(backupPanelSource, /exportSummary\.materialConfigsCount/)
  assert.match(backupPanelSource, /exportSummary\.customLabelProfilesCount \?\? 0/)
  assert.match(backupPanelSource, /restoreFilename/)
})

test('BackupPanel: locks Modal close, footer close buttons, and TabList switching while exporting or restoring', () => {
  assert.match(
    backupPanelSource,
    /<Modal[\s\S]*?canClose=\{!busyRestore && !busyExport\}/,
  )
  assert.match(backupPanelSource, /const isBusy = busyRestore \|\| busyExport/)

  // All 3 footer close buttons disable on isBusy
  const closeButtonMatches = backupPanelSource.match(
    /<Button variant="ghost" onClick=\{onClose\} disabled=\{isBusy\}>/g,
  )
  assert.equal(closeButtonMatches?.length, 3, 'All footer close buttons must disable while busy')

  // TabList disables both tabs and guards onChange when busy
  assert.match(backupPanelSource, /if \(!isBusy\) setActiveTab\(nextTab\)/)
  assert.match(backupPanelSource, /value: 'export'[\s\S]*?disabled: isBusy/)
  assert.match(backupPanelSource, /value: 'restore'[\s\S]*?disabled: isBusy/)
})

test('BackupPanel: refreshes snapshot silently after restore and clears stale restore state', () => {
  // loadData supports silent refresh without toggling loading state
  assert.match(
    backupPanelSource,
    /const loadData = async \(withPrintHistory = false, options\?: \{ silent\?: boolean \}\) => \{[\s\S]*?const silent = options\?\.silent \?\? false[\s\S]*?if \(!silent\) \{[\s\S]*?setLoading\(true\)/,
  )

  // handleExecuteRestore sets success info, clears stale package/preview/filename/mode, and calls silent loadData
  const handleRestoreMatch = backupPanelSource.match(
    /const handleExecuteRestore = async \(\) => \{[\s\S]*?\n  \}/,
  )
  assert.ok(handleRestoreMatch, 'handleExecuteRestore must exist')
  const body = handleRestoreMatch[0]

  assert.match(body, /setRestoreSuccessInfo\(\{/)
  assert.match(body, /setRestorePackage\(null\)/)
  assert.match(body, /setRestorePreview\(null\)/)
  assert.match(body, /setRestoreFilename\(null\)/)
  assert.match(body, /setRestoreMode\('add-copies'\)/)
  assert.match(body, /await loadData\(includePrintHistory, \{ silent: true \}\)/)
  assert.match(body, /setConfirmReplaceOpen\(false\)/)
})

test('BackupPanel: stores and displays loaded filename and full 6-item summary grids on export and restore', () => {
  assert.match(backupPanelSource, /const \[restoreFilename, setRestoreFilename\] = useState<string \| null>\(null\)/)
  assert.match(backupPanelSource, /setRestoreFilename\(file\.name\)/)
  assert.match(backupPanelSource, /Trocar arquivo/)

  // Export summary grid includes materials and custom label profiles
  assert.match(backupPanelSource, /Materiais:[\s\S]*?exportSummary\.materialConfigsCount/)
  assert.match(backupPanelSource, /Perfis personalizados:[\s\S]*?exportSummary\.customLabelProfilesCount \?\? 0/)

  // Restore preview grid includes materials and custom label profiles
  assert.match(backupPanelSource, /Materiais:[\s\S]*?restorePreview\.materialConfigsCount \?\? 0/)
  assert.match(backupPanelSource, /Perfis personalizados:[\s\S]*?restorePreview\.customLabelProfilesCount \?\? 0/)
})

test('BackupPanel: renders explicit ID collision bullets including personalIconIdCollisions and hides empty optional options card', () => {
  // Banner condition includes all 4 collision arrays
  assert.match(
    backupPanelSource,
    /restorePreview\.conflicts\.templateNameCollisions\.length > 0 \|\|[\s\S]*?restorePreview\.conflicts\.templateIdCollisions\.length > 0 \|\|[\s\S]*?restorePreview\.conflicts\.personalIconNameCollisions\.length > 0 \|\|[\s\S]*?restorePreview\.conflicts\.personalIconIdCollisions\.length > 0/,
  )

  // Explicit bullets for templateIdCollisions and personalIconIdCollisions
  assert.match(
    backupPanelSource,
    /restorePreview\.conflicts\.templateIdCollisions\.length > 0 && \([\s\S]*?possuem IDs já existentes no banco/,
  )
  assert.match(
    backupPanelSource,
    /restorePreview\.conflicts\.personalIconIdCollisions\.length > 0 && \([\s\S]*?possuem IDs já existentes na biblioteca/,
  )

  // Optional options card only renders when print history or relay URL exists in backup
  assert.match(
    backupPanelSource,
    /\{\(restorePreview\.printHistoryCount > 0 \|\| restorePreview\.hasRelayUrl\) && \([\s\S]*?Opções opcionais/,
  )
})
