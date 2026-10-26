import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

function loadTsModule(relativePath) {
  const fullPath = resolve(__dirname, relativePath)
  const source = readFileSync(fullPath, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const base64 = Buffer.from(outputText).toString('base64')
  return import(`data:text/javascript;base64,${base64}`)
}

const svgMod = await loadTsModule('../src/lib/svg-icon.ts')
const {
  sanitizeSvgIcon,
  rasterizeSvgToPng,
  B1_MAX_ICON_WIDTH,
  B1_MAX_ICON_HEIGHT,
  MAX_SVG_SIZE_BYTES,
} = svgMod

test('G10.2 - SVG válido: círculo e retângulo com viewBox são sanitizados e aprovados', () => {
  const svgCircle = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
      <circle cx="50" cy="50" r="40" fill="#000000" />
    </svg>
  `
  const res1 = sanitizeSvgIcon(svgCircle)
  assert.equal(res1.valid, true)
  assert.equal(res1.width, 100)
  assert.equal(res1.height, 100)
  assert.equal(res1.viewBox, '0 0 100 100')
  assert.ok(res1.sanitizedSvg.includes('<circle'))

  const svgRect = `
    <svg viewBox="0 0 200 100">
      <rect x="10" y="10" width="180" height="80" fill="black" stroke="none" />
    </svg>
  `
  const res2 = sanitizeSvgIcon(svgRect)
  assert.equal(res2.valid, true)
  assert.equal(res2.width, 200)
  assert.equal(res2.height, 100)
})

test('G10.2 - SVG válido: caminhos complexos, transformações e grupos', () => {
  const complexSvg = `
    <svg viewBox="0 0 64 64">
      <g transform="rotate(45 32 32)">
        <path d="M10 10 L50 10 L50 50 L10 50 Z" fill="#000" />
        <polyline points="0,0 10,10 20,0" stroke="#000" stroke-width="2" />
        <line x1="0" y1="0" x2="64" y2="64" stroke="#000" />
      </g>
    </svg>
  `
  const res = sanitizeSvgIcon(complexSvg)
  assert.equal(res.valid, true)
  assert.equal(res.width, 64)
  assert.equal(res.height, 64)
  assert.ok(res.sanitizedSvg.includes('transform="rotate(45 32 32)"'))
})

test('G10.2 - Rejeição estrita de scripts inline e tags <script>', () => {
  const scriptSvg = `
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="40" />
      <script>alert("hacked")</script>
    </svg>
  `
  const res = sanitizeSvgIcon(scriptSvg)
  assert.equal(res.valid, false)
  assert.match(res.error, /script/i)
})

test('G10.2 - Rejeição estrita de manipuladores de eventos inline (onload, onclick, etc.)', () => {
  const eventSvg = `
    <svg viewBox="0 0 100 100" onload="console.log(1)">
      <circle cx="50" cy="50" r="40" onclick="alert(2)" />
    </svg>
  `
  const res = sanitizeSvgIcon(eventSvg)
  assert.equal(res.valid, false)
  assert.match(res.error, /manipuladores de eventos/i)
})

test('G10.2 - Rejeição de URLs externas e protocolos perigosos', () => {
  const externalSvg = `
    <svg viewBox="0 0 100 100">
      <use href="https://example.com/sprites.svg#icon" />
    </svg>
  `
  const res = sanitizeSvgIcon(externalSvg)
  assert.equal(res.valid, false)
  assert.match(res.error, /recursos externos ou scripts/i)

  const protoSvg = `
    <svg viewBox="0 0 100 100">
      <path d="M0 0" style="background: url('//evil.org/track.gif')" />
    </svg>
  `
  const resProto = sanitizeSvgIcon(protoSvg)
  assert.equal(resProto.valid, false)
  assert.match(resProto.error, /recursos externos ou scripts/i)
})

test('G10.2 - Rejeição de elementos de texto: orienta conversão em curvas ou PNG', () => {
  const textSvg = `
    <svg viewBox="0 0 100 100">
      <text x="10" y="50">NIIMBOT</text>
    </svg>
  `
  const res = sanitizeSvgIcon(textSvg)
  assert.equal(res.valid, false)
  assert.match(res.error, /texto \(<text>\) não é suportado diretamente/i)
  assert.match(res.error, /converta o texto em curvas/i)

  const tspanSvg = `
    <svg viewBox="0 0 100 100">
      <tspan>Subtexto</tspan>
    </svg>
  `
  const resTspan = sanitizeSvgIcon(tspanSvg)
  assert.equal(resTspan.valid, false)
  assert.match(resTspan.error, /tspan/i)
})

test('G10.2 - Rejeição de foreignObject, imagens embutidas e animações', () => {
  const foSvg = `
    <svg viewBox="0 0 100 100">
      <foreignObject width="100" height="100">
        <div>HTML injection</div>
      </foreignObject>
    </svg>
  `
  assert.equal(sanitizeSvgIcon(foSvg).valid, false)

  const imgSvg = `
    <svg viewBox="0 0 100 100">
      <image href="logo.png" width="50" height="50" />
    </svg>
  `
  const resImg = sanitizeSvgIcon(imgSvg)
  assert.equal(resImg.valid, false)
  assert.match(resImg.error, /imagens embutidas \(<image>\)/i)

  const animSvg = `
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="40">
        <animate attributeName="r" from="10" to="40" dur="1s" />
      </circle>
    </svg>
  `
  const resAnim = sanitizeSvgIcon(animSvg)
  assert.equal(resAnim.valid, false)
  assert.match(resAnim.error, /animações \(<animate>\)/i)
})

test('G10.2 - Rejeição de arquivos vazios, corrompidos ou sem dimensões válidas', () => {
  assert.equal(sanitizeSvgIcon('').valid, false)
  assert.equal(sanitizeSvgIcon('<div>não é svg</div>').valid, false)
  assert.equal(sanitizeSvgIcon('<svg></svg>').valid, false) // sem width/height/viewbox
})

test('G10.2 - Rasterização respeita limite útil B1 (384×240) e preserva proporção', async () => {
  const squareSvg = `
    <svg viewBox="0 0 500 500">
      <circle cx="250" cy="250" r="200" fill="black" />
    </svg>
  `
  const result = await rasterizeSvgToPng(squareSvg)
  // Max height é 240, quadrado 500x500 deve escalar proporcionalmente para <= 240x240
  assert.ok(result.width <= B1_MAX_ICON_WIDTH)
  assert.ok(result.height <= B1_MAX_ICON_HEIGHT)
  assert.equal(result.width, result.height) // Proporção 1:1 circular preservada
  assert.ok(result.pngDataUrl.startsWith('data:image/png'))
})
