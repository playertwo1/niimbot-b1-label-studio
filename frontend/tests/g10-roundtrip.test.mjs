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

function loadTsModule(relativePath, replacements = {}) {
  return import(transpileTsToDataUrl(relativePath, replacements))
}

const labelUrl = transpileTsToDataUrl('../src/types/label.ts')
const materialMod = await loadTsModule('../src/types/material.ts', { './label': labelUrl })
const svgMod = await loadTsModule('../src/lib/svg-icon.ts')
const rendererMod = await loadTsModule('../src/lib/label-renderer.ts')
const basketMod = await loadTsModule('../src/lib/print-basket.ts')
const versionMod = await loadTsModule('../src/types/template-version.ts')
const jsonFileSaveUrl = transpileTsToDataUrl('../src/lib/json-file-save.ts')
const backupUrl = transpileTsToDataUrl('../src/lib/backup.ts', {
  './json-file-save': jsonFileSaveUrl,
  '../types/label': labelUrl,
})
const backupMod = await import(backupUrl)
const restoreMod = await loadTsModule('../src/lib/restore.ts', { './backup': backupUrl })
const i18nMod = await loadTsModule('../src/i18n/pt-BR.ts')

const { validateMaterialConfig, cloneMaterialConfig, DEFAULT_MATERIAL_CONFIGS, B1_MAX_PRINT_WIDTH_DOTS } = materialMod
const { sanitizeSvgIcon, rasterizeSvgToPng } = svgMod
const { prepareBitmapForB1 } = rendererMod
const { createBasketItem, validateBasketCompatibility } = basketMod
const { createVersionSnapshot, reconstructTemplateFromVersion } = versionMod
const { createBackupPackage, validateBackupPackage } = backupMod
const { validateBackupForRestore, prepareRestorePayload } = restoreMod
const { ptBR } = i18nMod

test('G10.4 - Integração de ponta a ponta: Material, SVG, Sequência, Data e QR em Cesta e Backup', async () => {
  // 1. Sanitização e validação de ícone SVG
  const sampleSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect x="10" y="10" width="100" height="100" rx="15" fill="black"/>
      <circle cx="60" cy="60" r="30" fill="white"/>
    </svg>
  `
  const svgSanitize = sanitizeSvgIcon(sampleSvg)
  assert.equal(svgSanitize.valid, true)
  assert.equal(svgSanitize.width, 120)
  assert.equal(svgSanitize.height, 120)

  const rasterResult = await rasterizeSvgToPng(svgSanitize.sanitizedSvg)
  assert.ok(rasterResult.pngDataUrl.startsWith('data:image/png'))
  assert.ok(rasterResult.width <= B1_MAX_PRINT_WIDTH_DOTS)

  // 2. Configuração customizada de material
  const customMaterial = {
    id: 'mat-custom-poly-50x30',
    name: 'Poliéster Branco 50x30 Calibrado',
    profile_id: 'simple-50x30',
    density: 4,
    offset_x_dots: 8,
    offset_y_dots: 0,
    notes: 'Material sintético resistente a intempéries',
    origin: 'local_created',
    test_status: 'tested_ok',
    created_at: '2026-10-26T12:00:00Z',
    updated_at: '2026-10-26T12:00:00Z',
  }
  const matValidation = validateMaterialConfig(customMaterial)
  assert.equal(matValidation.valid, true)

  // 3. Montagem do modelo composto no editor
  const template = {
    id: 'tpl-g10-roundtrip',
    name: 'Identificação Industrial G10',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    mode: 'canvas',
    corner_style: 'rounded',
    density: customMaterial.density,
    material_config_id: customMaterial.id,
    canvas_json: JSON.stringify({
      version: '5.3.0',
      objects: [
        { type: 'image', left: 24, top: 20, width: 60, height: 60 },
        { type: 'text', text: 'CABO-001', left: 100, top: 20 },
        { type: 'text', text: 'FAB: 2026-10-26', left: 100, top: 50 },
        { type: 'image', isQr: true, left: 280, top: 20, width: 80, height: 80 },
      ],
    }),
    variables: [
      { name: 'CODIGO', default: 'CABO-001' },
      { name: 'DATA_FAB', default: '2026-10-26' },
    ],
    created_at: '2026-10-26T12:00:00Z',
    updated_at: '2026-10-26T12:00:00Z',
  }

  // 4. Renderização do bitmap com calibração transversal do material
  const canvasWidth = 400
  const canvasHeight = 240
  const rawBitmap = new Uint8Array(canvasWidth * canvasHeight)
  rawBitmap.fill(255) // Fundo branco
  // Desenhar ponto preto de teste
  rawBitmap[100 * canvasWidth + 150] = 0

  const prepared = prepareBitmapForB1(rawBitmap, canvasWidth, canvasHeight, 'top', {
    offsetTransverseDots: customMaterial.offset_x_dots,
    offsetFeedDots: customMaterial.offset_y_dots,
  })

  assert.equal(prepared.width, 384)
  assert.equal(prepared.height, 240)
  assert.equal(prepared.bitmap.length, 384 * 240)
  // Bitmap 1-bit puro: somente 0 e 255
  for (let i = 0; i < prepared.bitmap.length; i++) {
    const val = prepared.bitmap[i]
    assert.ok(val === 0 || val === 255)
  }

  // 5. Cesta de impressão compatível
  const basketItem = createBasketItem({ template, bitmap: prepared.bitmap, width: 384, height: 240, quantity: 1, density: 4 })
  assert.equal(basketItem.templateId, template.id)
  assert.equal(basketItem.density, 4)
  const compat = validateBasketCompatibility([], basketItem)
  assert.equal(compat.compatible, true)

  // 6. Versionamento imutável
  const versionSnapshot = createVersionSnapshot(template, 1, 'manual')
  assert.equal(versionSnapshot.template_id, template.id)
  assert.equal(versionSnapshot.density, 4)
  assert.equal(versionSnapshot.canvas_json, template.canvas_json)

  const reconstructed = reconstructTemplateFromVersion(versionSnapshot)
  assert.equal(reconstructed.id, template.id)
  assert.equal(reconstructed.material_config_id, template.material_config_id)

  // 7. Backup e Restauração em banco isolado
  const personalIcon = {
    id: 'icon-svg-g10',
    name: 'Símbolo Máquina',
    categories: ['Industrial'],
    favorite: false,
    originalPng: rasterResult.pngDataUrl,
    originalSvg: svgSanitize.sanitizedSvg,
    sourceFormat: 'svg',
    width: svgSanitize.width,
    height: svgSanitize.height,
    source: 'local',
    processingParameters: { threshold: 128, thickening: 0 },
    createdAt: '2026-10-26T12:00:00Z',
    updatedAt: '2026-10-26T12:00:00Z',
  }

  const snapshot = {
    templates: [template],
    drafts: [],
    personalIcons: [personalIcon],
    templateVersions: [versionSnapshot],
    settings: [],
    printHistory: [],
    materialConfigs: [customMaterial],
  }

  const pkg = createBackupPackage(snapshot)
  const pkgValidation = validateBackupPackage(pkg)
  assert.equal(pkgValidation.valid, true)

  const restoreCheck = validateBackupForRestore(pkg)
  assert.equal(restoreCheck.valid, true)

  // Restauração em modo replace
  const restoredPayload = prepareRestorePayload(pkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
    materialConfigs: [],
  }, { mode: 'replace' })

  // Regra E15 / G10.4: Material importado tem status rebaixado para untested
  assert.equal(restoredPayload.materialConfigs.length, 1)
  assert.equal(restoredPayload.materialConfigs[0].origin, 'imported_package')
  assert.equal(restoredPayload.materialConfigs[0].test_status, 'untested')
  assert.equal(restoredPayload.materialConfigs[0].offset_x_dots, 8)

  // Ícone preserva fonte SVG inerte e PNG derivado
  assert.equal(restoredPayload.personalIcons.length, 1)
  assert.equal(restoredPayload.personalIcons[0].originalSvg, svgSanitize.sanitizedSvg)
  assert.equal(restoredPayload.personalIcons[0].sourceFormat, 'svg')

  // Modelo preserva vínculo com material e variáveis
  assert.equal(restoredPayload.templates.length, 1)
  assert.equal(restoredPayload.templates[0].material_config_id, customMaterial.id)
  assert.equal(restoredPayload.templates[0].density, 4)

  // Restauração em modo add-copies: remapeia vínculo do material em templates, rascunhos e versões
  const pkgWithDraft = {
    ...pkg,
    drafts: [
      {
        id: template.id,
        data: {
          name: template.name,
          material_config_id: customMaterial.id,
          density: customMaterial.density,
        },
        updated_at: '2026-10-26T12:00:00Z',
      },
    ],
  }

  const copiedPayload = prepareRestorePayload(pkgWithDraft, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
    materialConfigs: [],
  }, { mode: 'add-copies' })

  assert.equal(copiedPayload.materialConfigs.length, 1)
  const remappedMatId = copiedPayload.idRemapping.materialConfigs[customMaterial.id]
  assert.ok(remappedMatId)
  assert.equal(copiedPayload.materialConfigs[0].id, remappedMatId)
  assert.notEqual(remappedMatId, customMaterial.id)
  assert.equal(copiedPayload.materialConfigs[0].origin, 'imported_package')
  assert.equal(copiedPayload.materialConfigs[0].test_status, 'untested')

  assert.equal(copiedPayload.templates.length, 1)
  assert.equal(copiedPayload.templates[0].material_config_id, remappedMatId)
  assert.equal(copiedPayload.drafts.length, 1)
  assert.equal(copiedPayload.drafts[0].data.material_config_id, remappedMatId)
  assert.equal(pkgWithDraft.drafts[0].data.material_config_id, customMaterial.id)
  assert.equal(copiedPayload.templateVersions.length, 1)
  assert.equal(copiedPayload.templateVersions[0].material_config_id, remappedMatId)

  // 8. Validação de dicionário pt-BR
  assert.ok(ptBR.header)
  assert.ok(ptBR.labelSettings)
  assert.equal(typeof ptBR.labelSettings.profile, 'string')
})
