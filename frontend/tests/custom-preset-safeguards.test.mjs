import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

function transpileTsToDataUrl(relativePath, replacements = {}) {
  const fullPath = resolve(__dirname, relativePath)
  const source = readFileSync(fullPath, 'utf8')
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  })
  for (const [specifier, targetUrl] of Object.entries(replacements)) {
    const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    outputText = outputText.replace(new RegExp(`from\\s+['"]${escaped}['"]`, 'g'), `from '${targetUrl}'`)
  }
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
}

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, String(value))
    },
    removeItem(key) {
      map.delete(key)
    },
    clear() {
      map.clear()
    },
  }
}

const mockLocalStorage = createMemoryStorage()
globalThis.localStorage = mockLocalStorage

const ptBrUrl = transpileTsToDataUrl('../src/i18n/pt-BR.ts')
const labelUrl = transpileTsToDataUrl('../src/types/label.ts')
const { ptBR } = await import(ptBrUrl)
const labelMod = await import(labelUrl)

const labelSettingsSrc = readFileSync(
  resolve(__dirname, '../src/components/designer/LabelSettings.tsx'),
  'utf8',
)
const customEditorSrc = readFileSync(
  resolve(__dirname, '../src/components/designer/CustomLabelSizeEditor.tsx'),
  'utf8',
)

test('pt-BR copy: direction labels omit English parentheticals and deleteCustomPreset explains fallback to 50×30 mm', () => {
  assert.equal(ptBR.labelSettings.printDirectionTop, 'Topo')
  assert.equal(ptBR.labelSettings.printDirectionLeft, 'Esquerda')
  assert.doesNotMatch(ptBR.labelSettings.printDirectionTop, /\(top\)/i)
  assert.doesNotMatch(ptBR.labelSettings.printDirectionLeft, /\(left\)/i)

  assert.equal(ptBR.confirmDialogs.deleteCustomPreset.title, 'Excluir predefinição')
  assert.equal(ptBR.confirmDialogs.deleteCustomPreset.confirm, 'Excluir')
  const msg = ptBR.confirmDialogs.deleteCustomPreset.message('Etiqueta Envio')
  assert.match(msg, /Etiqueta Envio/)
  assert.match(msg, /não pode ser desfeita/i)
  assert.match(msg, /50×30 mm/)

  assert.match(ptBR.labelSettings.presetSavedNotice('Envio 40×20'), /Envio 40×20/)
  assert.match(ptBR.labelSettings.presetDeletedNotice('Envio 40×20'), /Envio 40×20/)
  assert.match(ptBR.labelSettings.presetDirectionUpdatedNotice('Envio 60×30', 'Esquerda'), /Envio 60×30/)
  assert.match(ptBR.labelSettings.presetDirectionUpdatedNotice('Envio 60×30', 'Esquerda'), /Esquerda/)
})

test('LabelSettings: gates deletion behind ConfirmDialog with danger variant and renders persistent status banner', () => {
  assert.match(labelSettingsSrc, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.match(labelSettingsSrc, /const \[presetPendingDelete, setPresetPendingDelete\] = useState/)
  assert.match(labelSettingsSrc, /const \[presetNotice, setPresetNotice\] = useState<string \| null>\(null\)/)

  // Delete button opens ConfirmDialog rather than calling deleteCustomProfile directly
  assert.match(
    labelSettingsSrc,
    /onClick=\{\(\) => setPresetPendingDelete\(\{ id: labelProfile\.id, name: labelProfile\.name \}\)\}/,
  )
  assert.match(labelSettingsSrc, /<ConfirmDialog[\s\S]*?confirmVariant="danger"[\s\S]*?onConfirm=\{handleConfirmDeleteSavedPreset\}/)
  assert.match(labelSettingsSrc, /ptBR\.confirmDialogs\.deleteCustomPreset\.title/)
  assert.match(labelSettingsSrc, /ptBR\.confirmDialogs\.deleteCustomPreset\.message\(presetPendingDelete\.name\)/)

  // Persistent role="status" banner stays mounted outside CustomLabelSizeEditor
  assert.match(labelSettingsSrc, /\{presetNotice && \(\s*<div[\s\S]*?role="status"/)
  assert.match(labelSettingsSrc, /setPresetNotice\(ptBR\.labelSettings\.presetSavedNotice\(saved\.name\)\)/)
  assert.match(labelSettingsSrc, /setPresetNotice\(ptBR\.labelSettings\.presetDeletedNotice\(name\)\)/)

  // Clears stale presetNotice on profile change and dimension edits
  assert.match(labelSettingsSrc, /const handleSelectChange = \(value: string\) => \{\s*setPresetNotice\(null\)/)
  assert.match(labelSettingsSrc, /const handleCustomDimensionsChange = \([\s\S]*?\) => \{\s*setPresetNotice\(null\)/)
  assert.match(labelSettingsSrc, /onInteraction=\{\(\) => setPresetNotice\(null\)\}/)
})

test('LabelSettings: renders localized direction label and wires onSwitchDirection on saved preset B1PrintheadGuardrail', () => {
  assert.doesNotMatch(
    labelSettingsSrc,
    /\(\{labelProfile\.printDirection\}\)/,
    'Saved preset card must not render raw English printDirection token',
  )
  assert.match(labelSettingsSrc, /\(\{printDirectionLabel\}\)/)
  assert.match(
    labelSettingsSrc,
    /<B1PrintheadGuardrail[\s\S]*?onSwitchDirection=\{handleSwitchSavedPresetDirection\}/,
  )
  assert.match(
    labelSettingsSrc,
    /saveCustomProfile\(\{\s*id: labelProfile\.id,\s*name: labelProfile\.name,\s*widthMm,\s*heightMm,\s*printDirection: nextDirection,\s*labelType: normalizeB1LabelType\(labelProfile\.labelType\),\s*\}\)/,
  )
  assert.match(
    labelSettingsSrc,
    /setPresetNotice\(ptBR\.labelSettings\.presetDirectionUpdatedNotice\(updated\.name, nextDirectionLabel\)\)/,
  )
})

test('CustomLabelSizeEditor: disables Save and blocks Enter on out-of-range inputs with aria-invalid and aria-describedby', () => {
  // Local savedNotice is removed (lifted to LabelSettings)
  assert.doesNotMatch(customEditorSrc, /savedNotice/, 'savedNotice must be lifted out of CustomLabelSizeEditor')

  // Strict range validation guards handleSave, Enter key, and Save button
  assert.match(customEditorSrc, /const areDimensionsValid = isWidthInRange && isHeightInRange/)
  assert.match(customEditorSrc, /const handleSave = \(\) => \{\s*if \(!areDimensionsValid\) return/)
  assert.match(
    customEditorSrc,
    /if \(e\.key === 'Enter'\) \{\s*e\.preventDefault\(\)\s*if \(!areDimensionsValid\) return\s*handleSave\(\)/,
  )
  assert.match(customEditorSrc, /<button[\s\S]*?disabled=\{!areDimensionsValid\}[\s\S]*?onClick=\{handleSave\}/)

  // ARIA invalid + describedby connected to range hint
  assert.match(customEditorSrc, /const rangeHintId = useId\(\)/)
  assert.match(customEditorSrc, /aria-invalid=\{!isWidthInRange\}/)
  assert.match(customEditorSrc, /aria-describedby=\{!isWidthInRange \? rangeHintId : undefined\}/)
  assert.match(customEditorSrc, /aria-invalid=\{!isHeightInRange\}/)
  assert.match(customEditorSrc, /aria-describedby=\{!isHeightInRange \? rangeHintId : undefined\}/)
  assert.match(customEditorSrc, /<div id=\{rangeHintId\}/)
})

test('Runtime storage: saveCustomProfile updates direction in place by ID and resolves B1 printhead limit', () => {
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()

  const saved = labelMod.saveCustomProfile({
    name: 'Envio 60x30',
    widthMm: 60,
    heightMm: 30,
    printDirection: 'top',
  })

  assert.equal(labelMod.exceedsB1PrintheadWidth(saved.canvasSize.w, saved.canvasSize.h, saved.printDirection), true)

  const updated = labelMod.saveCustomProfile({
    id: saved.id,
    name: saved.name,
    widthMm: 60,
    heightMm: 30,
    printDirection: 'left',
  })

  assert.equal(updated.id, saved.id)
  assert.equal(updated.printDirection, 'left')
  assert.equal(labelMod.getCustomProfiles().length, 1)
  assert.equal(labelMod.exceedsB1PrintheadWidth(updated.canvasSize.w, updated.canvasSize.h, updated.printDirection), false)

  // Deleting falls back cleanly to DEFAULT_PROFILE_ID via getProfileById
  assert.equal(labelMod.deleteCustomProfile(saved.id), true)
  assert.equal(labelMod.getProfileById(saved.id).id, labelMod.DEFAULT_PROFILE_ID)
})
