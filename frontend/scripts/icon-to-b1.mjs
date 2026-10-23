// Usage (from frontend/): node scripts/icon-to-b1.mjs <entrada.png> <nome>
// Writes icons/niimbot-<nome>.png at the repo root: 400x240 grey, values 0 and 255 only.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { PNG_SIGNATURE, decodePng, encodePng } from './png.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const [inputPath, name] = process.argv.slice(2)

async function loadIconLib() {
  const source = await readFile(resolve(here, '../src/lib/icon-b1.ts'), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}

async function main() {
  if (!inputPath || !name) throw new Error('usage: node scripts/icon-to-b1.mjs <entrada.png> <nome>')
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`nome must match ^[a-z0-9-]+$, got "${name}"`)

  const input = await readFile(inputPath)
  if (!input.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('input is not a PNG. SVG is not supported yet (it needs a rasterizer dependency)')
  }
  const { width, height, rgba } = decodePng(input)
  const { iconToB1Bitmap } = await loadIconLib()
  const { bitmap } = iconToB1Bitmap(rgba, width, height)

  const outDir = resolve(here, '../../icons')
  const outPath = resolve(outDir, `niimbot-${name}.png`)
  await mkdir(outDir, { recursive: true })
  await writeFile(outPath, encodePng(400, 240, 1, bitmap))

  let black = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < bitmap.length; i++) {
    if (bitmap[i] !== 0) continue
    const x = i % 400
    const y = Math.floor(i / 400)
    black++
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const bbox = black ? `x ${minX}..${maxX}, y ${minY}..${maxY}` : 'none'
  console.log(`${outPath}: ${black} black pixels, bbox ${bbox}`)
}

main().catch((err) => {
  console.error(`error: ${err.message}`)
  process.exitCode = 1
})
