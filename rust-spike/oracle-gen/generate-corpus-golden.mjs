import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { decodePng, encodePng } from '../../frontend/scripts/png.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const corpusDir = resolve(here, '../html-corpus')
const goldenOutDir = resolve(corpusDir, 'golden')
const h2cOutDir = resolve(corpusDir, 'golden-h2c')
const existingOutDir = resolve(corpusDir, 'golden-existing')
const oldGoldenDir = resolve(here, '../golden')

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function rgbaTo1BitBitmap(rgba, width, height) {
  const out = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    const alpha = rgba[i * 4 + 3] / 255
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    const gray = lum * alpha + 255 * (1 - alpha)
    out[i] = gray < 128 ? 0 : 255
  }
  return out
}

function prepareBitmapForB1Top(bitmap, width, height) {
  const cropSize = Math.min(width, 384)
  const cropStart = Math.max(0, Math.floor((width - 384) / 2))
  const out = new Uint8Array(cropSize * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < cropSize; x++) {
      const v = bitmap[y * width + cropStart + x]
      out[y * cropSize + x] = v < 128 ? 0 : 255
    }
  }
  return { bitmap: out, width: cropSize, height }
}

function compareBitmaps(golden, cand, w, h) {
  let gBlack = 0
  let cBlack = 0
  let inter = 0
  let diff = 0
  let out1px = 0
  const hasBlackNear = (bm, x, y, r) => {
    for (let dy = -r; dy <= r; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx
        if (nx < 0 || nx >= w) continue
        if (bm[ny * w + nx] === 0) return true
      }
    }
    return false
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const gb = golden[i] === 0
      const cb = cand[i] === 0
      if (gb) gBlack++
      if (cb) cBlack++
      if (gb && cb) inter++
      if (gb !== cb) {
        diff++
        if (cb && !hasBlackNear(golden, x, y, 1)) out1px++
        if (gb && !hasBlackNear(cand, x, y, 1)) out1px++
      }
    }
  }
  const union = gBlack + cBlack - inter
  return {
    golden_black: gBlack,
    cand_black: cBlack,
    diff_pixels: diff,
    raw_diff_pct: (diff / (w * h)) * 100,
    ink_diff_pct: gBlack === 0 ? (diff === 0 ? 0 : 100) : (diff / gBlack) * 100,
    out_1px_pct: (out1px / (w * h)) * 100,
    ink_iou: union === 0 ? 1 : inter / union,
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

function resolveChromiumExe() {
  const defaultExe = chromium.executablePath()
  if (defaultExe && existsSync(defaultExe)) return defaultExe
  const localAppData = process.env.LOCALAPPDATA || ''
  const candidates = [
    join(localAppData, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe'),
    join(localAppData, 'ms-playwright', 'chromium-1234', 'chrome-win64', 'chrome.exe'),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]
  return candidates.find((p) => existsSync(p))
}

async function main() {
  await mkdir(goldenOutDir, { recursive: true })
  await mkdir(h2cOutDir, { recursive: true })
  await mkdir(existingOutDir, { recursive: true })

  const bundleResult = await build({
    entryPoints: [resolve(here, 'harness.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    nodePaths: [resolve(here, 'node_modules')],
  })
  const harnessJs = bundleResult.outputFiles[0].text

  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      if (urlPath === '/harness') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>${harnessJs}</script></body></html>`)
        return
      }
      let filePath = null
      if (urlPath.startsWith('/corpus/')) {
        filePath = resolve(corpusDir, urlPath.slice('/corpus/'.length))
        if (!filePath.startsWith(corpusDir)) {
          res.writeHead(403)
          res.end('Forbidden')
          return
        }
      } else if (urlPath.startsWith('/existing/')) {
        filePath = resolve(oldGoldenDir, 'inputs', urlPath.slice('/existing/'.length))
        if (!filePath.startsWith(resolve(oldGoldenDir, 'inputs'))) {
          res.writeHead(403)
          res.end('Forbidden')
          return
        }
      }
      if (!filePath) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      const data = await readFile(filePath)
      const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
      res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  })

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`

  const executablePath = resolveChromiumExe()
  console.log(`Launching browser executable: ${executablePath || 'playwright default'}`)
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  })

  try {
    const version = browser.version()
    console.log(`Chromium headless launched: ${version}`)

    const shotPage = await browser.newPage({ viewport: { width: 400, height: 240 }, deviceScaleFactor: 1 })
    const h2cPage = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 })
    await h2cPage.goto(`${baseUrl}/harness`, { waitUntil: 'load' })

    const files = (await readdir(corpusDir))
      .filter((f) => f.endsWith('.html'))
      .sort()

    const manifestItems = []
    for (const file of files) {
      const id = file.replace(/\.html$/, '')
      await shotPage.goto(`${baseUrl}/corpus/${file}`, { waitUntil: 'load' })
      await shotPage.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          Array.from(document.images).map((img) =>
            img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r })
          )
        )
      })
      const shotBuf = await shotPage.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 400, height: 240 } })
      const decoded = decodePng(shotBuf)
      const bm400 = rgbaTo1BitBitmap(decoded.rgba, decoded.width, decoded.height)
      const { bitmap, width, height } = prepareBitmapForB1Top(bm400, decoded.width, decoded.height)
      const pngBuf = encodePng(width, height, 1, bitmap)
      await writeFile(resolve(goldenOutDir, `${id}.png`), pngBuf)

      // Informative html2canvas comparison (rewrite relative assets/ URLs to HTTP base so iframe srcdoc can load them)
      let rawHtml = await readFile(resolve(corpusDir, file), 'utf8')
      rawHtml = rawHtml.replace(/url\(['"]?assets\//g, `url('${baseUrl}/corpus/assets/`)
      const h2cRes = await h2cPage.evaluate(
        ({ h }) => window.__ORACLE__.renderHtmlToB1(h, {}, 400, 240),
        { h: rawHtml },
      )
      const h2cBm = Uint8Array.from(h2cRes.bitmap)
      await writeFile(resolve(h2cOutDir, `${id}.png`), encodePng(384, 240, 1, h2cBm))
      const h2cVsChrom = compareBitmaps(bitmap, h2cBm, 384, 240)

      let blackPixels = 0
      for (const px of bitmap) if (px === 0) blackPixels++

      const meta = {
        id,
        category: 'html-corpus',
        input_html_file: file,
        png_file: `golden/${id}.png`,
        h2c_png_file: `golden-h2c/${id}.png`,
        width,
        height,
        black_pixels: blackPixels,
        total_pixels: bitmap.length,
        png_sha256: sha256Hex(pngBuf),
        raw_bitmap_sha256: sha256Hex(Buffer.from(bitmap)),
        h2c_vs_chromium: h2cVsChrom,
      }
      await writeFile(resolve(goldenOutDir, `${id}.json`), JSON.stringify(meta, null, 2))
      manifestItems.push(meta)

      console.log(
        `[CORPUS] ${id.padEnd(28)} black=${String(blackPixels).padStart(5)} | h2c_vs_chrom: out_1px=${h2cVsChrom.out_1px_pct.toFixed(2)}% ink_err=${h2cVsChrom.ink_diff_pct.toFixed(1)}% iou=${h2cVsChrom.ink_iou.toFixed(3)}`
      )
    }

    // Also evaluate Chromium headless vs existing R0 html2canvas goldens (informative O1 check)
    const oldManifest = JSON.parse(await readFile(resolve(oldGoldenDir, 'manifest.json'), 'utf8'))
    const existingComparisons = []
    for (const item of oldManifest.items.filter((i) => i.category === 'html-mode')) {
      const htmlName = item.input_html_file.replace(/^inputs\//, '')
      await shotPage.goto(`${baseUrl}/existing/${htmlName}`, { waitUntil: 'load' })
      await shotPage.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          Array.from(document.images).map((img) =>
            img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r })
          )
        )
      })
      const shotBuf = await shotPage.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 400, height: 240 } })
      const decoded = decodePng(shotBuf)
      const bm400 = rgbaTo1BitBitmap(decoded.rgba, decoded.width, decoded.height)
      const { bitmap } = prepareBitmapForB1Top(bm400, decoded.width, decoded.height)
      await writeFile(resolve(existingOutDir, `${item.id}.png`), encodePng(384, 240, 1, bitmap))

      const oldPng = decodePng(await readFile(resolve(oldGoldenDir, item.png_file)))
      const oldBm = new Uint8Array(384 * 240)
      for (let i = 0; i < oldBm.length; i++) oldBm[i] = oldPng.rgba[i * 4] < 128 ? 0 : 255
      const cmp = compareBitmaps(bitmap, oldBm, 384, 240)
      existingComparisons.push({ id: item.id, h2c_vs_chromium: cmp })
      console.log(
        `[EXIST ] ${item.id.padEnd(28)} h2c_vs_chrom: out_1px=${cmp.out_1px_pct.toFixed(2)}% ink_err=${cmp.ink_diff_pct.toFixed(1)}% iou=${cmp.ink_iou.toFixed(3)}`
      )
    }

    await writeFile(
      resolve(corpusDir, 'corpus-manifest.json'),
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          oracle: 'Chromium headless screenshot + label-renderer.ts BT.601 threshold=128 + prepareBitmapForB1Top (384x240)',
          informative_secondary_oracle: 'html2canvas 1.4.1',
          chromium_version: version,
          count: manifestItems.length,
          items: manifestItems,
          existing_d_html_comparison: existingComparisons,
        },
        null,
        2,
      ),
    )
    console.log(`Saved ${manifestItems.length} Chromium goldens + corpus-manifest.json`)
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
