import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createDraftSaveQueue, DRAFT_SAVE_DEBOUNCE_MS } from '../src/lib/draft-save-queue.ts'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('rapid template switches within 500ms flush old template edits and isolate new template edits', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      calls.push({ templateId, patch })
    },
  })

  // Edit template A (variables + variable_text)
  queue.schedule('tpl-a', { variables: [{ name: 'sku', type: 'text', default: 'A1' }] })
  t.mock.timers.tick(200)
  queue.schedule('tpl-a', { variable_text: 'sku\nA1' })

  // Switch to template B within 500ms and edit B's canvas + print_rows
  t.mock.timers.tick(100)
  queue.schedule('tpl-b', { canvas_json: '{"version":1,"nodes":[{"id":"b1"}]}' })
  queue.schedule('tpl-b', { print_rows: [{ sku: 'B1' }] })

  // Switching flushed template A immediately without merging into B
  await Promise.resolve()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], {
    templateId: 'tpl-a',
    patch: {
      variables: [{ name: 'sku', type: 'text', default: 'A1' }],
      variable_text: 'sku\nA1',
    },
  })

  // Advancing 500ms flushes only template B's edits
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS)
  await Promise.resolve()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], {
    templateId: 'tpl-b',
    patch: {
      canvas_json: '{"version":1,"nodes":[{"id":"b1"}]}',
      print_rows: [{ sku: 'B1' }],
    },
  })
})

test('rapid A-to-B-to-A switch awaits in-flight flush for A before reading draft', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const drafts = new Map()
  const deferredSaveA = createDeferred()
  const events = []

  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      events.push(`start:${templateId}`)
      if (templateId === 'tpl-a' && events.filter((e) => e === 'start:tpl-a').length === 1) {
        await deferredSaveA.promise
      }
      drafts.set(templateId, { ...(drafts.get(templateId) ?? {}), ...patch })
      events.push(`done:${templateId}`)
    },
  })

  // User edits A, then switches A -> B (effect cleanup flushes A)
  queue.schedule('tpl-a', { variable_text: 'sku\nA-edited' })
  const cleanupFlushA = queue.flush('tpl-a')

  // B loads cleanly while A's save is still in flight
  await queue.flush('tpl-b')
  assert.equal(drafts.get('tpl-b'), undefined)

  // User switches B -> A before A's first save resolves
  let readDraftAfterWait = null
  const loadA = queue.flush('tpl-a').then(() => {
    events.push('read:tpl-a')
    readDraftAfterWait = drafts.get('tpl-a') ?? null
  })

  // Before deferredSaveA resolves, loadA must still be waiting
  await Promise.resolve()
  assert.equal(readDraftAfterWait, null)

  // Complete A's in-flight write
  deferredSaveA.resolve()
  await Promise.all([cleanupFlushA, loadA])

  assert.deepEqual(readDraftAfterWait, { variable_text: 'sku\nA-edited' })
  assert.deepEqual(events, ['start:tpl-a', 'done:tpl-a', 'read:tpl-a'])
})

test('sequential flushes for the same template serialize without overlapping writes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const firstSave = createDeferred()
  const order = []

  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      const label = patch.html ?? patch.canvas_json ?? 'unknown'
      order.push(`start:${templateId}:${label}`)
      if (label === 'first') {
        await firstSave.promise
      }
      order.push(`end:${templateId}:${label}`)
    },
  })

  queue.schedule('tpl-a', { html: 'first' })
  const p1 = queue.flush('tpl-a')

  queue.schedule('tpl-a', { html: 'second' })
  const p2 = queue.flush('tpl-a')

  await Promise.resolve()
  assert.deepEqual(order, ['start:tpl-a:first'])

  firstSave.resolve()
  await Promise.all([p1, p2])
  assert.deepEqual(order, ['start:tpl-a:first', 'end:tpl-a:first', 'start:tpl-a:second', 'end:tpl-a:second'])
})

test('save-then-switch isolation discards saved variable edits so they never leak into another template', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      calls.push({ templateId, patch })
    },
  })

  // Edit variables on A, then save A (handleSaveTemplate calls discard('tpl-a'))
  queue.schedule('tpl-a', {
    variables: [{ name: 'lote', type: 'text', default: 'L1' }],
    print_rows: [{ lote: 'L1' }],
  })
  await queue.discard('tpl-a')

  // Switch to B (cleanup flushes A) and edit B's canvas
  await queue.flush('tpl-a')
  queue.schedule('tpl-b', { canvas_json: '{"version":1,"nodes":[]}' })
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS)
  await queue.flush()

  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], {
    templateId: 'tpl-b',
    patch: { canvas_json: '{"version":1,"nodes":[]}' },
  })
})

test('delete or revert cancellation prevents effect cleanup from writing a draft and awaits in-flight save', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      calls.push({ templateId, patch })
    },
  })

  // Pending edit cancelled before delete/revert
  queue.schedule('tpl-a', { canvas_json: '{"version":1,"nodes":[{"id":"x"}]}' })
  await queue.discard('tpl-a')

  // Effect cleanup runs on template deselection, and timer window passes
  await queue.flush('tpl-a')
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS * 2)
  await queue.flush()
  assert.equal(calls.length, 0)

  // If a save is already in-flight, discard('tpl-a') waits for it before returning
  const inFlight = createDeferred()
  const events = []
  const queueWithInFlight = createDraftSaveQueue({
    saveDraft: async (templateId) => {
      events.push(`save-start:${templateId}`)
      await inFlight.promise
      events.push(`save-end:${templateId}`)
    },
  })

  queueWithInFlight.schedule('tpl-a', { html: '<p>v1</p>' })
  void queueWithInFlight.flush('tpl-a')
  queueWithInFlight.schedule('tpl-a', { html: '<p>v2-discarded</p>' })

  const discardDone = queueWithInFlight.discard('tpl-a').then(() => {
    events.push('delete-draft:tpl-a')
  })

  await Promise.resolve()
  assert.deepEqual(events, ['save-start:tpl-a'])

  inFlight.resolve()
  await discardDone
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS * 2)
  await queueWithInFlight.flush()

  assert.deepEqual(events, ['save-start:tpl-a', 'save-end:tpl-a', 'delete-draft:tpl-a'])
})

test('clean templates stay clean on flush, empty patches are ignored, and errors do not stall future saves', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const errors = []
  const saved = []
  let failNext = true

  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      if (failNext) {
        failNext = false
        throw new Error('IndexedDB write failed')
      }
      saved.push({ templateId, patch })
    },
    onError: (err) => errors.push(err),
  })

  // Clean template flush and empty patch are no-ops
  await queue.flush('tpl-clean')
  queue.schedule('tpl-clean', {})
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS)
  await queue.flush()
  assert.equal(saved.length, 0)
  assert.equal(errors.length, 0)

  // First save fails and reports to onError; subsequent save succeeds
  queue.schedule('tpl-a', { html: '<p>fail</p>' })
  await queue.flush('tpl-a')
  assert.equal(errors.length, 1)
  assert.equal(saved.length, 0)

  queue.schedule('tpl-a', { html: '<p>ok</p>' })
  await queue.flush('tpl-a')
  assert.deepEqual(saved, [{ templateId: 'tpl-a', patch: { html: '<p>ok</p>' } }])
})

test('profile, settings, and mode patches merge with pending edits, await discard before deletion, and recover from errors', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  const queue = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      calls.push({ templateId, patch })
    },
  })

  // Pending canvas edit merges with immediate profile, settings, and mode flush
  queue.schedule('tpl-a', { canvas_json: '{"version":1,"nodes":[{"id":"n1"}]}' })
  queue.schedule('tpl-a', { label_profile: 'double-30x15' })
  queue.schedule('tpl-a', {
    display_orientation: 'portrait',
    density: 5,
    corner_style: 'rounded',
    material_config_id: 'mat-1',
  })
  queue.schedule('tpl-a', { mode: 'html' })
  await queue.flush('tpl-a')

  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], {
    templateId: 'tpl-a',
    patch: {
      canvas_json: '{"version":1,"nodes":[{"id":"n1"}]}',
      label_profile: 'double-30x15',
      display_orientation: 'portrait',
      density: 5,
      corner_style: 'rounded',
      material_config_id: 'mat-1',
      mode: 'html',
    },
  })

  // discard() awaits an in-flight settings/mode write before deletion proceeds
  const inFlight = createDeferred()
  const events = []
  const queueWithInFlight = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      events.push(`start:${templateId}:${patch.mode ?? patch.label_profile ?? 'settings'}`)
      await inFlight.promise
      events.push(`end:${templateId}:${patch.mode ?? patch.label_profile ?? 'settings'}`)
    },
  })

  queueWithInFlight.schedule('tpl-a', { mode: 'html' })
  void queueWithInFlight.flush('tpl-a')
  queueWithInFlight.schedule('tpl-a', { density: 2 })

  const discardPromise = queueWithInFlight.discard('tpl-a').then(() => {
    events.push('delete:tpl-a')
  })

  await Promise.resolve()
  assert.deepEqual(events, ['start:tpl-a:html'])

  inFlight.resolve()
  await discardPromise
  t.mock.timers.tick(DRAFT_SAVE_DEBOUNCE_MS * 2)
  await queueWithInFlight.flush()

  assert.deepEqual(events, ['start:tpl-a:html', 'end:tpl-a:html', 'delete:tpl-a'])

  // Failed profile/settings/mode write reports to onError and allows subsequent saves
  const errors = []
  const recovered = []
  let failOnce = true
  const queueWithError = createDraftSaveQueue({
    saveDraft: async (templateId, patch) => {
      if (failOnce) {
        failOnce = false
        throw new Error('IndexedDB settings write failed')
      }
      recovered.push({ templateId, patch })
    },
    onError: (err) => errors.push(err),
  })

  queueWithError.schedule('tpl-a', { label_profile: 'simple-50x30' })
  await queueWithError.flush('tpl-a')
  assert.equal(errors.length, 1)
  assert.equal(recovered.length, 0)

  queueWithError.schedule('tpl-a', { mode: 'canvas' })
  await queueWithError.flush('tpl-a')
  assert.deepEqual(recovered, [{ templateId: 'tpl-a', patch: { mode: 'canvas' } }])
})

test('App.tsx wires draftQueue for template switches, cleanup, save, delete, revert, sync, settings, and mode with no direct db.saveDraft calls', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(app, /\b(saveDebounceRef|varSaveDebounceRef|pendingVarData)\b/)
  assert.doesNotMatch(app, /\bdb\.saveDraft\s*\(/)
  assert.match(app, /saveDraft:\s*db\.saveDraft\b/)
  assert.match(app, /draftQueue\s*\.flush\(id\)\s*\.then\(\(\) => db\.getDraft\(id\)\)/)
  assert.match(app, /return \(\) => \{\s*void draftQueue\.flush\(id\)\s*\}/)
  assert.match(
    app,
    /const handleProfileChange = useCallback\(\s*async \(presetId: string\) => \{[\s\S]*?draftQueue\.schedule\(selectedTemplateId,\s*\{\s*label_profile:\s*presetId\s*\}\)[\s\S]*?await draftQueue\.flush\(selectedTemplateId\)/
  )
  assert.match(
    app,
    /const handleProjectSettingsChange = useCallback\(\s*async \([\s\S]*?draftQueue\.schedule\(selectedTemplateId,\s*patch\)[\s\S]*?await draftQueue\.flush\(selectedTemplateId\)/
  )
  assert.match(
    app,
    /const handleSwitchMode = useCallback\(\s*\(targetMode: 'canvas' \| 'html'\) => \{[\s\S]*?draftQueue\.schedule\(selectedTemplateId,\s*\{\s*mode:\s*targetMode\s*\}\)[\s\S]*?void draftQueue\.flush\(selectedTemplateId\)/
  )
  assert.match(app, /const handleSaveTemplate = useCallback\(\s*async \(\) => \{[\s\S]*?await draftQueue\.discard\(selectedTemplateId\)/)
  assert.match(app, /const handleDeleteTemplate = useCallback\(\s*async \(id: string\) => \{[\s\S]*?await draftQueue\.discard\(id\)/)
  assert.match(app, /const handleRevertTemplate = useCallback\(\s*async \(\) => \{[\s\S]*?await draftQueue\.discard\(selectedTemplateId\)/)
})
