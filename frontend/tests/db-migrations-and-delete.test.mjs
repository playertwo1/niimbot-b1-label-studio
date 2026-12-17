import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function transpileToDataUrl(relativePath, replacements = []) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  let compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  for (const [from, to] of replacements) {
    compiled = compiled.replace(from, to)
  }
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
}

const materialUrl = await transpileToDataUrl('../src/types/material.ts')
const templateVersionUrl = await transpileToDataUrl('../src/types/template-version.ts')
const jsonFileSaveUrl = await transpileToDataUrl('../src/lib/json-file-save.ts')
const backupUrl = await transpileToDataUrl('../src/lib/backup.ts', [["from './json-file-save'", `from '${jsonFileSaveUrl}'`]])
const restoreUrl = await transpileToDataUrl('../src/lib/restore.ts', [["from './backup'", `from '${backupUrl}'`]])
const dbSource = await readFile(new URL('../src/lib/db.ts', import.meta.url), 'utf8')
const dbCompiledBase = transpileModule(dbSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace("from '../types/material'", `from '${materialUrl}'`)
  .replace("from '../types/template-version'", `from '${templateVersionUrl}'`)
  .replace("from './restore'", `from '${restoreUrl}'`)

let dbModuleCounter = 0
async function loadFreshDbModule() {
  dbModuleCounter += 1
  const code = `${dbCompiledBase}\n// instance-${dbModuleCounter}\n`
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

function createFakeIndexedDB({ initialVersion = 0, stores = {} } = {}) {
  let currentVersion = initialVersion
  const storeDefs = new Map()
  const storeData = new Map()

  for (const [name, def] of Object.entries(stores)) {
    storeDefs.set(name, {
      keyPath: def.keyPath ?? 'id',
      indexes: new Map(Object.entries(def.indexes ?? {})),
    })
    const map = new Map()
    for (const row of def.rows ?? []) {
      const key = row[def.keyPath ?? 'id']
      map.set(key, structuredClone(row))
    }
    storeData.set(name, map)
  }

  const metrics = {
    cursorOpens: {},
    cursorUpdates: {},
    getAllCalls: {},
    countCalls: {},
    transactions: [],
  }
  const activeTransactions = []

  function makeStoreNames() {
    return {
      contains: (name) => storeDefs.has(name),
    }
  }

  function createTransaction(names, mode) {
    const storeList = Array.isArray(names) ? names : [names]
    metrics.transactions.push({ stores: [...storeList], mode })

    const storeSet = new Set(storeList)
    const blockers =
      mode === 'versionchange'
        ? []
        : activeTransactions
            .filter(
              (other) =>
                (mode === 'readwrite' || other.mode === 'readwrite') &&
                storeList.some((s) => other.stores.has(s)),
            )
            .map((other) => other.done)

    let resolveDone
    const done = new Promise((resolve) => {
      resolveDone = resolve
    })
    const entry = { stores: storeSet, mode, done }
    if (mode !== 'versionchange') {
      activeTransactions.push(entry)
    }

    function releaseEntry() {
      const idx = activeTransactions.indexOf(entry)
      if (idx !== -1) activeTransactions.splice(idx, 1)
      resolveDone()
    }

    let pending = 0
    let finished = false
    let started = blockers.length === 0
    const queuedOps = []

    const tx = {
      error: null,
      oncomplete: null,
      onerror: null,
      onabort: null,
      abort() {
        if (finished) return
        finished = true
        releaseEntry()
        queueMicrotask(() => tx.onabort?.())
      },
      objectStore(name) {
        if (!storeDefs.has(name)) {
          throw new Error(`Object store '${name}' not found`)
        }
        return createObjectStore(name, tx, schedule)
      },
    }

    function maybeComplete() {
      if (!started || finished || pending > 0) return
      finished = true
      releaseEntry()
      queueMicrotask(() => tx.oncomplete?.())
    }

    function runOp(fn) {
      queueMicrotask(() => {
        try {
          if (!finished) fn()
        } catch (err) {
          tx.error = err
          if (!finished) {
            finished = true
            releaseEntry()
            tx.onerror?.()
          }
        } finally {
          pending -= 1
          maybeComplete()
        }
      })
    }

    function schedule(fn) {
      pending += 1
      if (started) {
        runOp(fn)
      } else {
        queuedOps.push(fn)
      }
    }

    if (started) {
      // Ensure transaction completes even if no requests are queued synchronously
      queueMicrotask(() => maybeComplete())
    } else {
      Promise.all(blockers).then(() => {
        started = true
        while (queuedOps.length > 0) {
          runOp(queuedOps.shift())
        }
        queueMicrotask(() => maybeComplete())
      })
    }
    return tx
  }

  function createObjectStore(name, tx, schedule) {
    const def = storeDefs.get(name)
    const data = storeData.get(name)

    function makeReq() {
      return { result: undefined, error: null, onsuccess: null, onerror: null }
    }

    function dispatchSuccess(req, result) {
      req.result = result
      req.onsuccess?.({ target: req })
    }

    return {
      createIndex(indexName, keyPath) {
        def.indexes.set(indexName, keyPath)
        return {}
      },
      get(key) {
        const req = makeReq()
        schedule(() => {
          const val = data.has(key) ? structuredClone(data.get(key)) : undefined
          dispatchSuccess(req, val)
        })
        return req
      },
      getAll() {
        metrics.getAllCalls[name] = (metrics.getAllCalls[name] ?? 0) + 1
        const req = makeReq()
        schedule(() => {
          dispatchSuccess(req, Array.from(data.values(), (v) => structuredClone(v)))
        })
        return req
      },
      getAllKeys() {
        const req = makeReq()
        schedule(() => {
          dispatchSuccess(req, Array.from(data.keys()))
        })
        return req
      },
      put(value) {
        const req = makeReq()
        schedule(() => {
          const key = value[def.keyPath]
          data.set(key, structuredClone(value))
          dispatchSuccess(req, key)
        })
        return req
      },
      add(value) {
        const req = makeReq()
        schedule(() => {
          const key = value[def.keyPath]
          if (data.has(key)) throw new Error(`Duplicate key ${key}`)
          data.set(key, structuredClone(value))
          dispatchSuccess(req, key)
        })
        return req
      },
      delete(key) {
        const req = makeReq()
        schedule(() => {
          data.delete(key)
          dispatchSuccess(req, undefined)
        })
        return req
      },
      clear() {
        const req = makeReq()
        schedule(() => {
          data.clear()
          dispatchSuccess(req, undefined)
        })
        return req
      },
      count() {
        metrics.countCalls[name] = (metrics.countCalls[name] ?? 0) + 1
        const req = makeReq()
        schedule(() => dispatchSuccess(req, data.size))
        return req
      },
      openCursor() {
        metrics.cursorOpens[name] = (metrics.cursorOpens[name] ?? 0) + 1
        const req = makeReq()
        const keys = Array.from(data.keys())
        let index = 0

        function step() {
          schedule(() => {
            while (index < keys.length && !data.has(keys[index])) {
              index += 1
            }
            if (index >= keys.length) {
              dispatchSuccess(req, null)
              return
            }
            const key = keys[index]
            const snapshot = structuredClone(data.get(key))
            const cursor = {
              key,
              value: snapshot,
              update(nextValue) {
                metrics.cursorUpdates[name] = (metrics.cursorUpdates[name] ?? 0) + 1
                const updateReq = makeReq()
                schedule(() => {
                  data.set(key, structuredClone(nextValue))
                  dispatchSuccess(updateReq, key)
                })
                return updateReq
              },
              delete() {
                const delReq = makeReq()
                schedule(() => {
                  data.delete(key)
                  dispatchSuccess(delReq, undefined)
                })
                return delReq
              },
              continue() {
                index += 1
                step()
              },
            }
            dispatchSuccess(req, cursor)
          })
        }

        step()
        return req
      },
      index(indexName) {
        const keyPath = def.indexes.get(indexName)
        if (!keyPath) throw new Error(`Index '${indexName}' not found on '${name}'`)
        return {
          getAll(query) {
            const req = makeReq()
            schedule(() => {
              const matches = []
              for (const row of data.values()) {
                if (query === undefined || row[keyPath] === query) {
                  matches.push(structuredClone(row))
                }
              }
              dispatchSuccess(req, matches)
            })
            return req
          },
          getAllKeys(query) {
            const req = makeReq()
            schedule(() => {
              const keys = []
              for (const [primaryKey, row] of data.entries()) {
                if (query === undefined || row[keyPath] === query) {
                  keys.push(primaryKey)
                }
              }
              dispatchSuccess(req, keys)
            })
            return req
          },
          openCursor(_range = null, direction = 'next') {
            const req = makeReq()
            const sortedEntries = Array.from(data.entries()).sort(([pkA, rowA], [pkB, rowB]) => {
              const aVal = rowA[keyPath]
              const bVal = rowB[keyPath]
              let cmp = 0
              if (aVal < bVal) cmp = -1
              else if (aVal > bVal) cmp = 1
              else if (pkA < pkB) cmp = -1
              else if (pkA > pkB) cmp = 1
              return direction === 'prev' ? -cmp : cmp
            })
            let idx = 0

            function step() {
              schedule(() => {
                while (idx < sortedEntries.length && !data.has(sortedEntries[idx][0])) {
                  idx += 1
                }
                if (idx >= sortedEntries.length) {
                  dispatchSuccess(req, null)
                  return
                }
                const [primaryKey] = sortedEntries[idx]
                const snapshot = structuredClone(data.get(primaryKey))
                const cursor = {
                  key: snapshot[keyPath],
                  primaryKey,
                  value: snapshot,
                  delete() {
                    const delReq = makeReq()
                    schedule(() => {
                      data.delete(primaryKey)
                      dispatchSuccess(delReq, undefined)
                    })
                    return delReq
                  },
                  continue() {
                    idx += 1
                    step()
                  },
                }
                dispatchSuccess(req, cursor)
              })
            }

            step()
            return req
          },
          openKeyCursor(_range = null, direction = 'next') {
            const req = makeReq()
            const sortedEntries = Array.from(data.entries()).sort(([pkA, rowA], [pkB, rowB]) => {
              const aVal = rowA[keyPath]
              const bVal = rowB[keyPath]
              let cmp = 0
              if (aVal < bVal) cmp = -1
              else if (aVal > bVal) cmp = 1
              else if (pkA < pkB) cmp = -1
              else if (pkA > pkB) cmp = 1
              return direction === 'prev' ? -cmp : cmp
            })
            let idx = 0

            function step() {
              schedule(() => {
                while (idx < sortedEntries.length && !data.has(sortedEntries[idx][0])) {
                  idx += 1
                }
                if (idx >= sortedEntries.length) {
                  dispatchSuccess(req, null)
                  return
                }
                const [primaryKey, row] = sortedEntries[idx]
                const cursor = {
                  key: row[keyPath],
                  primaryKey,
                  continue() {
                    idx += 1
                    step()
                  },
                }
                dispatchSuccess(req, cursor)
              })
            }

            step()
            return req
          },
        }
      },
    }
  }

  const fakeIDB = {
    open(_name, version) {
      const req = {
        result: null,
        error: null,
        transaction: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
      }

      const db = {
        version: currentVersion,
        objectStoreNames: makeStoreNames(),
        onversionchange: null,
        close() {},
        createObjectStore(storeName, opts = {}) {
          if (!storeDefs.has(storeName)) {
            storeDefs.set(storeName, { keyPath: opts.keyPath ?? 'id', indexes: new Map() })
            storeData.set(storeName, new Map())
          }
          return createObjectStore(storeName, req.transaction, (fn) => fn())
        },
        transaction(names, mode = 'readonly') {
          return createTransaction(names, mode)
        },
      }

      queueMicrotask(() => {
        req.result = db
        if (version > currentVersion) {
          const oldVersion = currentVersion
          currentVersion = version
          db.version = version
          const upgradeTx = createTransaction(Array.from(storeDefs.keys()), 'versionchange')
          req.transaction = upgradeTx
          upgradeTx.oncomplete = () => {
            req.transaction = null
            req.onsuccess?.({ target: req })
          }
          upgradeTx.onerror = () => {
            req.error = upgradeTx.error
            req.onerror?.({ target: req })
          }
          req.onupgradeneeded?.({ target: req, oldVersion, newVersion: version })
        } else {
          req.onsuccess?.({ target: req })
        }
      })

      return req
    },
  }

  return {
    indexedDB: fakeIDB,
    metrics,
    getRows(storeName) {
      return Array.from(storeData.get(storeName)?.values() ?? [], (v) => structuredClone(v))
    },
  }
}

async function withFakeIndexedDB(options, fn) {
  const previous = globalThis.indexedDB
  const env = createFakeIndexedDB(options)
  globalThis.indexedDB = env.indexedDB
  try {
    const dbMod = await loadFreshDbModule()
    await fn(dbMod, env)
  } finally {
    globalThis.indexedDB = previous
  }
}

test('migrateTemplateRecord aplica migrações v1 → v6 em ordem sem mutar o registro original', async () => {
  const { migrateTemplateRecord } = await loadFreshDbModule()
  const original = {
    id: 'tpl-v1',
    name: 'Etiqueta Legada',
    label_size: '30x30',
    mode: 'canvas',
  }
  const snapshotBefore = structuredClone(original)

  const { record, dirty } = migrateTemplateRecord(original, 1)

  assert.equal(dirty, true)
  assert.deepEqual(original, snapshotBefore)
  assert.equal(record.label_profile, 'double-30x15')
  assert.equal('preset_id' in record, false)
  assert.equal(record.display_orientation, 'landscape')
  assert.equal(record.density, 3)
  assert.equal(record.corner_style, 'rect')
  assert.equal(record.category, 'Outros')
  assert.equal(record.favorite, false)
})

test('migrateTemplateRecord migra v2 → v6 removendo sufixo -rounded e renomeando preset_id', async () => {
  const { migrateTemplateRecord } = await loadFreshDbModule()
  const v2Record = {
    id: 'tpl-v2',
    name: 'Etiqueta V2',
    preset_id: 'simple-50x30-rounded',
    display_orientation: 'portrait',
    density: 5,
    mode: 'canvas',
  }

  const { record, dirty } = migrateTemplateRecord(v2Record, 2)

  assert.equal(dirty, true)
  assert.equal(record.label_profile, 'simple-50x30')
  assert.equal('preset_id' in record, false)
  assert.equal(record.display_orientation, 'portrait')
  assert.equal(record.density, 5)
  assert.equal(record.corner_style, 'rect')
  assert.equal(record.category, 'Outros')
  assert.equal(record.favorite, false)
})

test('migrateTemplateRecord migra v3 → v6 preservando corner_style e metadados existentes', async () => {
  const { migrateTemplateRecord } = await loadFreshDbModule()
  const v3Record = {
    id: 'tpl-v3',
    name: 'Etiqueta V3',
    preset_id: 'cable-40x30',
    corner_style: 'rounded',
    category: 'Cabos',
    favorite: true,
  }

  const { record, dirty } = migrateTemplateRecord(v3Record, 3)

  assert.equal(dirty, true)
  assert.equal(record.label_profile, 'cable-40x30')
  assert.equal('preset_id' in record, false)
  assert.equal(record.corner_style, 'rounded')
  assert.equal(record.category, 'Cabos')
  assert.equal(record.favorite, true)
})

test('migrateTemplateRecord retorna dirty=false quando oldVersion >= 6 ou registro v5 já completo', async () => {
  const { migrateTemplateRecord } = await loadFreshDbModule()
  const v5Complete = {
    id: 'tpl-v5',
    name: 'Completa',
    label_profile: 'simple-50x30',
    category: 'Casa',
    favorite: false,
  }

  assert.equal(migrateTemplateRecord(v5Complete, 5).dirty, false)
  assert.equal(migrateTemplateRecord({ id: 'tpl-v6', label_size: '30x30' }, 6).dirty, false)
})

test('upgrade v1 → v10 executa apenas um cursor em templates e atualiza cada registro uma vez', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 1,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            { id: 't1', name: 'A', label_size: '50x30', mode: 'canvas' },
            { id: 't2', name: 'B', label_size: '30x30', mode: 'html' },
          ],
        },
        settings: { keyPath: 'key', rows: [] },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const templates = await dbMod.listTemplates()
      assert.equal(env.metrics.cursorOpens.templates, 1)
      assert.equal(env.metrics.cursorUpdates.templates, 2)

      const t1 = templates.find((t) => t.id === 't1')
      const t2 = templates.find((t) => t.id === 't2')

      assert.equal(t1.label_profile, 'simple-50x30')
      assert.equal('preset_id' in t1, false)
      assert.equal(t1.display_orientation, 'landscape')
      assert.equal(t1.density, 3)
      assert.equal(t1.corner_style, 'rect')
      assert.equal(t1.category, 'Outros')
      assert.equal(t1.favorite, false)

      assert.equal(t2.label_profile, 'double-30x15')
      assert.equal('preset_id' in t2, false)
      assert.equal(t2.corner_style, 'rect')
      assert.equal(t2.category, 'Outros')
      assert.equal(t2.favorite, false)
    },
  )
})

test('upgrade v2 → v10 e v3 → v10 consolidam campos sem sobrescrever etapas anteriores', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 2,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            {
              id: 't-v2',
              name: 'Modelo V2',
              preset_id: 'double-30x15-rect',
              display_orientation: 'portrait',
              density: 4,
              mode: 'canvas',
            },
          ],
        },
        settings: { keyPath: 'key', rows: [] },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const [tpl] = await dbMod.listTemplates()
      assert.equal(env.metrics.cursorOpens.templates, 1)
      assert.equal(env.metrics.cursorUpdates.templates, 1)
      assert.equal(tpl.label_profile, 'double-30x15')
      assert.equal('preset_id' in tpl, false)
      assert.equal(tpl.display_orientation, 'portrait')
      assert.equal(tpl.density, 4)
      assert.equal(tpl.corner_style, 'rect')
      assert.equal(tpl.category, 'Outros')
      assert.equal(tpl.favorite, false)
    },
  )

  await withFakeIndexedDB(
    {
      initialVersion: 3,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            {
              id: 't-v3',
              name: 'Modelo V3',
              preset_id: 'simple-50x30',
              display_orientation: 'landscape',
              density: 2,
              corner_style: 'rounded',
              mode: 'canvas',
            },
          ],
        },
        settings: { keyPath: 'key', rows: [] },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const [tpl] = await dbMod.listTemplates()
      assert.equal(env.metrics.cursorOpens.templates, 1)
      assert.equal(env.metrics.cursorUpdates.templates, 1)
      assert.equal(tpl.label_profile, 'simple-50x30')
      assert.equal('preset_id' in tpl, false)
      assert.equal(tpl.corner_style, 'rounded')
      assert.equal(tpl.category, 'Outros')
      assert.equal(tpl.favorite, false)
    },
  )
})

test('upgrade v9 → v10 remove rascunhos e versões órfãos preservando registros válidos e print_history', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 9,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [{ id: 'tpl-alive', name: 'Ativo', label_profile: 'simple-50x30' }],
        },
        drafts: {
          keyPath: 'id',
          rows: [
            { id: 'tpl-alive', data: { name: 'Rascunho ativo' }, updated_at: '2026-10-26T10:00:00Z' },
            { id: 'tpl-orphan', data: { name: 'Rascunho órfão' }, updated_at: '2026-10-26T10:00:00Z' },
          ],
        },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [
            { id: 'v-alive-1', template_id: 'tpl-alive', version_number: 1, created_at: '2026-10-26T10:00:00Z' },
            { id: 'v-orphan-1', template_id: 'tpl-orphan', version_number: 1, created_at: '2026-10-26T10:00:00Z' },
            { id: 'v-orphan-2', template_id: 'tpl-orphan', version_number: 2, created_at: '2026-10-26T10:05:00Z' },
          ],
        },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [
            {
              id: 'job-orphan',
              template_id: 'tpl-orphan',
              printed_at: '2026-10-26T09:00:00Z',
              variables_used: {},
              bitmap_png_b64: null,
              printer_name: 'NIIMBOT B1',
              success: true,
              error: null,
            },
          ],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const snapshot = await dbMod.getBackupSnapshot({ includePrintHistory: true })
      assert.deepEqual(snapshot.templates.map((t) => t.id), ['tpl-alive'])
      assert.deepEqual(snapshot.drafts.map((d) => d.id), ['tpl-alive'])
      assert.deepEqual(snapshot.templateVersions.map((v) => v.id), ['v-alive-1'])
      assert.deepEqual(snapshot.printHistory.map((h) => h.id), ['job-orphan'])
      assert.equal(env.metrics.cursorOpens.templates ?? 0, 0)
    },
  )
})

test('deleteTemplate remove em cascata templates, drafts e template_versions preservando print_history e outros modelos', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            { id: 'tpl-del', name: 'Excluir', label_profile: 'simple-50x30' },
            { id: 'tpl-keep', name: 'Manter', label_profile: 'simple-50x30' },
          ],
        },
        drafts: {
          keyPath: 'id',
          rows: [
            { id: 'tpl-del', data: { name: 'Rascunho excluir' }, updated_at: '2026-10-26T10:00:00Z' },
            { id: 'tpl-keep', data: { name: 'Rascunho manter' }, updated_at: '2026-10-26T10:00:00Z' },
          ],
        },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [
            { id: 'v-del-1', template_id: 'tpl-del', version_number: 1, created_at: '2026-10-26T10:00:00Z' },
            { id: 'v-del-2', template_id: 'tpl-del', version_number: 2, created_at: '2026-10-26T10:01:00Z' },
            { id: 'v-keep-1', template_id: 'tpl-keep', version_number: 1, created_at: '2026-10-26T10:00:00Z' },
          ],
        },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [
            {
              id: 'job-del',
              template_id: 'tpl-del',
              printed_at: '2026-10-26T10:02:00Z',
              variables_used: {},
              bitmap_png_b64: null,
              printer_name: 'NIIMBOT B1',
              success: true,
              error: null,
            },
          ],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      await dbMod.deleteTemplate('tpl-del')

      const deleteTx = env.metrics.transactions.find(
        (t) =>
          t.mode === 'readwrite' &&
          t.stores.length === 3 &&
          t.stores.includes('templates') &&
          t.stores.includes('drafts') &&
          t.stores.includes('template_versions'),
      )
      assert.ok(deleteTx, 'deleteTemplate deve abrir uma única transação readwrite nos três stores')

      const snapshot = await dbMod.getBackupSnapshot({ includePrintHistory: true })
      assert.deepEqual(snapshot.templates.map((t) => t.id), ['tpl-keep'])
      assert.deepEqual(snapshot.drafts.map((d) => d.id), ['tpl-keep'])
      assert.deepEqual(snapshot.templateVersions.map((v) => v.id), ['v-keep-1'])
      assert.deepEqual(snapshot.printHistory.map((h) => h.id), ['job-del'])
    },
  )
})

test('deleteTemplate trata ausência de rascunho e zero versões como no-op sem erro', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [{ id: 'tpl-bare', name: 'Sem dependentes', label_profile: 'simple-50x30' }],
        },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod) => {
      await dbMod.deleteTemplate('tpl-bare')
      const remaining = await dbMod.listTemplates()
      assert.equal(remaining.length, 0)
    },
  )
})

test('saveDraft executa leitura e escrita em uma única transação readwrite e funciona para rascunho novo', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      await dbMod.saveDraft('tpl-new', { label_profile: 'simple-50x30' })

      assert.deepEqual(env.metrics.transactions, [{ stores: ['drafts'], mode: 'readwrite' }])
      const saved = await dbMod.getDraft('tpl-new')
      assert.ok(saved)
      assert.equal(saved.id, 'tpl-new')
      assert.deepEqual(saved.data, { label_profile: 'simple-50x30' })
      assert.equal(typeof saved.updated_at, 'string')
    },
  )
})

test('saveDraft preserva ambos os patches quando chamadas concorrentes ocorrem no mesmo rascunho', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: {
          keyPath: 'id',
          rows: [
            {
              id: 'tpl-race',
              data: { html: '<p>inicial</p>' },
              updated_at: '2026-10-26T10:00:00Z',
            },
          ],
        },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      await Promise.all([
        dbMod.saveDraft('tpl-race', { canvas_json: '{"version":1,"nodes":[{"id":"n1"}]}' }),
        dbMod.saveDraft('tpl-race', { label_profile: 'double-30x15', density: 4, mode: 'html' }),
      ])

      const draftTx = env.metrics.transactions.filter((t) => t.stores.includes('drafts'))
      assert.equal(draftTx.length, 2)
      assert.ok(draftTx.every((t) => t.mode === 'readwrite'))

      const merged = await dbMod.getDraft('tpl-race')
      assert.ok(merged)
      assert.deepEqual(merged.data, {
        html: '<p>inicial</p>',
        canvas_json: '{"version":1,"nodes":[{"id":"n1"}]}',
        label_profile: 'double-30x15',
        density: 4,
        mode: 'html',
      })
    },
  )
})

test('updateTemplate abre uma única transação readwrite e aborta rejeitando quando o modelo não existe', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            {
              id: 'tpl-1',
              name: 'Original',
              label_profile: 'simple-50x30',
              density: 3,
              mode: 'canvas',
              created_at: '2026-10-26T10:00:00Z',
              updated_at: '2026-10-26T10:00:00Z',
            },
          ],
        },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const updated = await dbMod.updateTemplate('tpl-1', { name: 'Atualizado', density: 5 })

      assert.deepEqual(env.metrics.transactions, [{ stores: ['templates'], mode: 'readwrite' }])
      assert.equal(updated.id, 'tpl-1')
      assert.equal(updated.name, 'Atualizado')
      assert.equal(updated.density, 5)
      assert.equal(updated.label_profile, 'simple-50x30')

      env.metrics.transactions.length = 0
      await assert.rejects(
        () => dbMod.updateTemplate('tpl-missing', { name: 'Inexistente' }),
        /Template tpl-missing not found/,
      )
      assert.deepEqual(env.metrics.transactions, [{ stores: ['templates'], mode: 'readwrite' }])
    },
  )
})

function makePrintJobRow(index) {
  const hh = String(Math.floor(index / 60)).padStart(2, '0')
  const mm = String(index % 60).padStart(2, '0')
  return {
    id: `job-${String(index).padStart(3, '0')}`,
    template_id: 'tpl-1',
    printed_at: `2026-10-26T${hh}:${mm}:00.000Z`,
    variables_used: {},
    bitmap_png_b64: 'iVBORw0KGgo=',
    printer_name: 'NIIMBOT B1',
    success: true,
    error: null,
  }
}

test('savePrintJob mantém exatamente os 200 registros mais recentes ordenados por printed_at na mesma transação', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      for (let i = 0; i < 205; i++) {
        const hh = String(Math.floor(i / 60)).padStart(2, '0')
        const mm = String(i % 60).padStart(2, '0')
        await dbMod.savePrintJob({
          template_id: 'tpl-1',
          printed_at: `2026-10-26T${hh}:${mm}:00.000Z`,
          variables_used: { seq: String(i) },
          bitmap_png_b64: 'iVBORw0KGgo=',
          printer_name: 'NIIMBOT B1',
          success: true,
          error: null,
        })
      }

      assert.equal(env.metrics.transactions.length, 205)
      assert.ok(env.metrics.transactions.every((t) => t.mode === 'readwrite' && t.stores.length === 1 && t.stores[0] === 'print_history'))

      const rows = env.getRows('print_history')
      assert.equal(rows.length, 200)
      const seqs = rows.map((r) => Number(r.variables_used.seq)).sort((a, b) => a - b)
      assert.equal(seqs[0], 5)
      assert.equal(seqs[seqs.length - 1], 204)
    },
  )
})

test('deletePrintJob e clearPrintHistory removem registros sem quebrar a paginação de getPrintHistory', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [makePrintJobRow(1), makePrintJobRow(2), makePrintJobRow(3)],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod) => {
      const page1Before = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1Before.total, 3)
      assert.deepEqual(page1Before.items.map((j) => j.id), ['job-003', 'job-002'])

      await dbMod.deletePrintJob('job-002')
      const page1AfterDelete = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1AfterDelete.total, 2)
      assert.deepEqual(page1AfterDelete.items.map((j) => j.id), ['job-003', 'job-001'])

      await dbMod.clearPrintHistory()
      const page1AfterClear = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1AfterClear.total, 0)
      assert.deepEqual(page1AfterClear.items, [])
    },
  )
})

test('upgrade v10 → v11 limita print_history a 200 registros e remove recovery_backup_snapshot de settings', async () => {
  const legacyHistory = Array.from({ length: 230 }, (_, i) => makePrintJobRow(i))
  await withFakeIndexedDB(
    {
      initialVersion: 10,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: legacyHistory,
        },
        settings: {
          keyPath: 'key',
          rows: [
            { key: 'recovery_backup_snapshot', value: '{"templates":[]}' },
            { key: 'lastTemplateId', value: 'tpl-1' },
          ],
        },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const snap = await dbMod.getBackupSnapshot()
      assert.equal(snap.printHistoryCount, 200)
      assert.deepEqual(snap.printHistory, [])

      const rows = env.getRows('print_history')
      assert.equal(rows.length, 200)
      const ids = rows.map((r) => r.id).sort()
      assert.equal(ids[0], 'job-030')
      assert.equal(ids[ids.length - 1], 'job-229')

      const settingsRows = env.getRows('settings')
      assert.equal(settingsRows.some((s) => s.key === 'recovery_backup_snapshot'), false)
      assert.equal(settingsRows.some((s) => s.key === 'lastTemplateId' && s.value === 'tpl-1'), true)
    },
  )
})

test('getBackupSnapshot com opções padrão chama count() e não chama getAll() em print_history', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [makePrintJobRow(1), makePrintJobRow(2), makePrintJobRow(3)],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      const lazySnap = await dbMod.getBackupSnapshot()
      assert.equal(lazySnap.printHistoryCount, 3)
      assert.deepEqual(lazySnap.printHistory, [])
      assert.equal(env.metrics.countCalls.print_history, 1)
      assert.equal(env.metrics.getAllCalls.print_history ?? 0, 0)

      const fullSnap = await dbMod.getBackupSnapshot({ includePrintHistory: true })
      assert.equal(fullSnap.printHistoryCount, 3)
      assert.equal(fullSnap.printHistory.length, 3)
      assert.equal(env.metrics.getAllCalls.print_history, 1)
    },
  )
})

test('executeDatabaseRestore em modo add-copies respeita o teto de 200 registros no print_history', async () => {
  const existingHistory = Array.from({ length: 150 }, (_, i) => makePrintJobRow(i))
  const incomingHistory = Array.from({ length: 100 }, (_, i) => makePrintJobRow(150 + i))

  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: { keyPath: 'id', indexes: { template_id: 'template_id', created_at: 'created_at' }, rows: [] },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: existingHistory,
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: { keyPath: 'id', indexes: { profile_id: 'profile_id', updated_at: 'updated_at' }, rows: [] },
      },
    },
    async (dbMod, env) => {
      await dbMod.executeDatabaseRestore({
        mode: 'add-copies',
        templates: [],
        drafts: [],
        personalIcons: [],
        templateVersions: [],
        materialConfigs: [],
        printHistory: incomingHistory,
        settingsToSet: [],
        idRemapping: { templates: {}, personalIcons: {}, materialConfigs: {} },
      })

      const rows = env.getRows('print_history')
      assert.equal(rows.length, 200)
      const ids = rows.map((r) => r.id).sort()
      assert.equal(ids[0], 'job-050')
      assert.equal(ids[ids.length - 1], 'job-249')
    },
  )
})
