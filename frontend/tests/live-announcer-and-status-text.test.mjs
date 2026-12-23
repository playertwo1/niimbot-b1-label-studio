import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createLiveAnnouncerController } from '../src/components/ui/LiveAnnouncer.tsx'
import {
  DEFAULT_STATUS_DEBOUNCE_MS,
  createDebouncedStatusController,
  normalizeStatusText,
} from '../src/components/ui/StatusText.tsx'

test('createLiveAnnouncerController clears region text and writes on next frame for identical consecutive messages', () => {
  const updates = []
  let nextFrameId = 1
  const scheduled = new Map()

  const controller = createLiveAnnouncerController(
    (politeness, message) => updates.push({ politeness, message }),
    {
      requestFrame: (cb) => {
        const id = nextFrameId++
        scheduled.set(id, cb)
        return id
      },
      cancelFrame: (id) => {
        scheduled.delete(id)
      },
    }
  )

  // First polite announcement
  controller.announce('Copiado!', 'polite')
  assert.deepEqual(updates, [{ politeness: 'polite', message: '' }])
  assert.equal(scheduled.size, 1)

  const [firstId, firstCb] = Array.from(scheduled.entries())[0]
  scheduled.delete(firstId)
  firstCb()
  assert.deepEqual(updates, [
    { politeness: 'polite', message: '' },
    { politeness: 'polite', message: 'Copiado!' },
  ])

  // Identical consecutive announcement clears first and re-writes on next animation frame
  controller.announce('Copiado!', 'polite')
  assert.deepEqual(updates.at(-1), { politeness: 'polite', message: '' })
  assert.equal(scheduled.size, 1)

  const [secondId, secondCb] = Array.from(scheduled.entries())[0]
  scheduled.delete(secondId)
  secondCb()
  assert.deepEqual(updates.at(-1), { politeness: 'polite', message: 'Copiado!' })

  // Rapid replacement cancels the previous pending frame
  controller.announce('Erro 1', 'assertive')
  controller.announce('Erro 2', 'assertive')
  assert.equal(scheduled.size, 1)
  const [thirdId, thirdCb] = Array.from(scheduled.entries())[0]
  scheduled.delete(thirdId)
  thirdCb()
  assert.deepEqual(updates.at(-1), { politeness: 'assertive', message: 'Erro 2' })

  // Empty/whitespace-only messages are ignored
  const countBefore = updates.length
  controller.announce('   ', 'polite')
  assert.equal(updates.length, countBefore)

  // Dispose cancels pending frames
  controller.announce('Pendente', 'polite')
  assert.equal(scheduled.size, 1)
  controller.dispose()
  assert.equal(scheduled.size, 0)
})

test('createDebouncedStatusController debounces rapid search count updates and clears empty text immediately', () => {
  const updates = []
  let nextTimerId = 1
  const timers = new Map()

  const controller = createDebouncedStatusController((text) => updates.push(text), {
    setTimeout: (cb, ms) => {
      const id = nextTimerId++
      timers.set(id, { cb, ms })
      return id
    },
    clearTimeout: (id) => {
      timers.delete(id)
    },
  })

  assert.equal(DEFAULT_STATUS_DEBOUNCE_MS, 300)
  assert.equal(normalizeStatusText(null), '')
  assert.equal(normalizeStatusText('   '), '')
  assert.equal(normalizeStatusText('3 de 12 ícones'), '3 de 12 ícones')

  // Rapid typing only commits the final settled count
  controller.update('10 de 12 ícones', DEFAULT_STATUS_DEBOUNCE_MS)
  controller.update('4 de 12 ícones', DEFAULT_STATUS_DEBOUNCE_MS)
  controller.update('1 de 12 ícones', DEFAULT_STATUS_DEBOUNCE_MS)
  assert.equal(updates.length, 0)
  assert.equal(timers.size, 1)

  const [id, entry] = Array.from(timers.entries())[0]
  assert.equal(entry.ms, 300)
  timers.delete(id)
  entry.cb()
  assert.deepEqual(updates, ['1 de 12 ícones'])

  // Empty text clears immediately without waiting for debounce
  controller.update('2 de 12 ícones', DEFAULT_STATUS_DEBOUNCE_MS)
  assert.equal(timers.size, 1)
  controller.update('', DEFAULT_STATUS_DEBOUNCE_MS)
  assert.equal(timers.size, 0)
  assert.deepEqual(updates, ['1 de 12 ícones', ''])

  // Non-debounced updates commit immediately
  controller.update('Carregando…', 0)
  assert.deepEqual(updates.at(-1), 'Carregando…')
  controller.dispose()
})

test('LiveAnnouncerProvider mounts permanent polite and assertive sr-only nodes and wraps BrowserRouter in main.tsx', async () => {
  const [announcerSrc, mainSrc] = await Promise.all([
    readFile(new URL('../src/components/ui/LiveAnnouncer.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(announcerSrc, /role="status"[\s\S]*?aria-live="polite"[\s\S]*?aria-atomic="true"[\s\S]*?className="sr-only"/)
  assert.match(announcerSrc, /role="alert"[\s\S]*?aria-live="assertive"[\s\S]*?aria-atomic="true"[\s\S]*?className="sr-only"/)
  assert.match(mainSrc, /import \{ LiveAnnouncerProvider \} from '\.\/components\/ui\/LiveAnnouncer'/)
  assert.match(mainSrc, /<LiveAnnouncerProvider>\s*<BrowserRouter>/)
})

test('FeedbackOverlay keeps persistent live regions mounted without early return null or duplicate LiveAnnouncer calls', async () => {
  const src = await readFile(new URL('../src/components/ui/FeedbackOverlay.tsx', import.meta.url), 'utf8')

  assert.doesNotMatch(src, /if \(!error && !printSuccess && !toast\)\s*\{\s*return null\s*\}/)
  assert.doesNotMatch(src, /useLiveAnnouncer/)
  assert.match(src, /role="alert"[\s\S]*?aria-live="assertive"[\s\S]*?aria-atomic="true"/)
  assert.equal((src.match(/role="status"/g) ?? []).length, 2)
  assert.equal((src.match(/aria-live="polite"/g) ?? []).length, 2)
})

test('App, HtmlEditor, TemplateDropdown, IconModal, and FrameModal wire persistent StatusText and useLiveAnnouncer', async () => {
  const [appSrc, htmlEditorSrc, dropdownSrc, iconModalSrc, frameModalSrc] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/IconModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/FrameModal.tsx', import.meta.url), 'utf8'),
  ])

  // App.tsx: persistent StatusText for modeSwitchNotice
  assert.match(appSrc, /import \{ StatusText \} from '\.\/components\/ui\/StatusText'/)
  assert.match(appSrc, /<StatusText[\s\S]*?text=\{modeSwitchNotice\}/)

  // HtmlEditor.tsx: persistent StatusText for rendering + existing role="alert" preserved
  assert.match(htmlEditorSrc, /import \{ StatusText \} from '\.\.\/ui\/StatusText'/)
  assert.match(htmlEditorSrc, /role="alert"/)
  assert.match(htmlEditorSrc, /<StatusText[\s\S]*?text=\{rendering \? ptBR\.htmlEditor\.rendering : ''\}/)

  // TemplateDropdown.tsx: useLiveAnnouncer on copy + persistent StatusText for loading
  assert.match(dropdownSrc, /import \{ useLiveAnnouncer \} from '\.\.\/ui\/LiveAnnouncer'/)
  assert.match(dropdownSrc, /import \{ StatusText \} from '\.\.\/ui\/StatusText'/)
  assert.match(dropdownSrc, /announce\(ptBR\.templateDropdown\.copied,\s*'polite'\)/)
  assert.match(dropdownSrc, /<StatusText[\s\S]*?text=\{loading \? ptBR\.templateDropdown\.loading : ''\}/)

  // IconModal.tsx: debounced StatusText for both curated and library tabs
  assert.match(iconModalSrc, /import \{ DEFAULT_STATUS_DEBOUNCE_MS, StatusText \} from '\.\.\/ui\/StatusText'/)
  assert.equal((iconModalSrc.match(/<StatusText\b/g) ?? []).length, 2)
  assert.equal((iconModalSrc.match(/DEFAULT_STATUS_DEBOUNCE_MS/g) ?? []).length, 3)

  // FrameModal.tsx: persistent StatusText for loading/empty + role="alert" preserved
  assert.match(frameModalSrc, /import \{ DEFAULT_STATUS_DEBOUNCE_MS, StatusText \} from '\.\.\/ui\/StatusText'/)
  assert.match(frameModalSrc, /<StatusText[\s\S]*?text=\{statusMessage\}/)
  assert.match(frameModalSrc, /role="alert"/)
})
