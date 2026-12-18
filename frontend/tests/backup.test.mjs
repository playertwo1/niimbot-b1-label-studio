import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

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

const source = await readFile(new URL('../src/lib/backup.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace(/from\s+['"]\.\/json-file-save['"]/g, `from '${jsonFileSaveModuleUrl}'`)
  .replace(/from\s+['"]\.\.\/types\/label['"]/g, `from '${labelModuleUrl}'`)
const {
  BACKUP_FORMAT_ID,
  BACKUP_SCHEMA_VERSION,
  LEGACY_STARTER_FAVORITES_SETTING_KEY,
  STARTER_FAVORITES_SETTING_KEY,
  calculateBackupSummary,
  createBackupPackage,
  formatByteSize,
  getBackupFilename,
  validateBackupPackage,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('formato, versão e chaves de favoritos padrão de backup estão corretos', () => {
  assert.equal(BACKUP_FORMAT_ID, 'niimbot-b1-backup')
  assert.equal(BACKUP_SCHEMA_VERSION, 1)
  assert.equal(STARTER_FAVORITES_SETTING_KEY, 'starterTemplateFavorites')
  assert.equal(LEGACY_STARTER_FAVORITES_SETTING_KEY, 'starter_favorite_template_keys')
})

test('formata tamanho em bytes, KB e MB de forma legível', () => {
  assert.equal(formatByteSize(500), '500 B')
  assert.equal(formatByteSize(2048), '2.0 KB')
  assert.equal(formatByteSize(1024 * 1024 * 3.5), '3.5 MB')
})

test('gera nome de arquivo seguro sem dois pontos ou caracteres proibidos', () => {
  const name = getBackupFilename(new Date('2026-10-26T14:30:45Z'))
  assert.match(name, /^niimbot-backup-\d{8}-\d{6}\.json$/)
  assert.equal(name.includes(':'), false)
  assert.equal(name.includes('/'), false)
})

test('exporta ambiente vazio como pacote válido com versão 1', () => {
  const rawEmpty = {
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [],
    printHistory: [],
  }
  const pkg = createBackupPackage(rawEmpty)
  assert.equal(pkg.format, 'niimbot-b1-backup')
  assert.equal(pkg.version, 1)
  assert.equal(pkg.app, 'niimbot-b1-label-studio')
  assert.ok(Date.parse(pkg.exportedAt) > 0)
  assert.deepEqual(pkg.templates, [])
  assert.deepEqual(pkg.drafts, [])
  assert.deepEqual(pkg.personalIcons, [])
  assert.deepEqual(pkg.templateVersions, [])
  assert.equal(pkg.printHistory, undefined)
  assert.deepEqual(pkg.settings, {})

  const validation = validateBackupPackage(pkg)
  assert.equal(validation.valid, true)
})

test('exporta modelo com variáveis, nós de canvas, modelo HTML e rascunhos', () => {
  const rawData = {
    templates: [
      {
        id: 'tpl-canvas-1',
        name: 'Etiqueta Caixa',
        label_profile: 'simple-50x30',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        mode: 'canvas',
        canvas_json: JSON.stringify([{ id: 'text-1', type: 'text', text: 'Caixa A' }]),
        variables: [{ name: 'codigo', type: 'text' }],
        category: 'Armazém',
        favorite: true,
        created_at: '2026-10-26T10:00:00.000Z',
        updated_at: '2026-10-26T10:05:00.000Z',
      },
      {
        id: 'tpl-html-2',
        name: 'Etiqueta Tabela HTML',
        label_profile: 'simple-50x30',
        display_orientation: 'landscape',
        density: 3,
        corner_style: 'rect',
        mode: 'html',
        html_content: '<table><tr><td>Item</td></tr></table>',
        variables: [],
        category: 'Documentos',
        favorite: false,
        created_at: '2026-10-26T10:10:00.000Z',
        updated_at: '2026-10-26T10:15:00.000Z',
      },
    ],
    drafts: [
      {
        id: 'tpl-canvas-1',
        data: { name: 'Etiqueta Caixa (Rascunho)' },
        updated_at: '2026-10-26T10:20:00.000Z',
      },
    ],
    personalIcons: [
      {
        id: 'icon-tools-1',
        name: 'Chave de Fenda',
        categories: ['Oficina', 'Ferramentas'],
        favorite: true,
        originalPng: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        width: 1,
        height: 1,
        source: 'chatgpt-manual',
        generation: {
          prompt: 'ícone preto e branco de chave de fenda',
          description: 'chave de fenda',
          style: 'line',
          simplification: 'moderate',
          variationIndex: 0,
        },
        processingParameters: {
          crop: { x: 0, y: 0, width: 1, height: 1 },
          threshold: 128,
          thickening: 1,
        },
        createdAt: '2026-10-26T09:00:00.000Z',
        updatedAt: '2026-10-26T09:30:00.000Z',
      },
    ],
    settings: [
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['caixa', 'cabo']) },
      { key: 'lastTemplateId', value: 'tpl-canvas-1' },
      { key: 'backendUrl', value: 'http://127.0.0.1:8000' },
      { key: 'internalTokenOrKey', value: 'secret-should-be-omitted' },
    ],
    printHistory: [
      {
        id: 'print-job-1',
        template_id: 'tpl-canvas-1',
        printed_at: '2026-10-26T10:25:00.000Z',
        variables_used: { codigo: 'CX-99' },
        bitmap_png_b64: null,
        printer_name: 'NIIMBOT B1',
        success: true,
        error: null,
      },
    ],
  }

  // Default export: no print history, no relay url
  const defaultPkg = createBackupPackage(rawData)
  assert.equal(defaultPkg.templates.length, 2)
  assert.equal(defaultPkg.drafts.length, 1)
  assert.equal(defaultPkg.personalIcons.length, 1)
  assert.equal(defaultPkg.printHistory, undefined)
  assert.deepEqual(defaultPkg.settings.favoriteStarterKeys, ['caixa', 'cabo'])
  assert.equal(defaultPkg.settings.lastTemplateId, 'tpl-canvas-1')
  assert.equal(defaultPkg.settings.backendUrl, undefined)
  assert.equal('internalTokenOrKey' in defaultPkg.settings, false)

  // With print history and relay url
  const fullPkg = createBackupPackage(rawData, { includePrintHistory: true, includeRelayUrl: true })
  assert.equal(fullPkg.printHistory?.length, 1)
  assert.equal(fullPkg.settings.backendUrl, 'http://127.0.0.1:8000')

  const valDefault = validateBackupPackage(defaultPkg)
  assert.equal(valDefault.valid, true)

  const valFull = validateBackupPackage(fullPkg)
  assert.equal(valFull.valid, true)
})

test('calcula resumo e estimativa de tamanho para a interface', () => {
  const rawData = {
    templates: [
      {
        id: 't1',
        name: 'T1',
        label_profile: 'simple-50x30',
        mode: 'canvas',
        created_at: '2026-10-26',
        updated_at: '2026-10-26',
      },
    ],
    drafts: [],
    personalIcons: [],
    settings: [{ key: 'backendUrl', value: 'http://relay.local:8000' }],
    printHistory: [{ id: 'p1', template_id: 't1', printed_at: '2026-10-26', variables_used: {}, bitmap_png_b64: null, printer_name: 'B1', success: true, error: null }],
  }

  const summaryWithout = calculateBackupSummary(rawData, { includePrintHistory: false, includeRelayUrl: false })
  assert.equal(summaryWithout.templatesCount, 1)
  assert.equal(summaryWithout.personalIconsCount, 0)
  assert.equal(summaryWithout.draftsCount, 0)
  assert.equal(summaryWithout.printHistoryCount, 1)
  assert.equal(summaryWithout.hasRelayUrl, true)
  assert.equal(summaryWithout.relayUrl, 'http://relay.local:8000')
  assert.ok(summaryWithout.estimatedBytes > 100)

  const summaryWith = calculateBackupSummary(rawData, { includePrintHistory: true, includeRelayUrl: true })
  assert.ok(summaryWith.estimatedBytes > summaryWithout.estimatedBytes)

  const lazySnapshot = {
    ...rawData,
    printHistory: [],
    printHistoryCount: 42,
  }
  const summaryLazy = calculateBackupSummary(lazySnapshot, { includePrintHistory: false, includeRelayUrl: false })
  assert.equal(summaryLazy.printHistoryCount, 42)
  assert.equal(summaryLazy.estimatedBytes, summaryWithout.estimatedBytes)
})

test('rejeita pacotes com formato ou versão inválidos', () => {
  const res1 = validateBackupPackage(null)
  assert.equal(res1.valid, false)
  assert.match(res1.error, /objeto JSON válido/)

  const res2 = validateBackupPackage({ format: 'other-format', version: 1 })
  assert.equal(res2.valid, false)
  assert.match(res2.error, /Formato de backup inválido/)

  const res3 = validateBackupPackage({ format: 'niimbot-b1-backup', version: 99 })
  assert.equal(res3.valid, false)
  assert.match(res3.error, /Versão do esquema/)
})

test('rejeita pacote com templates corrompidos ou faltando campos essenciais', () => {
  const base = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00Z',
    templates: [{ id: '', name: 'Sem ID', mode: 'canvas' }],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
  }
  const res = validateBackupPackage(base)
  assert.equal(res.valid, false)
  assert.match(res.error, /não possui um ID válido/)
})

test('rejeita ícone pessoal com PNG inválido', () => {
  const base = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00Z',
    templates: [],
    drafts: [],
    personalIcons: [{ id: 'ic1', name: 'Icone', originalPng: 'invalid-image-url' }],
    templateVersions: [],
    settings: {},
  }
  const res = validateBackupPackage(base)
  assert.equal(res.valid, false)
  assert.match(res.error, /PNG válida em base64/)
})

test('rejeita modelo com perfil de etiqueta não suportado', () => {
  const pkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00Z',
    templates: [{ id: 'tpl-1', name: 'Etiqueta Inválida', mode: 'canvas', label_profile: 'unsupported-99x99' }],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
  }
  const res = validateBackupPackage(pkg)
  assert.equal(res.valid, false)
  assert.match(res.error, /perfil de etiqueta não suportado/)
})

test('rejeita ícone pessoal com SVG malicioso', () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const pkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00Z',
    templates: [],
    drafts: [],
    personalIcons: [
      {
        id: 'ic-svg-bad',
        name: 'SVG Malicioso',
        originalPng: validPng,
        originalSvg: '<svg viewBox="0 0 100 100"><script>alert(1)</script></svg>',
      },
    ],
    templateVersions: [],
    settings: {},
  }
  const res = validateBackupPackage(pkg)
  assert.equal(res.valid, false)
  assert.match(res.error, /código SVG incompatível ou inseguro/)
})

test('rejeita configurações de material fora dos limites suportados', () => {
  const basePkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00Z',
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
  }

  const badDensity = validateBackupPackage({
    ...basePkg,
    materialConfigs: [
      { id: 'm1', name: 'Densidade Alta', profile_id: 'simple-50x30', density: 6, offset_x_dots: 0, offset_y_dots: 0 },
    ],
  })
  assert.equal(badDensity.valid, false)
  assert.match(badDensity.error, /Configuração de material no índice 0 é inválida/)

  const badOffsetX = validateBackupPackage({
    ...basePkg,
    materialConfigs: [
      { id: 'm2', name: 'Offset X Inválido', profile_id: 'simple-50x30', density: 3, offset_x_dots: 40, offset_y_dots: 0 },
    ],
  })
  assert.equal(badOffsetX.valid, false)
  assert.match(badOffsetX.error, /Configuração de material no índice 0 é inválida/)

  const badOffsetY = validateBackupPackage({
    ...basePkg,
    materialConfigs: [
      { id: 'm3', name: 'Offset Y Inválido', profile_id: 'simple-50x30', density: 3, offset_x_dots: 0, offset_y_dots: -70 },
    ],
  })
  assert.equal(badOffsetY.valid, false)
  assert.match(badOffsetY.error, /Configuração de material no índice 0 é inválida/)

  const badProfile = validateBackupPackage({
    ...basePkg,
    materialConfigs: [
      { id: 'm4', name: 'Perfil Inválido', profile_id: 'desconhecido', density: 3, offset_x_dots: 0, offset_y_dots: 0 },
    ],
  })
  assert.equal(badProfile.valid, false)
  assert.match(badProfile.error, /Configuração de material no índice 0 é inválida/)
})

test('exportação lê favoritos da chave legada quando a chave canônica está ausente', () => {
  const pkg = createBackupPackage({
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado-1', 'legado-2']) },
    ],
    printHistory: [],
  })
  assert.deepEqual(pkg.settings.favoriteStarterKeys, ['legado-1', 'legado-2'])
})

test('exportação prioriza a chave canônica de favoritos mesmo vazia sobre a chave legada', () => {
  const pkgBothPopulated = createBackupPackage({
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado-antigo']) },
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['atual-1']) },
    ],
    printHistory: [],
  })
  assert.deepEqual(pkgBothPopulated.settings.favoriteStarterKeys, ['atual-1'])

  const pkgCanonicalEmpty = createBackupPackage({
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['legado-antigo']) },
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify([]) },
    ],
    printHistory: [],
  })
  assert.deepEqual(pkgCanonicalEmpty.settings.favoriteStarterKeys, [])
})

test('exportação ignora com segurança JSON inválido ou não-array nos favoritos starter', () => {
  const pkgMalformed = createBackupPackage({
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: STARTER_FAVORITES_SETTING_KEY, value: '{not-valid-json' },
      { key: LEGACY_STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify(['nao-deve-ressuscitar']) },
    ],
    printHistory: [],
  })
  assert.equal(pkgMalformed.settings.favoriteStarterKeys, undefined)

  const pkgNonArray = createBackupPackage({
    templates: [],
    drafts: [],
    personalIcons: [],
    settings: [
      { key: STARTER_FAVORITES_SETTING_KEY, value: JSON.stringify({ not: 'an-array' }) },
    ],
    printHistory: [],
  })
  assert.equal(pkgNonArray.settings.favoriteStarterKeys, undefined)
})

test('TemplateGallery importa STARTER_FAVORITES_SETTING_KEY compartilhada de backup.ts', async () => {
  const gallerySource = await readFile(
    new URL('../src/components/projects/TemplateGallery.tsx', import.meta.url),
    'utf8',
  )
  assert.match(
    gallerySource,
    /import\s*\{[^}]*\bSTARTER_FAVORITES_SETTING_KEY\b[^}]*\}\s*from\s*['"]\.\.\/\.\.\/lib\/backup['"]/,
  )
  assert.equal(gallerySource.includes("'starterTemplateFavorites'"), false)
  assert.equal(gallerySource.includes('"starterTemplateFavorites"'), false)
})
