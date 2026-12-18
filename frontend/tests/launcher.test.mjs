import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { runStartupTemplateLoad } from '../src/lib/workspace-state.ts'

const source = await readFile(new URL('../src/lib/launcher.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const {
  discoverLauncherBackendUrl,
  fetchLauncherBackendUrl,
  fetchLauncherStatus,
} = await import(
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

test('fetchLauncherStatus parses structured starting, ready, unavailable, and legacy payloads', async () => {
  assert.deepEqual(
    await fetchLauncherStatus(reply({ status: 'starting', backendUrl: '' })),
    { status: 'starting', backendUrl: '' },
  )
  assert.deepEqual(
    await fetchLauncherStatus(reply({ status: 'ready', backendUrl: ' http://localhost:8000 ' })),
    { status: 'ready', backendUrl: 'http://localhost:8000' },
  )
  assert.deepEqual(
    await fetchLauncherStatus(reply({ status: 'unavailable', backendUrl: '' })),
    { status: 'unavailable', backendUrl: '' },
  )
  // Backward compatibility: legacy payload with only backendUrl
  assert.deepEqual(
    await fetchLauncherStatus(reply({ backendUrl: 'http://localhost:8000' })),
    { status: 'ready', backendUrl: 'http://localhost:8000' },
  )
  assert.deepEqual(
    await fetchLauncherStatus(reply({ backendUrl: '' })),
    { status: 'unavailable', backendUrl: '' },
  )
  // Malformed or non-JSON responses map to unavailable
  assert.deepEqual(
    await fetchLauncherStatus(reply({ status: 'ready', backendUrl: '' })),
    { status: 'unavailable', backendUrl: '' },
  )
  assert.deepEqual(
    await fetchLauncherStatus(reply('not-an-object')),
    { status: 'unavailable', backendUrl: '' },
  )
  assert.deepEqual(
    await fetchLauncherStatus(reply({}, { type: 'text/html; charset=utf-8' })),
    { status: 'unavailable', backendUrl: '' },
  )
})

test('discoverLauncherBackendUrl retries with bounded backoff while starting and resolves once ready', async () => {
  const responses = [
    { status: 'starting', backendUrl: '' },
    { status: 'starting', backendUrl: '' },
    { status: 'starting', backendUrl: '' },
    { status: 'ready', backendUrl: 'http://localhost:8000' },
  ]
  let fetchCalls = 0
  const sleepDelays = []

  const url = await discoverLauncherBackendUrl({
    fetchImpl: async () => {
      const body = responses[fetchCalls++]
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => body,
      }
    },
    retryDelaysMs: [100, 200, 400, 800],
    sleep: async (ms) => {
      sleepDelays.push(ms)
    },
  })

  assert.equal(url, 'http://localhost:8000')
  assert.equal(fetchCalls, 4)
  assert.deepEqual(sleepDelays, [100, 200, 400])
})

test('discoverLauncherBackendUrl stops after retry budget expires when daemon stays starting', async () => {
  let fetchCalls = 0
  const sleepDelays = []

  const url = await discoverLauncherBackendUrl({
    fetchImpl: async () => {
      fetchCalls += 1
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ status: 'starting', backendUrl: '' }),
      }
    },
    retryDelaysMs: [50, 100, 200],
    sleep: async (ms) => {
      sleepDelays.push(ms)
    },
  })

  assert.equal(url, '')
  assert.equal(fetchCalls, 4) // 1 initial attempt + 3 retries
  assert.deepEqual(sleepDelays, [50, 100, 200])
})

test('discoverLauncherBackendUrl makes no retries on unavailable, 404, HTML fallback, or network failure', async () => {
  const cases = [
    reply({ status: 'unavailable', backendUrl: '' }),
    reply({ backendUrl: '' }),
    reply({}, { ok: false }),
    reply({}, { type: 'text/html' }),
    async () => { throw new Error('ECONNREFUSED') },
  ]

  for (const stub of cases) {
    let fetchCalls = 0
    let sleepCalls = 0
    const url = await discoverLauncherBackendUrl({
      fetchImpl: async (...args) => {
        fetchCalls += 1
        return stub(...args)
      },
      retryDelaysMs: [50, 100, 200],
      sleep: async () => {
        sleepCalls += 1
      },
    })
    assert.equal(url, '')
    assert.equal(fetchCalls, 1)
    assert.equal(sleepCalls, 0)
  }
})

test('discoverLauncherBackendUrl stops immediately if daemon transitions from starting to unavailable', async () => {
  const responses = [
    { status: 'starting', backendUrl: '' },
    { status: 'unavailable', backendUrl: '' },
    { status: 'ready', backendUrl: 'http://localhost:8000' },
  ]
  let fetchCalls = 0
  let sleepCalls = 0

  const url = await discoverLauncherBackendUrl({
    fetchImpl: async () => {
      const body = responses[fetchCalls++]
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => body,
      }
    },
    retryDelaysMs: [50, 100, 200],
    sleep: async () => {
      sleepCalls += 1
    },
  })

  assert.equal(url, '')
  assert.equal(fetchCalls, 2)
  assert.equal(sleepCalls, 1)
})

test('discoverLauncherBackendUrl cancels pending retry timer immediately on AbortSignal', async () => {
  const controller = new AbortController()
  let fetchCalls = 0

  const pending = discoverLauncherBackendUrl({
    fetchImpl: async () => {
      fetchCalls += 1
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ status: 'starting', backendUrl: '' }),
      }
    },
    signal: controller.signal,
    // Very long timer proves abort clears it immediately rather than waiting
    retryDelaysMs: [60_000],
  })

  // Wait one tick so the first fetch completes and enters the retry sleep
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(fetchCalls, 1)

  const startedAt = Date.now()
  controller.abort()
  const url = await pending
  const elapsedMs = Date.now() - startedAt

  assert.equal(url, '')
  assert.equal(fetchCalls, 1)
  assert.ok(elapsedMs < 1000, `expected abort to resolve immediately, took ${elapsedMs}ms`)
})

test('runStartupTemplateLoad finishes local template loading immediately while launcher discovery retries and respects cancellation', async () => {
  const loadingEvents = []
  const connectedUrls = []
  let fetchCalls = 0
  const controller = new AbortController()

  let releaseSleep
  const sleepCalled = new Promise((resolve) => {
    releaseSleep = resolve
  })

  const runPromise = runStartupTemplateLoad({
    loadLocalState: async () => ({
      templates: [],
      lastTemplateId: null,
      storedBackendUrl: null,
    }),
    onLoaded: () => {},
    onLoadingChange: (loading) => {
      loadingEvents.push(loading)
    },
    resolveBackendUrl: async (storedUrl) => {
      if (controller.signal.aborted) return null
      return storedUrl ?? (await discoverLauncherBackendUrl({
        signal: controller.signal,
        fetchImpl: async () => {
          fetchCalls += 1
          return {
            ok: true,
            headers: { get: () => 'application/json' },
            json: async () => ({ status: 'starting', backendUrl: '' }),
          }
        },
        retryDelaysMs: [60_000],
        sleep: async (_ms, sig) => {
          releaseSleep()
          await new Promise((resolve) => {
            if (sig?.aborted) return resolve()
            sig?.addEventListener('abort', () => resolve(), { once: true })
          })
        },
      }))
    },
    onBackendUrl: (url) => {
      if (controller.signal.aborted) return
      connectedUrls.push(url)
    },
    isCancelled: () => false,
  })

  await sleepCalled
  // Local templates already finished loading while discovery is still waiting to retry
  assert.deepEqual(loadingEvents, [false])
  assert.equal(fetchCalls, 1)

  // Simulate user saving a manual backendUrl in Settings while discovery is polling
  controller.abort()
  await runPromise

  assert.deepEqual(connectedUrls, [])
  assert.equal(fetchCalls, 1)
})

test('App.tsx and launcher/Program.cs wire discovery cancellation and daemon cleanup on server errors', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const programSrc = await readFile(new URL('../../launcher/Program.cs', import.meta.url), 'utf8')
  const daemonProbeSrc = await readFile(new URL('../../launcher/DaemonProbe.cs', import.meta.url), 'utf8')

  assert.match(appSrc, /discoverLauncherBackendUrl\(\{\s*signal:\s*discoveryController\.signal\s*\}\)/)
  assert.match(appSrc, /launcherDiscoveryAbortRef\.current\?\.abort\(\)/)
  assert.match(appSrc, /discoveryController\.abort\(\)/)

  assert.match(programSrc, /MapGet\("\/launcher\.json"/)
  assert.match(
    programSrc,
    /DaemonProbe\.GetDaemonStateAsync\(\s*DaemonPort,\s*DaemonUrl,\s*IsDaemonProcessRunning,\s*cancellationToken\s*\)/,
  )
  assert.match(programSrc, /Results\.Json\(new\s*\{\s*status,\s*backendUrl\s*\}\)/)
  assert.match(daemonProbeSrc, /return \("ready", daemonUrl\)/)
  assert.match(daemonProbeSrc, /return \("starting", ""\)/)
  assert.match(daemonProbeSrc, /return \("unavailable", ""\)/)
  const stopDaemonInCatchMatches = programSrc.match(/catch \(Exception ex\)\s*\{\s*StopServer\(\);\s*StopDaemon\(\);/g) ?? []
  assert.equal(stopDaemonInCatchMatches.length, 2, 'Main and RestartServer catch blocks must both call StopDaemon() after StopServer()')
})
