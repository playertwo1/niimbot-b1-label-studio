import test from 'node:test'
import assert from 'node:assert/strict'
import { FRAME_TEMPLATES, svgToDataUrl, uid } from '../src/data/frame-templates.ts'
import {
  svgToDataUrl as svgToDataUrlDirect,
  uid as uidDirect,
} from '../src/data/frame-svg.ts'

const SIZES = [
  [400, 240],
  [240, 120],
  [320, 120],
  [240, 400],
  [120, 240],
  [120, 320],
]

const VALID_CATEGORIES = new Set([
  'Básicas',
  'Vintage & Botica',
  'Comércio & Cupom',
  'Industrial & Cabos',
  'Floral & Natureza',
  'Festa & Infantil',
  'Decorativas',
])

const SVG_PREFIX = 'data:image/svg+xml;charset=utf-8,'

function stripIds(nodes) {
  return nodes.map(({ id: _id, ...rest }) => rest)
}

test('FRAME_TEMPLATES: possui pelo menos 30 molduras, IDs únicos e metadados válidos', () => {
  assert.ok(Array.isArray(FRAME_TEMPLATES))
  assert.ok(
    FRAME_TEMPLATES.length >= 30,
    `Esperava pelo menos 30 molduras, obteve ${FRAME_TEMPLATES.length}`,
  )

  const ids = new Set()
  for (const frame of FRAME_TEMPLATES) {
    assert.ok(typeof frame.id === 'string' && frame.id.startsWith('frame-'), `ID inválido: ${frame.id}`)
    assert.ok(!ids.has(frame.id), `ID duplicado: ${frame.id}`)
    ids.add(frame.id)

    assert.ok(typeof frame.name === 'string' && frame.name.trim().length > 0, `Nome vazio em ${frame.id}`)
    assert.ok(
      VALID_CATEGORIES.has(frame.category),
      `Categoria inválida "${frame.category}" em ${frame.id}`,
    )
    assert.ok(
      typeof frame.description === 'string' && frame.description.trim().length > 0,
      `Descrição vazia em ${frame.id}`,
    )
    assert.equal(typeof frame.createNodes, 'function', `createNodes ausente em ${frame.id}`)
  }
})

test('FRAME_TEMPLATES: frame-rounded gera SVG com cantos realmente arredondados', () => {
  const rounded = FRAME_TEMPLATES.find((f) => f.id === 'frame-rounded')
  assert.ok(rounded, 'frame-rounded não encontrada')
  const nodes = rounded.createNodes(400, 240)
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].type, 'image')
  assert.ok(nodes[0].src.startsWith(SVG_PREFIX))
  const svg = decodeURIComponent(nodes[0].src.slice(SVG_PREFIX.length))
  assert.match(svg, /<rect[^>]*rx="[1-9]\d*"/)
})

test('FRAME_TEMPLATES: frame-svg helpers e regras específicas de proporção e clipPath', () => {
  assert.equal(uid, uidDirect)
  assert.equal(svgToDataUrl, svgToDataUrlDirect)

  const zebra = FRAME_TEMPLATES.find((f) => f.id === 'frame-hazard-zebra')
  assert.ok(zebra)
  const zebraSvg = decodeURIComponent(zebra.createNodes(400, 240)[0].src.slice(SVG_PREFIX.length))
  assert.match(zebraSvg, /<clipPath\b/i)
  assert.match(zebraSvg, /clip-path="url\(#/i)

  const alert = FRAME_TEMPLATES.find((f) => f.id === 'frame-industrial-alert')
  const alert400 = alert.createNodes(400, 240)
  assert.equal(alert400[0].height, 48)
  assert.equal(alert400[1].fontSize, 22)
  assert.equal(alert400[2].y, 64)

  const alert240x120 = alert.createNodes(240, 120)
  assert.ok(alert240x120[0].height < 48, 'tarja deve reduzir proporcionalmente em 240x120')
  assert.ok(alert240x120[1].fontSize < 22, 'fonte deve reduzir em 240x120')

  const split = FRAME_TEMPLATES.find((f) => f.id === 'frame-split-header')
  assert.equal(split.createNodes(400, 240)[1].y, 68)
  assert.ok(split.createNodes(240, 120)[1].y < 52)

  const three = FRAME_TEMPLATES.find((f) => f.id === 'frame-three-sections')
  const three400 = three.createNodes(400, 240)
  assert.equal(three400[1].y, 64)
  assert.equal(three400[2].y, 240 - 64)
  const three240x120 = three.createNodes(240, 120)
  assert.ok(
    three240x120[1].y + 12 < three240x120[2].y,
    'linhas da moldura tríplice não podem se encostar nem cruzar em 240x120',
  )
})

test('FRAME_TEMPLATES: geometria, limites, SVG 1-bit e centro livre nos 6 tamanhos', () => {
  for (const frame of FRAME_TEMPLATES) {
    for (const [w, h] of SIZES) {
      const nodes = frame.createNodes(w, h)
      assert.ok(Array.isArray(nodes) && nodes.length > 0, `${frame.id} retornou nós vazios em ${w}x${h}`)

      // Determinismo (exceto id)
      const nodesAgain = frame.createNodes(w, h)
      assert.deepEqual(
        stripIds(nodes),
        stripIds(nodesAgain),
        `${frame.id} não é determinístico em ${w}x${h}`,
      )

      const cx = w / 2
      const cy = h / 2

      for (const node of nodes) {
        assert.ok(typeof node.id === 'string' && node.id.length > 0)
        assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), `Coordenadas não finitas em ${frame.id}`)

        if (node.type === 'rect' || node.type === 'image') {
          assert.ok(
            Number.isFinite(node.width) && Number.isFinite(node.height) && node.width > 0 && node.height > 0,
            `Dimensões inválidas em ${frame.id} (${w}x${h})`,
          )
          assert.ok(node.x >= 0 && node.y >= 0, `${frame.id} fora da origem em ${w}x${h}`)
          assert.ok(
            node.x + node.width <= w && node.y + node.height <= h,
            `${frame.id} ultrapassa o canvas ${w}x${h}`,
          )
        }

        if (node.type === 'text') {
          assert.ok(
            Number.isFinite(node.width) && node.width > 0 && (node.height ?? 1) > 0,
            `Dimensões de texto inválidas em ${frame.id} (${w}x${h})`,
          )
          assert.ok(node.x >= 0 && node.y >= 0, `${frame.id} text fora da origem em ${w}x${h}`)
          assert.ok(
            node.x + node.width <= w && node.y + (node.height ?? 0) <= h,
            `${frame.id} text ultrapassa o canvas ${w}x${h}`,
          )
        }

        if (node.type === 'rect') {
          const isBackgroundSized = node.width >= w * 0.5 && node.height >= h * 0.5
          const coversCenter =
            isBackgroundSized &&
            node.x <= cx &&
            node.x + node.width >= cx &&
            node.y <= cy &&
            node.y + node.height >= cy
          if (coversCenter) {
            const fill = (node.fill || '').toLowerCase()
            assert.ok(
              fill === 'transparent' || fill === 'none' || fill === '',
              `${frame.id} possui rect com fill "${node.fill}" cobrindo o centro em ${w}x${h}`,
            )
          }
        }

        if (node.type === 'circle') {
          assert.ok(Number.isFinite(node.radiusX) && Number.isFinite(node.radiusY))
          assert.ok(node.x - node.radiusX >= 0 && node.x + node.radiusX <= w)
          assert.ok(node.y - node.radiusY >= 0 && node.y + node.radiusY <= h)
        }

        if (node.type === 'line') {
          assert.ok(Array.isArray(node.points) && node.points.length >= 4)
          for (let i = 0; i < node.points.length; i += 2) {
            const px = node.x + node.points[i]
            const py = node.y + node.points[i + 1]
            assert.ok(Number.isFinite(px) && Number.isFinite(py))
            assert.ok(px >= 0 && px <= w && py >= 0 && py <= h, `${frame.id} line fora do canvas ${w}x${h}`)
          }
        }

        if (node.type === 'image') {
          assert.ok(
            node.x >= 12 && node.y >= 8 && node.x + node.width <= w - 12 && node.y + node.height <= h - 8,
            `${frame.id} image fora da margem 12/8 em ${w}x${h}`,
          )
          assert.ok(node.src.startsWith(SVG_PREFIX), `${frame.id} src não usa prefixo SVG UTF-8`)
          const svg = decodeURIComponent(node.src.slice(SVG_PREFIX.length))
          assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${frame.id} SVG malformado`)

          // Sem elementos proibidos
          assert.doesNotMatch(svg, /<(text|style|script|image|linearGradient|radialGradient)\b/i)
          assert.doesNotMatch(svg, /\b(opacity|fill-opacity|stroke-opacity)\s*=/i)
          assert.doesNotMatch(svg, /rgba?\s*\(/i)
          assert.doesNotMatch(svg.replace('http://www.w3.org/2000/svg', ''), /https?:\/\//i)

          // Apenas #000000, #ffffff ou none em fill/stroke
          const colorMatches = [...svg.matchAll(/\b(?:fill|stroke)="([^"]+)"/gi)]
          for (const [, val] of colorMatches) {
            assert.ok(
              val === '#000000' || val === '#ffffff' || val === 'none',
              `${frame.id} usa cor não-1bit "${val}" em ${w}x${h}`,
            )
          }

          // Traço mínimo >= 2px
          const strokeWidths = [...svg.matchAll(/\bstroke-width="([^"]+)"/gi)]
          for (const [, sw] of strokeWidths) {
            const num = Number(sw)
            assert.ok(Number.isFinite(num) && num >= 2, `${frame.id} stroke-width=${sw} < 2 em ${w}x${h}`)
          }

          // Nenhum rect preenchido com #ffffff ou #000000 cobrindo o centro do SVG
          const svgW = node.width
          const svgH = node.height
          const rectMatches = [...svg.matchAll(/<rect\b([^>]*)\/?>/gi)]
          for (const [, attrs] of rectMatches) {
            const fillMatch = attrs.match(/\bfill="([^"]+)"/i)
            const fill = fillMatch ? fillMatch[1] : '#000000'
            if (fill === '#ffffff' || fill === '#000000') {
              const rx = Number(attrs.match(/\bx="([^"]+)"/i)?.[1] ?? 0)
              const ry = Number(attrs.match(/\by="([^"]+)"/i)?.[1] ?? 0)
              const rw = Number(attrs.match(/\bwidth="([^"]+)"/i)?.[1] ?? 0)
              const rh = Number(attrs.match(/\bheight="([^"]+)"/i)?.[1] ?? 0)
              const covers =
                rx <= svgW / 2 && rx + rw >= svgW / 2 && ry <= svgH / 2 && ry + rh >= svgH / 2
              assert.ok(!covers, `${frame.id} tem <rect fill="${fill}"> cobrindo o centro em ${w}x${h}`)
            }
          }
        }
      }
    }
  }
})
