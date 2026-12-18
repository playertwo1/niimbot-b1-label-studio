import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function transpileToDataUrl(relativePath, replacements = []) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  let compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  for (const [pattern, replacement] of replacements) {
    compiled = compiled.replace(pattern, replacement)
  }
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
}

const labelUrl = await transpileToDataUrl('../src/types/label.ts')
const jsonFileSaveUrl = await transpileToDataUrl('../src/lib/json-file-save.ts')
const { downloadJsonFile, saveJsonFile } = await import(jsonFileSaveUrl)

const backupUrl = await transpileToDataUrl('../src/lib/backup.ts', [
  [/from\s+['"]\.\/json-file-save['"]/g, `from '${jsonFileSaveUrl}'`],
  [/from\s+['"]\.\.\/types\/label['"]/g, `from '${labelUrl}'`],
])
const { downloadBackupPackage } = await import(backupUrl)

async function withMockBrowserEnv({ hasWindow = true, showSaveFilePicker } = {}, fn) {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalSetTimeout = globalThis.setTimeout

  const events = []
  const createdBlobs = []
  const createdLinks = []
  const revokedUrls = []
  const scheduledTimers = []

  URL.createObjectURL = (blob) => {
    createdBlobs.push(blob)
    const url = `blob:mock-${createdBlobs.length}`
    events.push(`createObjectURL:${url}`)
    return url
  }
  URL.revokeObjectURL = (url) => {
    revokedUrls.push(url)
    events.push(`revokeObjectURL:${url}`)
  }

  const fakeDocument = {
    body: {
      append(node) {
        events.push(`append:${node.download}`)
      },
    },
    createElement(tag) {
      assert.equal(tag, 'a')
      const link = {
        href: '',
        download: '',
        click() {
          events.push(`click:${link.download}`)
        },
        remove() {
          events.push(`remove:${link.download}`)
        },
      }
      createdLinks.push(link)
      return link
    },
  }

  const mockSetTimeout = (callback, delay) => {
    scheduledTimers.push({ callback, delay })
    events.push(`setTimeout:${delay}`)
    return scheduledTimers.length
  }

  globalThis.document = fakeDocument
  globalThis.setTimeout = mockSetTimeout

  if (hasWindow) {
    const fakeWindow = {
      setTimeout: mockSetTimeout,
    }
    if (showSaveFilePicker !== undefined) {
      fakeWindow.showSaveFilePicker = showSaveFilePicker
    }
    globalThis.window = fakeWindow
  } else {
    delete globalThis.window
  }

  try {
    return await fn({ events, createdBlobs, createdLinks, revokedUrls, scheduledTimers })
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = originalWindow
    }
    if (originalDocument === undefined) {
      delete globalThis.document
    } else {
      globalThis.document = originalDocument
    }
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    globalThis.setTimeout = originalSetTimeout
  }
}

test('saveJsonFile writes formatted JSON via showSaveFilePicker when available', async () => {
  const payload = { id: 'tpl-1', name: 'Etiqueta Café', nested: { count: 2 } }
  const expectedJson = JSON.stringify(payload, null, 2)
  const expectedBytes = new Blob([expectedJson], { type: 'application/json' }).size

  let pickerThis = null
  let pickerOptions = null
  const writtenChunks = []
  let closed = false

  await withMockBrowserEnv(
    {
      showSaveFilePicker(options) {
        pickerThis = this
        pickerOptions = options
        return Promise.resolve({
          async createWritable() {
            return {
              async write(chunk) {
                writtenChunks.push(chunk)
              },
              async close() {
                closed = true
              },
            }
          },
        })
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      const result = await saveJsonFile(payload, {
        filename: 'etiqueta.json',
        description: 'JSON file',
      })

      assert.equal(pickerThis, globalThis.window)
      assert.deepEqual(pickerOptions, {
        suggestedName: 'etiqueta.json',
        types: [{ description: 'JSON file', accept: { 'application/json': ['.json'] } }],
      })
      assert.deepEqual(writtenChunks, [expectedJson])
      assert.equal(closed, true)
      assert.deepEqual(result, {
        method: 'picker',
        filename: 'etiqueta.json',
        bytes: expectedBytes,
      })
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('saveJsonFile propagates AbortError without falling back to blob download', async () => {
  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        throw new DOMException('The user aborted a request.', 'AbortError')
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      await assert.rejects(
        () => saveJsonFile({ a: 1 }, { filename: 'aborted.json', description: 'JSON file' }),
        (err) => err instanceof DOMException && err.name === 'AbortError',
      )
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('saveJsonFile propagates non-abort picker errors without falling back to blob download', async () => {
  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        throw new Error('Disk full')
      },
    },
    async ({ createdBlobs, createdLinks }) => {
      await assert.rejects(
        () => saveJsonFile({ a: 1 }, { filename: 'failed.json', description: 'JSON file' }),
        (err) => err instanceof Error && err.message === 'Disk full',
      )
      assert.equal(createdBlobs.length, 0)
      assert.equal(createdLinks.length, 0)
    },
  )
})

test('saveJsonFile falls back to blob download with 1000 ms URL revocation when picker is unavailable', async () => {
  const payload = { hello: 'world', items: [1, 2] }
  const expectedJson = JSON.stringify(payload, null, 2)
  const expectedBytes = new Blob([expectedJson], { type: 'application/json' }).size

  await withMockBrowserEnv({}, async ({ events, createdBlobs, createdLinks, revokedUrls, scheduledTimers }) => {
    const result = await saveJsonFile(payload, {
      filename: 'fallback.json',
      description: 'JSON file',
    })

    assert.deepEqual(result, {
      method: 'download',
      filename: 'fallback.json',
      bytes: expectedBytes,
    })
    assert.equal(createdBlobs.length, 1)
    assert.equal(createdBlobs[0].type, 'application/json')
    assert.equal(await createdBlobs[0].text(), expectedJson)
    assert.equal(createdLinks.length, 1)
    assert.equal(createdLinks[0].download, 'fallback.json')
    assert.equal(createdLinks[0].href, 'blob:mock-1')
    assert.deepEqual(events, [
      'createObjectURL:blob:mock-1',
      'append:fallback.json',
      'click:fallback.json',
      'remove:fallback.json',
      'setTimeout:1000',
    ])
    assert.deepEqual(revokedUrls, [])
    assert.equal(scheduledTimers.length, 1)
    assert.equal(scheduledTimers[0].delay, 1000)

    scheduledTimers[0].callback()
    assert.deepEqual(revokedUrls, ['blob:mock-1'])
  })
})

test('saveJsonFile guards undefined window and falls back to blob download', async () => {
  await withMockBrowserEnv({ hasWindow: false }, async ({ createdLinks, revokedUrls, scheduledTimers }) => {
    const result = await saveJsonFile({ ok: true }, {
      filename: 'no-window.json',
      description: 'JSON file',
    })

    assert.equal(result.method, 'download')
    assert.equal(result.filename, 'no-window.json')
    assert.equal(createdLinks.length, 1)
    assert.equal(scheduledTimers.length, 1)
    assert.equal(scheduledTimers[0].delay, 1000)
    scheduledTimers[0].callback()
    assert.deepEqual(revokedUrls, ['blob:mock-1'])
  })
})

test('downloadJsonFile always triggers direct blob download even when showSaveFilePicker exists', async () => {
  let pickerCalled = false
  const payload = { template: 'Direct Export' }
  const expectedJson = JSON.stringify(payload, null, 2)
  const expectedBytes = new Blob([expectedJson], { type: 'application/json' }).size

  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        pickerCalled = true
        throw new Error('Should not be called')
      },
    },
    async ({ events, createdBlobs, createdLinks, revokedUrls, scheduledTimers }) => {
      const result = downloadJsonFile(payload, 'Direct Export.json')

      assert.equal(pickerCalled, false)
      assert.deepEqual(result, { filename: 'Direct Export.json', bytes: expectedBytes })
      assert.equal(createdBlobs.length, 1)
      assert.equal(await createdBlobs[0].text(), expectedJson)
      assert.equal(createdLinks[0].download, 'Direct Export.json')
      assert.deepEqual(events, [
        'createObjectURL:blob:mock-1',
        'append:Direct Export.json',
        'click:Direct Export.json',
        'remove:Direct Export.json',
        'setTimeout:1000',
      ])
      assert.deepEqual(revokedUrls, [])
      scheduledTimers[0].callback()
      assert.deepEqual(revokedUrls, ['blob:mock-1'])
    },
  )
})

test('downloadBackupPackage preserves signature, { filename, bytes } return shape, and Portuguese AbortError', async () => {
  const pkg = {
    format: 'niimbot-b1-backup',
    version: 1,
    exportedAt: '2026-10-26T12:00:00.000Z',
    app: 'niimbot-b1-label-studio',
    templates: [],
    drafts: [],
    personalIcons: [],
    materialConfigs: [],
    settings: {},
    printHistory: [],
  }
  const expectedBytes = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' }).size

  let seenDescription = null
  await withMockBrowserEnv(
    {
      async showSaveFilePicker(options) {
        seenDescription = options?.types?.[0]?.description
        return {
          async createWritable() {
            return {
              async write() {},
              async close() {},
            }
          },
        }
      },
    },
    async () => {
      const result = await downloadBackupPackage(pkg, 'backup-test.json')
      assert.equal(seenDescription, 'Arquivo de Backup JSON')
      assert.deepEqual(Object.keys(result).sort(), ['bytes', 'filename'])
      assert.deepEqual(result, { filename: 'backup-test.json', bytes: expectedBytes })
    },
  )

  await withMockBrowserEnv(
    {
      async showSaveFilePicker() {
        throw new DOMException('Cancelled', 'AbortError')
      },
    },
    async ({ createdBlobs }) => {
      await assert.rejects(
        () => downloadBackupPackage(pkg, 'backup-cancel.json'),
        (err) =>
          err instanceof DOMException &&
          err.name === 'AbortError' &&
          err.message === 'Download cancelado pelo usuário.',
      )
      assert.equal(createdBlobs.length, 0)
    },
  )

  await withMockBrowserEnv({}, async ({ createdLinks, scheduledTimers, revokedUrls }) => {
    const result = await downloadBackupPackage(pkg, 'backup-fallback.json')
    assert.deepEqual(Object.keys(result).sort(), ['bytes', 'filename'])
    assert.deepEqual(result, { filename: 'backup-fallback.json', bytes: expectedBytes })
    assert.equal(createdLinks.length, 1)
    assert.equal(createdLinks[0].download, 'backup-fallback.json')
    scheduledTimers[0].callback()
    assert.deepEqual(revokedUrls, ['blob:mock-1'])
  })
})
