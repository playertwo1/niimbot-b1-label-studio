import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { syncRestoredBackendUrl } from '../src/lib/workspace-state.ts'

const labelSource = await readFile(new URL('../src/types/label.ts', import.meta.url), 'utf8')
const compiledLabel = transpileModule(labelSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const labelModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledLabel).toString('base64')}`

const jsonFileSaveSource = await readFile(new URL('../src/lib/json-file-save.ts', import.meta.url), 'utf8')
const compiledJsonFileSave = transpileModule(jsonFileSaveSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const jsonFileSaveModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledJsonFileSave).toString('base64')}`

const backupSource = await readFile(new URL('../src/lib/backup.ts', import.meta.url), 'utf8')
const compiledBackup = transpileModule(backupSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace(/from\s+['"]\.\/json-file-save['"]/g, `from '${jsonFileSaveModuleUrl}'`)
  .replace(/from\s+['"]\.\.\/types\/label['"]/g, `from '${labelModuleUrl}'`)
const backupModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledBackup).toString('base64')}`
const {
  LEGACY_STARTER_FAVORITES_SETTING_KEY,
  STARTER_FAVORITES_SETTING_KEY,
} = await import(backupModuleUrl)

const source = await readFile(new URL('../src/lib/restore.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText.replace(/from\s+['"]\.\/backup['"]/g, `from '${backupModuleUrl}'`)
const {
  SUPPORTED_BACKUP_PROFILES,
  analyzeRestoreConflicts,
  executeRestore,
  genRestoreId,
  prepareRestorePayload,
  validateBackupForRestore,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const sampleIconPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function makeValidPackage() {
  return {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00.000Z',
    app: 'niimbot-b1-label-studio',
    templates: [
      {
        id: 'tpl-1',
        name: 'Caixa de Ferramentas',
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
    drafts: [
      {
        id: 'tpl-1',
        data: { name: 'Caixa de Ferramentas (rascunho)' },
        updated_at: '2026-10-26T10:05:00.000Z',
      },
    ],
    personalIcons: [
      {
        id: 'icon-1',
        name: 'Martelo',
        categories: ['Ferramentas'],
        favorite: true,
        originalPng: sampleIconPng,
        width: 64,
        height: 64,
        source: 'upload-png',
        createdAt: '2026-10-26T09:00:00.000Z',
        updatedAt: '2026-10-26T09:00:00.000Z',
      },
    ],
    templateVersions: [],
    settings: {
      favoriteStarterKeys: ['caixa'],
      backendUrl: 'http://127.0.0.1:8000',
    },
    printHistory: [
      {
        id: 'job-1',
        template_id: 'tpl-1',
        printed_at: '2026-10-26T10:30:00.000Z',
        variables_used: {},
        bitmap_png_b64: null,
        printer_name: 'NIIMBOT B1',
        success: true,
        error: null,
      },
    ],
  }
}

test('perfis suportados incluem simple-50x30, double-30x15 e cable-40x30', () => {
  assert.ok(SUPPORTED_BACKUP_PROFILES.includes('simple-50x30'))
  assert.ok(SUPPORTED_BACKUP_PROFILES.includes('double-30x15'))
  assert.ok(SUPPORTED_BACKUP_PROFILES.includes('cable-40x30'))
})

test('valida pacote íntegro com sucesso', () => {
  const pkg = makeValidPackage()
  const res = validateBackupForRestore(pkg)
  assert.equal(res.valid, true)
  assert.equal(res.package.format, 'niimbot-b1-backup')
  assert.equal(res.package.version, 1)
})

test('rejeita arquivo com perfil de etiqueta desconhecido', () => {
  const pkg = makeValidPackage()
  pkg.templates[0].label_profile = 'perfil-desconhecido-100x100'
  const res = validateBackupForRestore(pkg)
  assert.equal(res.valid, false)
  assert.match(res.error, /perfil de etiqueta não suportado/)
})

test('rejeita ícone com imagem PNG corrompida ou sem assinatura data URL', () => {
  const pkg = makeValidPackage()
  pkg.personalIcons[0].originalPng = 'imagem-corrompida-sem-base64'
  const res = validateBackupForRestore(pkg)
  assert.equal(res.valid, false)
  assert.match(res.error, /dados de imagem PNG corrompidos/)
})

test('rejeita templateVersions que não seja lista e settings que não seja objeto simples', () => {
  const badVersionsPkg = makeValidPackage()
  badVersionsPkg.templateVersions = { not: 'an-array' }
  const resVersions = validateBackupForRestore(badVersionsPkg)
  assert.equal(resVersions.valid, false)
  assert.match(resVersions.error, /templateVersions/)

  const nullSettingsPkg = makeValidPackage()
  nullSettingsPkg.settings = null
  const resNullSettings = validateBackupForRestore(nullSettingsPkg)
  assert.equal(resNullSettings.valid, false)
  assert.match(resNullSettings.error, /settings/)

  const arraySettingsPkg = makeValidPackage()
  arraySettingsPkg.settings = []
  const resArraySettings = validateBackupForRestore(arraySettingsPkg)
  assert.equal(resArraySettings.valid, false)
  assert.match(resArraySettings.error, /settings/)

  const primitiveSettingsPkg = makeValidPackage()
  primitiveSettingsPkg.settings = 'invalid-settings'
  const resPrimitiveSettings = validateBackupForRestore(primitiveSettingsPkg)
  assert.equal(resPrimitiveSettings.valid, false)
  assert.match(resPrimitiveSettings.error, /settings/)
})

test('aceita pacote legado v1 sem templateVersions e sem settings', () => {
  const legacyPkg = makeValidPackage()
  delete legacyPkg.templateVersions
  delete legacyPkg.settings
  delete legacyPkg.printHistory

  const res = validateBackupForRestore(legacyPkg)
  assert.equal(res.valid, true)
  assert.equal(res.package.format, 'niimbot-b1-backup')
})

test('analisa conflitos de nomes e IDs contra o banco atual', () => {
  const pkg = makeValidPackage()
  const snapshot = {
    templates: [
      {
        id: 'tpl-existing-other-id',
        name: ' caixa de ferramentas ', // mesma grafia, outro ID
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        created_at: '',
        updated_at: '',
      },
      {
        id: 'tpl-1', // mesmo ID, outro nome
        name: 'Outra Etiqueta',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        created_at: '',
        updated_at: '',
      },
    ],
    drafts: [],
    personalIcons: [
      {
        id: 'icon-existing',
        name: 'martelo',
        categories: [],
        favorite: false,
        originalPng: sampleIconPng,
        width: 1,
        height: 1,
        source: 'upload-png',
        createdAt: '',
        updatedAt: '',
      },
    ],
    settings: [],
    printHistory: [],
  }

  const preview = analyzeRestoreConflicts(pkg, snapshot)
  assert.equal(preview.valid, true)
  assert.equal(preview.templatesCount, 1)
  assert.equal(preview.personalIconsCount, 1)
  assert.equal(preview.hasRelayUrl, true)
  assert.equal(preview.relayUrl, 'http://127.0.0.1:8000')

  assert.equal(preview.conflicts.templateIdCollisions.length, 1)
  assert.equal(preview.conflicts.templateIdCollisions[0], 'tpl-1')

  assert.equal(preview.conflicts.templateNameCollisions.length, 1)
  assert.equal(preview.conflicts.templateNameCollisions[0].originalName, 'Caixa de Ferramentas')

  assert.equal(preview.conflicts.personalIconNameCollisions.length, 1)
  assert.equal(preview.conflicts.personalIconNameCollisions[0].originalName, 'Martelo')
})

test('modo add-copies gera novos IDs e remapeia referências de rascunhos e histórico', () => {
  const pkg = makeValidPackage()
  const snapshot = {
    templates: [
      {
        id: 'tpl-1',
        name: 'Caixa de Ferramentas',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        created_at: '',
        updated_at: '',
      },
    ],
    drafts: [],
    personalIcons: [
      {
        id: 'icon-1',
        name: 'Martelo',
        categories: [],
        favorite: false,
        originalPng: sampleIconPng,
        width: 1,
        height: 1,
        source: 'upload-png',
        createdAt: '',
        updatedAt: '',
      },
    ],
    settings: [{ key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['cabo']) }],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'add-copies',
    includePrintHistory: true,
    includeRelayUrl: true,
  })

  assert.equal(payload.mode, 'add-copies')
  assert.equal(payload.templates.length, 1)
  const newTpl = payload.templates[0]
  assert.notEqual(newTpl.id, 'tpl-1')
  assert.equal(newTpl.name, 'Caixa de Ferramentas (Cópia 1)')

  // Rascunho teve o ID remapeado para o novo ID do template
  assert.equal(payload.drafts.length, 1)
  assert.equal(payload.drafts[0].id, newTpl.id)

  // Ícone pessoal teve novo ID e nome renomeado para evitar conflito
  assert.equal(payload.personalIcons.length, 1)
  const newIcon = payload.personalIcons[0]
  assert.notEqual(newIcon.id, 'icon-1')
  assert.equal(newIcon.name, 'Martelo (Cópia 1)')

  // Histórico de impressão teve template_id remapeado para o novo template
  assert.equal(payload.printHistory?.length, 1)
  assert.equal(payload.printHistory[0].template_id, newTpl.id)
  assert.notEqual(payload.printHistory[0].id, 'job-1')

  // Favoritos starter foram mesclados (cabo + caixa)
  const favSetting = payload.settingsToSet.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  const mergedFavs = JSON.parse(favSetting.value)
  assert.deepEqual(mergedFavs.sort(), ['cabo', 'caixa'].sort())

  // Relay URL foi incluído
  const relaySetting = payload.settingsToSet.find((s) => s.key === 'backendUrl')
  assert.equal(relaySetting?.value, 'http://127.0.0.1:8000')
})

test('modo replace não cria recoveryBackup e limita printHistory aos 200 registros mais recentes', () => {
  const pkg = makeValidPackage()
  pkg.printHistory = Array.from({ length: 215 }, (_, i) => ({
    id: `job-${String(i).padStart(3, '0')}`,
    template_id: 'tpl-1',
    printed_at: `2026-10-26T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00.000Z`,
    variables_used: {},
    bitmap_png_b64: null,
    printer_name: 'NIIMBOT B1',
    success: true,
    error: null,
  }))
  const snapshot = {
    templates: [
      {
        id: 'tpl-old-current',
        name: 'Modelo Antigo Atual',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        created_at: '',
        updated_at: '',
      },
    ],
    drafts: [],
    personalIcons: [],
    settings: [{ key: 'lastTemplateId', value: 'tpl-old-current' }],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'replace',
    includePrintHistory: true,
    includeRelayUrl: false,
  })

  assert.equal(payload.mode, 'replace')
  assert.equal('recoveryBackup' in payload, false)
  assert.equal(payload.templates.length, 1)
  assert.equal(payload.templates[0].id, 'tpl-1')
  assert.equal(payload.printHistory?.length, 200)
  assert.equal(payload.printHistory?.[0].id, 'job-214')
  assert.equal(payload.printHistory?.[199].id, 'job-015')

  const favSetting = payload.settingsToSet.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  assert.deepEqual(JSON.parse(favSetting.value), ['caixa'])
  assert.equal(
    payload.settingsToSet.find((s) => s.key === LEGACY_STARTER_FAVORITES_SETTING_KEY),
    undefined,
  )
})

test('modo add-copies faz fallback para chave legada de favoritos e grava na chave canônica', () => {
  const pkg = makeValidPackage()
  const snapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado-cabo']) },
    ],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'add-copies',
    includePrintHistory: false,
    includeRelayUrl: false,
  })

  const favSetting = payload.settingsToSet.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  assert.deepEqual(JSON.parse(favSetting.value).sort(), ['caixa', 'legado-cabo'].sort())
  assert.equal(
    payload.settingsToSet.find((s) => s.key === LEGACY_STARTER_FAVORITES_SETTING_KEY),
    undefined,
  )
})

test('modo add-copies prioriza chave canônica (mesmo vazia) quando chave canônica e legada coexistem', () => {
  const pkg = makeValidPackage()
  const snapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado-removido']) },
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify([]) },
    ],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'add-copies',
    includePrintHistory: false,
    includeRelayUrl: false,
  })

  const favSetting = payload.settingsToSet.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  assert.deepEqual(JSON.parse(favSetting.value), ['caixa'])
})

function createMockDb(initialData = {}) {
  const storeNames = ['templates', 'drafts', 'personal_icons', 'settings', 'print_history', 'template_versions', 'material_configs']
  const data = {}
  for (const name of storeNames) {
    data[name] = new Map((initialData[name] || []).map((item) => [item.id || item.key, JSON.parse(JSON.stringify(item))]))
  }

  return {
    data,
    async open() {
      return {
        objectStoreNames: {
          contains: (name) => storeNames.includes(name),
        },
        transaction(names) {
          const tx = {
            error: null,
            onerror: null,
            onabort: null,
            oncomplete: null,
            objectStore(storeName) {
              const currentStore = data[storeName]
              return {
                put(record) {
                  const key = record.id || record.key
                  currentStore.set(key, JSON.parse(JSON.stringify(record)))
                },
                clear() {
                  currentStore.clear()
                },
              }
            },
          }

          queueMicrotask(() => {
            if (!tx.error && tx.oncomplete) {
              tx.oncomplete()
            }
          })

          return tx
        },
      }
    },
  }
}

test('modo replace limpa store settings e remove chaves obsoletas omitidas no backup', async () => {
  const pkg = makeValidPackage()
  delete pkg.settings

  const existingSettings = [
    { key: 'lastTemplateId', value: 'tpl-old' },
    { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['antigo']) },
    { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado']) },
    { key: 'backendUrl', value: 'http://192.168.1.50:8000' },
  ]
  const snapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: existingSettings,
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'replace',
    includePrintHistory: false,
    includeRelayUrl: false,
  })

  const mockDb = createMockDb({ settings: existingSettings })
  await executeRestore(payload, () => mockDb.open())

  assert.equal(mockDb.data.settings.has('lastTemplateId'), false)
  assert.equal(mockDb.data.settings.has(STARTER_FAVORITES_SETTING_KEY), false)
  assert.equal(mockDb.data.settings.has(LEGACY_STARTER_FAVORITES_SETTING_KEY), false)
  assert.equal(mockDb.data.settings.get('backendUrl')?.value, 'http://192.168.1.50:8000')
})

test('modo replace com includeRelayUrl desabilitado preserva backendUrl atual no payload e no IndexedDB', async () => {
  const pkg = makeValidPackage()
  pkg.settings.backendUrl = 'http://10.0.0.99:9000'

  const existingSettings = [
    { key: 'backendUrl', value: 'http://192.168.1.20:8000' },
    { key: 'lastTemplateId', value: 'tpl-stale' },
  ]
  const snapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: existingSettings,
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'replace',
    includePrintHistory: false,
    includeRelayUrl: false,
  })

  const relaySetting = payload.settingsToSet.find((s) => s.key === 'backendUrl')
  assert.equal(relaySetting?.value, 'http://192.168.1.20:8000')

  const mockDb = createMockDb({ settings: existingSettings })
  await executeRestore(payload, () => mockDb.open())

  assert.equal(mockDb.data.settings.get('backendUrl')?.value, 'http://192.168.1.20:8000')
  assert.equal(mockDb.data.settings.has('lastTemplateId'), false)
})

test('modo replace com includeRelayUrl habilitado substitui backendUrl pelo valor do backup', async () => {
  const pkg = makeValidPackage()
  pkg.settings.backendUrl = 'http://10.0.0.99:9000'

  const existingSettings = [
    { key: 'backendUrl', value: 'http://192.168.1.20:8000' },
    { key: 'lastTemplateId', value: 'tpl-stale' },
  ]
  const snapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: existingSettings,
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, snapshot, {
    mode: 'replace',
    includePrintHistory: false,
    includeRelayUrl: true,
  })

  const relaySetting = payload.settingsToSet.find((s) => s.key === 'backendUrl')
  assert.equal(relaySetting?.value, 'http://10.0.0.99:9000')

  const mockDb = createMockDb({ settings: existingSettings })
  await executeRestore(payload, () => mockDb.open())

  assert.equal(mockDb.data.settings.get('backendUrl')?.value, 'http://10.0.0.99:9000')
  assert.equal(mockDb.data.settings.has('lastTemplateId'), false)
})

test('syncRestoredBackendUrl reconecta quando a restauração altera backendUrl', () => {
  const connected = []
  let disconnected = 0

  const result = syncRestoredBackendUrl({
    currentBackendUrl: 'http://192.168.1.20:8000',
    storedBackendUrl: '  http://10.0.0.99:9000  ',
    connect: (url) => connected.push(url),
    disconnect: () => { disconnected += 1 },
  })

  assert.deepEqual(result, { action: 'connect', nextBackendUrl: 'http://10.0.0.99:9000' })
  assert.deepEqual(connected, ['http://10.0.0.99:9000'])
  assert.equal(disconnected, 0)
})

test('syncRestoredBackendUrl desconecta quando a restauração limpa backendUrl (null, vazio ou espaços)', () => {
  for (const clearedValue of [null, '', '   ']) {
    const connected = []
    let disconnected = 0

    const result = syncRestoredBackendUrl({
      currentBackendUrl: 'http://192.168.1.20:8000',
      storedBackendUrl: clearedValue,
      connect: (url) => connected.push(url),
      disconnect: () => { disconnected += 1 },
    })

    assert.deepEqual(result, { action: 'disconnect', nextBackendUrl: '' })
    assert.deepEqual(connected, [])
    assert.equal(disconnected, 1)
  }
})

test('syncRestoredBackendUrl mantém o socket ativo sem reconectar quando backendUrl não muda', () => {
  const connected = []
  let disconnected = 0

  const result = syncRestoredBackendUrl({
    currentBackendUrl: 'http://192.168.1.20:8000',
    storedBackendUrl: ' http://192.168.1.20:8000 ',
    connect: (url) => connected.push(url),
    disconnect: () => { disconnected += 1 },
  })

  assert.deepEqual(result, { action: 'unchanged', nextBackendUrl: 'http://192.168.1.20:8000' })
  assert.deepEqual(connected, [])
  assert.equal(disconnected, 0)
})

test('syncRestoredBackendUrl preserva URL e socket atuais quando leitura do IndexedDB falha (undefined)', () => {
  const connected = []
  let disconnected = 0

  const result = syncRestoredBackendUrl({
    currentBackendUrl: 'http://192.168.1.20:8000',
    storedBackendUrl: undefined,
    connect: (url) => connected.push(url),
    disconnect: () => { disconnected += 1 },
  })

  assert.deepEqual(result, { action: 'preserve', nextBackendUrl: 'http://192.168.1.20:8000' })
  assert.deepEqual(connected, [])
  assert.equal(disconnected, 0)
})

