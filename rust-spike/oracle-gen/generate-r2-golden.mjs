import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../..')
const goldenDir = resolve(repoRoot, 'rust/crates/label-core/tests/golden')

const require = createRequire(import.meta.url)

function resolveOraclePackage(pkg) {
  const localPath = resolve(here, 'node_modules', pkg)
  if (existsSync(localPath)) return localPath
  if (process.env.ORACLE_NODE_MODULES) {
    const envPath = resolve(process.env.ORACLE_NODE_MODULES, pkg)
    if (existsSync(envPath)) return envPath
  }
  return require.resolve(pkg)
}

function findBrowserExecutable() {
  if (process.env.ORACLE_BROWSER_PATH && existsSync(process.env.ORACLE_BROWSER_PATH)) {
    return process.env.ORACLE_BROWSER_PATH
  }
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ]
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return undefined
}

const esbuildEntry = resolveOraclePackage('esbuild/lib/main.js')
const esbuildMod = await import(pathToFileURL(esbuildEntry).href)
const build = esbuildMod.build ?? esbuildMod.default.build

const pwEntry = resolveOraclePackage('playwright-core/index.js')
const pwMod = await import(pathToFileURL(pwEntry).href)
const chromium = pwMod.chromium ?? pwMod.default.chromium

const { encodePng, decodePng } = await import(
  pathToFileURL(resolve(repoRoot, 'frontend/scripts/png.mjs')).href
)

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function makeGradientPng(w, h) {
  const rgba = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = Math.round(((x / (w - 1)) * 0.75 + (y / (h - 1)) * 0.25) * 255)
      if (Math.abs(x - y) <= 2) v = 20
      const i = (y * w + x) * 4
      rgba[i] = v
      rgba[i + 1] = v
      rgba[i + 2] = v
      rgba[i + 3] = 255
    }
  }
  return encodePng(w, h, 4, rgba)
}

function makeB1PrepIconPng(w, h) {
  const rgba = new Uint8Array(w * h * 4)
  const cx = Math.floor(w * 0.5)
  const cy = Math.floor(h * 0.5)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const dx = x - cx
      const dy = y - cy
      const r = Math.hypot(dx, dy)
      if (r >= 15 && r <= 20) {
        const edge = r < 15.8 || r > 19.2 ? 135 : 40
        rgba[i] = edge
        rgba[i + 1] = edge
        rgba[i + 2] = edge
        rgba[i + 3] = 255
      } else if ((Math.abs(dx) === 0 && Math.abs(dy) <= 10) || (Math.abs(dy) === 0 && Math.abs(dx) <= 10)) {
        rgba[i] = 100
        rgba[i + 1] = 100
        rgba[i + 2] = 100
        rgba[i + 3] = 255
      } else {
        rgba[i] = 255
        rgba[i + 1] = 255
        rgba[i + 2] = 255
        rgba[i + 3] = 0
      }
    }
  }
  return encodePng(w, h, 4, rgba)
}

async function main() {
  await mkdir(goldenDir, { recursive: true })
  await mkdir(resolve(goldenDir, 'inputs'), { recursive: true })

  const nodePaths = [resolve(here, 'node_modules')]
  if (process.env.ORACLE_NODE_MODULES) {
    nodePaths.push(process.env.ORACLE_NODE_MODULES)
  }

  const bundleResult = await build({
    entryPoints: [resolve(here, 'r2-harness.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    nodePaths,
  })
  const harnessJs = bundleResult.outputFiles[0].text

  const boxPngBytes = await readFile(resolve(repoRoot, 'icons/niimbot-caixa.png'))
  const boxPngDataUri = `data:image/png;base64,${boxPngBytes.toString('base64')}`

  const gradPngBytes = makeGradientPng(80, 80)
  const gradPngDataUri = `data:image/png;base64,${gradPngBytes.toString('base64')}`

  const prepPngBytes = makeB1PrepIconPng(64, 64)
  const prepPngDataUri = `data:image/png;base64,${prepPngBytes.toString('base64')}`

  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>${harnessJs}</script></body></html>`,
      )
    } else {
      res.writeHead(404)
      res.end('Not found')
    }
  })

  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  const executablePath = findBrowserExecutable()
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  })

  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 })
    await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'load' })

    const manifest = []
    const saveGolden = async (id, category, description, res, printDirection = 'top', extraMeta = {}) => {
      const bitmap = Uint8Array.from(res.bitmap)
      let blackPixels = 0
      for (let i = 0; i < bitmap.length; i++) {
        if (bitmap[i] !== 0 && bitmap[i] !== 255) {
          throw new Error(`Non-binary pixel ${bitmap[i]} in ${id}`)
        }
        if (bitmap[i] === 0) blackPixels++
      }
      const pngBuf = encodePng(res.width, res.height, 1, bitmap)
      const pngName = `${id}.png`
      await writeFile(resolve(goldenDir, pngName), pngBuf)
      const meta = {
        id,
        category,
        description,
        width: res.width,
        height: res.height,
        print_direction: printDirection,
        black_pixels: blackPixels,
        total_pixels: bitmap.length,
        png_file: pngName,
        raw_bitmap_sha256: sha256Hex(Buffer.from(bitmap)),
        ...extraMeta,
      }
      manifest.push(meta)
      return meta
    }

    // 1. Calibration (with QR and without QR)
    {
      const cal = await page.evaluate(() => window.__R2_ORACLE__.renderCalibrationToB1(true))
      await saveGolden('a_calibration_50x30', 'calibration', 'B1 50x30 calibration with QR', cal, 'top', {
        system_font_dependent: false,
      })
      const calNoQr = await page.evaluate(() => window.__R2_ORACLE__.renderCalibrationToB1(false))
      await saveGolden('a_calibration_no_qr', 'calibration', 'B1 50x30 calibration without QR', calNoQr, 'top', {
        system_font_dependent: false,
      })
    }

    const catalog = await page.evaluate(() => window.__R2_ORACLE__.getCatalogInfo())
    console.log(`Found ${catalog.starterTemplates.length} starter templates in catalog`)

    // 2. ALL 24 starter templates
    for (const tpl of catalog.starterTemplates) {
      const parsed = JSON.parse(tpl.canvas_json)
      const res = await page.evaluate(
        (nodes) => window.__R2_ORACLE__.renderNodesToB1(nodes, 400, 240, 'top', {}),
        parsed.nodes,
      )
      const safeId = `b_${tpl.id.replace(/-/g, '_')}`
      const inputRel = `inputs/${safeId}.json`
      await writeFile(resolve(goldenDir, inputRel), tpl.canvas_json, 'utf8')
      await saveGolden(safeId, 'canvas-starter', `${tpl.name} (${tpl.category})`, res, 'top', {
        starter_id: tpl.id,
        canvas_width: 400,
        canvas_height: 240,
        input_canvas_json: inputRel,
        system_font_dependent: true,
      })
    }

    // 3. Primitives (QR, accented text, SVG icons, PNG caixa)
    {
      const qrContent = 'https://niimbot.example/b1?id=42'
      const qrSrc = await page.evaluate((c) => window.__R2_ORACLE__.makeQrDataUrl(c, 160, 'M'), qrContent)
      const qrNodes = [
        { id: 'qr-main', type: 'qr', x: 32, y: 40, width: 160, height: 160, rotation: 0, content: qrContent, src: qrSrc, errorCorrectionLevel: 'M' },
        { id: 'qr-label', type: 'text', x: 208, y: 72, width: 168, height: 96, heightMode: 'manual', verticalAlign: 'middle', rotation: 0, text: 'QR CODE B1\nLeitura 203 DPI', fontSize: 20, fontStyle: 'bold', fontFamily: 'Arial', align: 'left', fill: '#000000' },
      ]
      const qrInputRel = 'inputs/c_qr_code.json'
      await writeFile(resolve(goldenDir, qrInputRel), JSON.stringify({ version: 1, nodes: qrNodes }, null, 2))
      const qrRes = await page.evaluate((nodes) => window.__R2_ORACLE__.renderNodesToB1(nodes, 400, 240, 'top', {}), qrNodes)
      await saveGolden('c_qr_code', 'primitive-qr', 'QR ECC M + caption', qrRes, 'top', {
        canvas_width: 400,
        canvas_height: 240,
        input_canvas_json: qrInputRel,
        system_font_dependent: true,
      })

      const accNodes = [
        { id: 'acc-1', type: 'text', x: 24, y: 20, width: 352, height: 48, heightMode: 'manual', verticalAlign: 'middle', rotation: 0, text: 'Atenção: Café & Maçã', fontSize: 30, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000' },
        { id: 'acc-2', type: 'text', x: 24, y: 80, width: 352, height: 60, heightMode: 'manual', verticalAlign: 'middle', rotation: 0, text: 'Pão de Açúcar · Açaí · Coração\nÓrgão Público — Nº 01/2026', fontSize: 20, fontStyle: 'normal', fontFamily: 'Arial', align: 'center', fill: '#000000' },
        { id: 'acc-3', type: 'text', x: 24, y: 158, width: 352, height: 40, heightMode: 'manual', verticalAlign: 'middle', rotation: 0, text: 'Tensão 220 V · Seção Técnica · Çãõéáíóú', fontSize: 16, fontStyle: 'italic', fontFamily: 'Arial', align: 'center', fill: '#000000' },
      ]
      const accInputRel = 'inputs/c_accented_text.json'
      await writeFile(resolve(goldenDir, accInputRel), JSON.stringify({ version: 1, nodes: accNodes }, null, 2))
      const accRes = await page.evaluate((nodes) => window.__R2_ORACLE__.renderNodesToB1(nodes, 400, 240, 'top', {}), accNodes)
      await saveGolden('c_accented_text', 'primitive-text', 'Portuguese accented text 30B/20R/16I', accRes, 'top', {
        canvas_width: 400,
        canvas_height: 240,
        input_canvas_json: accInputRel,
        system_font_dependent: true,
      })

      for (const iconId of ['food-coffee', 'org-box']) {
        const icon = catalog.curatedIcons.find((i) => i.id === iconId)
        const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(icon.svg)
        const nodes = [{ id: 'icon-svg', type: 'image', x: 136, y: 56, width: 128, height: 128, rotation: 0, src: svgDataUrl }]
        const gId = `c_icon_svg_${iconId.replace(/-/g, '_')}`
        const inputRel = `inputs/${gId}.json`
        await writeFile(resolve(goldenDir, inputRel), JSON.stringify({ version: 1, nodes }, null, 2))
        const res = await page.evaluate((n) => window.__R2_ORACLE__.renderNodesToB1(n, 400, 240, 'top', {}), nodes)
        await saveGolden(gId, 'primitive-icon-svg', `Curated SVG ${iconId} @ 128x128`, res, 'top', {
          canvas_width: 400,
          canvas_height: 240,
          input_canvas_json: inputRel,
          system_font_dependent: false,
        })
      }

      const decodedCaixa = decodePng(boxPngBytes)
      const caixaNodes = [{ id: 'caixa-img', type: 'image', x: 0, y: 0, width: decodedCaixa.width, height: decodedCaixa.height, rotation: 0, src: boxPngDataUri }]
      const caixaInputRel = 'inputs/c_icon_png_caixa.json'
      await writeFile(resolve(goldenDir, caixaInputRel), JSON.stringify({ version: 1, nodes: caixaNodes }, null, 2))
      const caixaRes = await page.evaluate((n) => window.__R2_ORACLE__.renderNodesToB1(n, 400, 240, 'top', {}), caixaNodes)
      await saveGolden('c_icon_png_caixa', 'primitive-icon-png', 'niimbot-caixa.png cropped 384x240', caixaRes, 'top', {
        canvas_width: 400,
        canvas_height: 240,
        input_canvas_json: caixaInputRel,
        system_font_dependent: false,
      })
    }

    // 4. Edge cases
    const edgeCases = [
      {
        id: 'e_barcode_code128',
        desc: 'Code128 barcodes (alphanumeric, numeric Code128C, variable substitution, rotated)',
        w: 400, h: 240, dir: 'top', sysFont: false,
        vars: { dyn: 'LOT-90' },
        nodes: [
          { id: 'bc-1', type: 'barcode', x: 24, y: 20, width: 170, height: 56, rotation: 0, content: 'ABC-1234', src: '' },
          { id: 'bc-2', type: 'barcode', x: 24, y: 92, width: 170, height: 56, rotation: 0, content: '789123456789', src: '' },
          { id: 'bc-3', type: 'barcode', x: 24, y: 164, width: 170, height: 56, rotation: 0, content: '{{dyn}}', src: '' },
          { id: 'bc-4', type: 'barcode', x: 240, y: 30, width: 130, height: 48, rotation: 15, content: 'PAT2026', src: '' },
        ],
      },
      {
        id: 'e_qr_ecc_var_rot',
        desc: 'QR ECC L/H, variable substitution, rotated QR',
        w: 400, h: 240, dir: 'top', sysFont: false,
        vars: { code: 'ITEM-77' },
        nodes: [
          { id: 'qr-l', type: 'qr', x: 24, y: 30, width: 84, height: 84, rotation: 0, content: 'LOW ECC {{code}}', src: '', errorCorrectionLevel: 'L' },
          { id: 'qr-h', type: 'qr', x: 140, y: 30, width: 96, height: 96, rotation: 0, content: 'HIGH ECC {{code}}', src: '', errorCorrectionLevel: 'H' },
          { id: 'qr-r', type: 'qr', x: 280, y: 40, width: 80, height: 80, rotation: 20, content: 'ROT-QR', src: '', errorCorrectionLevel: 'Q' },
        ],
      },
      {
        id: 'e_shapes_geometry',
        desc: 'Rotated rect (fill transparent, strokeWidth 0), rotated ellipse, multi-point rotated polyline',
        w: 400, h: 240, dir: 'top', sysFont: false,
        vars: {},
        nodes: [
          { id: 'sh-1', type: 'rect', x: 30, y: 24, width: 90, height: 50, rotation: 0, fill: '#000000', stroke: '#000000', strokeWidth: 0 },
          { id: 'sh-2', type: 'rect', x: 150, y: 24, width: 90, height: 50, rotation: 12, fill: 'transparent', stroke: '#000000', strokeWidth: 3 },
          { id: 'sh-3', type: 'circle', x: 95, y: 155, radiusX: 52, radiusY: 26, rotation: -18, fill: '#ffffff', stroke: '#000000', strokeWidth: 3, draggable: true },
          { id: 'sh-4', type: 'line', x: 230, y: 140, points: [0, 0, 50, -30, 100, 10, 130, -20], stroke: '#000000', strokeWidth: 4, rotation: 8, draggable: true },
        ],
      },
      {
        id: 'e_text_variants',
        desc: 'Text auto vs manual height, top/middle/bottom verticalAlign, left/center/right, bold italic, rotation, vars',
        w: 400, h: 240, dir: 'top', sysFont: true,
        vars: { item: 'CABO', qty: '12' },
        nodes: [
          { id: 'tx-1', type: 'text', x: 24, y: 16, width: 160, rotation: 0, text: '{{item}} × {{qty}} AUTO', fontSize: 18, fontStyle: 'bold', fontFamily: 'Arial', align: 'left', fill: '#000000', heightMode: 'auto' },
          { id: 'tx-2', type: 'text', x: 24, y: 56, width: 160, height: 64, rotation: 0, text: 'TOP ALIGN', fontSize: 16, fontStyle: 'normal', fontFamily: 'Arial', align: 'right', fill: '#000000', heightMode: 'manual', verticalAlign: 'top' },
          { id: 'tx-3', type: 'text', x: 24, y: 130, width: 160, height: 64, rotation: 0, text: 'BOTTOM\nBOLD ITALIC', fontSize: 16, fontStyle: 'bold italic', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'bottom' },
          { id: 'tx-4', type: 'text', x: 220, y: 60, width: 150, height: 40, rotation: 15, text: 'ROTATED 15°', fontSize: 20, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
        ],
      },
      {
        id: 'e_dither_algorithms',
        desc: 'Image ditherAlgorithm: threshold(100), floyd-steinberg, atkinson, ordered + crisp text',
        w: 400, h: 240, dir: 'top', sysFont: true,
        vars: {},
        nodes: [
          { id: 'im-th', type: 'image', x: 20, y: 20, width: 80, height: 80, rotation: 0, src: gradPngDataUri, ditherAlgorithm: 'threshold', ditherThreshold: 100 },
          { id: 'im-fs', type: 'image', x: 112, y: 20, width: 80, height: 80, rotation: 0, src: gradPngDataUri, ditherAlgorithm: 'floyd-steinberg', ditherThreshold: 128 },
          { id: 'im-at', type: 'image', x: 204, y: 20, width: 80, height: 80, rotation: 0, src: gradPngDataUri, ditherAlgorithm: 'atkinson', ditherThreshold: 128 },
          { id: 'im-or', type: 'image', x: 296, y: 20, width: 80, height: 80, rotation: 0, src: gradPngDataUri, ditherAlgorithm: 'ordered', ditherThreshold: 128 },
          { id: 'tx-crisp', type: 'text', x: 20, y: 130, width: 356, height: 48, rotation: 0, text: 'TEXTO SEM DITHER 123', fontSize: 26, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
        ],
      },
      {
        id: 'e_b1_preparation',
        desc: 'Image b1Preparation crop/threshold/thickening 0, 1, 2',
        w: 400, h: 240, dir: 'top', sysFont: false,
        vars: {},
        nodes: [
          { id: 'pr-0', type: 'image', x: 24, y: 40, width: 96, height: 96, rotation: 0, src: prepPngDataUri, b1Preparation: { crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, threshold: 150, thickening: 0 } },
          { id: 'pr-1', type: 'image', x: 152, y: 40, width: 96, height: 96, rotation: 0, src: prepPngDataUri, b1Preparation: { crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, threshold: 150, thickening: 1 } },
          { id: 'pr-2', type: 'image', x: 280, y: 40, width: 96, height: 96, rotation: 0, src: prepPngDataUri, b1Preparation: { crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, threshold: 150, thickening: 2 } },
        ],
      },
      {
        id: 'e_profile_double_30x15',
        desc: 'Profile double-30x15 (240x240, printDirection top)',
        w: 240, h: 240, dir: 'top', sysFont: true,
        vars: {},
        nodes: [
          { id: 'd-top-box', type: 'rect', x: 12, y: 12, width: 216, height: 96, rotation: 0, fill: '#ffffff', stroke: '#000000', strokeWidth: 3 },
          { id: 'd-top-txt', type: 'text', x: 20, y: 36, width: 200, height: 48, rotation: 0, text: 'METADE A', fontSize: 24, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
          { id: 'd-bot-box', type: 'rect', x: 12, y: 132, width: 216, height: 96, rotation: 0, fill: '#000000', stroke: '#000000', strokeWidth: 0 },
          { id: 'd-bot-txt', type: 'text', x: 20, y: 156, width: 200, height: 48, rotation: 0, text: 'METADE B', fontSize: 24, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#ffffff', heightMode: 'manual', verticalAlign: 'middle' },
        ],
      },
      {
        id: 'e_profile_cable_40x30_left',
        desc: 'Profile cable-40x30 (640x240, printDirection left)',
        w: 640, h: 240, dir: 'left', sysFont: true,
        vars: {},
        nodes: [
          { id: 'cab-frame', type: 'rect', x: 16, y: 16, width: 608, height: 208, rotation: 0, fill: '#ffffff', stroke: '#000000', strokeWidth: 3 },
          { id: 'cab-fold', type: 'line', x: 320, y: 16, points: [0, 0, 0, 208], stroke: '#000000', strokeWidth: 2, rotation: 0, draggable: true },
          { id: 'cab-a', type: 'text', x: 32, y: 80, width: 260, height: 80, rotation: 0, text: 'CABO ETH #01', fontSize: 28, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
          { id: 'cab-b', type: 'text', x: 348, y: 80, width: 260, height: 80, rotation: 0, text: 'SWITCH A / P08', fontSize: 28, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
        ],
      },
      {
        id: 'e_profile_simple_portrait_left',
        desc: 'Profile simple-50x30 portrait (240x400, printDirection left -> 240x384)',
        w: 240, h: 400, dir: 'left', sysFont: true,
        vars: {},
        nodes: [
          { id: 'p-frame', type: 'rect', x: 16, y: 20, width: 208, height: 360, rotation: 0, fill: '#ffffff', stroke: '#000000', strokeWidth: 3 },
          { id: 'p-txt', type: 'text', x: 24, y: 150, width: 192, height: 100, rotation: 0, text: 'RETRATO\n50×30', fontSize: 30, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000', heightMode: 'manual', verticalAlign: 'middle' },
        ],
      },
    ]

    for (const ec of edgeCases) {
      const inputRel = `inputs/${ec.id}.json`
      await writeFile(
        resolve(goldenDir, inputRel),
        JSON.stringify({ version: 1, nodes: ec.nodes, vars: ec.vars, width: ec.w, height: ec.h, print_direction: ec.dir }, null, 2),
      )
      const res = await page.evaluate(
        ({ n, w, h, dir, vars }) => window.__R2_ORACLE__.renderNodesToB1(n, w, h, dir, vars),
        { n: ec.nodes, w: ec.w, h: ec.h, dir: ec.dir, vars: ec.vars },
      )
      await saveGolden(ec.id, 'edge-case', ec.desc, res, ec.dir, {
        canvas_width: ec.w,
        canvas_height: ec.h,
        vars: ec.vars,
        input_canvas_json: inputRel,
        system_font_dependent: ec.sysFont,
      })
    }

    await writeFile(
      resolve(goldenDir, 'manifest.json'),
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          oracle: 'frontend TS (Konva + qrcode + JsBarcode + canvasTo1BitBitmap + prepareBitmapForB1)',
          browser: 'Chromium/Edge Headless via playwright-core',
          count: manifest.length,
          items: manifest,
        },
        null,
        2,
      ),
    )

    console.log(`Generated ${manifest.length} R2 golden files in ${goldenDir}`)
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
