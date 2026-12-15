import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKGROUND_TEMPLATES,
  createBackgroundNode,
} from '../src/data/background-templates.ts'

const TEST_SIZES = [
  [400, 240],
  [240, 120],
  [320, 120],
  [240, 400],
  [120, 240],
  [120, 320],
]

const VALID_CATEGORIES = new Set([
  'Geométricos',
  'Natureza',
  'Festa & Infantil',
  'Texturas',
])

const REQUIRED_IDS = [
  'background-bolinhas',
  'background-listras-diagonais',
  'background-listras-verticais',
  'background-xadrez-vichy',
  'background-xadrez-corrida',
  'background-losangos',
  'background-hexagonos',
  'background-triangulos',
  'background-zigue-zague',
  'background-ondas',
  'background-escamas',
  'background-folhas',
  'background-flores',
  'background-galhos',
  'background-confete',
  'background-estrelas',
  'background-coracoes',
  'background-patinhas',
  'background-grade-pontilhada',
  'background-tijolinhos',
]

test('BACKGROUND_TEMPLATES: possui ao menos 20 fundos com metadados válidos e IDs únicos', () => {
  assert.ok(Array.isArray(BACKGROUND_TEMPLATES))
  assert.ok(
    BACKGROUND_TEMPLATES.length >= 20,
    `Esperava pelo menos 20 fundos, obteve ${BACKGROUND_TEMPLATES.length}`,
  )

  const seenIds = new Set()
  for (const bg of BACKGROUND_TEMPLATES) {
    assert.ok(
      typeof bg.id === 'string' && bg.id.startsWith('background-'),
      `ID inválido: ${bg.id}`,
    )
    assert.ok(!seenIds.has(bg.id), `ID duplicado: ${bg.id}`)
    seenIds.add(bg.id)

    assert.ok(
      typeof bg.name === 'string' && bg.name.trim().length > 0,
      `Nome inválido em ${bg.id}`,
    )
    assert.ok(
      VALID_CATEGORIES.has(bg.category),
      `Categoria inválida "${bg.category}" em ${bg.id}`,
    )
    assert.ok(
      typeof bg.description === 'string' && bg.description.trim().length > 0,
      `Descrição inválida em ${bg.id}`,
    )
    assert.equal(typeof bg.createSvg, 'function', `createSvg ausente em ${bg.id}`)
  }

  for (const requiredId of REQUIRED_IDS) {
    assert.ok(seenIds.has(requiredId), `Fundo obrigatório ausente: ${requiredId}`)
  }
})

test('BACKGROUND_TEMPLATES: SVGs são determinísticos, 1-bit P&B, sem elementos proibidos e com painel mínimo nos 6 tamanhos', () => {
  for (const bg of BACKGROUND_TEMPLATES) {
    for (const [w, h] of TEST_SIZES) {
      const svg1 = bg.createSvg(w, h)
      const svg2 = bg.createSvg(w, h)

      assert.equal(svg1, svg2, `Saída não determinística em ${bg.id} (${w}x${h})`)
      assert.ok(
        svg1.startsWith('<svg ') && svg1.endsWith('</svg>'),
        `SVG malformado em ${bg.id} (${w}x${h})`,
      )

      // Atributos obrigatórios do SVG raiz
      assert.ok(
        svg1.includes('xmlns="http://www.w3.org/2000/svg"'),
        `xmlns ausente em ${bg.id}`,
      )
      assert.ok(svg1.includes(`width="${w}"`), `width="${w}" ausente em ${bg.id}`)
      assert.ok(svg1.includes(`height="${h}"`), `height="${h}" ausente em ${bg.id}`)
      assert.ok(
        svg1.includes(`viewBox="0 0 ${w} ${h}"`),
        `viewBox="0 0 ${w} ${h}" ausente em ${bg.id}`,
      )

      // Elementos e atributos proibidos
      const forbiddenPatterns = [
        /<style\b/i,
        /<script\b/i,
        /<filter\b/i,
        /<text\b/i,
        /<image\b/i,
        /<linearGradient\b/i,
        /<radialGradient\b/i,
        /opacity\s*=/i,
        /rgba?\s*\(/i,
        /hsla?\s*\(/i,
        /xlink:href/i,
      ]
      for (const pattern of forbiddenPatterns) {
        assert.ok(
          !pattern.test(svg1),
          `Elemento/atributo proibido (${pattern}) encontrado em ${bg.id} (${w}x${h})`,
        )
      }

      // Apenas cores #000000 e #ffffff permitidas
      const hexColors = svg1.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
      for (const hex of hexColors) {
        const lower = hex.toLowerCase()
        assert.ok(
          lower === '#000000' || lower === '#ffffff',
          `Cor não permitida ${hex} em ${bg.id} (${w}x${h})`,
        )
      }

      // Traços de no mínimo 2 px
      const strokeWidths = [...svg1.matchAll(/stroke-width="([\d.]+)"/g)].map((m) =>
        Number(m[1]),
      )
      for (const sw of strokeWidths) {
        assert.ok(
          Number.isFinite(sw) && sw >= 2,
          `stroke-width=${sw} menor que 2px em ${bg.id} (${w}x${h})`,
        )
      }

      // Painel branco central >= 70% da largura e >= 60% da altura com contorno preto 2-3 px
      const rectMatches = [...svg1.matchAll(/<rect\b([^>]+)\/>/g)]
      const panelRect = rectMatches
        .map((m) => m[1])
        .find(
          (attrs) =>
            attrs.includes('fill="#ffffff"') && attrs.includes('stroke="#000000"'),
        )

      assert.ok(
        panelRect,
        `Painel branco central com contorno preto não encontrado em ${bg.id} (${w}x${h})`,
      )

      const pw = Number(panelRect.match(/\bwidth="([\d.]+)"/)?.[1] ?? 0)
      const ph = Number(panelRect.match(/\bheight="([\d.]+)"/)?.[1] ?? 0)
      const psw = Number(panelRect.match(/\bstroke-width="([\d.]+)"/)?.[1] ?? 0)

      assert.ok(
        pw >= w * 0.7,
        `Largura do painel (${pw}) menor que 70% de ${w} em ${bg.id}`,
      )
      assert.ok(
        ph >= h * 0.6,
        `Altura do painel (${ph}) menor que 60% de ${h} em ${bg.id}`,
      )
      assert.ok(
        psw >= 2 && psw <= 3,
        `Contorno do painel (${psw}px) fora de 2-3px em ${bg.id}`,
      )
    }
  }
})

test('createBackgroundNode: gera nó image válido com ID único a cada chamada', () => {
  const sample = BACKGROUND_TEMPLATES[0]
  const nodeA = createBackgroundNode(sample, 400, 240)
  const nodeB = createBackgroundNode(sample, 400, 240)

  assert.equal(nodeA.type, 'image')
  assert.equal(nodeA.x, 0)
  assert.equal(nodeA.y, 0)
  assert.equal(nodeA.width, 400)
  assert.equal(nodeA.height, 240)
  assert.equal(nodeA.rotation, 0)
  assert.ok(nodeA.id.startsWith('background-'))
  assert.ok(nodeB.id.startsWith('background-'))
  assert.notEqual(nodeA.id, nodeB.id)
  assert.ok(nodeA.src.startsWith('data:image/svg+xml;charset=utf-8,'))

  const decoded = decodeURIComponent(
    nodeA.src.slice('data:image/svg+xml;charset=utf-8,'.length),
  )
  assert.equal(decoded, sample.createSvg(400, 240))
})
