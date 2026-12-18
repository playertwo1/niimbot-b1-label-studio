import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/types/template-version.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const {
  calculateVersionsStorageBytes,
  countCanvasJsonObjects,
  createVersionSnapshot,
  isSameVersionContent,
  reconstructTemplateFromVersion,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const baseTemplate = {
  id: 'tpl-abc-123',
  name: 'Etiqueta Caixa',
  label_profile: 'simple-50x30',
  mode: 'canvas',
  display_orientation: 'landscape',
  density: 3,
  corner_style: 'rect',
  canvas_json: JSON.stringify([{ id: 'text-1', type: 'text', text: 'Caixa de Ferramentas' }]),
  html: null,
  variables: [{ name: 'codigo', type: 'text' }],
  variable_text: { codigo: 'CX-01' },
  print_rows: [{ codigo: 'CX-01' }, { codigo: 'CX-02' }],
  category: 'Armazém',
  favorite: true,
  created_at: '2026-10-26T10:00:00.000Z',
  updated_at: '2026-10-26T10:00:00.000Z',
}

test('isSameVersionContent detecta igualdade estrita de conteúdo', () => {
  assert.equal(isSameVersionContent(baseTemplate, baseTemplate), true)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, name: '  Etiqueta Caixa  ' }), true)
})

test('isSameVersionContent detecta alterações em nome, perfil, modo, canvas e variáveis', () => {
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, name: 'Outro Nome' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, label_profile: 'double-30x15' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, mode: 'html' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, density: 1 }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, corner_style: 'rounded' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, canvas_json: '[]' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, variables: [] }), false)
})

test('createVersionSnapshot cria versão imutável e isolada do modelo', () => {
  const version = createVersionSnapshot(baseTemplate, 1, 'save', 'vs-001')

  assert.equal(version.id, 'vs-001')
  assert.equal(version.template_id, 'tpl-abc-123')
  assert.equal(version.version_number, 1)
  assert.equal(version.name, 'Etiqueta Caixa')
  assert.equal(version.label_profile, 'simple-50x30')
  assert.equal(version.mode, 'canvas')
  assert.equal(version.reason, 'save')
  assert.ok(Date.parse(version.created_at) > 0)

  // Verifica isolamento (mutação posterior no template não afeta a versão)
  baseTemplate.variables.push({ name: 'lote', type: 'text' })
  assert.equal(version.variables?.length, 1)
  baseTemplate.variables.pop() // restaura
})

test('reconstructTemplateFromVersion reconstrói modelo fielmente a partir do snapshot', () => {
  const version = createVersionSnapshot(baseTemplate, 2, 'restore', 'vs-002')
  const restored = reconstructTemplateFromVersion(version, baseTemplate)

  assert.equal(restored.id, baseTemplate.id)
  assert.equal(restored.name, baseTemplate.name)
  assert.equal(restored.canvas_json, baseTemplate.canvas_json)
  assert.equal(restored.label_profile, baseTemplate.label_profile)
  assert.deepEqual(restored.variables, baseTemplate.variables)
  assert.equal(restored.category, 'Armazém')
})

test('calcula uso de armazenamento em bytes para versões', () => {
  const v1 = createVersionSnapshot(baseTemplate, 1, 'save', 'vs-001')
  const v2 = createVersionSnapshot({ ...baseTemplate, name: 'V2' }, 2, 'save', 'vs-002')

  const bytes = calculateVersionsStorageBytes([v1, v2])
  assert.ok(bytes > 200)
})

test('countCanvasJsonObjects conta nós em snapshots { version: 1, nodes } e arrays legados sem lançar erro', () => {
  assert.equal(
    countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }] })),
    3
  )
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: [] })), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify([{ id: 'legacy-1' }, { id: 'legacy-2' }])), 2)
  assert.equal(countCanvasJsonObjects('[]'), 0)

  // Invalid, empty, or unexpected shapes return 0 without throwing
  assert.equal(countCanvasJsonObjects(null), 0)
  assert.equal(countCanvasJsonObjects(undefined), 0)
  assert.equal(countCanvasJsonObjects(''), 0)
  assert.equal(countCanvasJsonObjects('{malformed json'), 0)
  assert.equal(countCanvasJsonObjects('null'), 0)
  assert.equal(countCanvasJsonObjects('123'), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1 })), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: 'invalid' })), 0)
})

test('TemplateVersionsModal usa contagem segura, oculta estado vazio em erro, exibe retry e rótulos em pt-BR', async () => {
  const modalSource = await readFile(
    new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url),
    'utf8'
  )

  // Safe canvas_json counting
  assert.match(modalSource, /countCanvasJsonObjects\(v\.canvas_json\)/)
  assert.doesNotMatch(modalSource, /JSON\.parse\(v\.canvas_json\)/)

  // Error and empty state exclusivity + retry button inside role="alert"
  assert.match(modalSource, /!loading && !error && versions\.length === 0/)
  assert.match(
    modalSource,
    /role="alert"[\s\S]*?onClick=\{\(\) => void loadVersions\(\)\}[\s\S]*?\{ptBR\.history\.retry\}/
  )

  // Localized pt-BR copy, date formatting, and human-readable metadata labels
  assert.doesNotMatch(modalSource, /<strong>Save<\/strong>/)
  assert.match(modalSource, /<strong>\{ptBR\.common\.save\}<\/strong>/)
  assert.match(modalSource, /toLocaleString\('pt-BR'\)/)
  assert.match(modalSource, /formatLabelProfileName\(v\.label_profile\)/)
  assert.match(modalSource, /MODE_LABELS\[v\.mode\]/)
  assert.match(modalSource, /formatDisplayOrientation\(v\.display_orientation\)/)
  assert.match(modalSource, /CORNER_STYLE_LABELS\[v\.corner_style\]/)

  // Modal close lock while restore/delete is busy
  assert.match(modalSource, /<Modal[\s\S]*?canClose=\{!actionBusy\}/)
})
