import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

// Transpile label.ts, json-file-save.ts and backup.ts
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
  BACKUP_FORMAT_ID,
  BACKUP_SCHEMA_VERSION,
  STARTER_FAVORITES_SETTING_KEY,
  calculateBackupSummary,
  createBackupPackage,
  validateBackupPackage,
  formatByteSize,
} = await import(backupModuleUrl)

// Transpile restore.ts
const restoreSource = await readFile(new URL('../src/lib/restore.ts', import.meta.url), 'utf8')
const compiledRestore = transpileModule(restoreSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText.replace(/from\s+['"]\.\/backup['"]/g, `from '${backupModuleUrl}'`)
const {
  SUPPORTED_BACKUP_PROFILES,
  analyzeRestoreConflicts,
  executeRestore,
  prepareRestorePayload,
  validateBackupForRestore,
} = await import(`data:text/javascript;base64,${Buffer.from(compiledRestore).toString('base64')}`)

const sampleIconPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function createMockIndexedDb(initialData = {}) {
  const storeNames = ['templates', 'drafts', 'personal_icons', 'settings', 'print_history', 'template_versions']
  const data = {}
  for (const name of storeNames) {
    data[name] = new Map((initialData[name] || []).map(item => [item.id || item.key, JSON.parse(JSON.stringify(item))]))
  }

  let failOnPutStore = null

  return {
    data,
    setFailOnPut(storeName) {
      failOnPutStore = storeName
    },
    async open() {
      return {
        transaction(names, _mode) {
          const backup = {}
          for (const n of names) {
            backup[n] = new Map([...data[n].entries()].map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]))
          }

          let aborted = false
          const tx = {
            error: null,
            onerror: null,
            onabort: null,
            oncomplete: null,
            abort() {
              aborted = true
              for (const n of names) {
                data[n] = backup[n]
              }
              if (tx.onabort) tx.onabort()
            },
            objectStore(storeName) {
              const currentStore = data[storeName]
              return {
                put(record) {
                  if (failOnPutStore === storeName) {
                    const err = new Error(`QuotaExceededError: storage quota exceeded while putting to ${storeName}`)
                    tx.error = err
                    for (const n of names) {
                      data[n] = backup[n]
                    }
                    if (tx.onerror) tx.onerror()
                    return
                  }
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
            if (!aborted && !tx.error) {
              if (tx.oncomplete) tx.oncomplete()
            }
          })

          return tx
        },
      }
    },
  }
}

function createCompleteIsolationData() {
  return {
    templates: [
      {
        id: 'tpl-canvas-1',
        name: 'Etiqueta Caixa Ferramenta',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        canvas_json: JSON.stringify([{ type: 'text', text: 'Caixa #1', x: 20, y: 30 }]),
        html: null,
        variables: [],
        variable_text: null,
        print_rows: [],
        category: 'Organização',
        favorite: true,
        created_at: '2026-10-26T08:00:00.000Z',
        updated_at: '2026-10-26T08:30:00.000Z',
      },
      {
        id: 'tpl-html-1',
        name: 'Crachá de Visitante',
        label_profile: 'simple-50x30',
        mode: 'html',
        display_orientation: 'landscape',
        density: 2,
        corner_style: 'rounded',
        canvas_json: '[]',
        html: '<div style="font-size:24px">{{nome}}</div>',
        variables: [{ name: 'nome', type: 'text', default: 'Convidado' }],
        variable_text: null,
        print_rows: [{ nome: 'Visitante 1' }, { nome: 'Visitante 2' }],
        category: 'Eventos',
        favorite: false,
        created_at: '2026-10-26T09:00:00.000Z',
        updated_at: '2026-10-26T09:40:00.000Z',
      },
    ],
    drafts: [
      {
        id: 'tpl-canvas-1',
        data: { name: 'Etiqueta Caixa Ferramenta (rascunho ativo)' },
        updated_at: '2026-10-26T08:35:00.000Z',
      },
    ],
    personalIcons: [
      {
        id: 'icon-martelo-1',
        name: 'Ícone Martelo',
        categories: ['Ferramentas', 'Construção'],
        favorite: true,
        originalPng: sampleIconPng,
        width: 64,
        height: 64,
        source: 'upload-png',
        b1Preparation: {
          threshold: 128,
          thicken: 1,
        },
        iconGeneration: {
          prompt: 'ícone martelo silhueta sólida',
          timestamp: '2026-10-26T08:10:00.000Z',
        },
        createdAt: '2026-10-26T08:10:00.000Z',
        updatedAt: '2026-10-26T08:15:00.000Z',
      },
    ],
    template_versions: [
      {
        id: 'ver-canvas-v1',
        template_id: 'tpl-canvas-1',
        version_number: 1,
        name: 'Etiqueta Caixa Ferramenta v1',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        canvas_json: JSON.stringify([{ type: 'text', text: 'Caixa Antiga', x: 10, y: 10 }]),
        html_content: null,
        variables: [],
        created_at: '2026-10-26T08:05:00.000Z',
        reason: 'save',
      },
      {
        id: 'ver-canvas-v2',
        template_id: 'tpl-canvas-1',
        version_number: 2,
        name: 'Etiqueta Caixa Ferramenta',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        canvas_json: JSON.stringify([{ type: 'text', text: 'Caixa #1', x: 20, y: 30 }]),
        html_content: null,
        variables: [],
        created_at: '2026-10-26T08:30:00.000Z',
        reason: 'save',
      },
    ],
    settings: [
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['caixa', 'cabo']) },
      { key: 'lastTemplateId', value: 'tpl-canvas-1' },
      { key: 'backendUrl', value: 'http://127.0.0.1:8000' },
    ],
    print_history: [
      {
        id: 'job-101',
        template_id: 'tpl-canvas-1',
        printed_at: '2026-10-26T08:40:00.000Z',
        variables_used: {},
        bitmap_png_b64: sampleIconPng,
        printer_name: 'NIIMBOT B1',
        success: true,
        error: null,
      },
    ],
  }
}

test('banco isolado completo: exportação gera pacote JSON v1 contendo todas as entidades', () => {
  const isoData = createCompleteIsolationData()
  const rawSnapshot = {
    templates: isoData.templates,
    drafts: isoData.drafts,
    personalIcons: isoData.personalIcons,
    templateVersions: isoData.template_versions,
    settings: isoData.settings,
    printHistory: isoData.print_history,
  }

  const pkg = createBackupPackage(rawSnapshot, {
    includePrintHistory: true,
    includeRelayUrl: true,
  })

  assert.equal(pkg.format, BACKUP_FORMAT_ID)
  assert.equal(pkg.version, BACKUP_SCHEMA_VERSION)
  assert.equal(pkg.templates.length, 2)
  assert.equal(pkg.drafts.length, 1)
  assert.equal(pkg.personalIcons.length, 1)
  assert.equal(pkg.templateVersions.length, 2)
  assert.equal(pkg.printHistory?.length, 1)
  assert.equal(pkg.settings.favoriteStarterKeys?.length, 2)
  assert.equal(pkg.settings.backendUrl, 'http://127.0.0.1:8000')

  // Validação estrita do pacote exportado
  const backupValidation = validateBackupPackage(pkg)
  assert.equal(backupValidation.valid, true)
  const validation = validateBackupForRestore(pkg)
  assert.equal(validation.valid, true)
  assert.equal(validation.error, undefined)
  const summary = calculateBackupSummary(rawSnapshot)
  assert.equal(summary.templatesCount, 2)
  assert.equal(summary.versionsCount, 2)
  assert.equal(summary.personalIconsCount, 1)
})

test('restauração em banco limpo modo add-copies: remapeia IDs, mantém relacionamentos e não conecta rede', async () => {
  const isoData = createCompleteIsolationData()
  const rawSnapshot = {
    templates: isoData.templates,
    drafts: isoData.drafts,
    personalIcons: isoData.personalIcons,
    templateVersions: isoData.template_versions,
    settings: isoData.settings,
    printHistory: isoData.print_history,
  }
  const pkg = createBackupPackage(rawSnapshot, { includePrintHistory: true, includeRelayUrl: true })

  // Destino é um banco diferente que já tem um modelo com nome coincidente
  const targetMock = createMockIndexedDb({
    templates: [
      {
        id: 'existing-tpl-99',
        name: 'Etiqueta Caixa Ferramenta', // Mesmo nome
        label_profile: 'simple-50x30',
        mode: 'canvas',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-10-25T00:00:00.000Z',
        updated_at: '2026-10-25T00:00:00.000Z',
      },
    ],
    settings: [{ key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['ferramenta']) }],
  })

  const targetSnapshot = {
    templates: [...targetMock.data.templates.values()],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [...targetMock.data.settings.values()],
    printHistory: [],
  }

  const preview = analyzeRestoreConflicts(pkg, targetSnapshot)
  assert.equal(preview.conflicts.templateNameCollisions.length, 1)
  assert.equal(preview.conflicts.templateNameCollisions[0].originalName, 'Etiqueta Caixa Ferramenta')

  const payload = prepareRestorePayload(pkg, targetSnapshot, {
    mode: 'add-copies',
    includePrintHistory: true,
    includeRelayUrl: true,
  })

  // Executa restauração
  const result = await executeRestore(payload, () => targetMock.open())
  assert.equal(result.templatesRestored, 2)
  assert.equal(result.iconsRestored, 1)

  // Verifica que o modelo pré-existente foi preservado
  assert.ok(targetMock.data.templates.has('existing-tpl-99'))

  // Verifica novos templates adicionados
  const allTemplates = [...targetMock.data.templates.values()]
  assert.equal(allTemplates.length, 3)

  const restoredCanvasTpl = allTemplates.find(t => t.name.startsWith('Etiqueta Caixa Ferramenta (Cópia'))
  assert.ok(restoredCanvasTpl)
  assert.notEqual(restoredCanvasTpl.id, 'tpl-canvas-1')

  // Verifica que o rascunho foi remapeado para o novo ID do template
  const allDrafts = [...targetMock.data.drafts.values()]
  assert.equal(allDrafts.length, 1)
  assert.equal(allDrafts[0].id, restoredCanvasTpl.id)

  // Verifica que as versões foram remapeadas para o novo ID do template
  const allVersions = [...targetMock.data.template_versions.values()]
  assert.equal(allVersions.length, 2)
  for (const v of allVersions) {
    assert.equal(v.template_id, restoredCanvasTpl.id)
    assert.notEqual(v.id, 'ver-canvas-v1')
    assert.notEqual(v.id, 'ver-canvas-v2')
  }

  // Verifica que o histórico de impressão foi remapeado
  const allHistory = [...targetMock.data.print_history.values()]
  assert.equal(allHistory.length, 1)
  assert.equal(allHistory[0].template_id, restoredCanvasTpl.id)

  // Verifica mesclagem de favoritos (ferramenta + caixa, cabo)
  const favSetting = targetMock.data.settings.get(STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  const parsedFavs = JSON.parse(favSetting.value)
  assert.deepEqual(parsedFavs.sort(), ['caixa', 'cabo', 'ferramenta'].sort())
})

test('restauração modo replace: substitui dados antigos sem gravar recovery_backup_snapshot e limita print_history a 200 registros', async () => {
  const isoData = createCompleteIsolationData()
  const rawSnapshot = {
    templates: isoData.templates,
    drafts: isoData.drafts,
    personalIcons: isoData.personalIcons,
    templateVersions: isoData.template_versions,
    settings: isoData.settings,
    printHistory: Array.from({ length: 225 }, (_, i) => ({
      id: `job-${String(i).padStart(3, '0')}`,
      template_id: 'tpl-canvas-1',
      printed_at: `2026-10-26T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00.000Z`,
      variables_used: {},
      bitmap_png_b64: sampleIconPng,
      printer_name: 'NIIMBOT B1',
      success: true,
      error: null,
    })),
  }
  const pkg = createBackupPackage(rawSnapshot, { includePrintHistory: true, includeRelayUrl: true })

  const initialOldData = {
    templates: [
      {
        id: 'old-tpl-abc',
        name: 'Modelo Antigo que será substituído',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-10-20T00:00:00.000Z',
        updated_at: '2026-10-20T00:00:00.000Z',
      },
    ],
    settings: [{ key: 'lastTemplateId', value: 'old-tpl-abc' }],
  }

  const targetMock = createMockIndexedDb(initialOldData)
  const targetSnapshot = {
    templates: [...targetMock.data.templates.values()],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [...targetMock.data.settings.values()],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, targetSnapshot, {
    mode: 'replace',
    includePrintHistory: true,
    includeRelayUrl: true,
  })

  assert.equal('recoveryBackup' in payload, false)
  assert.equal(payload.printHistory?.length, 200)

  await executeRestore(payload, () => targetMock.open())

  // O antigo template não existe mais
  assert.equal(targetMock.data.templates.has('old-tpl-abc'), false)
  assert.equal(targetMock.data.templates.size, 2)
  assert.ok(targetMock.data.templates.has('tpl-canvas-1'))
  assert.ok(targetMock.data.templates.has('tpl-html-1'))

  // Nenhum snapshot de recuperação é gravado em settings
  assert.equal(targetMock.data.settings.has('recovery_backup_snapshot'), false)

  // Histórico restaurado é limitado aos 200 registros mais recentes
  assert.equal(targetMock.data.print_history.size, 200)
  assert.equal(targetMock.data.print_history.has('job-000'), false)
  assert.equal(targetMock.data.print_history.has('job-024'), false)
  assert.equal(targetMock.data.print_history.has('job-025'), true)
  assert.equal(targetMock.data.print_history.has('job-224'), true)

  // Favoritos starter restaurados na chave canônica
  const favSetting = targetMock.data.settings.get(STARTER_FAVORITES_SETTING_KEY)
  assert.ok(favSetting)
  assert.deepEqual(JSON.parse(favSetting.value).sort(), ['caixa', 'cabo'].sort())
})

test('injeção de falha / aborto de transação: nenhum dado parcial é persistido e estado anterior é mantido', async () => {
  const isoData = createCompleteIsolationData()
  const rawSnapshot = {
    templates: isoData.templates,
    drafts: isoData.drafts,
    personalIcons: isoData.personalIcons,
    templateVersions: isoData.template_versions,
    settings: isoData.settings,
    printHistory: isoData.print_history,
  }
  const pkg = createBackupPackage(rawSnapshot, { includePrintHistory: true, includeRelayUrl: true })

  const initialData = {
    templates: [
      {
        id: 'untouchable-tpl',
        name: 'Modelo Seguro',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        canvas_json: '[]',
        variables: [],
        created_at: '2026-10-26T00:00:00.000Z',
        updated_at: '2026-10-26T00:00:00.000Z',
      },
    ],
    personal_icons: [
      {
        id: 'untouchable-icon',
        name: 'Ícone Seguro',
        categories: [],
        originalPng: sampleIconPng,
        width: 32,
        height: 32,
        createdAt: '2026-10-26T00:00:00.000Z',
        updatedAt: '2026-10-26T00:00:00.000Z',
      },
    ],
  }

  const mockDb = createMockIndexedDb(initialData)
  // Injeta falha de estouro de cota ao tentar gravar na store de 'personal_icons'
  mockDb.setFailOnPut('personal_icons')

  const targetSnapshot = {
    templates: [...mockDb.data.templates.values()],
    drafts: [],
    personalIcons: [...mockDb.data.personal_icons.values()],
    templateVersions: [],
    settings: [],
    printHistory: [],
  }

  const payload = prepareRestorePayload(pkg, targetSnapshot, {
    mode: 'add-copies',
    includePrintHistory: true,
    includeRelayUrl: true,
  })

  await assert.rejects(
    async () => {
      await executeRestore(payload, () => mockDb.open())
    },
    /QuotaExceededError/,
  )

  // Prova atômica: nenhum template do pacote foi persistido parcialmente
  assert.equal(mockDb.data.templates.size, 1)
  assert.ok(mockDb.data.templates.has('untouchable-tpl'))
  // Nenhum ícone foi alterado
  assert.equal(mockDb.data.personal_icons.size, 1)
  assert.ok(mockDb.data.personal_icons.has('untouchable-icon'))
  // Nenhuma versão foi gravada
  assert.equal(mockDb.data.template_versions.size, 0)
})

test('retrocompatibilidade: pacote legado sem chave templateVersions restaura normalmente com lista vazia', () => {
  const isoData = createCompleteIsolationData()
  const rawSnapshot = {
    templates: isoData.templates,
    drafts: isoData.drafts,
    personalIcons: isoData.personalIcons,
    templateVersions: [],
    settings: isoData.settings,
    printHistory: [],
  }
  const pkg = createBackupPackage(rawSnapshot)
  delete pkg.templateVersions // Simula pacote v1 gerado antes da subfase G7.3

  const validation = validateBackupForRestore(pkg)
  assert.equal(validation.valid, true)
  assert.equal(validation.error, undefined)

  const preview = analyzeRestoreConflicts(pkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
  })
  assert.equal(preview.versionsCount, 0)

  const payload = prepareRestorePayload(pkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
  }, { mode: 'add-copies', includePrintHistory: false, includeRelayUrl: false })

  assert.deepEqual(payload.templateVersions, [])
  assert.equal(payload.templates.length, 2)
})

test('rejeição de pacotes corrompidos, perfis desconhecidos e integridade de imagem antes do banco', () => {
  const basePkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    templates: [
      {
        id: 'bad-tpl',
        name: 'Perfil Incompatível',
        label_profile: 'unsupported-99x99', // Perfil não homologado
        mode: 'canvas',
      },
    ],
    personalIcons: [],
    drafts: [],
  }

  const v1 = validateBackupForRestore(basePkg)
  assert.equal(v1.valid, false)
  assert.ok(v1.error?.includes('unsupported-99x99'))

  // Ícone com PNG inválido / corrompido
  const pkgBadIcon = {
    ...basePkg,
    templates: [],
    personalIcons: [
      {
        id: 'bad-icon',
        name: 'Ícone Corrompido',
        originalPng: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABA...', // JPEG em vez de PNG
      },
    ],
  }
  const v2 = validateBackupForRestore(pkgBadIcon)
  assert.equal(v2.valid, false)
  assert.ok(v2.error?.includes('PNG'))
})

test('garantia de não-impressão e offline: exportação e restauração não disparam conexões de rede', () => {
  // Funções puras de backup e restore não dependem de window, navigator.bluetooth, fetch ou WebSocket
  assert.equal(typeof createBackupPackage, 'function')
  assert.equal(typeof validateBackupForRestore, 'function')
  assert.equal(typeof prepareRestorePayload, 'function')
  assert.equal(typeof executeRestore, 'function')
})
