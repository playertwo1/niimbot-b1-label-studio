import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { encodePng } from './png.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const QRCode = require('qrcode')

const source = await readFile(resolve(here, '../src/lib/b1-calibration.ts'), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { renderB1Calibration } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

const qr = QRCode.create('B1 50x30 CAL').modules
const qrModules = Array.from({ length: qr.size }, (_, y) =>
  Array.from({ length: qr.size }, (_, x) => qr.get(x, y)))
const { bitmap, width, height } = renderB1Calibration(qrModules)

const png = encodePng(width, height, 1, bitmap)

const outPath = resolve(here, '../../calibration/b1-50x30-calibracao.png')
await mkdir(dirname(outPath), { recursive: true })
await writeFile(outPath, png)
console.log(`wrote ${outPath} (${width}x${height})`)
