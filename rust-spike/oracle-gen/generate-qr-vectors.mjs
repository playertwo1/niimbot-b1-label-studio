// Generates rust/crates/label-core/tests/golden/qr_vectors.json from the real node-qrcode used by the TS app.
// Run from repo root: node rust-spike/oracle-gen/generate-qr-vectors.mjs
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const QRCode = require('qrcode')

let seed = 12345
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const pick = (s) => s[Math.floor(rnd() * s.length)]
const pools = {
  digit: '0123456789', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', sym: ' $%*+-./:', lower: 'abcdefghijklmnopqrstuvwxyz',
  other: '?=&_#@!,;()[]{}áéíóúçãõâêÀÉÇ€', all: null,
}
const fixed = [
  'B1 50x30 CAL', 'https://niimbot.example/b1?id=42', 'ITEM-77', 'ROT-QR', 'LOW ECC ITEM-77', 'HIGH ECC ITEM-77',
  '0123456789', '01234567890123456789', 'ABC123', 'abc123', 'HELLO WORLD', 'Hello World', 'Café Especial Torra Média 250g',
  'LOTE 2026-12-01 VAL 2027-06-30', 'SKU-000123', 'sku-000123', 'https://example.com/a/b?x=1&y=2', 'WIFI:T:WPA;S:casa;P:senha123;;',
  'BEGIN:VCARD', '1', 'A', 'a', '12345678901234567890123456789012345678901234567890', 'A1B2C3D4E5F6G7H8I9J0', '7891234567895',
  'R$ 12,50', 'PRODUTO 100% ALGODAO', 'tel:+5511999999999', 'mailto:a@b.co', 'AB-12-cd-34', '00012345', 'X', 'Z9z9',
]
const texts = new Set(fixed)
const kinds = ['digit', 'upper', 'sym', 'lower', 'other']
while (texts.size < 260) {
  const parts = 1 + Math.floor(rnd() * 5)
  let s = ''
  for (let p = 0; p < parts; p++) {
    const k = pick(kinds); const len = 1 + Math.floor(rnd() * (rnd() < 0.2 ? 30 : 9))
    for (let i = 0; i < len; i++) s += pick(pools[k])
  }
  texts.add(s)
}
const out = []
for (const text of texts) for (const ecl of ['L', 'M', 'Q', 'H']) {
  try {
    const q = QRCode.create(text, { errorCorrectionLevel: ecl })
    const size = q.modules.size
    const rows = []
    for (let y = 0; y < size; y++) { let r = ''; for (let x = 0; x < size; x++) r += q.modules.get(y, x) ? '#' : '.'; rows.push(r) }
    out.push({ text, ecl, version: q.version, mask: q.maskPattern, rows })
  } catch (e) { /* too long for the level: skipped */ }
}
writeFileSync(new URL('../../rust/crates/label-core/tests/golden/qr_vectors.json', import.meta.url), JSON.stringify({ generator: 'node-qrcode via frontend/node_modules', count: out.length, vectors: out }))
console.log('vectors', out.length)
