import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../../..')
const fixturesDir = resolve(here, '../tests/fixtures')

const backupMod = await import(pathToFileURL(resolve(repoRoot, 'frontend/src/lib/backup.ts')).href)
const restoreMod = await import(pathToFileURL(resolve(repoRoot, 'frontend/src/lib/restore.ts')).href)
const tvMod = await import(
  pathToFileURL(resolve(repoRoot, 'frontend/src/types/template-version.ts')).href
)
const materialMod = await import(
  pathToFileURL(resolve(repoRoot, 'frontend/src/types/material.ts')).href
)
const starterMod = await import(
  pathToFileURL(resolve(repoRoot, 'frontend/src/data/starter-templates.ts')).href
)
const curatedIconsMod = await import(
  pathToFileURL(resolve(repoRoot, 'frontend/src/data/curated-icons.ts')).href
)

const { createBackupPackage, validateBackupPackage } = backupMod
const { validateBackupForRestore } = restoreMod
const { createVersionSnapshot } = tvMod
const { DEFAULT_MATERIAL_CONFIGS } = materialMod
const { starterTemplates } = starterMod
const { CURATED_ICONS } = curatedIconsMod

const SYNTHETIC_1X1_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const SYNTHETIC_2X2_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR42mP8z8AARAwMDAwAAgAB/gE8LAAAAABJRU5ErkJggg=='

function makeStarter(id, overrideId, createdAt, updatedAt, extra = {}) {
  const found = starterTemplates.find((s) => s.id === id)
  if (!found) {
    throw new Error(`Starter template not found: ${id}`)
  }
  return {
    id: overrideId,
    ...structuredClone(found.content),
    created_at: createdAt,
    updated_at: updatedAt,
    ...extra,
  }
}

function makeCuratedSvg(id) {
  const icon = CURATED_ICONS.find((i) => i.id === id)
  if (!icon) {
    throw new Error(`Curated icon not found: ${id}`)
  }
  return icon.svg
}

function assertValid(pkg, label) {
  const v1 = validateBackupPackage(pkg)
  if (!v1.valid) {
    throw new Error(`${label} failed validateBackupPackage: ${v1.error}`)
  }
  const v2 = validateBackupForRestore(pkg)
  if (!v2.valid) {
    throw new Error(`${label} failed validateBackupForRestore: ${v2.error}`)
  }
}

async function main() {
  await mkdir(fixturesDir, { recursive: true })

  // ---------------------------------------------------------------------------
  // Fixture 1: Rich canvas templates (3 profiles), versions, B1 personal icons,
  // drafts, material configs, relay URL, starter favorites, and print history.
  // ---------------------------------------------------------------------------
  const tpl1 = makeStarter(
    'starter-pantry',
    'syn-tpl-pantry-01',
    '2026-11-20T09:00:00.000Z',
    '2026-11-20T09:15:00.000Z',
    {
      name: 'Despensa Sintética 50x30',
      favorite: true,
      material_config_id: 'mat-default-thermal-50x30',
      variables: [{ name: 'item', type: 'text', default: 'ARROZ' }],
      print_rows: [{ item: 'ARROZ' }, { item: 'FEIJAO' }],
      variable_text: 'item\nARROZ\nFEIJAO',
    },
  )

  const tpl2 = {
    id: 'syn-tpl-cable-02',
    name: 'Cabo Rede Rack A',
    mode: 'canvas',
    canvas_json: JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'cab-rect',
          type: 'rect',
          x: 16,
          y: 16,
          width: 608,
          height: 208,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 3,
        },
        {
          id: 'cab-txt',
          type: 'text',
          x: 32,
          y: 80,
          width: 260,
          height: 60,
          heightMode: 'manual',
          verticalAlign: 'middle',
          rotation: 0,
          text: 'PORTA {{porta}}',
          fontSize: 24,
          fontStyle: 'bold',
          fontFamily: 'Arial',
          align: 'center',
          fill: '#000000',
        },
      ],
    }),
    html: null,
    variables: [{ name: 'porta', type: 'text', default: 'ETH-01' }],
    label_profile: 'cable-40x30',
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 4,
    print_rows: [{ porta: 'ETH-01' }],
    variable_text: 'porta\nETH-01',
    category: 'Cabos',
    favorite: false,
    material_config_id: 'mat-default-cable-40x30',
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:05:00.000Z',
  }

  const ver1a = createVersionSnapshot(
    { ...tpl1, name: 'Despensa Sintética Rascunho' },
    1,
    'save',
    'syn-ver-01a',
  )
  ver1a.created_at = '2026-11-20T09:05:00.000Z'
  const ver1b = createVersionSnapshot(tpl1, 2, 'manual', 'syn-ver-01b')
  ver1b.created_at = '2026-11-20T09:15:00.000Z'

  const snapshot1 = {
    templates: [tpl1, tpl2],
    drafts: [
      {
        id: tpl1.id,
        data: { name: 'Despensa Sintética 50x30 (Editando)', density: 4 },
        updated_at: '2026-11-20T09:30:00.000Z',
      },
    ],
    personalIcons: [
      {
        id: 'syn-icon-png-01',
        name: 'Caixa Sintética PNG',
        categories: ['Armazém', 'Caixas'],
        favorite: true,
        originalPng: SYNTHETIC_1X1_PNG,
        sourceFormat: 'png',
        width: 64,
        height: 64,
        source: 'chatgpt-manual',
        generation: {
          description: 'caixa simples de armazenamento',
          style: 'silhueta',
          simplification: 'alta',
          variation: 1,
          prompt: 'minimalist storage box silhouette black and white',
        },
        processingParameters: {
          crop: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 },
          threshold: 136,
          thickening: 1,
        },
        createdAt: '2026-11-20T08:00:00.000Z',
        updatedAt: '2026-11-20T08:10:00.000Z',
      },
    ],
    templateVersions: [ver1a, ver1b],
    materialConfigs: structuredClone(DEFAULT_MATERIAL_CONFIGS),
    settings: [
      {
        key: 'starter_favorite_template_keys',
        value: JSON.stringify(['starter-pantry', 'starter-cable']),
      },
      { key: 'lastTemplateId', value: tpl1.id },
      { key: 'backendUrl', value: 'http://127.0.0.1:8000' },
      { key: 'transientUiState', value: 'must-not-be-exported' },
    ],
    printHistory: [
      {
        id: 'syn-job-01',
        template_id: tpl1.id,
        printed_at: '2026-11-20T09:40:00.000Z',
        variables_used: { item: 'ARROZ' },
        bitmap_png_b64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        printer_name: 'NIIMBOT B1 (Synthetic)',
        success: true,
        error: null,
      },
    ],
  }

  const pkg1 = createBackupPackage(snapshot1, {
    includePrintHistory: true,
    includeRelayUrl: true,
  })
  pkg1.exportedAt = '2026-11-20T12:00:00.000Z'
  assertValid(pkg1, 'ts_backup_01')
  await writeFile(
    resolve(fixturesDir, 'ts_backup_01_canvas_versions_icons.json'),
    JSON.stringify(pkg1, null, 2),
    'utf8',
  )

  // ---------------------------------------------------------------------------
  // Fixture 2: HTML mode templates + double-30x15 + SVG personal icons +
  // tested_ok local material config (to exercise E15 demotion on restore).
  // ---------------------------------------------------------------------------
  const tplHtml = {
    id: 'syn-tpl-html-01',
    name: 'Tabela Lote HTML',
    mode: 'html',
    canvas_json: null,
    html: '<div style="width:400px;height:240px;font-family:Arial;padding:12px;"><table><tr><td><b>LOTE:</b></td><td>{{lote}}</td></tr><tr><td><b>VAL:</b></td><td>{{val}}</td></tr></table></div>',
    variables: [
      { name: 'lote', type: 'text', default: 'L26-01' },
      { name: 'val', type: 'text', default: '2027-06' },
    ],
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    corner_style: 'rounded',
    density: 3,
    print_rows: [{ lote: 'L26-01', val: '2027-06' }],
    variable_text: 'lote,val\nL26-01,2027-06',
    category: 'Documentos',
    favorite: true,
    material_config_id: 'syn-mat-vinyl-01',
    created_at: '2026-11-21T10:00:00.000Z',
    updated_at: '2026-11-21T10:30:00.000Z',
  }

  const tplDouble = {
    id: 'syn-tpl-double-02',
    name: 'Dupla 30x15 Sintética',
    mode: 'canvas',
    canvas_json: JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'd-1',
          type: 'text',
          x: 16,
          y: 24,
          width: 208,
          height: 60,
          heightMode: 'manual',
          verticalAlign: 'middle',
          rotation: 0,
          text: 'METADE A',
          fontSize: 22,
          fontStyle: 'bold',
          fontFamily: 'Arial',
          align: 'center',
          fill: '#000000',
        },
      ],
    }),
    html: null,
    variables: [],
    label_profile: 'double-30x15',
    display_orientation: 'portrait',
    corner_style: 'rect',
    density: 5,
    print_rows: [],
    variable_text: null,
    category: 'Outros',
    favorite: false,
    material_config_id: null,
    created_at: '2026-11-21T11:00:00.000Z',
    updated_at: '2026-11-21T11:00:00.000Z',
  }

  const verHtml1 = createVersionSnapshot(tplHtml, 1, 'save', 'syn-ver-html-1')
  verHtml1.created_at = '2026-11-21T10:00:00.000Z'
  const verHtml2 = createVersionSnapshot(
    { ...tplHtml, density: 4, name: 'Tabela Lote HTML Rev2' },
    2,
    'restore',
    'syn-ver-html-2',
  )
  verHtml2.created_at = '2026-11-21T10:30:00.000Z'

  const snapshot2 = {
    templates: [tplHtml, tplDouble],
    drafts: [
      {
        id: tplHtml.id,
        data: { html: '<div>rascunho</div>' },
        updated_at: '2026-11-21T10:45:00.000Z',
      },
    ],
    personalIcons: [
      {
        id: 'syn-icon-svg-01',
        name: 'Xícara Vetorial',
        categories: ['Cozinha'],
        favorite: false,
        originalPng: SYNTHETIC_2X2_PNG,
        originalSvg: makeCuratedSvg('food-coffee'),
        sourceFormat: 'svg',
        width: 24,
        height: 24,
        source: 'local',
        processingParameters: {
          crop: { x: 0, y: 0, width: 1, height: 1 },
          threshold: 128,
          thickening: 2,
        },
        createdAt: '2026-11-21T08:00:00.000Z',
        updatedAt: '2026-11-21T08:00:00.000Z',
      },
    ],
    templateVersions: [verHtml1, verHtml2],
    materialConfigs: [
      {
        id: 'syn-mat-vinyl-01',
        name: 'Vinil Sintético Calibrado',
        profile_id: 'simple-50x30',
        density: 4,
        offset_x_dots: 4,
        offset_y_dots: -8,
        notes: 'Fixture sintética sem dados pessoais.',
        origin: 'local_created',
        test_status: 'tested_ok',
        created_at: '2026-11-21T09:00:00.000Z',
        updated_at: '2026-11-21T09:10:00.000Z',
      },
    ],
    settings: [{ key: 'lastTemplateId', value: tplHtml.id }],
    printHistory: [
      {
        id: 'syn-job-html-01',
        template_id: tplHtml.id,
        printed_at: '2026-11-21T10:50:00.000Z',
        variables_used: { lote: 'L26-01', val: '2027-06' },
        bitmap_png_b64: null,
        printer_name: 'NIIMBOT B1 (Synthetic)',
        success: false,
        error: 'Tampa aberta (simulado)',
      },
    ],
  }

  const pkg2 = createBackupPackage(snapshot2, {
    includePrintHistory: true,
    includeRelayUrl: false,
  })
  pkg2.exportedAt = '2026-11-21T12:00:00.000Z'
  assertValid(pkg2, 'ts_backup_02')
  await writeFile(
    resolve(fixturesDir, 'ts_backup_02_html_and_svg_icons.json'),
    JSON.stringify(pkg2, null, 2),
    'utf8',
  )

  // ---------------------------------------------------------------------------
  // Fixture 3: Legacy/minimal package (omitting optional fields + mixed template
  // fields + colliding names/IDs with Fixture 1 for AddCopies collision testing).
  // ---------------------------------------------------------------------------
  const tplLegacy = {
    id: 'syn-tpl-pantry-01',
    name: 'Despensa Sintética 50x30',
    mode: 'canvas',
    canvas_json: '[]',
    html: null,
    variables: [],
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 2,
    print_rows: [],
    variable_text: null,
    created_at: '2026-11-22T08:00:00.000Z',
    updated_at: '2026-11-22T08:00:00.000Z',
  }

  const snapshot3 = {
    templates: [tplLegacy],
    drafts: [],
    personalIcons: [
      {
        id: 'syn-icon-png-01',
        name: 'Caixa Sintética PNG',
        categories: ['Outros'],
        favorite: false,
        originalPng: SYNTHETIC_1X1_PNG,
        width: 1,
        height: 1,
        source: 'local',
        processingParameters: {
          threshold: 128,
          thickening: 0,
        },
        createdAt: '2026-11-22T08:00:00.000Z',
        updatedAt: '2026-11-22T08:00:00.000Z',
      },
    ],
    templateVersions: [
      {
        id: 'syn-ver-leg-1',
        template_id: tplLegacy.id,
        version_number: 1,
        name: tplLegacy.name,
        label_profile: tplLegacy.label_profile,
        mode: tplLegacy.mode,
        display_orientation: tplLegacy.display_orientation,
        density: tplLegacy.density,
        corner_style: tplLegacy.corner_style,
        canvas_json: '[]',
        created_at: '2026-11-22T08:00:00.000Z',
        reason: 'save',
      },
    ],
    settings: [],
    printHistory: [],
    materialConfigs: [],
  }

  const pkg3 = createBackupPackage(snapshot3, {
    includePrintHistory: false,
    includeRelayUrl: false,
  })
  // Simulate legacy package without materialConfigs key
  delete pkg3.materialConfigs
  pkg3.exportedAt = '2026-11-22T12:00:00.000Z'
  assertValid(pkg3, 'ts_backup_03')
  await writeFile(
    resolve(fixturesDir, 'ts_backup_03_legacy_minimal_and_collisions.json'),
    JSON.stringify(pkg3, null, 2),
    'utf8',
  )

  console.log('Generated 3 synthetic TS backup fixtures successfully in', fixturesDir)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
