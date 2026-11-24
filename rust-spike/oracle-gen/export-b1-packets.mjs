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

function encodeGoldenCase(id, pngName) {
  const pngBytes = fs.readFileSync(path.join(goldenDir, pngName))
  const { width, height, rgba } = decodePng(pngBytes)
  const mockCanvas = {
    width,
    height,
    getContext: () => ({
      getImageData: () => ({ width, height, data: rgba }),
    }),
  }

  const encoded = ImageEncoder.encodeCanvas(mockCanvas, 'top')
  const packets = [
    PacketGenerator.connect(),
    PacketGenerator.setDensity(3),
    PacketGenerator.setLabelType(1),
    PacketGenerator.printStart7b(1, 0),
    PacketGenerator.pageStart(),
    PacketGenerator.setPageSize6b(encoded.rows, encoded.cols, 1),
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
    width,
    height,
    print_direction: 'top',
    printhead_pixels: 384,
    density: 3,
    label_type: 1,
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
  source_lib: libPath,
  cases: [
    encodeGoldenCase('a_calibration_50x30', 'a_calibration_50x30.png'),
    encodeGoldenCase('c_qr_code', 'c_qr_code.png'),
  ],
}

const outPath = path.join(goldenDir, 'b1_packets_golden.json')
fs.writeFileSync(outPath, JSON.stringify(out, null, 2))
for (const c of out.cases) {
  console.log(`${c.id}: rowsData=${c.rows_data_count} packets=${c.packet_count} wireBytes=${c.total_wire_bytes} sha256=${c.wire_stream_sha256.slice(0, 16)}...`)
}
console.log(`Wrote ${outPath}`)
