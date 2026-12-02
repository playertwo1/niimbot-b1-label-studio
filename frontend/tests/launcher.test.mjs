import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/launcher.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const { fetchLauncherBackendUrl } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64')
)

const reply = (body, { ok = true, type = 'application/json' } = {}) => async () => ({
  ok,
  headers: { get: () => type },
  json: async () => body,
})

test('returns the daemon URL served by the launcher', async () => {
  assert.equal(await fetchLauncherBackendUrl(reply({ backendUrl: ' http://localhost:8000 ' })), 'http://localhost:8000')
})

test('empty when the daemon is not running', async () => {
  assert.equal(await fetchLauncherBackendUrl(reply({ backendUrl: '' })), '')
})

test('ignores the SPA fallback (html), errors, network failures and wrong shapes', async () => {
  assert.equal(await fetchLauncherBackendUrl(reply({}, { type: 'text/html' })), '')
  assert.equal(await fetchLauncherBackendUrl(reply({ backendUrl: 'x' }, { ok: false })), '')
  assert.equal(await fetchLauncherBackendUrl(async () => { throw new Error('offline') }), '')
  assert.equal(await fetchLauncherBackendUrl(reply({ backendUrl: 42 })), '')
})
