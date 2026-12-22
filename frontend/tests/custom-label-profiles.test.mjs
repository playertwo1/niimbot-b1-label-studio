import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  const base64 = Buffer.from(outputText).toString('base64')
  return `data:text/javascript;base64,${base64}`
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

const labelUrl = new URL('../src/types/label.ts', import.meta.url).href

const labelMod = await import('../src/types/label.ts')
const materialMod = await import('../src/types/material.ts')
const rendererMod = await import('../src/lib/label-renderer.ts')
const preflightMod = await import('../src/lib/print-preflight.ts')
const backupMod = await import('../src/lib/backup.ts')
const restoreMod = await import('../src/lib/restore.ts')

test('Conversão mm -> pontos (8 pt/mm), limites 10–200 mm e guarda de 48 mm / 384 pt', () => {
  assert.equal(labelMod.DOTS_PER_MM, 8)
  assert.equal(labelMod.mmToDots(40), 320)
  assert.equal(labelMod.mmToDots(20), 160)
  assert.equal(labelMod.mmToDots(48), 384)
  assert.equal(labelMod.mmToDots(60), 480)

  // Clamping enforces positive integer pixels within [10, 200] mm
  assert.equal(labelMod.clampLabelMm(2), 10)
  assert.equal(labelMod.clampLabelMm(500), 200)
  assert.equal(labelMod.mmToDots(-5), 80)
  assert.equal(labelMod.mmToDots(999), 1600)

  // Transverse printhead guardrail (48 mm / 384 dots)
  assert.equal(labelMod.exceedsB1PrintheadWidth(320, 160, 'top'), false)
  assert.equal(labelMod.exceedsB1PrintheadWidth(384, 240, 'top'), false)
  assert.equal(labelMod.exceedsB1PrintheadWidth(480, 240, 'top'), true)
  assert.equal(labelMod.exceedsB1PrintheadWidth(480, 240, 'left'), false)
  assert.equal(labelMod.exceedsB1PrintheadWidth(240, 480, 'left'), true)
})

test('Perfis personalizados inline: formatação, parsing e resolução via getProfileById', () => {
  const inlineId = labelMod.formatInlineCustomProfileId(40, 20, 'top')
  assert.equal(inlineId, 'custom-40x20-top')
  assert.equal(labelMod.isInlineCustomProfileId(inlineId), true)

  const resolved = labelMod.getProfileById(inlineId)
  assert.equal(resolved.id, 'custom-40x20-top')
  assert.equal(resolved.custom, true)
  assert.equal(resolved.canvasSize.w, 320)
  assert.equal(resolved.canvasSize.h, 160)
  assert.equal(resolved.printDirection, 'top')
  assert.equal(resolved.widthMm, 40)
  assert.equal(resolved.heightMm, 20)

  // Unknown non-inline IDs still fall back to LABEL_PROFILES[0]
  assert.equal(labelMod.parseInlineCustomProfileId('custom-99x99'), null)
  assert.equal(labelMod.getProfileById('custom-99x99').id, 'simple-50x30')
})

test('Predefinições salvas: persistência em localStorage, reload, exclusão e proteção dos perfis padrão', () => {
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
  assert.equal(labelMod.getCustomProfiles().length, 0)

  const saved = labelMod.saveCustomProfile({
    name: '40x20 mm Envio',
    widthMm: 40,
    heightMm: 20,
    printDirection: 'top',
  })

  assert.ok(saved.id.startsWith('custom-preset-'))
  assert.equal(saved.custom, true)
  assert.equal(saved.canvasSize.w, 320)
  assert.equal(saved.canvasSize.h, 160)
  assert.equal(saved.printDirection, 'top')

  // Simulate full page reload by reloading cache from localStorage
  const reloaded = labelMod.reloadCustomProfilesFromStorage()
  assert.equal(reloaded.length, 1)
  assert.equal(reloaded[0].id, saved.id)
  assert.equal(reloaded[0].name, '40x20 mm Envio')

  // getProfileById resolves saved custom preset before falling back
  assert.equal(labelMod.getProfileById(saved.id).name, '40x20 mm Envio')
  assert.equal(labelMod.getAllProfiles().length, labelMod.LABEL_PROFILES.length + 1)

  // Built-in profiles cannot be deleted
  assert.equal(labelMod.deleteCustomProfile('simple-50x30'), false)
  assert.equal(labelMod.deleteCustomProfile('double-30x15'), false)
  assert.equal(labelMod.deleteCustomProfile('cable-40x30'), false)

  // Custom preset can be deleted
  assert.equal(labelMod.deleteCustomProfile(saved.id), true)
  assert.equal(labelMod.getCustomProfiles().length, 0)
  assert.equal(labelMod.getProfileById(saved.id).id, 'simple-50x30')
})

test('validateMaterialConfig aceita predefinições personalizadas salvas e rejeita perfis desconhecidos', () => {
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()

  const saved = labelMod.saveCustomProfile({
    name: '40x20 mm Envio',
    widthMm: 40,
    heightMm: 20,
    printDirection: 'top',
  })

  const validMaterial = {
    name: 'Térmico 40×20',
    profile_id: saved.id,
    density: 3,
    offset_x_dots: 4,
    offset_y_dots: -4,
    test_status: 'untested',
  }

  // Accepted automatically via default storage lookup
  const resDefault = materialMod.validateMaterialConfig(validMaterial)
  assert.equal(resDefault.valid, true)
  assert.equal(resDefault.errors.length, 0)

  // Accepted via inline custom profile ID
  const resInline = materialMod.validateMaterialConfig({
    ...validMaterial,
    profile_id: 'custom-40x20-top',
  })
  assert.equal(resInline.valid, true)

  // Unknown profile still rejected
  const resUnknown = materialMod.validateMaterialConfig({
    ...validMaterial,
    profile_id: 'perfil-inexistente',
  })
  assert.equal(resUnknown.valid, false)
  assert.match(resUnknown.errors[0], /desconhecido/i)
})

test('prepareB1PrintBitmap e preflight funcionam em dimensões personalizadas arbitrárias sem escalar', () => {
  // 40×20 mm = 320×160 px (fits inside 384-dot printhead)
  const w40 = 320
  const h20 = 160
  const bmp40x20 = new Uint8Array(w40 * h20).fill(255)
  bmp40x20[10 * w40 + 10] = 0

  const prepared40x20 = rendererMod.prepareB1PrintBitmap({
    bitmap: bmp40x20,
    width: w40,
    height: h20,
    printDirection: 'top',
    calibration: { offsetTransverseDots: 2, offsetFeedDots: -1 },
  })
  assert.equal(prepared40x20.width, 320)
  assert.equal(prepared40x20.height, 160)
  assert.equal(prepared40x20.bitmap.length, 320 * 160)

  const preflightOk = preflightMod.getPrintPreflightWarnings({
    canvasJson: '[]',
    printDirection: 'top',
    profileId: 'custom-40x20-top',
    bitmap: bmp40x20,
    bitmapWidth: w40,
    bitmapHeight: h20,
  })
  assert.equal(preflightOk.some((w) => /384/.test(w)), false)

  // 60×30 mm = 480×240 px with black pixel on the left edge (x = 2)
  const w60 = 480
  const h30 = 240
  const bmp60x30 = new Uint8Array(w60 * h30).fill(255)
  bmp60x30[20 * w60 + 2] = 0

  // In 'top' direction, transverse is 480 -> cropped to 384 dots without scaling, preflight warns
  const preparedTop = rendererMod.prepareB1PrintBitmap({
    bitmap: bmp60x30,
    width: w60,
    height: h30,
    printDirection: 'top',
    calibration: { offsetTransverseDots: 0, offsetFeedDots: 0 },
  })
  assert.equal(preparedTop.width, 384)
  assert.equal(preparedTop.height, 240)

  const preflightCrop = preflightMod.getPrintPreflightWarnings({
    canvasJson: '[]',
    printDirection: 'top',
    profileId: 'custom-60x30-top',
    bitmap: bmp60x30,
    bitmapWidth: w60,
    bitmapHeight: h30,
  })
  assert.equal(preflightCrop.some((w) => /384/.test(w)), true)

  // In 'left' direction, transverse is 240 -> fits completely, no crop warning
  const preparedLeft = rendererMod.prepareB1PrintBitmap({
    bitmap: bmp60x30,
    width: w60,
    height: h30,
    printDirection: 'left',
    calibration: { offsetTransverseDots: 0, offsetFeedDots: 0 },
  })
  assert.equal(preparedLeft.width, 480)
  assert.equal(preparedLeft.height, 240)

  const preflightLeftOk = preflightMod.getPrintPreflightWarnings({
    canvasJson: '[]',
    printDirection: 'left',
    profileId: 'custom-60x30-left',
    bitmap: bmp60x30,
    bitmapWidth: w60,
    bitmapHeight: h30,
  })
  assert.equal(preflightLeftOk.some((w) => /384/.test(w)), false)
})

test('Backup e restauração preservam perfis personalizados, modelos e materiais e mantêm compatibilidade v1', () => {
  const customProfile = {
    id: 'custom-preset-ship40x20',
    name: '40x20 mm Envio',
    type: 'simple',
    canvasSize: { w: 320, h: 160 },
    labelType: 1,
    printDirection: 'top',
    custom: true,
    widthMm: 40,
    heightMm: 20,
  }

  const rawSnapshot = {
    templates: [
      {
        id: 'tpl-custom-1',
        name: 'Etiqueta Envio 40x20',
        label_profile: customProfile.id,
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        mode: 'canvas',
        canvas_json: '[]',
        html: null,
        variables: [],
        print_rows: [],
        variable_text: null,
        material_config_id: 'mat-custom-1',
        created_at: '2026-12-17T00:00:00.000Z',
        updated_at: '2026-12-17T00:00:00.000Z',
      },
    ],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [
      {
        id: 'mat-custom-1',
        name: 'Térmico 40x20',
        profile_id: customProfile.id,
        density: 4,
        offset_x_dots: 2,
        offset_y_dots: -2,
        origin: 'local_created',
        test_status: 'tested_ok',
        created_at: '2026-12-17T00:00:00.000Z',
        updated_at: '2026-12-17T00:00:00.000Z',
      },
    ],
    customLabelProfiles: [customProfile],
    settings: [],
    printHistory: [],
  }

  const pkg = backupMod.createBackupPackage(rawSnapshot)
  assert.equal(pkg.version, 1)
  assert.equal(pkg.customLabelProfiles?.length, 1)
  assert.equal(pkg.customLabelProfiles[0].id, customProfile.id)

  const summary = backupMod.calculateBackupSummary(rawSnapshot)
  assert.equal(summary.customLabelProfilesCount, 1)

  const validation = backupMod.validateBackupPackage(pkg)
  assert.equal(validation.valid, true)

  // Restore in replace mode writes customLabelProfiles setting
  const replacePayload = restoreMod.prepareRestorePayload(pkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: [],
    printHistory: [],
  }, { mode: 'replace' })

  const replaceCustomSetting = replacePayload.settingsToSet.find(
    (s) => s.key === backupMod.CUSTOM_LABEL_PROFILES_SETTING_KEY,
  )
  assert.ok(replaceCustomSetting)
  assert.equal(JSON.parse(replaceCustomSetting.value)[0].id, customProfile.id)

  // Restore in add-copies mode merges with existing custom profiles
  const existingProfile = {
    id: 'custom-preset-existing',
    name: '30x20 mm',
    type: 'simple',
    canvasSize: { w: 240, h: 160 },
    labelType: 1,
    printDirection: 'top',
    custom: true,
    widthMm: 30,
    heightMm: 20,
  }
  const addPayload = restoreMod.prepareRestorePayload(pkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    customLabelProfiles: [existingProfile],
    settings: [],
    printHistory: [],
  }, { mode: 'add-copies' })

  const addCustomSetting = addPayload.settingsToSet.find(
    (s) => s.key === backupMod.CUSTOM_LABEL_PROFILES_SETTING_KEY,
  )
  assert.ok(addCustomSetting)
  const mergedProfiles = JSON.parse(addCustomSetting.value)
  assert.equal(mergedProfiles.length, 2)
  assert.ok(mergedProfiles.some((p) => p.id === existingProfile.id))
  assert.ok(mergedProfiles.some((p) => p.id === customProfile.id))

  // Backward compatibility: legacy v1 backup without customLabelProfiles imports cleanly
  const legacyV1Backup = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00.000Z',
    app: 'niimbot-b1-label-studio',
    templates: [
      {
        id: 'legacy-1',
        name: 'Legacy 50x30',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-10-26T10:00:00.000Z',
        updated_at: '2026-10-26T10:00:00.000Z',
      },
    ],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
  }
  const legacyVal = backupMod.validateBackupPackage(legacyV1Backup)
  assert.equal(legacyVal.valid, true)

  // Invalid custom profile in backup is rejected
  const invalidCustomBackup = {
    ...pkg,
    customLabelProfiles: [{ id: 'bad-1', name: 'Bad', printDirection: 'top', canvasSize: { w: -10, h: 100 } }],
  }
  const invalidVal = backupMod.validateBackupPackage(invalidCustomBackup)
  assert.equal(invalidVal.valid, false)
})

test('BackupPanel aguarda onRestoreSuccess antes de recarregar o snapshot com loadData', () => {
  const backupPanelSource = readFileSync(
    resolve(__dirname, '../src/components/settings/BackupPanel.tsx'),
    'utf8',
  )

  assert.match(
    backupPanelSource,
    /onRestoreSuccess\?:\s*\(\)\s*=>\s*void\s*\|\s*Promise<void>/,
    'BackupPanelProps.onRestoreSuccess deve aceitar retorno void | Promise<void>',
  )

  const handleRestoreMatch = backupPanelSource.match(
    /const handleExecuteRestore = async \(\) => \{[\s\S]*?\n  \}/,
  )
  assert.ok(handleRestoreMatch, 'handleExecuteRestore deve existir em BackupPanel.tsx')
  const handleRestoreBody = handleRestoreMatch[0]

  const awaitCallbackIdx = handleRestoreBody.indexOf('await onRestoreSuccess?.()')
  const mountedGuardIdx = handleRestoreBody.indexOf('if (!mountedRef.current) return', awaitCallbackIdx)
  const awaitLoadDataIdx = handleRestoreBody.indexOf('await loadData(includePrintHistory, { silent: true })')

  assert.ok(awaitCallbackIdx !== -1, 'handleExecuteRestore deve aguardar onRestoreSuccess?.()')
  assert.ok(
    mountedGuardIdx !== -1 && mountedGuardIdx > awaitCallbackIdx,
    'handleExecuteRestore deve verificar mountedRef.current após aguardar onRestoreSuccess?.()',
  )
  assert.ok(awaitLoadDataIdx !== -1, 'handleExecuteRestore deve recarregar o snapshot silenciosamente via await loadData(includePrintHistory, { silent: true })')
  assert.ok(
    awaitCallbackIdx < awaitLoadDataIdx,
    'await onRestoreSuccess?.() deve executar antes de await loadData(includePrintHistory, { silent: true })',
  )
})

function transpileTsxToDataUrl(relativePath, replacements = {}) {
  const fullPath = resolve(__dirname, relativePath)
  const source = readFileSync(fullPath, 'utf8')
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      jsxFactory: '__h',
      jsxFragmentFactory: '__Frag',
    },
  })
  for (const [specifier, targetUrl] of Object.entries(replacements)) {
    const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    outputText = outputText.replace(new RegExp(`from\\s+['"]${escaped}['"]`, 'g'), `from '${targetUrl}'`)
  }
  const preamble = `
const __Frag = Symbol.for('test.fragment');
function __h(type, props, ...children) {
  return { type, props: { ...(props || {}), children: children.flat(Infinity) } };
}
`
  const base64 = Buffer.from(preamble + outputText).toString('base64')
  return `data:text/javascript;base64,${base64}`
}

const reactShimSource = `
let currentStates = null;
let currentCursor = 0;
let idCounter = 0;

export function __beginRender(stateStore) {
  currentStates = stateStore;
  currentCursor = 0;
}

export function useState(initial) {
  const store = currentStates;
  const idx = currentCursor++;
  if (!(idx in store.values)) {
    store.values[idx] = typeof initial === 'function' ? initial() : initial;
  }
  const setState = (next) => {
    store.values[idx] = typeof next === 'function' ? next(store.values[idx]) : next;
  };
  return [store.values[idx], setState];
}

export function useId() {
  const idx = currentCursor++;
  if (!(idx in currentStates.ids)) {
    currentStates.ids[idx] = 'uid-' + (++idCounter);
  }
  return currentStates.ids[idx];
}

export function useEffect(fn, deps) {
  const idx = currentCursor++;
  const prev = currentStates.effects[idx];
  const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, i) => !Object.is(d, prev[i]));
  if (changed) {
    currentStates.effects[idx] = deps;
    fn();
  }
}

export function useSyncExternalStore(_subscribe, getSnapshot) {
  return getSnapshot();
}
`
const reactShimUrl = `data:text/javascript;base64,${Buffer.from(reactShimSource).toString('base64')}`
const reactDomShimUrl = `data:text/javascript;base64,${Buffer.from('export function createPortal(node) { return node }').toString('base64')}`
const dialogA11yShimUrl = `data:text/javascript;base64,${Buffer.from("export function useDialogAccessibility() { return { dialogRef: { current: null }, titleId: 'dialog-title' } }").toString('base64')}`

const ptBrUrl = new URL('../src/i18n/pt-BR.ts', import.meta.url).href
const useLabelProfilesUrl = transpileTsToDataUrl('../src/hooks/useLabelProfiles.ts', {
  react: reactShimUrl,
  '../types/label': labelUrl,
})
const confirmDialogUrl = transpileTsxToDataUrl('../src/components/ui/ConfirmDialog.tsx', {
  react: reactShimUrl,
  'react-dom': reactDomShimUrl,
  '../../i18n/pt-BR': ptBrUrl,
  './useDialogAccessibility': dialogA11yShimUrl,
})
const toggleButtonGroupUrl = transpileTsxToDataUrl('../src/components/ui/ToggleButtonGroup.tsx', {
  react: reactShimUrl,
})
const customEditorUrl = transpileTsxToDataUrl('../src/components/designer/CustomLabelSizeEditor.tsx', {
  react: reactShimUrl,
  '../../types/label': labelUrl,
  '../../i18n/pt-BR': ptBrUrl,
})
const mdiStubUrl = `data:text/javascript;base64,${Buffer.from(
  'export const mdiBattery = ""; export const mdiBattery10 = ""; export const mdiBattery30 = ""; export const mdiBattery50 = ""; export const mdiBattery70 = ""; export const mdiBattery90 = ""; export const mdiBatteryAlertVariantOutline = ""; export const mdiBatteryUnknown = "";',
).toString('base64')}`
const printerTelemetryUrl = transpileTsToDataUrl('../src/lib/printer-telemetry.ts', {
  '@mdi/js': mdiStubUrl,
  '../types/label': labelUrl,
  '../i18n/pt-BR': ptBrUrl,
})
const labelSettingsUrl = transpileTsxToDataUrl('../src/components/designer/LabelSettings.tsx', {
  react: reactShimUrl,
  '../../types/label': labelUrl,
  '../../lib/printer-telemetry': printerTelemetryUrl,
  '../../hooks/useLabelProfiles': useLabelProfilesUrl,
  '../../i18n/pt-BR': ptBrUrl,
  '../ui/ConfirmDialog': confirmDialogUrl,
  '../ui/ToggleButtonGroup': toggleButtonGroupUrl,
  './CustomLabelSizeEditor': customEditorUrl,
})

const reactShim = await import(reactShimUrl)
const { ptBR } = await import(ptBrUrl)
const { CustomLabelSizeEditor, isValidCustomDimensionInput } = await import(customEditorUrl)
const { LabelSettings } = await import(labelSettingsUrl)

function createComponentRenderer(Component) {
  const stores = new Map()
  function renderTree(node, path = 'root') {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
      return node
    }
    if (Array.isArray(node)) {
      return node.map((child, i) => renderTree(child, `${path}.${i}`))
    }
    if (typeof node.type === 'function') {
      const key = `${path}:${node.type.name || 'anon'}`
      if (!stores.has(key)) {
        stores.set(key, { values: {}, ids: {}, effects: {} })
      }
      reactShim.__beginRender(stores.get(key))
      const rendered = node.type(node.props || {})
      return renderTree(rendered, key)
    }
    const children = Array.isArray(node.props?.children)
      ? node.props.children.map((child, i) => renderTree(child, `${path}.${i}`))
      : node.props?.children
    return { ...node, props: { ...(node.props || {}), children } }
  }
  return {
    render(props) {
      return renderTree({ type: Component, props })
    },
  }
}

function collectNodes(node, predicate, out = []) {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  collectNodes(node.props?.children, predicate, out)
  return out
}

function getTextContent(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(getTextContent).join('')
  return getTextContent(node.props?.children)
}

test('CustomLabelSizeEditor bloqueia envio inválido por clique e Enter e vincula aria-invalid/aria-describedby ao role="alert"', () => {
  assert.equal(isValidCustomDimensionInput(''), false)
  assert.equal(isValidCustomDimensionInput('   '), false)
  assert.equal(isValidCustomDimensionInput('abc'), false)
  assert.equal(isValidCustomDimensionInput('9'), false)
  assert.equal(isValidCustomDimensionInput('201'), false)
  assert.equal(isValidCustomDimensionInput('10'), true)
  assert.equal(isValidCustomDimensionInput('200'), true)

  const savedCalls = []
  const dimChanges = []
  const renderer = createComponentRenderer(CustomLabelSizeEditor)
  const baseProps = {
    widthMm: 50,
    heightMm: 30,
    printDirection: 'top',
    onDimensionsChange: (w, h, dir) => dimChanges.push({ w, h, dir }),
    onSavePreset: (input) => savedCalls.push(input),
  }

  let tree = renderer.render(baseProps)
  const widthInput = () => collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-width-mm')[0]
  const heightInput = () => collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-height-mm')[0]
  const nameInput = () => collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-preset-name')[0]
  const saveButton = () => collectNodes(tree, (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.saveAsPreset)[0]
  const rangeAlert = () => collectNodes(tree, (n) => n.props?.role === 'alert' && getTextContent(n).includes('Informe dimensões'))[0]

  // Initially valid: no range alert, save enabled
  assert.equal(widthInput().props['aria-invalid'], false)
  assert.equal(heightInput().props['aria-invalid'], false)
  assert.equal(rangeAlert(), undefined)
  assert.equal(saveButton().props.disabled, false)

  // Enter out-of-range width (< 10)
  widthInput().props.onChange({ target: { value: '5' } })
  tree = renderer.render(baseProps)

  const alertNode = rangeAlert()
  assert.ok(alertNode, 'Mensagem de erro fora do intervalo deve ter role="alert"')
  assert.ok(alertNode.props.id, 'Mensagem de erro deve possuir id para aria-describedby')
  assert.equal(widthInput().props['aria-invalid'], true)
  assert.equal(widthInput().props['aria-describedby'], alertNode.props.id)
  assert.equal(heightInput().props['aria-invalid'], false)
  assert.equal(saveButton().props.disabled, true)

  // Clicking Save and pressing Enter are both blocked
  saveButton().props.onClick()
  nameInput().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  assert.equal(savedCalls.length, 0, 'Envio com largura fora do intervalo deve ser bloqueado')

  // Empty height also marks height invalid and blocks submission
  widthInput().props.onChange({ target: { value: '40' } })
  heightInput().props.onChange({ target: { value: '' } })
  tree = renderer.render(baseProps)
  const alertNode2 = rangeAlert()
  assert.ok(alertNode2)
  assert.equal(widthInput().props['aria-invalid'], false)
  assert.equal(heightInput().props['aria-invalid'], true)
  assert.equal(heightInput().props['aria-describedby'], alertNode2.props.id)
  assert.equal(saveButton().props.disabled, true)
  nameInput().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  assert.equal(savedCalls.length, 0, 'Envio com altura vazia deve ser bloqueado')

  // Out-of-range height (> 200) is also blocked
  heightInput().props.onChange({ target: { value: '250' } })
  tree = renderer.render(baseProps)
  assert.equal(heightInput().props['aria-invalid'], true)
  assert.equal(saveButton().props.disabled, true)
  saveButton().props.onClick()
  assert.equal(savedCalls.length, 0, 'Envio com altura > 200 mm deve ser bloqueado')

  // Restoring valid dimensions clears alert and allows saving via Enter
  heightInput().props.onChange({ target: { value: '25' } })
  nameInput().props.onChange({ target: { value: 'Envio 40x25' } })
  tree = renderer.render(baseProps)
  assert.equal(rangeAlert(), undefined)
  assert.equal(saveButton().props.disabled, false)
  nameInput().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  assert.equal(savedCalls.length, 1)
  assert.deepEqual(savedCalls[0], {
    name: 'Envio 40x25',
    widthMm: 40,
    heightMm: 25,
    printDirection: 'top',
    labelType: 1,
  })
})

test('LabelSettings exibe status role="status" após salvar, localiza direção, exige ConfirmDialog para excluir e alterna direção no guardrail', () => {
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()

  let activeProfileId = 'custom-60x30-top'
  const customProfilesChanges = []
  const renderer = createComponentRenderer(LabelSettings)

  const renderLabelSettings = () =>
    renderer.render({
      labelProfile: labelMod.getProfileById(activeProfileId),
      displayOrientation: 'landscape',
      density: 3,
      cornerStyle: 'rect',
      onProfileChange: (nextId) => {
        activeProfileId = nextId
      },
      onChange: () => {},
      onCustomProfilesChanged: (profiles) => {
        customProfilesChanges.push(profiles)
      },
    })

  // 1. Save a custom preset (60x30 top -> exceeds 48 mm printhead in 'top' direction)
  let tree = renderLabelSettings()
  const nameInput = collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-preset-name')[0]
  assert.ok(nameInput, 'CustomLabelSizeEditor deve estar montado no modo inline custom')
  nameInput.props.onChange({ target: { value: 'Caixa 60x30' } })
  tree = renderLabelSettings()

  const saveBtn = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.saveAsPreset)[0]
  saveBtn.props.onClick()
  tree = renderLabelSettings()

  // CustomLabelSizeEditor unmounted, hoisted role="status" confirmation is visible in LabelSettings
  const stillMountedEditorInput = collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-preset-name')
  assert.equal(stillMountedEditorInput.length, 0, 'CustomLabelSizeEditor deve desmontar após salvar')

  const statusBanner = collectNodes(tree, (n) => n.props?.role === 'status')[0]
  assert.ok(statusBanner, 'LabelSettings deve renderizar confirmação role="status" após desmontar o editor')
  assert.equal(getTextContent(statusBanner), ptBR.labelSettings.presetSavedNotice('Caixa 60x30'))

  // 2. Saved preset card renders localized Portuguese print direction (not raw "px (top)")
  const fullText = getTextContent(tree)
  assert.ok(
    fullText.includes(`px (${ptBR.labelSettings.printDirectionTop})`),
    'Cartão de predefinição salva deve exibir direção localizada ptBR.labelSettings.printDirectionTop',
  )
  assert.equal(fullText.includes('px (top)'), false, 'Cartão não deve exibir "px (top)" cru')

  // 3. B1PrintheadGuardrail on saved preset card offers working switch button
  const switchBtn = collectNodes(
    tree,
    (n) => n.type === 'button' && getTextContent(n) === `Trocar para ${ptBR.labelSettings.printDirectionLeft}`,
  )[0]
  assert.ok(switchBtn, 'Guardrail no cartão salvo deve oferecer botão para alternar direção')

  const savedIdBeforeSwitch = activeProfileId
  const changesBeforeSwitch = customProfilesChanges.length
  switchBtn.props.onClick()
  tree = renderLabelSettings()

  assert.equal(activeProfileId, savedIdBeforeSwitch, 'Alternar direção deve atualizar a predefinição no mesmo ID')
  assert.equal(labelMod.getProfileById(activeProfileId).printDirection, 'left')
  assert.equal(customProfilesChanges.length, changesBeforeSwitch + 1, 'Deve notificar onCustomProfilesChanged')
  assert.equal(
    customProfilesChanges.at(-1).find((p) => p.id === savedIdBeforeSwitch)?.printDirection,
    'left',
  )
  const textAfterSwitch = getTextContent(tree)
  assert.ok(
    textAfterSwitch.includes(`px (${ptBR.labelSettings.printDirectionLeft})`),
    'Cartão deve exibir ptBR.labelSettings.printDirectionLeft após a troca',
  )
  const guardrailAlertsAfterSwitch = collectNodes(tree, (n) => n.props?.role === 'alert')
  assert.equal(guardrailAlertsAfterSwitch.length, 0, 'Aviso da cabeça B1 deve desaparecer quando a nova direção cabe')

  // 4. Delete button opens ConfirmDialog (confirmVariant="danger"); cancel preserves preset, confirm deletes it
  const deleteBtn = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.deletePreset)[0]
  assert.ok(deleteBtn)
  deleteBtn.props.onClick()
  tree = renderLabelSettings()

  const confirmDialog = collectNodes(tree, (n) => n.props?.role === 'alertdialog')[0]
  assert.ok(confirmDialog, 'Clicar em excluir deve abrir ConfirmDialog (role="alertdialog")')
  assert.ok(getTextContent(confirmDialog).includes('Caixa 60x30'), 'ConfirmDialog deve exibir o nome da predefinição')
  assert.equal(labelMod.getCustomProfiles().length, 1, 'Predefinição não deve ser excluída antes da confirmação')

  // Cancel keeps preset intact
  const cancelBtn = collectNodes(confirmDialog, (n) => n.type === 'button' && getTextContent(n) === ptBR.common.cancel)[0]
  assert.ok(cancelBtn)
  cancelBtn.props.onClick()
  tree = renderLabelSettings()
  assert.equal(collectNodes(tree, (n) => n.props?.role === 'alertdialog').length, 0)
  assert.equal(labelMod.getCustomProfiles().length, 1, 'Cancelar deve manter a predefinição salva intacta')
  assert.equal(activeProfileId, savedIdBeforeSwitch)

  // Re-open and confirm deletes preset and resets to DEFAULT_PROFILE_ID
  const deleteBtnAgain = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.deletePreset)[0]
  deleteBtnAgain.props.onClick()
  tree = renderLabelSettings()
  const confirmDialogAgain = collectNodes(tree, (n) => n.props?.role === 'alertdialog')[0]
  const confirmBtn = collectNodes(
    confirmDialogAgain,
    (n) => n.type === 'button' && getTextContent(n) === ptBR.confirmDialogs.deleteCustomPreset.confirm,
  )[0]
  assert.ok(confirmBtn)
  assert.match(confirmBtn.props.className, /bg-red-600/, 'Botão de confirmação deve usar confirmVariant="danger"')

  confirmBtn.props.onClick()
  tree = renderLabelSettings()

  assert.equal(labelMod.getCustomProfiles().length, 0, 'Confirmar deve excluir a predefinição personalizada')
  assert.equal(activeProfileId, labelMod.DEFAULT_PROFILE_ID, 'Confirmar deve voltar o modelo para DEFAULT_PROFILE_ID')
})

test('label.ts exporta limites em pontos, validador estrito e parser JSON compartilhados', () => {
  assert.equal(labelMod.MIN_CUSTOM_LABEL_DOTS, 80)
  assert.equal(labelMod.MAX_CUSTOM_LABEL_DOTS, 1600)
  assert.equal(materialMod.B1_MAX_PRINT_WIDTH_DOTS, labelMod.B1_MAX_PRINT_WIDTH_DOTS)
  assert.deepEqual(materialMod.DEFAULT_AVAILABLE_PROFILES, labelMod.LABEL_PROFILES.map((p) => p.id))
  assert.deepEqual(backupMod.SUPPORTED_BACKUP_PROFILES, labelMod.LABEL_PROFILES.map((p) => p.id))
  assert.equal(backupMod.CUSTOM_LABEL_PROFILES_SETTING_KEY, labelMod.CUSTOM_PROFILES_SETTING_KEY)

  assert.equal(labelMod.parseCustomProfilesJson(null), null)
  assert.equal(labelMod.parseCustomProfilesJson(''), null)
  assert.equal(labelMod.parseCustomProfilesJson('{bad json'), null)
  assert.equal(labelMod.parseCustomProfilesJson('{"not":"array"}'), null)
  assert.deepEqual(labelMod.parseCustomProfilesJson('[]'), [])
  assert.deepEqual(labelMod.parseCustomProfilesJson('[{"id":"p1"}]'), [{ id: 'p1' }])

  assert.equal(
    labelMod.isValidCustomProfile({
      id: 'custom-preset-strict',
      name: 'Etiqueta 40x20',
      type: 'simple',
      canvasSize: { w: 320, h: 160 },
      labelType: 1,
      printDirection: 'top',
      widthMm: 40,
      heightMm: 20,
    }),
    true,
  )
  // Built-in ID, non-integer dots, or out-of-range dimensions must fail strict validation
  assert.equal(
    labelMod.isValidCustomProfile({
      id: 'simple-50x30',
      name: 'Built-in override',
      canvasSize: { w: 400, h: 240 },
      printDirection: 'top',
    }),
    false,
  )
  assert.equal(
    labelMod.isValidCustomProfile({
      id: 'custom-float',
      name: 'Float dots',
      canvasSize: { w: 320.5, h: 160 },
      printDirection: 'top',
    }),
    false,
  )
  assert.equal(
    labelMod.isValidCustomProfile({
      id: 'custom-small',
      name: 'Too small',
      canvasSize: { w: 79, h: 160 },
      printDirection: 'top',
    }),
    false,
  )
})

test('validateBackupPackage rejeita IDs inline com espaços extras e validateMaterialConfig lê localStorage atualizado', () => {
  const pkgWithUntrimmedInline = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00.000Z',
    app: 'niimbot-b1-label-studio',
    templates: [
      {
        id: 'tpl-untrimmed',
        name: 'Inline com espaços',
        label_profile: ' custom-40x20-top ',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-10-26T10:00:00.000Z',
        updated_at: '2026-10-26T10:00:00.000Z',
      },
    ],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
  }
  const untrimmedResult = backupMod.validateBackupPackage(pkgWithUntrimmedInline)
  assert.equal(untrimmedResult.valid, false)

  // Warm label.ts module cache, then mutate localStorage directly without reloading label.ts cache
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
  mockLocalStorage.setItem(
    labelMod.CUSTOM_PROFILES_STORAGE_KEY,
    JSON.stringify([{ id: 'custom-fresh-storage-id' }]),
  )
  const matResult = materialMod.validateMaterialConfig({
    name: 'Material fresco',
    profile_id: 'custom-fresh-storage-id',
    density: 3,
    offset_x_dots: 0,
    offset_y_dots: 0,
    test_status: 'untested',
  })
  assert.equal(matResult.valid, true)
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
})

test('Tipos de mídia B1 (1, 2, 5): helpers, saveCustomProfile, validação de backup e preservação na troca de direção', () => {
  assert.deepEqual([...labelMod.B1_SUPPORTED_LABEL_TYPES], [1, 2, 5])
  assert.equal(labelMod.DEFAULT_B1_LABEL_TYPE, 1)

  for (const validType of [1, 2, 5]) {
    assert.equal(labelMod.isValidB1LabelType(validType), true)
    assert.equal(labelMod.normalizeB1LabelType(validType), validType)
  }
  for (const invalidType of [0, 3, 4, 6, -1, 1.5, '2', null, undefined]) {
    assert.equal(labelMod.isValidB1LabelType(invalidType), false)
    assert.equal(labelMod.normalizeB1LabelType(invalidType), 1)
  }

  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()

  const blackMark = labelMod.saveCustomProfile({
    name: '40x20 Marca Preta',
    widthMm: 40,
    heightMm: 20,
    printDirection: 'top',
    labelType: 2,
  })
  assert.equal(blackMark.labelType, 2)

  const transparent = labelMod.saveCustomProfile({
    name: '50x30 Transparente',
    widthMm: 50,
    heightMm: 30,
    printDirection: 'top',
    labelType: 5,
  })
  assert.equal(transparent.labelType, 5)

  const legacyFallback = labelMod.saveCustomProfile({
    name: '30x15 Legado',
    widthMm: 30,
    heightMm: 15,
    printDirection: 'top',
    labelType: 3, // Continuous (não suportado na B1) -> cai para 1
  })
  assert.equal(legacyFallback.labelType, 1)

  // normalizeCustomProfile mantém 2 e 5 e normaliza valores legados/inválidos para 1
  assert.equal(labelMod.normalizeCustomProfile({ ...transparent, labelType: 5 })?.labelType, 5)
  assert.equal(labelMod.normalizeCustomProfile({ ...transparent, labelType: undefined })?.labelType, 1)
  assert.equal(labelMod.normalizeCustomProfile({ ...transparent, labelType: 4 })?.labelType, 1)

  // isValidCustomProfile aceita 1, 2, 5 e undefined (legado), mas rejeita 3/4
  assert.equal(labelMod.isValidCustomProfile({ ...transparent, labelType: 2 }), true)
  assert.equal(labelMod.isValidCustomProfile({ ...transparent, labelType: 5 }), true)
  assert.equal(labelMod.isValidCustomProfile({ ...transparent, labelType: undefined }), true)
  assert.equal(labelMod.isValidCustomProfile({ ...transparent, labelType: 3 }), false)
  assert.equal(labelMod.isValidCustomProfile({ ...transparent, labelType: 4 }), false)

  // validateBackupPackage aceita materiais com label_type 1/2/5 ou omitido e rejeita inválidos
  const baseBackup = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-12-20T12:00:00.000Z',
    app: 'niimbot-b1-label-studio',
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [
      {
        id: 'mat-transparent',
        name: 'Transparente 50x30',
        profile_id: 'simple-50x30',
        label_type: 5,
        density: 4,
        offset_x_dots: 0,
        offset_y_dots: 0,
        origin: 'local_created',
        test_status: 'untested',
        created_at: '2026-12-20T12:00:00.000Z',
        updated_at: '2026-12-20T12:00:00.000Z',
      },
      {
        id: 'mat-legacy',
        name: 'Legado sem label_type',
        profile_id: 'simple-50x30',
        density: 3,
        offset_x_dots: 0,
        offset_y_dots: 0,
        origin: 'local_created',
        test_status: 'untested',
        created_at: '2026-12-20T12:00:00.000Z',
        updated_at: '2026-12-20T12:00:00.000Z',
      },
    ],
    settings: {},
  }
  assert.equal(backupMod.validateBackupPackage(baseBackup).valid, true)
  assert.equal(
    backupMod.validateBackupPackage({
      ...baseBackup,
      materialConfigs: [{ ...baseBackup.materialConfigs[0], label_type: 3 }],
    }).valid,
    false,
  )

  // CustomLabelSizeEditor + LabelSettings salvam labelType escolhido e preservam ao alternar direção
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
  let activeProfileId = 'custom-60x30-top'
  const renderer = createComponentRenderer(LabelSettings)
  const renderSettings = () =>
    renderer.render({
      labelProfile: labelMod.getProfileById(activeProfileId),
      displayOrientation: 'landscape',
      density: 3,
      cornerStyle: 'rect',
      onProfileChange: (nextId) => {
        activeProfileId = nextId
      },
      onChange: () => {},
    })

  let tree = renderSettings()
  const mediaSelect = collectNodes(tree, (n) => n.type === 'select' && n.props?.name === 'custom-label-type')[0]
  assert.ok(mediaSelect, 'CustomLabelSizeEditor deve renderizar seletor de tipo de mídia')
  mediaSelect.props.onChange({ target: { value: '5' } })
  const nameInput = collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-preset-name')[0]
  nameInput.props.onChange({ target: { value: 'Transparente 60x30' } })
  tree = renderSettings()

  const saveBtn = collectNodes(tree, (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.saveAsPreset)[0]
  saveBtn.props.onClick()
  tree = renderSettings()

  assert.equal(labelMod.getProfileById(activeProfileId).labelType, 5)
  assert.ok(getTextContent(tree).includes(ptBR.mediaType.options[5]))

  // Alternar direção no guardrail deve preservar labelType=5
  const switchBtn = collectNodes(
    tree,
    (n) => n.type === 'button' && getTextContent(n) === `Trocar para ${ptBR.labelSettings.printDirectionLeft}`,
  )[0]
  assert.ok(switchBtn)
  switchBtn.props.onClick()
  tree = renderSettings()
  assert.equal(labelMod.getProfileById(activeProfileId).printDirection, 'left')
  assert.equal(labelMod.getProfileById(activeProfileId).labelType, 5)

  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
})

test('Perfis inline codificam tipo de mídia (-t2/-t5), preservam legado e rejeitam tokens inválidos', () => {
  // Default gap mode (1) omits suffix for backward compatibility and basket equality
  assert.equal(labelMod.formatInlineCustomProfileId(40, 20, 'top'), 'custom-40x20-top')
  assert.equal(labelMod.formatInlineCustomProfileId(40, 20, 'top', 1), 'custom-40x20-top')
  assert.equal(labelMod.formatInlineCustomProfileId(40, 20, 'top', 2), 'custom-40x20-top-t2')
  assert.equal(labelMod.formatInlineCustomProfileId(40, 20, 'left', 5), 'custom-40x20-left-t5')
  // Unsupported B1 labelType normalizes to gap (1) with no suffix
  assert.equal(labelMod.formatInlineCustomProfileId(40, 20, 'top', 3), 'custom-40x20-top')

  // Legacy inline IDs without suffix default to gap mode (1)
  const legacyParsed = labelMod.parseInlineCustomProfileId('custom-40x20-top')
  assert.ok(legacyParsed)
  assert.equal(legacyParsed.id, 'custom-40x20-top')
  assert.equal(legacyParsed.labelType, 1)

  const blackMarkParsed = labelMod.parseInlineCustomProfileId('custom-40x20-top-t2')
  assert.ok(blackMarkParsed)
  assert.equal(blackMarkParsed.id, 'custom-40x20-top-t2')
  assert.equal(blackMarkParsed.labelType, 2)
  assert.equal(labelMod.getProfileById('custom-40x20-top-t2').labelType, 2)

  const transparentParsed = labelMod.parseInlineCustomProfileId('custom-40x20-left-t5')
  assert.ok(transparentParsed)
  assert.equal(transparentParsed.id, 'custom-40x20-left-t5')
  assert.equal(transparentParsed.labelType, 5)
  assert.equal(transparentParsed.printDirection, 'left')

  // Invalid media type tokens are rejected
  assert.equal(labelMod.parseInlineCustomProfileId('custom-40x20-top-t9'), null)
  assert.equal(labelMod.parseInlineCustomProfileId('custom-40x20-top-t3'), null)
  assert.equal(labelMod.parseInlineCustomProfileId('custom-40x20-top-t02'), null)
  assert.equal(labelMod.isInlineCustomProfileId('custom-40x20-top-t2'), true)
  assert.equal(labelMod.isInlineCustomProfileId('custom-40x20-top-t5'), true)
  assert.equal(labelMod.isInlineCustomProfileId('custom-40x20-top-t9'), false)

  // Backup validation accepts inline custom profiles with -t2/-t5 and rejects -t9
  const makeBackupWithProfile = (profileId) => ({
    format: 'niimbot-b1-backup',
    version: 1,
    app: 'niimbot-b1-label-studio',
    exportedAt: '2026-12-21T12:00:00.000Z',
    templates: [
      {
        id: 'tpl-inline-media',
        name: 'Inline Media',
        label_profile: profileId,
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        mode: 'canvas',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-12-21T12:00:00.000Z',
        updated_at: '2026-12-21T12:00:00.000Z',
      },
    ],
    drafts: [],
    personalIcons: [],
    settings: {},
  })
  assert.equal(backupMod.validateBackupPackage(makeBackupWithProfile('custom-40x20-top')).valid, true)
  assert.equal(backupMod.validateBackupPackage(makeBackupWithProfile('custom-40x20-top-t2')).valid, true)
  assert.equal(backupMod.validateBackupPackage(makeBackupWithProfile('custom-40x20-left-t5')).valid, true)
  assert.equal(backupMod.validateBackupPackage(makeBackupWithProfile('custom-40x20-top-t9')).valid, false)
})

test('CustomLabelSizeEditor e LabelSettings atualizam tipo de mídia ao vivo e preservam ao trocar de preset salvo para Custom Size', () => {
  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()

  let activeProfileId = 'custom-40x20-top'
  const renderer = createComponentRenderer(LabelSettings)
  const renderSettings = () =>
    renderer.render({
      labelProfile: labelMod.getProfileById(activeProfileId),
      displayOrientation: 'landscape',
      density: 3,
      cornerStyle: 'rect',
      onProfileChange: (nextId) => {
        activeProfileId = nextId
      },
      onChange: () => {},
    })

  // 1. Live media type change without saving as preset
  let tree = renderSettings()
  let mediaSelect = collectNodes(tree, (n) => n.type === 'select' && n.props?.name === 'custom-label-type')[0]
  assert.ok(mediaSelect)
  mediaSelect.props.onChange({ target: { value: '2' } })
  assert.equal(activeProfileId, 'custom-40x20-top-t2')
  assert.equal(labelMod.getProfileById(activeProfileId).labelType, 2)

  // Subsequent dimension and direction edits keep labelType=2
  tree = renderSettings()
  const widthInput = collectNodes(tree, (n) => n.type === 'input' && n.props?.name === 'custom-width-mm')[0]
  widthInput.props.onChange({ target: { value: '45' } })
  assert.equal(activeProfileId, 'custom-45x20-top-t2')

  tree = renderSettings()
  const leftDirBtn = collectNodes(
    tree,
    (n) => n.type === 'button' && getTextContent(n) === ptBR.labelSettings.printDirectionLeft,
  )[0]
  leftDirBtn.props.onClick()
  assert.equal(activeProfileId, 'custom-45x20-left-t2')

  // Switching to Transparent (5) and back to Gap (1) updates suffix immediately
  tree = renderSettings()
  mediaSelect = collectNodes(tree, (n) => n.type === 'select' && n.props?.name === 'custom-label-type')[0]
  mediaSelect.props.onChange({ target: { value: '5' } })
  assert.equal(activeProfileId, 'custom-45x20-left-t5')

  tree = renderSettings()
  mediaSelect = collectNodes(tree, (n) => n.type === 'select' && n.props?.name === 'custom-label-type')[0]
  mediaSelect.props.onChange({ target: { value: '1' } })
  assert.equal(activeProfileId, 'custom-45x20-left')

  // 2. Switching from a saved custom preset with labelType=2 to Custom Size preserves labelType=2
  const savedBlackMark = labelMod.saveCustomProfile({
    name: 'Marca Preta 40x20',
    widthMm: 40,
    heightMm: 20,
    printDirection: 'top',
    labelType: 2,
  })
  activeProfileId = savedBlackMark.id
  const savedRenderer = createComponentRenderer(LabelSettings)
  const savedTree = savedRenderer.render({
    labelProfile: labelMod.getProfileById(activeProfileId),
    displayOrientation: 'landscape',
    density: 3,
    cornerStyle: 'rect',
    onProfileChange: (nextId) => {
      activeProfileId = nextId
    },
    onChange: () => {},
  })
  const profileSelect = collectNodes(savedTree, (n) => n.type === 'select' && n.props?.name === 'label-profile')[0]
  assert.ok(profileSelect)
  profileSelect.props.onChange({ target: { value: labelMod.CUSTOM_SIZE_OPTION_VALUE } })
  assert.equal(activeProfileId, 'custom-40x20-top-t2')
  assert.equal(labelMod.getProfileById(activeProfileId).labelType, 2)

  mockLocalStorage.clear()
  labelMod.reloadCustomProfilesFromStorage()
})
