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

const jsonFileSaveUrl = transpileTsToDataUrl('../src/lib/json-file-save.ts')
const backupUrl = transpileTsToDataUrl('../src/lib/backup.ts', { './json-file-save': jsonFileSaveUrl })
const backupMod = await import(backupUrl)
const restoreMod = await import(transpileTsToDataUrl('../src/lib/restore.ts', { './backup': backupUrl }))

const {
  createBackupPackage,
  calculateBackupSummary,
  validateBackupPackage,
} = backupMod

const {
  validateBackupForRestore,
  prepareRestorePayload,
} = restoreMod

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNiAAAABgADNjd8qAAAAABJRU5ErkJggg=='
const VALID_SVG = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="black"/></svg>'
const MALICIOUS_SVG = '<svg viewBox="0 0 100 100"><script>fetch("https://evil.com")</script><circle cx="50" cy="50" r="40"/></svg>'

test('G10.3 - Exportação de backup v1 inclui materialConfigs e fontes SVG', () => {
  const mockSnapshot = {
    templates: [
      {
        id: 'tpl-1',
        name: 'Etiqueta Teste G10',
        label_profile: 'simple-50x30',
        display_orientation: 'landscape',
        mode: 'canvas',
        corner_style: 'rounded',
        density: 3,
        material_config_id: 'mat-1',
        canvas_json: '{}',
        variables: [],
        created_at: '2026-10-26T00:00:00Z',
        updated_at: '2026-10-26T00:00:00Z',
      },
    ],
    drafts: [],
    personalIcons: [
      {
        id: 'icon-svg-1',
        name: 'Círculo Vetorial',
        categories: ['G10'],
        favorite: true,
        originalPng: VALID_PNG,
        originalSvg: VALID_SVG,
        sourceFormat: 'svg',
        width: 100,
        height: 100,
        source: 'local',
        processingParameters: { threshold: 128, thickening: 0 },
        createdAt: '2026-10-26T00:00:00Z',
        updatedAt: '2026-10-26T00:00:00Z',
      },
    ],
    templateVersions: [],
    settings: [],
    printHistory: [],
    materialConfigs: [
      {
        id: 'mat-1',
        name: 'Papel Vinil Calibrado',
        profile_id: 'simple-50x30',
        density: 4,
        offset_x_dots: 8,
        offset_y_dots: -4,
        origin: 'local_created',
        test_status: 'tested_ok',
        created_at: '2026-10-26T00:00:00Z',
        updated_at: '2026-10-26T00:00:00Z',
      },
    ],
  }

  const pkg = createBackupPackage(mockSnapshot)
  assert.equal(pkg.format, 'niimbot-b1-backup')
  assert.equal(pkg.version, 1)
  assert.equal(pkg.materialConfigs.length, 1)
  assert.equal(pkg.materialConfigs[0].name, 'Papel Vinil Calibrado')
  assert.equal(pkg.personalIcons[0].originalSvg, VALID_SVG)
  assert.equal(pkg.personalIcons[0].sourceFormat, 'svg')

  const summary = calculateBackupSummary(mockSnapshot)
  assert.equal(summary.templatesCount, 1)
  assert.equal(summary.personalIconsCount, 1)
  assert.equal(summary.materialConfigsCount, 1)

  const validation = validateBackupPackage(pkg)
  assert.equal(validation.valid, true)
})

test('G10.3 - Rejeição antes da restauração de pacote com SVG malicioso ou material inválido', () => {
  const badSvgPkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T00:00:00Z',
    app: 'niimbot-b1-label-studio',
    templates: [],
    drafts: [],
    personalIcons: [
      {
        id: 'icon-bad',
        name: 'Ataque SVG',
        originalPng: VALID_PNG,
        originalSvg: MALICIOUS_SVG,
        width: 100,
        height: 100,
      },
    ],
    templateVersions: [],
    settings: {},
  }

  const resSvg = validateBackupForRestore(badSvgPkg)
  assert.equal(resSvg.valid, false)
  assert.match(resSvg.error, /incompatível|script/i)

  const badMaterialPkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T00:00:00Z',
    app: 'niimbot-b1-label-studio',
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
    materialConfigs: [
      {
        id: 'mat-invalid',
        name: 'Material Fora dos Limites',
        profile_id: 'simple-50x30',
        density: 99, // Inválido: máx é 5
        offset_x_dots: 500, // Inválido: máx é 32
        offset_y_dots: 0,
        test_status: 'untested',
      },
    ],
  }

  const resMat = validateBackupForRestore(badMaterialPkg)
  assert.equal(resMat.valid, false)
  assert.match(resMat.error, /inválida|densidade|deslocamento/i)
})

test('G10.3 - Restauração isola aceite físico: material importado nunca é promovido a tested_ok', () => {
  const pkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T00:00:00Z',
    app: 'niimbot-b1-label-studio',
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
    materialConfigs: [
      {
        id: 'mat-remote-1',
        name: 'Configuração Aprovada em Outro Aparelho',
        profile_id: 'simple-50x30',
        density: 3,
        offset_x_dots: 0,
        offset_y_dots: 0,
        origin: 'local_created',
        test_status: 'tested_ok', // Aprovado remotamente
        created_at: '2026-10-26T00:00:00Z',
        updated_at: '2026-10-26T00:00:00Z',
      },
    ],
  }

  const currentSnapshot = {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
    materialConfigs: [],
  }

  // Modo replace
  const payloadReplace = prepareRestorePayload(pkg, currentSnapshot, { mode: 'replace' })
  assert.equal(payloadReplace.materialConfigs.length, 1)
  assert.equal(payloadReplace.materialConfigs[0].origin, 'imported_package')
  // Regra E15 / G10.3: O status DEVE ser rebaixado para untested no dispositivo atual
  assert.equal(payloadReplace.materialConfigs[0].test_status, 'untested')

  // Modo add-copies com colisão de nome
  const snapshotWithExisting = {
    ...currentSnapshot,
    materialConfigs: [
      {
        id: 'mat-local-1',
        name: 'Configuração Aprovada em Outro Aparelho',
        profile_id: 'simple-50x30',
        density: 3,
        offset_x_dots: 0,
        offset_y_dots: 0,
        origin: 'default',
        test_status: 'tested_ok',
        created_at: '2026-10-24T00:00:00Z',
        updated_at: '2026-10-24T00:00:00Z',
      },
    ],
  }

  const payloadCopies = prepareRestorePayload(pkg, snapshotWithExisting, { mode: 'add-copies' })
  assert.equal(payloadCopies.materialConfigs.length, 1)
  assert.equal(payloadCopies.materialConfigs[0].name, 'Configuração Aprovada em Outro Aparelho (Cópia 1)')
  assert.equal(payloadCopies.materialConfigs[0].origin, 'imported_package')
  assert.equal(payloadCopies.materialConfigs[0].test_status, 'untested')
})

test('G10.3 - Retrocompatibilidade: pacotes legados sem materialConfigs restauram normalmente', () => {
  const legacyPkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-24T00:00:00Z',
    app: 'niimbot-b1-label-studio',
    templates: [
      {
        id: 'tpl-leg',
        name: 'Modelo Legado G7',
        label_profile: 'simple-50x30',
        display_orientation: 'landscape',
        mode: 'canvas',
        canvas_json: '{}',
        variables: [],
      },
    ],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: {},
    // Sem chave materialConfigs
  }

  const validation = validateBackupForRestore(legacyPkg)
  assert.equal(validation.valid, true)

  const payload = prepareRestorePayload(legacyPkg, {
    templates: [],
    drafts: [],
    personalIcons: [],
    templateVersions: [],
    settings: [],
    printHistory: [],
    materialConfigs: [],
  }, { mode: 'add-copies' })

  assert.equal(payload.templates.length, 1)
  assert.equal(payload.materialConfigs.length, 0)
})
