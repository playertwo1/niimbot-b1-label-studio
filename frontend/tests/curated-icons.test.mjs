import test from 'node:test'
import assert from 'node:assert/strict'
import { CURATED_ICONS } from '../src/data/curated-icons.ts'
import { sanitizeSvgIcon } from '../src/lib/svg-icon.ts'

const NEW_CATEGORIES = [
  'Festas',
  'Pets',
  'Casa e Limpeza',
  'Escola',
  'Beleza',
  'Plantas',
]

const EXISTING_CATEGORIES = [
  'Cozinha',
  'Organização',
  'Eletrônicos',
  'Comércio',
  'Oficina',
  'Rede',
  'Logística',
  'Saúde',
  'Escritório',
]

test('CURATED_ICONS: acervo possui ícones térmicos válidos e categorizados', () => {
  assert.ok(Array.isArray(CURATED_ICONS))
  assert.ok(CURATED_ICONS.length >= 510, `Esperava pelo menos 510 ícones, obteve ${CURATED_ICONS.length}`)

  const idSet = new Set()
  const existingSvgSet = new Set(CURATED_ICONS.filter(icon => !icon.id.startsWith('extra-')).map(icon => icon.svg))
  const extraSvgSet = new Set()
  const expectedCategories = new Set([...NEW_CATEGORIES, ...EXISTING_CATEGORIES])

  for (const icon of CURATED_ICONS) {
    assert.ok(typeof icon.id === 'string' && icon.id.length > 2, `ID inválido: ${icon.id}`)
    assert.ok(!idSet.has(icon.id), `ID duplicado detectado: ${icon.id}`)
    idSet.add(icon.id)

    if (icon.id.startsWith('extra-')) {
      assert.ok(!existingSvgSet.has(icon.svg), `SVG novo duplica um ícone existente em ${icon.id}`)
      assert.ok(!extraSvgSet.has(icon.svg), `SVG novo duplicado em ${icon.id}`)
      extraSvgSet.add(icon.svg)
    }

    assert.ok(typeof icon.name === 'string' && icon.name.trim().length > 0, `Nome inválido em ${icon.id}`)
    assert.ok(expectedCategories.has(icon.category), `Categoria inesperada: ${icon.category} em ${icon.id}`)
    assert.ok(Array.isArray(icon.keywords) && icon.keywords.length > 0, `Sem palavras-chave em ${icon.id}`)
    assert.ok(['Lucide', 'Tabler', 'Material'].includes(icon.source), `Fonte inválida em ${icon.id}`)
    assert.ok(!icon.svg.includes('<!--'), `Comentário presente no SVG de ${icon.id}`)

    if (icon.id.startsWith('extra-')) {
      assert.ok(icon.keywords.length >= 4 && icon.keywords.length <= 8, `Quantidade de keywords inválida em ${icon.id}`)
      for (const keyword of icon.keywords) {
        assert.ok(!['icone', 'desenho', 'etiqueta'].includes(keyword), `Keyword genérica em ${icon.id}: ${keyword}`)
        assert.match(keyword, /^[a-z0-9]+$/, `Keyword deve estar sem acento e em minúsculas em ${icon.id}: ${keyword}`)
      }
    }

    const check = sanitizeSvgIcon(icon.svg)
    assert.equal(check.valid, true, `SVG inválido ou rejeitado em ${icon.id}: ${check.error}`)
    assert.ok(icon.svg.startsWith('<svg'), `SVG não inicia com tag <svg em ${icon.id}`)
    assert.ok(icon.svg.includes('viewBox="0 0 24 24"'), `viewBox padrão 24x24 ausente em ${icon.id}`)
  }
})

test('CURATED_ICONS: distribuição atende às metas por categoria', () => {
  const counts = new Map()
  for (const icon of CURATED_ICONS) {
    counts.set(icon.category, (counts.get(icon.category) || 0) + 1)
  }

  for (const category of NEW_CATEGORIES) {
    const count = counts.get(category) || 0
    assert.ok(count >= 22, `Categoria nova ${category} possui poucos ícones: ${count}`)
  }

  for (const category of EXISTING_CATEGORIES) {
    const count = counts.get(category) || 0
    assert.ok(count >= 30, `Categoria existente ${category} possui poucos ícones: ${count}`)
  }
})
