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
const rendererMod = await loadTsModule('../src/lib/label-renderer.ts')

const {
  validateMaterialConfig,
  cloneMaterialConfig,
  DEFAULT_MATERIAL_CONFIGS,
  MIN_OFFSET_X_DOTS,
  MAX_OFFSET_X_DOTS,
  MIN_OFFSET_Y_DOTS,
  MAX_OFFSET_Y_DOTS,
  B1_MAX_PRINT_WIDTH_DOTS,
} = materialMod

const { prepareBitmapForB1, B1_MAX_PRINT_WIDTH } = rendererMod

test('G10.1 - Validação de configuração de material: limites e regras', () => {
  const valid = {
    name: 'Papel Couchê Adesivo 50x30',
    profile_id: 'simple-50x30',
    density: 3,
    offset_x_dots: 4,
    offset_y_dots: -2,
    notes: 'Bobina de amostra do fabricante X',
    test_status: 'untested',
  }

  const res1 = validateMaterialConfig(valid, ['simple-50x30', 'cable-40x30'])
  assert.equal(res1.valid, true)
  assert.equal(res1.errors.length, 0)

  // Nome vazio
  const resEmptyName = validateMaterialConfig({ ...valid, name: '   ' })
  assert.equal(resEmptyName.valid, false)
  assert.match(resEmptyName.errors[0], /nome do material é obrigatório/i)

  // Nome muito longo (> 80 caracteres)
  const resLongName = validateMaterialConfig({ ...valid, name: 'A'.repeat(81) })
  assert.equal(resLongName.valid, false)
  assert.match(resLongName.errors[0], /não pode exceder 80 caracteres/i)

  // Perfil desconhecido
  const resUnknownProfile = validateMaterialConfig({ ...valid, profile_id: 'perfil-inexistente' }, ['simple-50x30'])
  assert.equal(resUnknownProfile.valid, false)
  assert.match(resUnknownProfile.errors[0], /desconhecido/i)

  // Densidade inválida (<1 ou >5 ou float)
  assert.equal(validateMaterialConfig({ ...valid, density: 0 }).valid, false)
  assert.equal(validateMaterialConfig({ ...valid, density: 6 }).valid, false)
  assert.equal(validateMaterialConfig({ ...valid, density: 3.5 }).valid, false)

  // Offsets fora dos limites físicos
  assert.equal(validateMaterialConfig({ ...valid, offset_x_dots: MIN_OFFSET_X_DOTS - 1 }).valid, false)
  assert.equal(validateMaterialConfig({ ...valid, offset_x_dots: MAX_OFFSET_X_DOTS + 1 }).valid, false)
  assert.equal(validateMaterialConfig({ ...valid, offset_y_dots: MIN_OFFSET_Y_DOTS - 1 }).valid, false)
  assert.equal(validateMaterialConfig({ ...valid, offset_y_dots: MAX_OFFSET_Y_DOTS + 1 }).valid, false)

  // Status inválido
  assert.equal(validateMaterialConfig({ ...valid, test_status: 'aprovado_sem_teste' }).valid, false)

  // Tipo de mídia B1: aceita 1 (Gap), 2 (Marca preta), 5 (Transparente) e undefined (legado)
  assert.equal(validateMaterialConfig({ ...valid, label_type: 1 }).valid, true)
  assert.equal(validateMaterialConfig({ ...valid, label_type: 2 }).valid, true)
  assert.equal(validateMaterialConfig({ ...valid, label_type: 5 }).valid, true)
  assert.equal(validateMaterialConfig({ ...valid, label_type: undefined }).valid, true)

  // Tipo de mídia B1 inválido é rejeitado
  for (const invalidType of [0, 3, 4, 6, -1, 1.5, '2', null]) {
    const resInvalidMedia = validateMaterialConfig({ ...valid, label_type: invalidType })
    assert.equal(resInvalidMedia.valid, false, `label_type=${String(invalidType)} deve ser rejeitado`)
    assert.match(resInvalidMedia.errors[0], /tipo de mídia B1/i)
  }
})

test('G10.1 - Isolamento de status de teste: duplicação nunca herda tested_ok', () => {
  const approvedMaterial = {
    id: 'mat-test-01',
    name: 'Papel Térmico Medido G1.3',
    profile_id: 'simple-50x30',
    label_type: 5,
    density: 3,
    offset_x_dots: 0,
    offset_y_dots: 0,
    notes: 'Calibrado no teste físico de impressão',
    origin: 'local_created',
    test_status: 'tested_ok',
    created_at: '2026-10-24T00:00:00Z',
    updated_at: '2026-10-24T00:00:00Z',
  }

  const cloned = cloneMaterialConfig(approvedMaterial)
  assert.notEqual(cloned.id, approvedMaterial.id)
  assert.equal(cloned.name, 'Cópia de Papel Térmico Medido G1.3')
  // Regra estrita E15: clonar ou trocar de material NUNCA herda aceite físico
  assert.equal(cloned.test_status, 'untested')
  assert.equal(cloned.origin, 'local_created')
  assert.equal(cloned.offset_x_dots, 0)
  assert.equal(cloned.density, 3)
  assert.equal(cloned.label_type, 5)
})

test('G10.1 - Limites transversais B1: janela de 384 pontos é preservada com offsets', () => {
  assert.equal(B1_MAX_PRINT_WIDTH_DOTS, 384)
  assert.equal(B1_MAX_PRINT_WIDTH, 384)

  const width = 400
  const height = 240
  const bitmap = new Uint8Array(width * height)
  // Fill all with black (0)
  bitmap.fill(0)

  // Offset 0 (padrão)
  const prep0 = prepareBitmapForB1(bitmap, width, height, 'top', { offsetTransverseDots: 0 })
  assert.equal(prep0.width, 384)
  assert.equal(prep0.height, 240)
  assert.equal(prep0.bitmap.length, 384 * 240)

  // Offset X positivo (+8 pontos transversais)
  const prepPlus8 = prepareBitmapForB1(bitmap, width, height, 'top', { offsetTransverseDots: 8 })
  assert.equal(prepPlus8.width, 384)
  assert.equal(prepPlus8.height, 240)

  // Offset X negativo (-8 pontos transversais)
  const prepMinus8 = prepareBitmapForB1(bitmap, width, height, 'top', { offsetTransverseDots: -8 })
  assert.equal(prepMinus8.width, 384)
  assert.equal(prepMinus8.height, 240)

  // Direção 'left' (etiqueta vertical / retrato)
  const prepLeft = prepareBitmapForB1(bitmap, width, height, 'left', { offsetTransverseDots: 4 })
  assert.equal(prepLeft.width, width)
  assert.equal(prepLeft.height, 240)
  assert.equal(prepLeft.bitmap.length, width * 240)
})

test('G10.1 - Materiais padrão incluem perfil 50x30 calibrado e tipo cabo 40x30', () => {
  assert.ok(DEFAULT_MATERIAL_CONFIGS.length >= 2)

  const p50x30 = DEFAULT_MATERIAL_CONFIGS.find((m) => m.profile_id === 'simple-50x30')
  assert.ok(p50x30)
  assert.equal(p50x30.test_status, 'tested_ok') // G1.3 calibração física realizada
  assert.equal(p50x30.density, 3)
  assert.equal(p50x30.offset_x_dots, 0)
  assert.equal(p50x30.offset_y_dots, 0)

  const cable = DEFAULT_MATERIAL_CONFIGS.find((m) => m.profile_id === 'cable-40x30')
  assert.ok(cable)
  assert.equal(cable.test_status, 'untested') // Material cabo ainda não testado no aparelho
})
