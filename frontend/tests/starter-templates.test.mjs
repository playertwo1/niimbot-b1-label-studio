import test from 'node:test'
import assert from 'node:assert/strict'
import { starterTemplates } from '../src/data/starter-templates.ts'
import { EXTRA_STARTER_TEMPLATES } from '../src/data/starter-templates-extra.ts'
import { STARTER_TEMPLATES_COUNT } from '../src/data/starter-templates-meta.ts'

const PROFILES = ['simple-50x30', 'double-30x15', 'cable-40x30']
const ORIGINAL_CATEGORIES = [
  'Cozinha',
  'Organização',
  'Comércio',
  'Eletrônicos',
  'Escritório',
  'Rede',
  'Oficina',
  'Logística',
  'Saúde',
]
const NEW_CATEGORIES = ['Festas', 'Pets', 'Escola', 'Beleza', 'Plantas', 'Casa e Limpeza']
const expectedCategories = new Set([...ORIGINAL_CATEGORIES, ...NEW_CATEGORIES])
const NODE_TYPES = ['text', 'rect', 'line', 'circle', 'image']
const INK = new Set(['#000000', '#FFFFFF'])
const ICON_PREFIX = 'data:image/svg+xml;charset=utf-8,'

const extraIds = new Set(EXTRA_STARTER_TEMPLATES.map((starter) => starter.id))
const originals = starterTemplates.filter((starter) => !extraIds.has(starter.id))

const parseNodes = (starter) => JSON.parse(starter.content.canvas_json).nodes

/** Caixa [x1, y1, x2, y2] de um nó. */
function boxOf(node) {
  if (node.type === 'line') {
    const xs = []
    const ys = []
    for (let i = 0; i < node.points.length; i += 2) {
      xs.push(node.x + node.points[i])
      ys.push(node.y + node.points[i + 1])
    }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  }
  if (node.type === 'circle') {
    return [node.x - node.radiusX, node.y - node.radiusY, node.x + node.radiusX, node.y + node.radiusY]
  }
  return [node.x, node.y, node.x + node.width, node.y + node.height]
}

const inside = (inner, outer) =>
  inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3]
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

/** Regiões úteis por perfil: [x1, y1, x2, y2]. */
const REGIONS = {
  'simple-50x30': [[24, 16, 376, 224]],
  'double-30x15': [
    [12, 10, 228, 110],
    [12, 130, 228, 230],
  ],
  'cable-40x30': [
    [12, 12, 308, 108],
    [12, 132, 308, 228],
  ],
}

/** Largura estimada: 0,72 × fonte por maiúscula e 0,62 × fonte nos demais caracteres. */
function estimateTextWidth(node) {
  let width = 0
  for (const char of node.text) {
    const isUpper = char !== char.toLowerCase() && char === char.toUpperCase()
    width += node.fontSize * (isUpper ? 0.72 : 0.62)
  }
  return width
}

test('starterTemplates: catálogo possui 60 modelos completos e categorias válidas', () => {
  assert.ok(Array.isArray(starterTemplates))
  assert.equal(starterTemplates.length, 60)
  assert.equal(STARTER_TEMPLATES_COUNT, starterTemplates.length)
  assert.equal(EXTRA_STARTER_TEMPLATES.length, 36)
  assert.equal(originals.length, 24)

  const ids = new Set()
  for (const starter of starterTemplates) {
    assert.ok(typeof starter.id === 'string' && starter.id.startsWith('starter-'), `ID inválido: ${starter.id}`)
    assert.ok(!ids.has(starter.id), `ID duplicado detectado: ${starter.id}`)
    ids.add(starter.id)

    assert.ok(typeof starter.name === 'string' && starter.name.trim().length > 0, `Nome inválido em ${starter.id}`)
    assert.ok(expectedCategories.has(starter.category), `Categoria inesperada: ${starter.category} em ${starter.id}`)
    assert.ok(typeof starter.description === 'string' && starter.description.trim().length > 0, `Descrição vazia em ${starter.id}`)

    assert.equal(starter.content.mode, 'canvas')
    assert.ok(PROFILES.includes(starter.content.label_profile), `Perfil inválido em ${starter.id}`)
    assert.ok(starter.content.canvas_json, `canvas_json ausente em ${starter.id}`)
  }

  for (const starter of originals) {
    assert.equal(starter.content.label_profile, 'simple-50x30', `Original fora do perfil padrão: ${starter.id}`)
  }

  const count = (profile) => starterTemplates.filter((starter) => starter.content.label_profile === profile).length
  assert.equal(count('simple-50x30'), 48)
  assert.equal(count('double-30x15'), 6)
  assert.equal(count('cable-40x30'), 6)

  const extraCount = (profile) =>
    EXTRA_STARTER_TEMPLATES.filter((starter) => starter.content.label_profile === profile).length
  assert.equal(extraCount('simple-50x30'), 24)
  assert.equal(extraCount('double-30x15'), 6)
  assert.equal(extraCount('cable-40x30'), 6)
})

test('starterTemplates: geometria dos nós respeita a janela útil do B1 (384 dots / 50x30 mm)', () => {
  for (const starter of originals) {
    const parsed = JSON.parse(starter.content.canvas_json)
    assert.equal(parsed.version, 1)
    assert.ok(Array.isArray(parsed.nodes) && parsed.nodes.length > 0, `Nós vazios em ${starter.id}`)

    for (const node of parsed.nodes) {
      assert.ok(typeof node.id === 'string' && node.id.length > 0, `Node sem ID em ${starter.id}`)
      assert.ok(NODE_TYPES.includes(node.type), `Tipo inválido ${node.type} em ${starter.id}`)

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

test('modelos extras: nós, geometria por perfil e regiões independentes', () => {
  for (const starter of EXTRA_STARTER_TEMPLATES) {
    const profile = starter.content.label_profile
    const regions = REGIONS[profile]
    assert.ok(regions, `Perfil inesperado em ${starter.id}`)

    const parsed = JSON.parse(starter.content.canvas_json)
    assert.equal(parsed.version, 1)
    const nodeIds = new Set()
    const textsByRegion = regions.map(() => new Set())

    for (const node of parsed.nodes) {
      assert.ok(!nodeIds.has(node.id), `Nó duplicado ${node.id} em ${starter.id}`)
      nodeIds.add(node.id)
      assert.ok(NODE_TYPES.includes(node.type), `Tipo inválido ${node.type} em ${starter.id}`)

      const box = boxOf(node)
      const regionIndex = regions.findIndex((region) => inside(box, region))
      assert.ok(
        regionIndex >= 0,
        `Nó ${node.id} em ${starter.id} fora da área útil de ${profile}: [${box.join(', ')}]`,
      )
      if (node.type === 'text') textsByRegion[regionIndex].add(node.text)
    }

    // Duas áreas: cada uma tem conteúdo de texto próprio e diferente da outra.
    if (regions.length === 2) {
      assert.ok(textsByRegion[0].size > 0 && textsByRegion[1].size > 0, `Área vazia em ${starter.id}`)
      const a = [...textsByRegion[0]].join('|')
      const b = [...textsByRegion[1]].join('|')
      assert.notEqual(a, b, `Áreas com o mesmo conteúdo em ${starter.id}`)
    }
  }
})

test('modelos extras: só preto e branco, traço mínimo e ícones SVG locais', () => {
  for (const starter of EXTRA_STARTER_TEMPLATES) {
    for (const node of parseNodes(starter)) {
      const where = `${node.id} em ${starter.id}`
      if (node.type === 'text') {
        assert.ok(INK.has(node.fill), `Cor de texto fora de preto/branco em ${where}: ${node.fill}`)
      }
      if (node.type === 'rect' || node.type === 'circle') {
        assert.ok(INK.has(node.fill) && INK.has(node.stroke), `Cor fora de preto/branco em ${where}`)
        assert.ok(node.strokeWidth === 0 || node.strokeWidth >= 2, `Traço fino em ${where}: ${node.strokeWidth}`)
        if (node.strokeWidth === 0) assert.equal(node.fill, '#000000', `Forma sem traço e sem preenchimento em ${where}`)
      }
      if (node.type === 'line') {
        assert.ok(INK.has(node.stroke), `Cor de linha fora de preto/branco em ${where}`)
        assert.ok(node.strokeWidth >= 2, `Linha fina em ${where}: ${node.strokeWidth}`)
      }
      if (node.type === 'image') {
        assert.ok(node.src.startsWith(ICON_PREFIX), `Ícone sem data URI SVG em ${where}`)
        assert.equal(node.width, node.height, `Ícone não quadrado em ${where}`)
        assert.ok(node.width >= 32, `Ícone pequeno demais em ${where}: ${node.width}`)
        const svg = decodeURIComponent(node.src.slice(ICON_PREFIX.length))
        assert.ok(svg.startsWith('<svg') && svg.includes('viewBox="0 0 24 24"'), `SVG inválido em ${where}`)
        assert.ok(svg.includes('stroke="#000000"') && svg.includes('stroke-width="2"'), `Traço do ícone inválido em ${where}`)
        const colors = svg.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
        assert.ok(colors.every((color) => color === '#000000'), `Ícone com cor fora de preto em ${where}`)
        assert.ok(!/<(image|script|foreignObject)/i.test(svg), `SVG não local em ${where}`)
      }
    }
  }
})

test('modelos extras: texto legível, em uma linha e sem sobreposição', () => {
  for (const starter of EXTRA_STARTER_TEMPLATES) {
    const nodes = parseNodes(starter)
    const texts = nodes.filter((node) => node.type === 'text')
    const blackRects = nodes.filter((node) => node.type === 'rect' && node.fill === '#000000')
    assert.ok(texts.length >= 2, `Poucos textos em ${starter.id}`)

    for (const node of texts) {
      const where = `${node.id} em ${starter.id}`
      assert.ok(!node.text.includes('\n'), `Texto com quebra de linha em ${where}`)
      assert.ok(node.fontSize >= 16, `Fonte menor que 16 px em ${where}`)
      if (node.fontSize < 24) assert.equal(node.fontStyle, 'bold', `Texto pequeno sem negrito em ${where}`)

      const estimated = estimateTextWidth(node)
      assert.ok(estimated <= node.width, `Texto não cabe em ${where}: ~${Math.ceil(estimated)} > ${node.width}`)

      const box = boxOf(node)
      if (node.fill === '#FFFFFF') {
        assert.ok(
          blackRects.some((rect) => inside(box, boxOf(rect))),
          `Texto branco fora de fundo preto em ${where}`,
        )
      } else {
        assert.ok(
          blackRects.every((rect) => !overlaps(box, boxOf(rect))),
          `Texto preto sobre fundo preto em ${where}`,
        )
      }
    }

    const items = nodes.filter((node) => node.type === 'text' || node.type === 'image')
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        assert.ok(
          !overlaps(boxOf(items[i]), boxOf(items[j])),
          `Sobreposição entre ${items[i].id} e ${items[j].id} em ${starter.id}`,
        )
      }
    }
  }
})

test('modelos extras: hierarquia com um título maior em cada área', () => {
  for (const starter of EXTRA_STARTER_TEMPLATES) {
    const profile = starter.content.label_profile
    const regions = REGIONS[profile]
    const minTitle = profile === 'simple-50x30' ? 28 : 24
    const texts = parseNodes(starter).filter((node) => node.type === 'text')

    regions.forEach((region, index) => {
      const sizes = texts
        .filter((node) => inside(boxOf(node), region))
        .map((node) => node.fontSize)
        .sort((a, b) => b - a)
      const where = `área ${index + 1} de ${starter.id}`
      assert.ok(sizes.length >= 2, `Poucos textos na ${where}`)
      assert.ok(sizes[0] >= minTitle, `Título pequeno na ${where}: ${sizes[0]}`)
      assert.ok(sizes[0] - sizes[1] >= 4, `Título sem destaque na ${where}: ${sizes[0]} e ${sizes[1]}`)
    })
  }
})

test('modelos extras: pelo menos metade usa ícone e os layouts variam', () => {
  const withIcon = EXTRA_STARTER_TEMPLATES.filter((starter) =>
    parseNodes(starter).some((node) => node.type === 'image'),
  )
  assert.ok(
    withIcon.length >= EXTRA_STARTER_TEMPLATES.length / 2,
    `Esperava ícone em ao menos 18 modelos, obteve ${withIcon.length}`,
  )

  const names = new Set(EXTRA_STARTER_TEMPLATES.map((starter) => starter.name))
  assert.equal(names.size, EXTRA_STARTER_TEMPLATES.length, 'Nomes duplicados entre os modelos extras')
  assert.ok(
    EXTRA_STARTER_TEMPLATES.some((starter) =>
      parseNodes(starter).some((node) => node.type === 'text' && node.fill === '#FFFFFF'),
    ),
    'Nenhum modelo com tarja preta e texto branco',
  )
})
