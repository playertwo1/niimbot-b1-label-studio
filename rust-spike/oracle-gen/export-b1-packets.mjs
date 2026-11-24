import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { decodePng } from '../../frontend/scripts/png.mjs'

const require = createRequire(import.meta.url)
const here = path.dirname(fileURLToPath(import.meta.url))
const goldenDir = path.resolve(here, '..', 'golden')

const candidateLibPaths = [
  path.resolve(here, '..', '..', 'frontend', 'node_modules', '@mmote', 'niimbluelib', 'dist', 'cjs', 'index.js'),
  path.resolve(here, '..', '..', '..', 'frontend', 'node_modules', '@mmote', 'niimbluelib', 'dist', 'cjs', 'index.js'),
]
const libPath = candidateLibPaths.find((p) => fs.existsSync(p))
if (!libPath) {
  throw new Error(`Cannot find @mmote/niimbluelib in: ${candidateLibPaths.join(', ')}`)
}
const { ImageEncoder, PacketGenerator } = require(libPath)

const pkgJsonPath = path.resolve(path.dirname(libPath), '..', '..', 'package.json')
const libVersion = fs.existsSync(pkgJsonPath)
  ? JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')).version
  : 'unknown'
const relativeSourceLib = `@mmote/niimbluelib@${libVersion} (frontend/node_modules/@mmote/niimbluelib/dist/cjs/index.js)`

function cropCenterRgba(rgba, srcW, srcH, dstW, dstH) {
  const ox = Math.floor((srcW - dstW) / 2)
  const oy = Math.floor((srcH - dstH) / 2)
  const out = new Uint8Array(dstW * dstH * 4)
  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const si = ((oy + y) * srcW + (ox + x)) * 4
      const di = (y * dstW + x) * 4
      out[di] = rgba[si]
      out[di + 1] = rgba[si + 1]
      out[di + 2] = rgba[si + 2]
      out[di + 3] = rgba[si + 3]
    }
  }
  return out
}

function encodeGoldenCase({
  id,
  pngName,
  printDirection = 'top',
  density = 3,
  labelType = 1,
  quantity = 1,
  cropSize = null,
}) {
  const pngBytes = fs.readFileSync(path.join(goldenDir, pngName))
  let { width, height, rgba } = decodePng(pngBytes)
  if (cropSize) {
    rgba = cropCenterRgba(rgba, width, height, cropSize.w, cropSize.h)
    width = cropSize.w
    height = cropSize.h
  }
  const mockCanvas = {
    width,
    height,
    getContext: () => ({
      getImageData: () => ({ width, height, data: rgba }),
    }),
  }

  const encoded = ImageEncoder.encodeCanvas(mockCanvas, printDirection)
  const packets = [
    PacketGenerator.connect(),
    PacketGenerator.setDensity(density),
    PacketGenerator.setLabelType(labelType),
    PacketGenerator.printStart7b(quantity, 0),
    PacketGenerator.pageStart(),
    PacketGenerator.setPageSize6b(encoded.rows, encoded.cols, quantity),
    ...PacketGenerator.writeImageData(encoded, { printheadPixels: 384 }),
    PacketGenerator.pageEnd(),
    PacketGenerator.printEnd(),
  ]

  const packetsHex = packets.map((p) => Buffer.from(p.toBytes()).toString('hex'))
  const streamConcat = Buffer.concat(packets.map((p) => Buffer.from(p.toBytes())))
  const streamSha256 = crypto.createHash('sha256').update(streamConcat).digest('hex')

  return {
    id,
    png_file: pngName,
    source_width: width,
    source_height: height,
    cropped_center: Boolean(cropSize),
    width,
    height,
    print_direction: printDirection,
    printhead_pixels: 384,
    density,
    label_type: labelType,
    quantity,
    rows: encoded.rows,
    cols: encoded.cols,
    rows_data_count: encoded.rowsData.length,
    packet_count: packets.length,
    total_wire_bytes: streamConcat.length,
    wire_stream_sha256: streamSha256,
    packets_hex: packetsHex,
  }
}

const out = {
  generated_at: new Date().toISOString(),
  source_lib: relativeSourceLib,
  cases: [
    encodeGoldenCase({ id: 'a_calibration_50x30', pngName: 'a_calibration_50x30.png', printDirection: 'top', density: 3, labelType: 1, quantity: 1 }),
    encodeGoldenCase({ id: 'c_qr_code', pngName: 'c_qr_code.png', printDirection: 'top', density: 3, labelType: 1, quantity: 1 }),
    encodeGoldenCase({ id: 'o8_left_dir_pantry_384x240', pngName: 'b_starter_pantry.png', printDirection: 'left', density: 3, labelType: 1, quantity: 1 }),
    encodeGoldenCase({ id: 'o8_qty3_density5_50x30', pngName: 'b_starter_price.png', printDirection: 'top', density: 5, labelType: 1, quantity: 3 }),
    encodeGoldenCase({ id: 'o8_40x30_density1_lt2_qty2', pngName: 'c_qr_code.png', printDirection: 'top', density: 1, labelType: 2, quantity: 2, cropSize: { w: 320, h: 240 } }),
    encodeGoldenCase({ id: 'o8_30x15_left_density4', pngName: 'b_starter_box.png', printDirection: 'left', density: 4, labelType: 1, quantity: 2, cropSize: { w: 240, h: 120 } }),
  ],
}

const outPath = path.join(goldenDir, 'b1_packets_golden.json')
fs.writeFileSync(outPath, JSON.stringify(out, null, 2))
for (const c of out.cases) {
  console.log(`${c.id}: dir=${c.print_direction} ${c.width}x${c.height} q=${c.quantity} d=${c.density} lt=${c.label_type} rowsData=${c.rows_data_count} packets=${c.packet_count} wireBytes=${c.total_wire_bytes} sha256=${c.wire_stream_sha256.slice(0, 16)}...`)
}
console.log(`Wrote ${outPath}`)
