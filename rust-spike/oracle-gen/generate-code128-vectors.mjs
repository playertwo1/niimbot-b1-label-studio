// Generates rust/crates/label-core/tests/golden/code128_vectors.json from the real JsBarcode used by the TS app.
// Run from repo root: node rust-spike/oracle-gen/generate-code128-vectors.mjs
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const JsBarcode = require('jsbarcode')
let seed = 777
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const pools = ['0123456789', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '-_./: #$%&()*+,;=?@']
const fixed = ['ABC-1234', '789123456789', 'LOT-90', 'PAT2026', 'ITEM-77', '12', '1234', '123456', '12345', 'A1', '90', 'AB12', 'AB1234', 'AB12345', '1234AB', '12AB34', 'a', 'Hello World', 'SKU-000123', '7891234567895', '00012345', 'X', '2026-12-01', 'LOT-9', 'LOT-900', 'LOT-9000', 'abc123456def', '0', '99', '999', '9999']
const set = new Set(fixed)
while (set.size < 400) {
  let s = ''; const parts = 1 + Math.floor(rnd() * 4)
  for (let p = 0; p < parts; p++) { const pool = pools[Math.floor(rnd() * pools.length)]; const len = 1 + Math.floor(rnd() * 8); for (let i = 0; i < len; i++) s += pool[Math.floor(rnd() * pool.length)] }
  set.add(s)
}
const vectors = []
for (const text of set) { try { const o = {}; JsBarcode(o, text, { format: 'CODE128', displayValue: false }); vectors.push({ text, bits: o.encodings.map((e) => e.data).join('') }) } catch (e) { /* unsupported */ } }
writeFileSync(new URL('../../rust/crates/label-core/tests/golden/code128_vectors.json', import.meta.url), JSON.stringify({ generator: 'JsBarcode CODE128_AUTO', count: vectors.length, vectors }))
console.log('vectors', vectors.length)
