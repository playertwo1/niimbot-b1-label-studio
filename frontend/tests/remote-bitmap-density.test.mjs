import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function importTs(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
}

const {
  MIN_PRINT_DENSITY,
  MAX_PRINT_DENSITY,
  clampPrintDensity,
  normalizeRemoteDensity,
  resolveInitialPrintDensity,
} = await importTs('../src/lib/remote-bitmap.ts')
const { ptBR } = await importTs('../src/i18n/pt-BR.ts')

test('clampPrintDensity and normalizeRemoteDensity enforce 1..5 bounds', () => {
  assert.equal(MIN_PRINT_DENSITY, 1)
  assert.equal(MAX_PRINT_DENSITY, 5)

  assert.equal(clampPrintDensity(1), 1)
  assert.equal(clampPrintDensity(5), 5)
  assert.equal(clampPrintDensity(0), 1)
  assert.equal(clampPrintDensity(-10), 1)
  assert.equal(clampPrintDensity(9), 5)
  assert.equal(clampPrintDensity(3.6), 4)
  assert.equal(clampPrintDensity(Number.NaN), 3)

  assert.equal(normalizeRemoteDensity(5), 5)
  assert.equal(normalizeRemoteDensity(0), 1)
  assert.equal(normalizeRemoteDensity(8), 5)
  assert.equal(normalizeRemoteDensity(undefined), undefined)
  assert.equal(normalizeRemoteDensity(Number.NaN), undefined)
  assert.equal(normalizeRemoteDensity('5'), undefined)
})

test('resolveInitialPrintDensity prefers initialDensity over template.density and clamps both to 1..5', () => {
  // Remote bitmap job with density 5 overrides template density 3
  assert.equal(resolveInitialPrintDensity(5, 3), 5)
  assert.equal(resolveInitialPrintDensity(1, 4), 1)

  // Out-of-range initialDensity is clamped
  assert.equal(resolveInitialPrintDensity(9, 3), 5)
  assert.equal(resolveInitialPrintDensity(0, 3), 1)

  // Editor prints and history reprints pass undefined and keep template.density
  assert.equal(resolveInitialPrintDensity(undefined, 3), 3)
  assert.equal(resolveInitialPrintDensity(undefined, 4), 4)
  assert.equal(resolveInitialPrintDensity(undefined, 9), 5)
  assert.equal(resolveInitialPrintDensity(undefined, 0), 1)
})

test('App.tsx wraps remote bitmap atob in try/catch, sets pt-BR error, and forwards initialDensity to PrintDialog', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')

  assert.equal(typeof ptBR.messages.remoteBitmapInvalidBase64, 'string')
  assert.ok(ptBR.messages.remoteBitmapInvalidBase64.length > 0)

  assert.match(appSource, /try\s*\{[\s\S]*?atob\(event\.bitmap_b64\)[\s\S]*?\}\s*catch\s*\{[\s\S]*?setError\(ptBR\.messages\.remoteBitmapInvalidBase64\)/)
  assert.match(appSource, /density:\s*normalizeRemoteDensity\(event\.density\)/)
  assert.match(appSource, /initialDensity=\{remotePrintReview\?\.kind === 'bitmap' \? remotePrintReview\.density : undefined\}/)

  assert.match(dialogSource, /initialDensity\?:\s*number/)
  assert.match(dialogSource, /useState\(\(\)\s*=>\s*resolveInitialPrintDensity\(initialDensity,\s*template\.density\)\)/)
})
