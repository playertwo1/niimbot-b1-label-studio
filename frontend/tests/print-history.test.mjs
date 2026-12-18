import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function transpileToDataUrl(relativePath, replacements = []) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  let compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  for (const [from, to] of replacements) {
    compiled = compiled.replace(from, to)
  }
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
}

const labelTypesUrl = await transpileToDataUrl('../src/types/label.ts')
const ptBrUrl = await transpileToDataUrl('../src/i18n/pt-BR.ts')
const labelRendererUrl = await transpileToDataUrl('../src/lib/label-renderer.ts')
const bitmapUtilsUrl = await transpileToDataUrl('../src/lib/bitmap-utils.ts', [
  ["from './label-renderer'", `from '${labelRendererUrl}'`],
])
const printHistoryUrl = await transpileToDataUrl('../src/lib/print-history.ts', [
  ["from '../types/label'", `from '${labelTypesUrl}'`],
  ["from '../i18n/pt-BR'", `from '${ptBrUrl}'`],
])
const jsonFileSaveUrl = await transpileToDataUrl('../src/lib/json-file-save.ts')
const backupUrl = await transpileToDataUrl('../src/lib/backup.ts', [
  ["from './json-file-save'", `from '${jsonFileSaveUrl}'`],
  [/from\s+['"]\.\.\/types\/label['"]/g, `from '${labelTypesUrl}'`],
])
const restoreUrl = await transpileToDataUrl('../src/lib/restore.ts', [
  ["from './backup'", `from '${backupUrl}'`],
])

const { ptBR } = await import(ptBrUrl)
const { rgbaTo1BitBitmap, pngBase64To1BitBitmap } = await import(bitmapUtilsUrl)
const {
  resolvePrintHistoryDisplay,
  buildFallbackTemplateForPrintJob,
  resolveLabelProfileLabel,
} = await import(printHistoryUrl)
const { createBackupPackage, validateBackupPackage } = await import(backupUrl)
const { prepareRestorePayload } = await import(restoreUrl)

function makeTemplate(overrides = {}) {
  return {
    id: 'a1b2c3d4e5f6',
    name: 'Etiqueta de Produto',
    mode: 'canvas',
    canvas_json: '[]',
    html: null,
    variables: [
      { name: 'produto', type: 'text', default: 'Café' },
      { name: 'lote', type: 'text', default: 'L01' },
    ],
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 3,
    print_rows: [],
    variable_text: null,
    created_at: '2026-10-26T10:00:00.000Z',
    updated_at: '2026-10-26T10:00:00.000Z',
    ...overrides,
  }
}

function makeJob(overrides = {}) {
  return {
    id: 'job-001',
    template_id: 'a1b2c3d4e5f6',
    template_name: 'Nome Antigo',
    label_profile: 'simple-50x30',
    bitmap_width: 384,
    bitmap_height: 240,
    printed_at: '2026-10-26T12:00:00.000Z',
    variables_used: { produto: 'Café Torrado', lote: 'L2026-04' },
    bitmap_png_b64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    printer_name: 'NIIMBOT B1',
    success: true,
    error: null,
    ...overrides,
  }
}

test('ptBR.history expõe todas as novas chaves em português', () => {
  assert.equal(ptBR.history.deletedTemplate, 'Modelo excluído')
  assert.equal(ptBR.history.unnamedTemplate, 'Modelo sem nome')
  assert.equal(ptBR.history.reprintSavedImage, 'Reimprimir imagem salva')
  assert.equal(ptBR.history.reprintUnavailable, 'Reimpressão indisponível')
  assert.equal(ptBR.history.retry, 'Tentar novamente')
  assert.equal(ptBR.history.reprintSource, 'Histórico de impressão')
  assert.equal(ptBR.history.moreFields(1), '+1 campo')
  assert.equal(ptBR.history.moreFields(3), '+3 campos')
})

test('resolvePrintHistoryDisplay prioriza nome vivo, depois snapshot, depois Modelo sem nome', () => {
  const liveTemplate = makeTemplate({ id: 'tpl-live', name: 'Etiqueta Renomeada', label_profile: 'cable-40x30' })
  const templatesById = new Map([[liveTemplate.id, liveTemplate]])

  // 1. Live template
  const liveDisplay = resolvePrintHistoryDisplay(
    makeJob({ template_id: 'tpl-live', template_name: 'Nome Antigo', label_profile: 'simple-50x30' }),
    templatesById,
  )
  assert.equal(liveDisplay.templateName, 'Etiqueta Renomeada')
  assert.equal(liveDisplay.isDeleted, false)
  assert.equal(liveDisplay.labelProfileLabel, 'Cable 40×30mm')
  assert.equal(liveDisplay.reprintMode, 'template')

  // 2. Deleted template with snapshot + saved PNG
  const deletedWithPng = resolvePrintHistoryDisplay(
    makeJob({ template_id: 'deadbeef1234', template_name: 'Etiqueta de Estoque', label_profile: 'double-30x15' }),
    templatesById,
  )
  assert.equal(deletedWithPng.templateName, 'Etiqueta de Estoque')
  assert.equal(deletedWithPng.isDeleted, true)
  assert.equal(deletedWithPng.labelProfileLabel, '2× 30×15mm')
  assert.equal(deletedWithPng.reprintMode, 'saved-bitmap')

  // 3. Legacy orphaned record without snapshot or PNG
  const legacyOrphan = resolvePrintHistoryDisplay(
    makeJob({
      template_id: '0123456789ab',
      template_name: undefined,
      label_profile: undefined,
      bitmap_png_b64: null,
      variables_used: {},
    }),
    templatesById,
  )
  assert.equal(legacyOrphan.templateName, 'Modelo sem nome')
  assert.equal(legacyOrphan.isDeleted, true)
  assert.equal(legacyOrphan.labelProfileLabel, null)
  assert.equal(legacyOrphan.reprintMode, 'unavailable')
  assert.notEqual(legacyOrphan.templateName, '0123456789ab')
})

test('resolvePrintHistoryDisplay limita chips de variáveis a 3 e calcula overflow corretamente', () => {
  const templatesById = new Map()
  const display = resolvePrintHistoryDisplay(
    makeJob({
      variables_used: {
        produto: 'Café Torrado',
        lote: 'L2026-04',
        validade: '12/2027',
        origem: 'MG',
        peso: '250g',
      },
    }),
    templatesById,
  )

  assert.deepEqual(display.visibleVariables, [
    { key: 'produto', value: 'Café Torrado' },
    { key: 'lote', value: 'L2026-04' },
    { key: 'validade', value: '12/2027' },
  ])
  assert.equal(display.overflowCount, 2)
  assert.equal(resolveLabelProfileLabel('simple-50x30'), '50×30mm')
  assert.equal(resolveLabelProfileLabel(undefined), null)
})

test('buildFallbackTemplateForPrintJob resolve perfil, orientação retrato/paisagem e variáveis salvas', () => {
  const landscape = buildFallbackTemplateForPrintJob(
    makeJob({ template_name: 'Etiqueta Excluída', label_profile: 'simple-50x30' }),
    384,
    240,
  )
  assert.equal(landscape.labelProfile.id, 'simple-50x30')
  assert.equal(landscape.template.name, 'Etiqueta Excluída')
  assert.equal(landscape.template.display_orientation, 'landscape')
  assert.deepEqual(
    landscape.template.variables.map((v) => [v.name, v.default]),
    [['produto', 'Café Torrado'], ['lote', 'L2026-04']],
  )

  const portrait = buildFallbackTemplateForPrintJob(
    makeJob({ template_name: undefined, label_profile: 'cable-40x30' }),
    240,
    640,
  )
  assert.equal(portrait.labelProfile.id, 'cable-40x30')
  assert.equal(portrait.template.name, 'Modelo sem nome')
  assert.equal(portrait.template.display_orientation, 'portrait')
})

test('rgbaTo1BitBitmap converte pixels RGBA corretamente e pngBase64To1BitBitmap rejeita entrada inválida em português', async () => {
  // 2x1: black opaque pixel, transparent pixel (composited on white -> white)
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 255,
    0, 0, 0, 0,
  ])
  const bits = rgbaTo1BitBitmap(rgba, 2, 1)
  assert.deepEqual(Array.from(bits), [0, 255])

  await assert.rejects(
    () => pngBase64To1BitBitmap(''),
    /Não foi possível decodificar a imagem salva/,
  )
})

test('backup e restore preservam novos campos opcionais de printHistory e aceitam backups legados v1', () => {
  const modernJob = makeJob({
    id: 'job-modern',
    template_id: 'tpl-1',
    template_name: 'Etiqueta de Produto',
    label_profile: 'simple-50x30',
    bitmap_width: 384,
    bitmap_height: 240,
  })
  const legacyJob = {
    id: 'job-legacy',
    template_id: 'tpl-deleted',
    printed_at: '2026-10-25T10:00:00.000Z',
    variables_used: { sku: 'A-1' },
    bitmap_png_b64: null,
    printer_name: 'NIIMBOT B1',
    success: true,
    error: null,
  }

  const rawSnapshot = {
    templates: [makeTemplate({ id: 'tpl-1', name: 'Etiqueta de Produto' })],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: [],
    printHistory: [modernJob, legacyJob],
  }

  const pkg = createBackupPackage(rawSnapshot, { includePrintHistory: true })
  const validated = validateBackupPackage(pkg)
  assert.equal(validated.valid, true)
  assert.equal(validated.data.printHistory?.length, 2)
  assert.equal(validated.data.printHistory?.[0].template_name, 'Etiqueta de Produto')
  assert.equal(validated.data.printHistory?.[0].label_profile, 'simple-50x30')
  assert.equal(validated.data.printHistory?.[0].bitmap_width, 384)
  assert.equal(validated.data.printHistory?.[0].bitmap_height, 240)
  assert.equal(validated.data.printHistory?.[1].template_name, undefined)

  const addCopies = prepareRestorePayload(validated.data, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    materialConfigs: [],
    settings: [],
    printHistory: [],
  }, { mode: 'add-copies', includePrintHistory: true, includeRelayUrl: false })

  assert.equal(addCopies.printHistory?.length, 2)
  assert.equal(addCopies.printHistory?.[0].template_name, 'Etiqueta de Produto')
  assert.equal(addCopies.printHistory?.[0].label_profile, 'simple-50x30')
  assert.equal(addCopies.printHistory?.[0].bitmap_width, 384)
  assert.equal(addCopies.printHistory?.[0].bitmap_height, 240)
  assert.equal(addCopies.printHistory?.[0].template_id, addCopies.idRemapping.templates['tpl-1'])
  assert.equal(addCopies.printHistory?.[1].template_id, 'tpl-deleted')
  assert.equal(addCopies.printHistory?.[1].template_name, undefined)
})

test('PrintHistory.tsx e App.tsx não exibem template_id cru e conectam retry, metadados e reimpressão', async () => {
  const [historySource, appSource] = await Promise.all([
    readFile(new URL('../src/components/history/PrintHistory.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  ])

  // Never render raw job.template_id in PrintHistory UI
  assert.doesNotMatch(historySource, /\{job\.template_id\}/)
  assert.match(historySource, /resolvePrintHistoryDisplay/)
  assert.match(historySource, /ptBR\.history\.retry/)
  assert.match(historySource, /ptBR\.history\.deletedTemplate/)
  assert.match(historySource, /ptBR\.history\.reprintSavedImage/)
  assert.match(historySource, /ptBR\.history\.reprintUnavailable/)
  assert.match(historySource, /error && jobs\.length > 0/)

  // App.tsx snapshots metadata on both single and batch print and passes templates + onReprint
  const snapshotMatches = appSource.match(/template_name:\s*template\.name/g) ?? []
  assert.ok(snapshotMatches.length >= 3, `Expected metadata snapshot in single + batch success/error, found ${snapshotMatches.length}`)
  assert.match(appSource, /bitmap_width:\s*historyBitmap\.width/)
  assert.match(appSource, /bitmap_height:\s*historyBitmap\.height/)
  assert.match(appSource, /<PrintHistory[\s\S]*?templates=\{templates\}[\s\S]*?onReprint=\{handleReprintHistoryJob\}/)
  assert.match(appSource, /ptBR\.history\.reprintSource/)
})
