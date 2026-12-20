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

const labelUrl = transpileTsToDataUrl('../src/types/label.ts')
const materialUrl = transpileTsToDataUrl('../src/types/material.ts', { './label': labelUrl })
const rendererUrl = transpileTsToDataUrl('../src/lib/label-renderer.ts')
const preflightUrl = transpileTsToDataUrl('../src/lib/print-preflight.ts', {
  '../types/label': labelUrl,
  './label-renderer': rendererUrl,
})
const jsonFileSaveUrl = transpileTsToDataUrl('../src/lib/json-file-save.ts')
const backupUrl = transpileTsToDataUrl('../src/lib/backup.ts', {
  './json-file-save': jsonFileSaveUrl,
  '../types/label': labelUrl,
})
const restoreUrl = transpileTsToDataUrl('../src/lib/restore.ts', { './backup': backupUrl })

const labelMod = await import(labelUrl)
const materialMod = await import(materialUrl)
const rendererMod = await import(rendererUrl)
const preflightMod = await import(preflightUrl)
const backupMod = await import(backupUrl)
const restoreMod = await import(restoreUrl)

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

