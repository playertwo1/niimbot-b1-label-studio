import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  calculateVersionsStorageBytes,
  countCanvasJsonObjects,
  createVersionSnapshot,
  isSameVersionContent,
  reconstructTemplateFromVersion,
} from '../src/types/template-version.ts'

const baseTemplate = {
  id: 'tpl-abc-123',
  name: 'Etiqueta Caixa',
  label_profile: 'simple-50x30',
  mode: 'canvas',
  display_orientation: 'landscape',
  density: 3,
  corner_style: 'rect',
  canvas_json: JSON.stringify([{ id: 'text-1', type: 'text', text: 'Caixa de Ferramentas' }]),
  html: null,
  variables: [{ name: 'codigo', type: 'text' }],
  variable_text: { codigo: 'CX-01' },
  print_rows: [{ codigo: 'CX-01' }, { codigo: 'CX-02' }],
  category: 'Armazém',
  favorite: true,
  created_at: '2026-10-26T10:00:00.000Z',
  updated_at: '2026-10-26T10:00:00.000Z',
}

test('isSameVersionContent detecta igualdade estrita de conteúdo', () => {
  assert.equal(isSameVersionContent(baseTemplate, baseTemplate), true)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, name: '  Etiqueta Caixa  ' }), true)
})

test('isSameVersionContent detecta alterações em nome, perfil, modo, canvas, variáveis e print_rows', () => {
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, name: 'Outro Nome' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, label_profile: 'double-30x15' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, mode: 'html' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, density: 1 }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, corner_style: 'rounded' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, canvas_json: '[]' }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, variables: [] }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, print_rows: [{ codigo: 'CX-99' }] }), false)
  assert.equal(isSameVersionContent(baseTemplate, { ...baseTemplate, print_rows: [] }), false)
  assert.equal(
    isSameVersionContent(
      { ...baseTemplate, print_rows: undefined },
      { ...baseTemplate, print_rows: [] },
    ),
    true,
  )
})

test('createVersionSnapshot cria versão imutável e isolada do modelo', () => {
  const version = createVersionSnapshot(baseTemplate, 1, 'save', 'vs-001')

  assert.equal(version.id, 'vs-001')
  assert.equal(version.template_id, 'tpl-abc-123')
  assert.equal(version.version_number, 1)
  assert.equal(version.name, 'Etiqueta Caixa')
  assert.equal(version.label_profile, 'simple-50x30')
  assert.equal(version.mode, 'canvas')
  assert.equal(version.reason, 'save')
  assert.ok(Date.parse(version.created_at) > 0)

  // Verifica isolamento (mutação posterior no template não afeta a versão)
  baseTemplate.variables.push({ name: 'lote', type: 'text' })
  assert.equal(version.variables?.length, 1)
  baseTemplate.variables.pop() // restaura
})

test('reconstructTemplateFromVersion reconstrói modelo fielmente a partir do snapshot', () => {
  const version = createVersionSnapshot(baseTemplate, 2, 'restore', 'vs-002')
  const restored = reconstructTemplateFromVersion(version, baseTemplate)

  assert.equal(restored.id, baseTemplate.id)
  assert.equal(restored.name, baseTemplate.name)
  assert.equal(restored.canvas_json, baseTemplate.canvas_json)
  assert.equal(restored.label_profile, baseTemplate.label_profile)
  assert.deepEqual(restored.variables, baseTemplate.variables)
  assert.equal(restored.category, 'Armazém')
})

test('calcula uso de armazenamento em bytes para versões', () => {
  const v1 = createVersionSnapshot(baseTemplate, 1, 'save', 'vs-001')
  const v2 = createVersionSnapshot({ ...baseTemplate, name: 'V2' }, 2, 'save', 'vs-002')

  const bytes = calculateVersionsStorageBytes([v1, v2])
  assert.ok(bytes > 200)
})

test('countCanvasJsonObjects conta nós em snapshots { version: 1, nodes } e arrays legados sem lançar erro', () => {
  assert.equal(
    countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }] })),
    3
  )
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: [] })), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify([{ id: 'legacy-1' }, { id: 'legacy-2' }])), 2)
  assert.equal(countCanvasJsonObjects('[]'), 0)

  // Invalid, empty, or unexpected shapes return 0 without throwing
  assert.equal(countCanvasJsonObjects(null), 0)
  assert.equal(countCanvasJsonObjects(undefined), 0)
  assert.equal(countCanvasJsonObjects(''), 0)
  assert.equal(countCanvasJsonObjects('{malformed json'), 0)
  assert.equal(countCanvasJsonObjects('null'), 0)
  assert.equal(countCanvasJsonObjects('123'), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1 })), 0)
  assert.equal(countCanvasJsonObjects(JSON.stringify({ version: 1, nodes: 'invalid' })), 0)
})

test('TemplateVersionsModal usa contagem segura, oculta estado vazio em erro, exibe retry e rótulos em pt-BR', async () => {
  const modalSource = await readFile(
    new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url),
    'utf8'
  )

  // Safe canvas_json counting
  assert.match(modalSource, /countCanvasJsonObjects\(v\.canvas_json\)/)
  assert.doesNotMatch(modalSource, /JSON\.parse\(v\.canvas_json\)/)

  // Error and empty state exclusivity + retry button inside role="alert"
  assert.match(modalSource, /!loading && !error && versions\.length === 0/)
  assert.match(
    modalSource,
    /role="alert"[\s\S]*?onClick=\{\(\) => void loadVersions\(\)\}[\s\S]*?\{ptBR\.history\.retry\}/
  )

  // Localized pt-BR copy, date formatting, and human-readable metadata labels
  assert.doesNotMatch(modalSource, /<strong>Save<\/strong>/)
  assert.match(modalSource, /<strong>\{ptBR\.common\.save\}<\/strong>/)
  assert.match(modalSource, /toLocaleString\('pt-BR'\)/)
  assert.match(modalSource, /formatLabelProfileName\(v\.label_profile\)/)
  assert.match(modalSource, /MODE_LABELS\[v\.mode\]/)
  assert.match(modalSource, /formatDisplayOrientation\(v\.display_orientation\)/)
  assert.match(modalSource, /CORNER_STYLE_LABELS\[v\.corner_style\]/)

  // Modal close lock while restore/delete is busy
  assert.match(modalSource, /<Modal[\s\S]*?canClose=\{!actionBusy\}/)

  // Memoized storage calculation and active per-template retention limit label
  assert.match(modalSource, /useMemo\(\(\) => calculateVersionsStorageBytes\(versions\), \[versions\]\)/)
  assert.match(modalSource, /DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT/)
  assert.doesNotMatch(modalSource, /Sem descarte automático/)
})

test('createTemplateVersion aguarda transaction.oncomplete e rejeita em QuotaExceededError/abort sem pendurar', async () => {
  const prevIDB = globalThis.indexedDB
  const prevKeyRange = globalThis.IDBKeyRange
  const fakeKeyRange = {
    bound(lower, upper) {
      return { lower, upper }
    },
  }

  let dbInstanceCounter = 0
  async function loadFreshDb() {
    dbInstanceCounter += 1
    return import(`../src/lib/db.ts?tv-tx-test=${dbInstanceCounter}`)
  }

  // Case 1: resolves only after transaction.oncomplete, not on putReq.onsuccess
  try {
    let releaseCommit
    const commitGate = new Promise((resolve) => {
      releaseCommit = resolve
    })
    let putSucceeded = false
    let txCompleted = false

    globalThis.IDBKeyRange = fakeKeyRange
    globalThis.indexedDB = {
      open() {
        const openReq = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null }
        const db = {
          objectStoreNames: { contains: () => true },
          onversionchange: null,
          close() {},
          transaction() {
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              abort() {
                queueMicrotask(() => tx.onabort?.())
              },
              objectStore() {
                return {
                  put() {
                    const req = { result: 'v1', error: null, onsuccess: null, onerror: null }
                    queueMicrotask(() => {
                      putSucceeded = true
                      req.onsuccess?.({ target: req })
                      commitGate.then(() => {
                        txCompleted = true
                        tx.oncomplete?.()
                      })
                    })
                    return req
                  },
                  index() {
                    return {
                      count() {
                        const req = { result: 1, error: null, onsuccess: null, onerror: null }
                        queueMicrotask(() => req.onsuccess?.({ target: req }))
                        return req
                      },
                      openCursor() {
                        const req = { result: null, error: null, onsuccess: null, onerror: null }
                        queueMicrotask(() => req.onsuccess?.({ target: req }))
                        return req
                      },
                    }
                  },
                }
              },
            }
            return tx
          },
        }
        queueMicrotask(() => {
          openReq.result = db
          openReq.onsuccess?.({ target: openReq })
        })
        return openReq
      },
    }

    const dbMod = await loadFreshDb()
    let settled = false
    const pending = dbMod.createTemplateVersion(baseTemplate, 'save').then((res) => {
      settled = true
      return res
    })

    // Wait a few microtasks so putReq.onsuccess fires while transaction.oncomplete is still gated
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(putSucceeded, true)
    assert.equal(txCompleted, false)
    assert.equal(settled, false, 'createTemplateVersion não deve resolver antes de transaction.oncomplete')

    releaseCommit()
    const created = await pending
    assert.equal(txCompleted, true)
    assert.ok(created)
    assert.equal(created.version_number, 1)
  } finally {
    globalThis.indexedDB = prevIDB
    globalThis.IDBKeyRange = prevKeyRange
  }

  // Case 2: rejects cleanly when transaction aborts with QuotaExceededError
  try {
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError')
    globalThis.IDBKeyRange = fakeKeyRange
    globalThis.indexedDB = {
      open() {
        const openReq = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null }
        const db = {
          objectStoreNames: { contains: () => true },
          onversionchange: null,
          close() {},
          transaction() {
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              abort() {
                queueMicrotask(() => tx.onabort?.())
              },
              objectStore() {
                return {
                  put() {
                    const req = { result: undefined, error: quotaError, onsuccess: null, onerror: null }
                    queueMicrotask(() => {
                      tx.error = quotaError
                      req.onerror?.({ target: req })
                      tx.onabort?.()
                    })
                    return req
                  },
                  index() {
                    return {
                      count() {
                        const req = { result: 1, error: null, onsuccess: null, onerror: null }
                        queueMicrotask(() => req.onsuccess?.({ target: req }))
                        return req
                      },
                      openCursor() {
                        const req = { result: null, error: null, onsuccess: null, onerror: null }
                        queueMicrotask(() => req.onsuccess?.({ target: req }))
                        return req
                      },
                    }
                  },
                }
              },
            }
            return tx
          },
        }
        queueMicrotask(() => {
          openReq.result = db
          openReq.onsuccess?.({ target: openReq })
        })
        return openReq
      },
    }

    const dbMod = await loadFreshDb()
    await assert.rejects(
      () => dbMod.createTemplateVersion(baseTemplate, 'save'),
      (err) => err?.name === 'QuotaExceededError',
    )
  } finally {
    globalThis.indexedDB = prevIDB
    globalThis.IDBKeyRange = prevKeyRange
  }
})
