// Regenerates data/*.json from the TypeScript oracle (frontend/src). Needs Node >= 22.6 (type stripping), no npm install.
// Usage (repo root): node rust/crates/label-assets/scripts/gen-data.mjs [--check]
// --check compares instead of writing and exits 1 when the committed data is stale.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const fe = join(here, '../../../../frontend/src')
const out = join(here, '../data')
const imp = (p) => import(pathToFileURL(join(fe, p)).href)
const check = process.argv.includes('--check')
let stale = 0
const dump = (name, v) => {
  const text = JSON.stringify(v, null, 1) + '\n'
  if (!check) return writeFileSync(join(out, name), text)
  // Windows checkouts may turn LF into CRLF: ignore the carriage returns.
  if (readFileSync(join(out, name), 'utf8').replaceAll(String.fromCharCode(13), '') !== text) {
    stale++
    console.error('STALE', name)
  }
}

const { CURATED_ICONS } = await imp('data/curated-icons.ts')
// Intentional divergence from the TS oracle (see icon-overrides.json): every "Lucide" icon is either proven identical to
// upstream, replaced by the upstream icon, or labelled "Lucide-adaptado". Anything else must fail loudly.
const ov = JSON.parse(readFileSync(join(here, 'icon-overrides.json'), 'utf8'))
const curated = CURATED_ICONS.map(({ id, name, category, keywords, source, svg }) => {
  if (source !== 'Lucide') return { id, name, category, keywords, source, svg }
  if (ov.replaced[id]) return { id, name, category, keywords, source: 'Lucide', svg: ov.replaced[id].svg }
  if (ov.identical[id]) return { id, name, category, keywords, source: 'Lucide', svg }
  if (ov.adapted.includes(id)) return { id, name, category, keywords, source: 'Lucide-adaptado', svg }
  throw new Error(`icon ${id} has Lucide source but no entry in icon-overrides.json`)
})
dump('curated_icons.json', curated)

// Search oracle: the filter from IconModal.tsx (lowercase substring over name, category, keywords).
const QUERIES = ['', ' ', 'cafe', 'café', 'CAFE', 'Café', 'xicara', 'rede', 'wifi', 'cab', 'cabo', 'saude', 'saúde', 'ferramenta', 'zzzz', 'fiscal', 'ç', 'a']
const search = (q, cat) => {
  const s = q.trim().toLowerCase()
  return CURATED_ICONS.filter((i) => {
    if (cat && i.category !== cat) return false
    if (!s) return true
    return i.name.toLowerCase().includes(s) || i.category.toLowerCase().includes(s) || i.keywords.some((k) => k.toLowerCase().includes(s))
  }).map((i) => i.id)
}
dump('search_oracle.json', [
  ...QUERIES.map((q) => ({ q, category: null, ids: search(q, null) })),
  { q: 'rede', category: 'Rede', ids: search('rede', 'Rede') },
  { q: '', category: 'Saúde', ids: search('', 'Saúde') },
])

const { buildIconPrompt } = await imp('lib/icon-prompt.ts')
const DESC = '  caixa "azul" \\ de\n' + String.fromCharCode(0) + ' ferramentas  '
const prompts = []
for (const style of ['silhueta', 'contorno-grosso', 'pictograma'])
  for (const simplification of ['maxima', 'alta', 'moderada'])
    for (const variation of [1, 2, 3])
      prompts.push({ description: DESC, style, simplification, variation, prompt: buildIconPrompt({ description: DESC, style, simplification, variation }) })
dump('prompt_oracle.json', prompts)

const { ICONS } = await imp('data/icon-list.ts')
dump('png_icon_index.json', ICONS)

const { CURATED_FONTS } = await imp('data/font-families.ts')
dump('fonts.json', CURATED_FONTS)

const { starterTemplates } = await imp('data/starter-templates.ts')
dump('starters.json', starterTemplates.map(({ id, name, category, description, content }) => ({ id, name, category, description, content })))

// Frames take (w,h) and build ids with Date.now()/Math.random(): stub both so output is deterministic.
const { FRAME_TEMPLATES } = await imp('data/frame-templates.ts')
const realNow = Date.now
const realRandom = Math.random
Date.now = () => 0
Math.random = () => 0
const DIMS = [[400, 240], [240, 400], [240, 240], [640, 240], [240, 640]] // profile canvases + portrait
const frames = FRAME_TEMPLATES.map((f) => ({
  id: f.id,
  name: f.name,
  category: f.category,
  description: f.description,
  nodes: Object.fromEntries(DIMS.map(([w, h]) => [`${w}x${h}`, f.createNodes(w, h).map((n) => ({ ...n, id: n.id.replace(/-0-$/, '') }))])),
}))
Date.now = realNow
Math.random = realRandom
dump('frames.json', frames)

const { ptBR } = await imp('i18n/pt-BR.ts')
const strings = {}
const fns = []
const walk = (o, p) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k
    if (typeof v === 'string') strings[key] = v
    else if (typeof v === 'function') fns.push(key)
    else walk(v, key)
  }
}
walk(ptBR, '')
dump('pt_br.json', { strings, functions: fns })

if (stale) process.exit(1)
console.log(check ? 'in sync' : 'written', CURATED_ICONS.length, ICONS.length, CURATED_FONTS.length, starterTemplates.length, frames.length, Object.keys(strings).length, fns.length)
