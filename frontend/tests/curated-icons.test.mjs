import test from 'node:test'
import assert from 'node:assert/strict'
import { CURATED_ICONS } from '../src/data/curated-icons.ts'
import { sanitizeSvgIcon } from '../src/lib/svg-icon.ts'

test('CURATED_ICONS: acervo possui ícones térmicos válidos e categorizados', () => {
  assert.ok(Array.isArray(CURATED_ICONS))
  assert.ok(CURATED_ICONS.length >= 300, `Esperava pelo menos 300 ícones curados, obteve ${CURATED_ICONS.length}`)

  const idSet = new Set()
  const expectedCategories = new Set([
    'Cozinha',
    'Organização',
    'Eletrônicos',
    'Comércio',
    'Oficina',
    'Rede',
    'Logística',
    'Saúde',
    'Escritório',
  ])

  for (const icon of CURATED_ICONS) {
    assert.ok(typeof icon.id === 'string' && icon.id.length > 2, `ID inválido: ${icon.id}`)
    assert.ok(!idSet.has(icon.id), `ID duplicado detectado: ${icon.id}`)
    idSet.add(icon.id)

    assert.ok(typeof icon.name === 'string' && icon.name.trim().length > 0, `Nome inválido em ${icon.id}`)
    assert.ok(expectedCategories.has(icon.category), `Categoria inesperada: ${icon.category} em ${icon.id}`)
    assert.ok(Array.isArray(icon.keywords) && icon.keywords.length > 0, `Sem palavras-chave em ${icon.id}`)
    assert.ok(['Lucide', 'Tabler', 'Material'].includes(icon.source), `Fonte inválida em ${icon.id}`)

    // Validação estrita de SVG conforme o sanitizador oficial do projeto (G10.2)
    const check = sanitizeSvgIcon(icon.svg)
    assert.equal(check.valid, true, `SVG inválido ou rejeitado em ${icon.id}: ${check.error}`)
    assert.ok(icon.svg.startsWith('<svg'), `SVG não inicia com tag <svg em ${icon.id}`)
    assert.ok(icon.svg.includes('viewBox="0 0 24 24"'), `viewBox padrão 24x24 ausente em ${icon.id}`)
  }
})

test('CURATED_ICONS: distribuição cobre todas as 9 categorias essenciais', () => {
  const counts = new Map()
  for (const icon of CURATED_ICONS) {
    counts.set(icon.category, (counts.get(icon.category) || 0) + 1)
  }

  const expectedCategories = [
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

  for (const cat of expectedCategories) {
    const count = counts.get(cat) || 0
    assert.ok(count >= 30, `Categoria ${cat} possui poucos ícones: ${count}`)
  }
})
