import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createHydrationGuard, HYDRATION_RELEASE_MS } from '../src/lib/hydration-guard.ts'

// LabelCanvas emits its content 300 ms after every (re)mount.
const CANVAS_EMIT_MS = 300

test('revert ignores the canvas re-emission, then accepts real edits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const guard = createHydrationGuard()
  let dirty = true
  const onCanvasChange = () => {
    if (!guard.isActive()) dirty = true
  }

  // syncEditorToTemplate(committed, false)
  guard.begin()
  guard.release()
  dirty = false
  setTimeout(onCanvasChange, CANVAS_EMIT_MS)

  t.mock.timers.tick(CANVAS_EMIT_MS)
  assert.equal(dirty, false, 'remount must not mark the template dirty')

  t.mock.timers.tick(HYDRATION_RELEASE_MS - CANVAS_EMIT_MS)
  onCanvasChange()
  assert.equal(dirty, true, 'user edits after hydration must still be tracked')
})

test('release pending from an earlier load does not end a newer hydration', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const guard = createHydrationGuard()
  guard.begin()
  guard.release()
  t.mock.timers.tick(HYDRATION_RELEASE_MS - 100)

  guard.begin()
  guard.release()
  t.mock.timers.tick(CANVAS_EMIT_MS)
  assert.equal(guard.isActive(), true)
  t.mock.timers.tick(HYDRATION_RELEASE_MS - CANVAS_EMIT_MS)
  assert.equal(guard.isActive(), false)
})

test('syncEditorToTemplate guards hydration before remounting the canvas', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const body = app.match(/const syncEditorToTemplate = useCallback\(([\s\S]*?)\n {2}\}, \[\]\)/)?.[1] ?? ''
  assert.match(body, /hydration\.begin\(\)\s+hydration\.release\(\)[\s\S]*setCanvasSyncNonce/)
})
