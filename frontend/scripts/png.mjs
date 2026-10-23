// Shared PNG I/O for the scripts. Node built-ins only.
// Encoder: 8-bit grey (1 channel) or RGBA (4 channels), non-interlaced, filter 0.
// Decoder: 8-bit grey, RGB, palette, grey+alpha and RGBA, non-interlaced, filters 0-4.
import zlib from 'node:zlib'

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// zlib.crc32 needs Node 22.2+; the table is the fallback for older runtimes.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32Table = (buf) => {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const crc32 = typeof zlib.crc32 === 'function' ? zlib.crc32 : crc32Table

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'latin1')
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  typeBuf.copy(out, 4)
  data.copy(out, 8)
  out.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 8 + data.length)
  return out
}

/** `channels` 1 = grey (colour type 0), 4 = RGBA (colour type 6). `data` is row-major, 8-bit. */
export function encodePng(width, height, channels, data) {
  const colorType = channels === 1 ? 0 : channels === 4 ? 6 : null
  if (colorType === null) throw new RangeError(`channels must be 1 or 4, got ${channels}`)
  if (data.length !== width * height * channels) throw new RangeError('data length does not match size')
  const stride = width * channels
  // Each scanline starts with filter byte 0 (None).
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = colorType
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

function predict(type, a, b, c) {
  switch (type) {
    case 1: return a
    case 2: return b
    case 3: return (a + b) >> 1
    case 4: return paeth(a, b, c)
    default: return 0
  }
}

function unfilter(raw, width, height, channels) {
  const stride = width * channels
  const out = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)]
    if (type > 4) throw new Error(`unknown PNG filter type ${type}`)
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x
      const a = x >= channels ? out[i - channels] : 0
      const b = y > 0 ? out[i - stride] : 0
      const c = x >= channels && y > 0 ? out[i - stride - channels] : 0
      out[i] = (raw[y * (stride + 1) + 1 + x] + predict(type, a, b, c)) & 0xff
    }
  }
  return out
}

function toRgba(px, count, colorType, plte, trns) {
  const channels = CHANNELS[colorType]
  const out = new Uint8Array(count * 4)
  // tRNS is a colour key for types 0 and 2 (16-bit samples) and per-entry alpha for type 3.
  const key = trns && (colorType === 0 || colorType === 2)
    ? Array.from({ length: channels }, (_, j) => trns.readUInt16BE(2 * j))
    : null
  for (let p = 0; p < count; p++) {
    const s = p * channels
    const o = p * 4
    if (colorType === 3) {
      const i = px[s]
      if (3 * i + 3 > plte.length) throw new Error('PNG palette index is out of range')
      out[o] = plte[3 * i]
      out[o + 1] = plte[3 * i + 1]
      out[o + 2] = plte[3 * i + 2]
      out[o + 3] = trns && i < trns.length ? trns[i] : 255
      continue
    }
    if (colorType === 0 || colorType === 4) out.fill(px[s], o, o + 3)
    else out.set(px.subarray(s, s + 3), o)
    out[o + 3] = colorType === 4 ? px[s + 1] : colorType === 6 ? px[s + 3] : 255
    if (key && key.every((k, j) => px[s + j] === k)) out[o + 3] = 0
  }
  return out
}

/** Returns `{ width, height, rgba }` with 4 bytes per pixel, row-major. */
export function decodePng(buffer) {
  const buf = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG file (bad signature)')
  let ihdr = null
  let plte = null
  let trns = null
  const idat = []
  for (let offset = 8; offset + 8 <= buf.length;) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('latin1')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    if (data.length !== length) throw new Error(`truncated PNG chunk ${type}`)
    offset += 12 + length
    if (type === 'IHDR') ihdr = data
    else if (type === 'PLTE') plte = data
    else if (type === 'tRNS') trns = data
    else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
  }
  if (!ihdr || ihdr.length !== 13) throw new Error('PNG has no IHDR chunk')
  const width = ihdr.readUInt32BE(0)
  const height = ihdr.readUInt32BE(4)
  const [bitDepth, colorType, compression, filterMethod, interlace] = ihdr.subarray(8, 13)
  if (!width || !height) throw new Error('PNG has zero width or height')
  if (bitDepth !== 8) throw new Error(`unsupported PNG bit depth ${bitDepth} (only 8 is supported)`)
  if (CHANNELS[colorType] === undefined) throw new Error(`unsupported PNG colour type ${colorType}`)
  if (interlace !== 0) throw new Error('interlaced PNG is not supported')
  if (compression !== 0 || filterMethod !== 0) throw new Error('unsupported PNG compression or filter method')
  if (colorType === 3 && !plte) throw new Error('palette PNG has no PLTE chunk')
  if (idat.length === 0) throw new Error('PNG has no IDAT data')

  const channels = CHANNELS[colorType]
  const raw = zlib.inflateSync(Buffer.concat(idat))
  if (raw.length !== (width * channels + 1) * height) throw new Error('PNG image data has the wrong size')
  const pixels = unfilter(raw, width, height, channels)
  return { width, height, rgba: toRgba(pixels, width * height, colorType, plte, trns) }
}
