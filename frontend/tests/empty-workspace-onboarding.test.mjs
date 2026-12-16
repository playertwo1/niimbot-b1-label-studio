import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  resolveNextSelectedTemplateId,
  resolveStartupTemplateId,
  runStartupTemplateLoad,
  sortRecentTemplates,
} from '../src/lib/workspace-state.ts'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeTemplate(id, overrides = {}) {
  return {
    id,
    name: `Modelo ${id}`,
    mode: 'canvas',
    canvas_json: null,
    html: null,
    variables: [],
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 3,
    print_rows: [],
    variable_text: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('runStartupTemplateLoad clears loadingTemplates immediately after IndexedDB resolves without waiting for launcher backend discovery', async () => {
  const localDeferred = createDeferred()
  const backendDeferred = createDeferred()
  const loadingEvents = []
  let loadedTemplates = null
  let selectedId = null
  let resolvedBackend = null

  const runPromise = runStartupTemplateLoad({
    loadLocalState: () => localDeferred.promise,
    routeTemplateId: undefined,
    onLoaded: (tpls, nextId) => {
      loadedTemplates = tpls
      selectedId = nextId
    },
    onLoadingChange: (loading) => {
      loadingEvents.push(loading)
    },
    resolveBackendUrl: () => backendDeferred.promise,
    onBackendUrl: (url) => {
      resolvedBackend = url
    },
  })

  // While IndexedDB is still pending, loadingTemplates has not cleared yet
  assert.deepEqual(loadingEvents, [])

  const tplA = makeTemplate('tpl-a')
  localDeferred.resolve({
    templates: [tplA],
    lastTemplateId: 'tpl-a',
    storedBackendUrl: null,
  })

  // Flush microtasks so local state resolves while backend discovery is still pending
  await Promise.resolve()
  await Promise.resolve()

  assert.deepEqual(loadingEvents, [false], 'loadingTemplates must clear as soon as IndexedDB finishes')
  assert.equal(loadedTemplates.length, 1)
  assert.equal(selectedId, 'tpl-a')
  assert.equal(resolvedBackend, null, 'backend discovery is still pending')

  backendDeferred.resolve('http://127.0.0.1:8000')
  await runPromise
  assert.equal(resolvedBackend, 'http://127.0.0.1:8000')
})

test('runStartupTemplateLoad clears loadingTemplates in finally even when IndexedDB rejects', async () => {
  const loadingEvents = []
  let backendCalled = false

  await assert.rejects(
    runStartupTemplateLoad({
      loadLocalState: async () => {
        throw new Error('IndexedDB unavailable')
      },
      onLoaded: () => {
        assert.fail('onLoaded should not be called when loadLocalState rejects')
      },
      onLoadingChange: (loading) => {
        loadingEvents.push(loading)
      },
      resolveBackendUrl: async () => {
        backendCalled = true
        return null
      },
      onBackendUrl: () => {},
    }),
    /IndexedDB unavailable/
  )

  assert.deepEqual(loadingEvents, [false], 'loadingTemplates must transition to false in finally on error')
  assert.equal(backendCalled, false, 'backend discovery should not run if local load failed')
})

test('resolveStartupTemplateId prioritizes route param, then lastTemplateId, else null', () => {
  const templates = [makeTemplate('a'), makeTemplate('b')]
  assert.equal(resolveStartupTemplateId(templates, 'b', 'a'), 'b')
  assert.equal(resolveStartupTemplateId(templates, 'missing', 'a'), 'a')
  assert.equal(resolveStartupTemplateId(templates, 'missing', 'also-missing'), null)
  assert.equal(resolveStartupTemplateId([], 'a', 'b'), null)
})

test('resolveNextSelectedTemplateId selects next remaining template when active is deleted and null when last is deleted', () => {
  const templates = [makeTemplate('a'), makeTemplate('b'), makeTemplate('c')]

  // Deleting active middle template picks the next one ('c')
  assert.equal(resolveNextSelectedTemplateId(templates, 'b', 'b'), 'c')
  // Deleting active first template picks the new first one ('b')
  assert.equal(resolveNextSelectedTemplateId(templates, 'a', 'a'), 'b')
  // Deleting active last template picks the new last one ('b')
  assert.equal(resolveNextSelectedTemplateId(templates, 'c', 'c'), 'b')
  // Deleting a non-active template preserves the active selection
  assert.equal(resolveNextSelectedTemplateId(templates, 'b', 'a'), 'a')
  // Deleting the final remaining template returns null
  assert.equal(resolveNextSelectedTemplateId([makeTemplate('only')], 'only', 'only'), null)
})

test('sortRecentTemplates orders by updated_at descending and respects limit', () => {
  const templates = [
    makeTemplate('old', { updated_at: '2026-01-01T10:00:00.000Z' }),
    makeTemplate('newest', { updated_at: '2026-01-03T10:00:00.000Z' }),
    makeTemplate('mid', { updated_at: '2026-01-02T10:00:00.000Z' }),
  ]
  assert.deepEqual(
    sortRecentTemplates(templates, 2).map((t) => t.id),
    ['newest', 'mid']
  )
})

test('EmptyWorkspace component contract: lazy starter count, inline actions, saved list, readOnly guard, and accessibility', async () => {
  const src = await readFile(new URL('../src/components/projects/EmptyWorkspace.tsx', import.meta.url), 'utf8')

  assert.match(src, /from '\.\.\/\.\.\/data\/starter-templates-meta'/, 'must import count from starter-templates-meta')
  assert.doesNotMatch(src, /starter-templates['"]/, 'must never eagerly import starter-templates.ts')
  assert.match(src, /STARTER_TEMPLATES_COUNT/)
  assert.match(src, /onOpenGallery/)
  assert.match(src, /onOpenQuickLabel/)
  assert.match(src, /onCreateBlankTemplate/)
  assert.match(src, /onOpenBackup/)
  assert.match(src, /onSelectTemplate/)
  assert.match(src, /!readOnly/, 'must hide creation actions in readOnly (preview/print) routes')
  assert.match(src, /focus:ring-2 focus:ring-accent/, 'must provide visible keyboard focus rings')
  assert.doesNotMatch(src, /\btext-gray-[56]00\b/, 'must avoid low-contrast gray text tokens')
})

test('App.tsx renders accessible startup loading state, EmptyWorkspace, and post-delete fallback', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.match(
    appSrc,
    /loadingTemplates \? \([\s\S]*?role="status"[\s\S]*?aria-live="polite"[\s\S]*?\) : !selectedTemplate \? \([\s\S]*?<EmptyWorkspace/,
    'App.tsx must gate EmptyWorkspace behind loadingTemplates with role="status" aria-live="polite"'
  )
  assert.match(appSrc, /readOnly=\{isPreview \|\| isPrint\}/, 'App.tsx must pass readOnly for preview/print routes')
  assert.match(appSrc, /resolveNextSelectedTemplateId/, 'App.tsx must use resolveNextSelectedTemplateId on delete')
  assert.match(appSrc, /runStartupTemplateLoad/, 'App.tsx must use runStartupTemplateLoad on init')
})

test('pt-BR.ts contains no references to a nonexistent sidebar', async () => {
  const ptBrSrc = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(ptBrSrc, /barra lateral/i, 'No UI string in pt-BR.ts may reference a nonexistent sidebar')
})
