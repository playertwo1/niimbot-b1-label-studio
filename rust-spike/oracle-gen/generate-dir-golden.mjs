import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { decodePng, encodePng } from '../../frontend/scripts/png.mjs'

const here = dirname(fileURLToPath(import.meta.url))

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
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
  const args = process.argv.slice(2)
  const dirIdx = args.indexOf('--dir')
  if (dirIdx === -1 || !args[dirIdx + 1]) {
    throw new Error('Usage: node generate-dir-golden.mjs --dir <path-to-html-dir>')
  }
  const targetDir = resolve(process.cwd(), args[dirIdx + 1])
  const goldenOutDir = resolve(targetDir, 'golden')
  await mkdir(goldenOutDir, { recursive: true })

  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      const rel = urlPath.replace(/^\/+/, '')
      const filePath = resolve(targetDir, rel)
      if (!filePath.startsWith(targetDir)) {
        res.writeHead(403)
        res.end('Forbidden')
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
  console.log(`Launching browser: ${executablePath || 'playwright default'}`)
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  })

  try {
    const version = browser.version()
    const page = await browser.newPage({ viewport: { width: 400, height: 240 }, deviceScaleFactor: 1 })
    // Abort any external network requests so Chromium tests offline equivalence cleanly
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith(baseUrl) || url.startsWith('data:')) {
        return route.continue()
      }
      return route.abort()
    })

    const files = (await readdir(targetDir))
      .filter((f) => f.endsWith('.html'))
      .sort()

    const items = []
    for (const file of files) {
      const id = file.replace(/\.html$/, '')
      await page.goto(`${baseUrl}/${encodeURIComponent(file)}`, { waitUntil: 'load' })
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          Array.from(document.images).map((img) =>
            img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r })
          )
        )
      })
      const shotBuf = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 400, height: 240 } })
      const decoded = decodePng(shotBuf)
      const bm400 = rgbaTo1BitBitmap(decoded.rgba, decoded.width, decoded.height)
      const { bitmap, width, height } = prepareBitmapForB1Top(bm400, decoded.width, decoded.height)
      const pngBuf = encodePng(width, height, 1, bitmap)
      await writeFile(resolve(goldenOutDir, `${id}.png`), pngBuf)

      let blackPixels = 0
      for (const px of bitmap) if (px === 0) blackPixels++

      const meta = {
        id,
        category: 'html-corpus',
        input_html_file: file,
        png_file: `golden/${id}.png`,
        width,
        height,
        black_pixels: blackPixels,
        total_pixels: bitmap.length,
        png_sha256: sha256Hex(pngBuf),
        raw_bitmap_sha256: sha256Hex(Buffer.from(bitmap)),
      }
      items.push(meta)
      console.log(`[GOLDEN] ${id.padEnd(30)} black=${String(blackPixels).padStart(5)}`)
    }

    await writeFile(
      resolve(targetDir, 'manifest.json'),
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          oracle: 'Chromium headless screenshot + BT.601 threshold=128 + prepareBitmapForB1Top (384x240)',
          chromium_version: version,
          count: items.length,
          items,
        },
        null,
        2,
      ),
    )
    console.log(`Saved ${items.length} goldens to ${targetDir}/manifest.json`)
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
