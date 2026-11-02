import test from 'node:test'
import assert from 'node:assert/strict'
import { starterTemplates } from '../src/data/starter-templates.ts'

test('starterTemplates: catálogo possui modelos completos e categorias válidas', () => {
  assert.ok(Array.isArray(starterTemplates))
  assert.ok(starterTemplates.length >= 15, `Esperava pelo menos 15 templates, obteve ${starterTemplates.length}`)

  const ids = new Set()
  const expectedCategories = new Set([
    'Cozinha',
    'Organização',
    'Comércio',
    'Eletrônicos',
    'Escritório',
    'Rede',
    'Oficina',
    'Logística',
    'Saúde',
  ])

  for (const starter of starterTemplates) {
    assert.ok(typeof starter.id === 'string' && starter.id.startsWith('starter-'), `ID inválido: ${starter.id}`)
    assert.ok(!ids.has(starter.id), `ID duplicado detectado: ${starter.id}`)
    ids.add(starter.id)

    assert.ok(typeof starter.name === 'string' && starter.name.trim().length > 0, `Nome inválido em ${starter.id}`)
    assert.ok(expectedCategories.has(starter.category), `Categoria inesperada: ${starter.category} em ${starter.id}`)
    assert.ok(typeof starter.description === 'string' && starter.description.trim().length > 0, `Descrição vazia em ${starter.id}`)

    assert.equal(starter.content.mode, 'canvas')
    assert.equal(starter.content.label_profile, 'simple-50x30')
    assert.ok(starter.content.canvas_json, `canvas_json ausente em ${starter.id}`)
  }
})

test('starterTemplates: geometria dos nós respeita a janela útil do B1 (384 dots / 50x30 mm)', () => {
  for (const starter of starterTemplates) {
    const parsed = JSON.parse(starter.content.canvas_json)
    assert.equal(parsed.version, 1)
    assert.ok(Array.isArray(parsed.nodes) && parsed.nodes.length > 0, `Nós vazios em ${starter.id}`)

    for (const node of parsed.nodes) {
      assert.ok(typeof node.id === 'string' && node.id.length > 0, `Node sem ID em ${starter.id}`)
      assert.ok(['text', 'rect', 'line', 'circle'].includes(node.type), `Tipo inválido ${node.type} em ${starter.id}`)

      // Margens do B1: x=8..391, y=0..239
      assert.ok(node.x >= 8, `Nó ${node.id} em ${starter.id} x < 8 (${node.x})`)
      assert.ok(node.y >= 0, `Nó ${node.id} em ${starter.id} y < 0 (${node.y})`)

      if (node.type === 'text' || node.type === 'rect') {
        assert.ok(Number.isFinite(node.width) && node.width > 0, `Largura inválida em ${node.id}`)
        assert.ok(node.x + node.width <= 392, `Nó ${node.id} em ${starter.id} ultrapassa margem direita: ${node.x + node.width}`)
      }

      if (node.type === 'rect') {
        assert.ok(Number.isFinite(node.height) && node.height > 0, `Altura inválida em ${node.id}`)
        assert.ok(node.y + node.height <= 240, `Nó ${node.id} em ${starter.id} ultrapassa margem inferior: ${node.y + node.height}`)
      }

      if (node.type === 'line') {
        assert.ok(Array.isArray(node.points) && node.points.length >= 4, `Linha sem pontos suficientes em ${node.id}`)
        for (let i = 0; i < node.points.length; i += 2) {
          const px = node.x + node.points[i]
          const py = node.y + node.points[i + 1]
          assert.ok(px >= 8 && px <= 392, `Ponto X da linha ${node.id} fora da janela útil: ${px}`)
          assert.ok(py >= 0 && py <= 240, `Ponto Y da linha ${node.id} fora da janela útil: ${py}`)
        }
      }

      if (node.type === 'circle') {
        assert.ok(Number.isFinite(node.radiusX) && node.radiusX > 0)
        assert.ok(node.x - node.radiusX >= 8 && node.x + node.radiusX <= 392, `Círculo ${node.id} fora da janela útil em X`)
        assert.ok(node.y - node.radiusY >= 0 && node.y + node.radiusY <= 240, `Círculo ${node.id} fora da janela útil em Y`)
      }
    }
  }
})
