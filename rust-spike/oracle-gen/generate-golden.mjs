import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { encodePng, decodePng } from '../../frontend/scripts/png.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../..')
const goldenDir = resolve(here, '../golden')

const STARTER_IDS = [
  'starter-pantry',
  'starter-spice',
  'starter-frozen',
  'starter-box',
  'starter-asset',
  'starter-price',
  'starter-wifi',
  'starter-vintage-ticket',
]

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function findEdgeOrChrome() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ]
  return candidates[0]
}

function parseArgs(argv) {
  const args = { htmlFiles: [], vars: {} }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--html' && argv[i + 1]) {
      args.htmlFiles.push(argv[++i])
    } else if (argv[i] === '--vars' && argv[i + 1]) {
      args.vars = JSON.parse(argv[++i])
    }
  }
  return args
}

function buildSyntheticHtmlModels(customFontUrl, boxPngDataUri) {
  return [
    {
      id: 'd_html_synth_flex_badge',
      description: 'Synthetic HTML: nested flexbox, inverted header, border-radius, mixed font sizes, Portuguese accents',
      variables: { title: 'Café Orgânico', sub: 'Torra Média · 100% Arábica', lot: 'LOTE 2026-B', weight: '500 g' },
      html: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 400px;
    height: 240px;
    background: #fff;
    font-family: Arial, sans-serif;
    padding: 12px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .card {
    width: 100%;
    height: 100%;
    border: 3px solid #000;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .header {
    background: #000;
    color: #fff;
    padding: 8px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .header-title { font-size: 14px; font-weight: bold; letter-spacing: 1px; }
  .header-tag { font-size: 12px; font-weight: bold; border: 1px solid #fff; padding: 2px 6px; border-radius: 4px; }
  .main {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 10px 14px;
    gap: 6px;
  }
  .title { font-size: 28px; font-weight: bold; color: #000; line-height: 1.1; }
  .sub { font-size: 14px; color: #222; }
  .footer {
    border-top: 2px solid #000;
    padding: 6px 14px;
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    font-weight: bold;
    color: #000;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="header">
      <span class="header-title">DESPENSA ARTESANAL</span>
      <span class="header-tag">B1 203 DPI</span>
    </div>
    <div class="main">
      <div class="title">{{title}}</div>
      <div class="sub">{{sub}}</div>
    </div>
    <div class="footer">
      <span>{{lot}}</span>
      <span>PESO: {{weight}}</span>
    </div>
  </div>
</body>
</html>`,
    },
    {
      id: 'd_html_synth_webfont',
      description: 'Synthetic HTML: local @font-face web font, bold/italic, right alignment, borders',
      variables: { heading: 'Edição Especial', detail: 'Atenção: Frágil & Perecível', code: 'REF-09/2026' },
      html: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'LocalTestFont';
    src: url('${customFontUrl}') format('truetype');
    font-weight: normal;
    font-style: normal;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 400px;
    height: 240px;
    background: #fff;
    font-family: 'LocalTestFont', Arial, sans-serif;
    padding: 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .top {
    border-bottom: 3px solid #000;
    padding-bottom: 8px;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .heading { font-size: 26px; font-weight: bold; color: #000; }
  .code { font-size: 14px; font-family: monospace; color: #000; }
  .mid {
    font-size: 18px;
    font-style: italic;
    color: #000;
    padding: 12px 0;
  }
  .bot {
    text-align: right;
    font-size: 13px;
    color: #000;
    border-top: 1px dashed #000;
    padding-top: 6px;
  }
</style>
</head>
<body>
  <div class="top">
    <span class="heading">{{heading}}</span>
    <span class="code">{{code}}</span>
  </div>
  <div class="mid">{{detail}}</div>
  <div class="bot">Impresso em 203 DPI · Padrão B1-CLEAN</div>
</body>
</html>`,
    },
    {
      id: 'd_html_synth_image_overflow',
      description: 'Synthetic HTML: embedded PNG image, border, overflow hidden clipping, CSS rotation badge',
      variables: { label: 'CAIXA #14', notes: 'Cabos HDMI & Adaptadores' },
      html: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 400px;
    height: 240px;
    background: #fff;
    font-family: Arial, sans-serif;
    padding: 14px;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 14px;
    overflow: hidden;
    position: relative;
  }
  .thumb {
    width: 112px;
    height: 112px;
    border: 2px solid #000;
    padding: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
  }
  .thumb img {
    width: 96px;
    height: 96px;
    object-fit: contain;
  }
  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow: hidden;
  }
  .label { font-size: 26px; font-weight: bold; color: #000; }
  .notes { font-size: 15px; color: #000; line-height: 1.25; }
  .badge {
    position: absolute;
    right: 14px;
    bottom: 14px;
    background: #000;
    color: #fff;
    font-size: 12px;
    font-weight: bold;
    padding: 4px 10px;
    transform: rotate(-4deg);
  }
  .clip-bar {
    height: 10px;
    width: 260px;
    background: #000;
  }
</style>
</head>
<body>
  <div class="thumb"><img src="${boxPngDataUri}" alt="box" /></div>
  <div class="content">
    <div class="label">{{label}}</div>
    <div class="notes">{{notes}}</div>
    <div class="clip-bar"></div>
  </div>
  <div class="badge">CONFERIDO</div>
</body>
</html>`,
    },
    {
      id: 'd_html_synth_grid_mono',
      description: 'Synthetic HTML: CSS grid / table borders with monospace font and high-density specs',
      variables: { asset: 'PAT-0402', model: 'Switch 24P PoE', dept: 'Sala Servidores', date: '24/11/2026' },
      html: `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 400px;
    height: 240px;
    background: #fff;
    font-family: Arial, sans-serif;
    padding: 12px;
    overflow: hidden;
  }
  .grid {
    width: 100%;
    height: 100%;
    border: 2px solid #000;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto 1fr auto;
  }
  .cell-full {
    grid-column: 1 / 3;
    background: #000;
    color: #fff;
    padding: 8px 10px;
    font-family: monospace;
    font-size: 24px;
    font-weight: bold;
    text-align: center;
  }
  .cell-mid {
    grid-column: 1 / 3;
    padding: 12px;
    border-bottom: 2px solid #000;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
  }
  .model { font-size: 20px; font-weight: bold; color: #000; }
  .dept { font-size: 14px; color: #333; }
  .cell-bl {
    padding: 8px 10px;
    border-right: 2px solid #000;
    font-size: 13px;
    font-weight: bold;
    color: #000;
  }
  .cell-br {
    padding: 8px 10px;
    font-family: monospace;
    font-size: 13px;
    text-align: right;
    color: #000;
  }
</style>
</head>
<body>
  <div class="grid">
    <div class="cell-full">{{asset}}</div>
    <div class="cell-mid">
      <div class="model">{{model}}</div>
      <div class="dept">{{dept}}</div>
    </div>
    <div class="cell-bl">TI · INFRA</div>
    <div class="cell-br">{{date}}</div>
  </div>
</body>
</html>`,
    },
  ]
}

async function main() {
  const cli = parseArgs(process.argv.slice(2))
  await mkdir(goldenDir, { recursive: true })
  await mkdir(resolve(goldenDir, 'inputs'), { recursive: true })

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

  const localFontBytes = await readFile('C:\\Windows\\Fonts\\tahoma.ttf').catch(async () =>
    readFile('C:\\Windows\\Fonts\\arial.ttf')
  )
  await mkdir(resolve(goldenDir, 'fonts'), { recursive: true })
  await writeFile(resolve(goldenDir, 'fonts/local-test.ttf'), localFontBytes)
  const localFontDataUri = `data:font/ttf;base64,${localFontBytes.toString('base64')}`
  const boxPngBytes = await readFile(resolve(repoRoot, 'icons/niimbot-caixa.png'))
  const boxPngDataUri = `data:image/png;base64,${boxPngBytes.toString('base64')}`

  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>${harnessJs}</script></body></html>`)
    } else if (req.url === '/fonts/local-test.ttf') {
      res.writeHead(200, { 'Content-Type': 'font/ttf', 'Access-Control-Allow-Origin': '*' })
      res.end(localFontBytes)
    } else {
      res.writeHead(404)
      res.end('Not found')
    }
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`

  const browser = await chromium.launch({
    executablePath: findEdgeOrChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  })

  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 })
    await page.goto(baseUrl, { waitUntil: 'load' })

    const saveGolden = async (id, category, description, bitmapArr, width, height, extraMeta = {}) => {
      const bitmap = Uint8Array.from(bitmapArr)
      // Verify strict 0/255 contract
      let blackPixels = 0
      for (let i = 0; i < bitmap.length; i++) {
        if (bitmap[i] !== 0 && bitmap[i] !== 255) {
          throw new Error(`Golden ${id} contains non-binary pixel value ${bitmap[i]} at index ${i}`)
        }
        if (bitmap[i] === 0) blackPixels++
      }
      const pngBuf = encodePng(width, height, 1, bitmap)
      const pngName = `${id}.png`
      const jsonName = `${id}.json`
      await writeFile(resolve(goldenDir, pngName), pngBuf)
      const meta = {
        id,
        category,
        description,
        width,
        height,
        print_direction: 'top',
        pixel_values: [0, 255],
        black_pixels: blackPixels,
        total_pixels: bitmap.length,
        png_file: pngName,
        png_sha256: sha256Hex(pngBuf),
        raw_bitmap_sha256: sha256Hex(Buffer.from(bitmap)),
        ...extraMeta,
      }
      await writeFile(resolve(goldenDir, jsonName), JSON.stringify(meta, null, 2))
      return meta
    }

    // Ad-hoc CLI mode: render custom HTML files passed via --html
    if (cli.htmlFiles.length > 0) {
      for (const filePath of cli.htmlFiles) {
        const abs = resolve(process.cwd(), filePath)
        const html = await readFile(abs, 'utf8')
        const stem = basename(abs).replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_')
        const id = `custom_${stem}`
        const res = await page.evaluate(
          ({ h, v }) => window.__ORACLE__.renderHtmlToB1(h, v, 400, 240),
          { h: html, v: cli.vars },
        )
        const inputRel = `inputs/${id}.html`
        await writeFile(resolve(goldenDir, inputRel), html, 'utf8')
        const meta = await saveGolden(id, 'html-custom', `CLI HTML: ${filePath}`, res.bitmap, res.width, res.height, {
          input_html_file: inputRel,
          variables: cli.vars,
        })
        console.log(`Generated custom golden: ${meta.png_file} (${meta.width}x${meta.height}, black=${meta.black_pixels})`)
      }
      return
    }

    const manifest = []
    const catalog = await page.evaluate(() => window.__ORACLE__.getCatalogInfo())

    // (a) Calibration sheet
    {
      const cal = await page.evaluate(() => window.__ORACLE__.renderCalibrationToB1())
      manifest.push(await saveGolden(
        'a_calibration_50x30',
        'calibration',
        'NIIMBOT B1 50x30mm calibration sheet (crop 8..391 -> 384x240)',
        cal.bitmap,
        cal.width,
        cal.height,
      ))
    }

    // (b) 8 Starter canvas templates
    for (const starterId of STARTER_IDS) {
      const tpl = catalog.starterTemplates.find((t) => t.id === starterId)
      if (!tpl) throw new Error(`Starter template not found: ${starterId}`)
      const parsed = JSON.parse(tpl.canvas_json)
      const bitmapArr = await page.evaluate((nodes) => window.__ORACLE__.renderNodesToB1(nodes, 400, 240), parsed.nodes)
      const safeId = `b_${starterId.replace(/-/g, '_')}`
      const inputRel = `inputs/${safeId}.json`
      await writeFile(resolve(goldenDir, inputRel), tpl.canvas_json, 'utf8')
      manifest.push(await saveGolden(
        safeId,
        'canvas-starter',
        `${tpl.name} (${tpl.category}): ${tpl.description}`,
        bitmapArr,
        384,
        240,
        { starter_id: tpl.id, input_canvas_json: inputRel },
      ))
    }

    // (c) QR, accented text, SVG & PNG icons
    {
      const qrContent = 'https://niimbot.example/b1?id=42'
      const qrBitmap = await page.evaluate((c) => window.__ORACLE__.renderQrGoldenToB1(c), qrContent)
      manifest.push(await saveGolden(
        'c_qr_code',
        'primitive-qr',
        'QR Code + Portuguese caption rendered via qrcode + Konva',
        qrBitmap,
        384,
        240,
        { qr_content: qrContent },
      ))

      const accentedNodes = [
        {
          id: 'acc-1', type: 'text', x: 24, y: 20, width: 352, height: 48, heightMode: 'manual', verticalAlign: 'middle',
          rotation: 0, text: 'Atenção: Café & Maçã', fontSize: 30, fontStyle: 'bold', fontFamily: 'Arial', align: 'center', fill: '#000000',
        },
        {
          id: 'acc-2', type: 'text', x: 24, y: 80, width: 352, height: 60, heightMode: 'manual', verticalAlign: 'middle',
          rotation: 0, text: 'Pão de Açúcar · Açaí · Coração\nÓrgão Público — Nº 01/2026', fontSize: 20, fontStyle: 'normal', fontFamily: 'Arial', align: 'center', fill: '#000000',
        },
        {
          id: 'acc-3', type: 'text', x: 24, y: 158, width: 352, height: 40, heightMode: 'manual', verticalAlign: 'middle',
          rotation: 0, text: 'Tensão 220 V · Seção Técnica · Çãõéáíóú', fontSize: 16, fontStyle: 'italic', fontFamily: 'Arial', align: 'center', fill: '#000000',
        },
      ]
      const accInputRel = 'inputs/c_accented_text.json'
      await writeFile(resolve(goldenDir, accInputRel), JSON.stringify({ version: 1, nodes: accentedNodes }, null, 2))
      const accBitmap = await page.evaluate((nodes) => window.__ORACLE__.renderNodesToB1(nodes, 400, 240), accentedNodes)
      manifest.push(await saveGolden(
        'c_accented_text',
        'primitive-text',
        'Portuguese accented text at 30px bold, 20px regular, 16px italic',
        accBitmap,
        384,
        240,
        { input_canvas_json: accInputRel },
      ))

      for (const iconId of ['food-coffee', 'org-box']) {
        const icon = catalog.curatedIcons.find((i) => i.id === iconId)
        if (!icon) throw new Error(`Curated icon not found: ${iconId}`)
        const iconBitmap = await page.evaluate((svg) => window.__ORACLE__.renderSvgIconToB1(svg, 128), icon.svg)
        const gId = `c_icon_svg_${iconId.replace(/-/g, '_')}`
        const svgRel = `inputs/${gId}.svg`
        await writeFile(resolve(goldenDir, svgRel), icon.svg, 'utf8')
        manifest.push(await saveGolden(
          gId,
          'primitive-icon-svg',
          `Curated SVG icon ${icon.id} (${icon.name}) rasterized at 128x128 centered`,
          iconBitmap,
          384,
          240,
          { icon_id: icon.id, input_svg_file: svgRel, render_size: 128 },
        ))
      }

      // PNG icon niimbot-caixa.png (already 400x240 -> crop 8..391 -> 384x240)
      const decodedCaixa = decodePng(boxPngBytes)
      const caixaNodes = [
        {
          id: 'caixa-img', type: 'image', x: 0, y: 0, width: decodedCaixa.width, height: decodedCaixa.height,
          rotation: 0, src: boxPngDataUri,
        },
      ]
      const caixaBitmap = await page.evaluate((nodes) => window.__ORACLE__.renderNodesToB1(nodes, 400, 240), caixaNodes)
      manifest.push(await saveGolden(
        'c_icon_png_caixa',
        'primitive-icon-png',
        'Repository fixture icons/niimbot-caixa.png cropped to B1 384x240',
        caixaBitmap,
        384,
        240,
        { source_png: 'icons/niimbot-caixa.png' },
      ))
    }

    // (d) HTML mode models (>= 5 models at 384x240)
    const htmlModels = [
      {
        id: 'd_html_default_50x30',
        description: 'Repo default HTML template for simple-50x30 (flex row, border, muted grays)',
        html: catalog.defaultHtml50x30,
        variables: { name: 'Roteador Principal', location: 'Rack Sala TI · 2º Andar' },
      },
      {
        id: 'd_html_default_fallback',
        description: 'Repo default fallback HTML template (flex centered)',
        html: catalog.defaultHtmlFallback,
        variables: { name: 'Etiqueta Padrão B1 · Área 384×240' },
      },
      ...buildSyntheticHtmlModels(localFontDataUri, boxPngDataUri),
    ]

    for (const model of htmlModels) {
      const res = await page.evaluate(
        ({ h, v }) => window.__ORACLE__.renderHtmlToB1(h, v, 400, 240),
        { h: model.html, v: model.variables },
      )
      // Also write resolved HTML (variables applied, local font URL replaced by absolute path comment or kept)
      const resolvedHtml = model.html.replace(/\{\{(\w+)\}\}/g, (_, k) => model.variables[k] ?? `{{${k}}}`)
      const inputRel = `inputs/${model.id}.html`
      await writeFile(resolve(goldenDir, inputRel), resolvedHtml, 'utf8')
      manifest.push(await saveGolden(
        model.id,
        'html-mode',
        model.description,
        res.bitmap,
        res.width,
        res.height,
        { input_html_file: inputRel, variables: model.variables },
      ))
    }

    await writeFile(resolve(goldenDir, 'manifest.json'), JSON.stringify({
      generated_at: new Date().toISOString(),
      oracle: 'frontend TS (Konva + html2canvas + canvasTo1BitBitmap + prepareBitmapForB1)',
      browser: 'Microsoft Edge Headless via playwright-core',
      count: manifest.length,
      items: manifest,
    }, null, 2))

    console.log(`Generated ${manifest.length} golden files in ${goldenDir}`)
    for (const item of manifest) {
      console.log(`  - ${item.id}: ${item.width}x${item.height}, black=${item.black_pixels} (${((item.black_pixels / item.total_pixels) * 100).toFixed(1)}%)`)
    }
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
