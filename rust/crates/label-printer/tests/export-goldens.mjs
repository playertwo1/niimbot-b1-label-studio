import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'

const require = createRequire(new URL('../../../../frontend/package.json', import.meta.url))
const { version } = require('@mmote/niimbluelib/package.json')
if (version !== '0.0.1-alpha.39') throw new Error('Unexpected oracle version: ' + version)
const { ImageEncoder, PacketGenerator: P } = require('@mmote/niimbluelib')

const hex = packets => packets.map(packet => Buffer.from(packet.toBytes()).toString('hex'))
const cases = [
  ['white_min', 8, 1, 'top', 1, 1, 1, 'white'],
  ['black_tall', 384, 601, 'top', 2, 2, 2, 'black'],
  ['sparse_left', 257, 128, 'left', 3, 5, 7, 'sparse'],
  ['dense_top', 136, 17, 'top', 4, 1, 256, 'dense'],
  ['white_left', 384, 8, 'left', 5, 1, 3, 'white'],
  ['left_min_feed', 1, 384, 'left', 1, 1, 1, 'black'],
].map(([id, width, height, print_direction, density, label_type, quantity, pattern]) => {
  const rgba = Buffer.alloc(width * height * 4, 255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const black = pattern === 'black' ||
        (pattern === 'sparse' && (y * 7 + x * 11) % 97 === 0) ||
        (pattern === 'dense' && (y * 7 + x * 11) % 17 < 9)
      if (black) rgba.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3)
    }
  }
  const canvas = {
    width,
    height,
    getContext: () => ({ getImageData: () => ({ data: rgba, width, height }) }),
  }
  const image = ImageEncoder.encodeCanvas(canvas, print_direction)
  return {
    id, width, height, print_direction, density, label_type, quantity, pattern,
    packets_hex: hex([
      P.connect(), P.setDensity(density), P.setLabelType(label_type), P.printStart7b(quantity, 0),
      P.pageStart(), P.setPageSize6b(image.rows, image.cols, quantity),
      ...P.writeImageData(image, { printheadPixels: 384 }), P.pageEnd(), P.printEnd(),
    ]),
  }
})

const source_lib = '@mmote/niimbluelib@' + version
const extra_requests = hex([P.getPrinterStatusData(), P.getPrinterInfo(8), P.printStatus()])
writeFileSync(new URL('b1-extra.json', import.meta.url),
  JSON.stringify({ source_lib, extra_requests, cases }, null, 2) + '\n')
