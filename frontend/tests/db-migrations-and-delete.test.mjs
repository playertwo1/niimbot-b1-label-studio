import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

const templateVersionUrl = new URL('../src/types/template-version.ts', import.meta.url).href

let dbModuleCounter = 0
async function loadFreshDbModule() {
  dbModuleCounter += 1
  return import(`../src/lib/db.ts?instance=${dbModuleCounter}`)
}

let versionSpyHookRegistered = false
function ensureVersionSpyHook() {
  if (versionSpyHookRegistered) return
  versionSpyHookRegistered = true
  const hookSource = `
    export async function resolve(specifier, context, nextResolve) {
      if (specifier === '../types/template-version' && context.parentURL) {
        const spyKey = new URL(context.parentURL).searchParams.get('versionSpyKey')
        if (spyKey) {
          const wrappedCode = [
            "export * from '${templateVersionUrl}';",
            "import { isSameVersionContent as origIsSameVersionContent } from '${templateVersionUrl}';",
            "export function isSameVersionContent(a, b) {",
            "  globalThis[" + JSON.stringify(spyKey) + "] = (globalThis[" + JSON.stringify(spyKey) + "] ?? 0) + 1;",
            "  return origIsSameVersionContent(a, b);",
            "}",
          ].join('\\n')
          return {
            url: 'data:text/javascript;base64,' + Buffer.from(wrappedCode).toString('base64'),
            shortCircuit: true,
          }
        }
      }
      return nextResolve(specifier, context)
    }
  `
  register(`data:text/javascript;base64,${Buffer.from(hookSource).toString('base64')}`)
}

async function loadFreshDbModuleWithVersionSpy() {
  ensureVersionSpyHook()
  dbModuleCounter += 1
  const spyKey = `__isSameVersionContentCalls_${dbModuleCounter}`
  globalThis[spyKey] = 0
  const mod = await import(`../src/lib/db.ts?instance=${dbModuleCounter}&versionSpyKey=${encodeURIComponent(spyKey)}`)
  return {
    mod,
    getCalls: () => globalThis[spyKey],
    resetCalls: () => {
      globalThis[spyKey] = 0
    },
    cleanup: () => {
      delete globalThis[spyKey]
    },
  }
}

function extractIndexKey(row, keyPath) {
  if (Array.isArray(keyPath)) {
    return keyPath.map((segment) => row[segment])
  }
  return row[keyPath]
}

function compareIdbKeys(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.min(a.length, b.length)
    for (let i = 0; i < len; i++) {
      const cmp = compareIdbKeys(a[i], b[i])
      if (cmp !== 0) return cmp
    }
    return a.length - b.length
  }
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function isKeyInRange(key, range) {
  if (range == null) return true
  if (typeof range === 'object' && range.__isIDBKeyRange) {
    if (range.lower !== undefined) {
      const cmp = compareIdbKeys(key, range.lower)
      if (cmp < 0 || (range.lowerOpen && cmp === 0)) return false
    }
    if (range.upper !== undefined) {
      const cmp = compareIdbKeys(key, range.upper)
      if (cmp > 0 || (range.upperOpen && cmp === 0)) return false
    }
    return true
  }
  return compareIdbKeys(key, range) === 0
}

const fakeIDBKeyRange = {
  bound(lower, upper, lowerOpen = false, upperOpen = false) {
    return { __isIDBKeyRange: true, lower, upper, lowerOpen, upperOpen }
  },
  only(value) {
    return { __isIDBKeyRange: true, lower: value, upper: value, lowerOpen: false, upperOpen: false }
  },
  lowerBound(lower, lowerOpen = false) {
    return { __isIDBKeyRange: true, lower, upper: undefined, lowerOpen, upperOpen: false }
  },
  upperBound(upper, upperOpen = false) {
    return { __isIDBKeyRange: true, lower: undefined, upper, lowerOpen: false, upperOpen }
  },
}

function createFakeIndexedDB({ initialVersion = 0, stores = {} } = {}) {
  let currentVersion = initialVersion
  const storeDefs = new Map()
  const storeData = new Map()

  for (const [name, def] of Object.entries(stores)) {
    storeDefs.set(name, {
      keyPath: def.keyPath ?? 'id',
      indexes: new Map(Object.entries(def.indexes ?? {})),
      indexOptions: new Map(),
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
    indexGetAllCalls: {},
    indexCursorReads: {},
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
            .filter((other) => (mode === 'readwrite' || other.mode === 'readwrite') && storeList.some((s) => other.stores.has(s)))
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
      indexNames: {
        contains: (indexName) => def.indexes.has(indexName),
      },
      createIndex(indexName, keyPath, options = {}) {
        def.indexes.set(indexName, keyPath)
        def.indexOptions.set(indexName, { unique: Boolean(options?.unique) })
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
          dispatchSuccess(
            req,
            Array.from(data.values(), (v) => structuredClone(v))
          )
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
            metrics.indexGetAllCalls[name] = (metrics.indexGetAllCalls[name] ?? 0) + 1
            const req = makeReq()
            schedule(() => {
              const matches = []
              for (const row of data.values()) {
                if (query === undefined || isKeyInRange(extractIndexKey(row, keyPath), query)) {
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
                if (query === undefined || isKeyInRange(extractIndexKey(row, keyPath), query)) {
                  keys.push(primaryKey)
                }
              }
              dispatchSuccess(req, keys)
            })
            return req
          },
          openCursor(range = null, direction = 'next') {
            const req = makeReq()
            const sortedEntries = Array.from(data.entries())
              .filter(([, row]) => isKeyInRange(extractIndexKey(row, keyPath), range))
              .sort(([pkA, rowA], [pkB, rowB]) => {
                const aVal = extractIndexKey(rowA, keyPath)
                const bVal = extractIndexKey(rowB, keyPath)
                let cmp = compareIdbKeys(aVal, bVal)
                if (cmp === 0) cmp = compareIdbKeys(pkA, pkB)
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
                metrics.indexCursorReads[name] = (metrics.indexCursorReads[name] ?? 0) + 1
                const snapshot = structuredClone(data.get(primaryKey))
                const cursor = {
                  key: extractIndexKey(snapshot, keyPath),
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
          openKeyCursor(range = null, direction = 'next') {
            const req = makeReq()
            const sortedEntries = Array.from(data.entries())
              .filter(([, row]) => isKeyInRange(extractIndexKey(row, keyPath), range))
              .sort(([pkA, rowA], [pkB, rowB]) => {
                const aVal = extractIndexKey(rowA, keyPath)
                const bVal = extractIndexKey(rowB, keyPath)
                let cmp = compareIdbKeys(aVal, bVal)
                if (cmp === 0) cmp = compareIdbKeys(pkA, pkB)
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
                  key: extractIndexKey(row, keyPath),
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
            storeDefs.set(storeName, {
              keyPath: opts.keyPath ?? 'id',
              indexes: new Map(),
              indexOptions: new Map(),
            })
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
    getVersion() {
      return currentVersion
    },
    getIndexDef(storeName, indexName) {
      const def = storeDefs.get(storeName)
      if (!def || !def.indexes.has(indexName)) return null
      return {
        keyPath: def.indexes.get(indexName),
        options: def.indexOptions.get(indexName) ?? { unique: false },
      }
    },
    getRows(storeName) {
      return Array.from(storeData.get(storeName)?.values() ?? [], (v) => structuredClone(v))
    },
  }
}

async function withFakeIndexedDB(options, fn) {
  const previous = globalThis.indexedDB
  const previousKeyRange = globalThis.IDBKeyRange
  const env = createFakeIndexedDB(options)
  globalThis.indexedDB = env.indexedDB
  globalThis.IDBKeyRange = fakeIDBKeyRange
  try {
    const dbMod = await loadFreshDbModule()
    await fn(dbMod, env)
  } finally {
    globalThis.indexedDB = previous
    globalThis.IDBKeyRange = previousKeyRange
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
    }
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
    }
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
    }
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
            {
              id: 'tpl-alive',
              data: { name: 'Rascunho ativo' },
              updated_at: '2026-10-26T10:00:00Z',
            },
            {
              id: 'tpl-orphan',
              data: { name: 'Rascunho órfão' },
              updated_at: '2026-10-26T10:00:00Z',
            },
          ],
        },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [
            {
              id: 'v-alive-1',
              template_id: 'tpl-alive',
              version_number: 1,
              created_at: '2026-10-26T10:00:00Z',
            },
            {
              id: 'v-orphan-1',
              template_id: 'tpl-orphan',
              version_number: 1,
              created_at: '2026-10-26T10:00:00Z',
            },
            {
              id: 'v-orphan-2',
              template_id: 'tpl-orphan',
              version_number: 2,
              created_at: '2026-10-26T10:05:00Z',
            },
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
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod, env) => {
      const snapshot = await dbMod.getBackupSnapshot({ includePrintHistory: true })
      assert.deepEqual(
        snapshot.templates.map((t) => t.id),
        ['tpl-alive']
      )
      assert.deepEqual(
        snapshot.drafts.map((d) => d.id),
        ['tpl-alive']
      )
      assert.deepEqual(
        snapshot.templateVersions.map((v) => v.id),
        ['v-alive-1']
      )
      assert.deepEqual(
        snapshot.printHistory.map((h) => h.id),
        ['job-orphan']
      )
      assert.equal(env.metrics.cursorOpens.templates ?? 0, 0)
    }
  )
})

test('deleteTemplate remove em cascata templates, drafts e template_versions preservando print_history e outros modelos', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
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
            {
              id: 'tpl-del',
              data: { name: 'Rascunho excluir' },
              updated_at: '2026-10-26T10:00:00Z',
            },
            {
              id: 'tpl-keep',
              data: { name: 'Rascunho manter' },
              updated_at: '2026-10-26T10:00:00Z',
            },
          ],
        },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [
            {
              id: 'v-del-1',
              template_id: 'tpl-del',
              version_number: 1,
              created_at: '2026-10-26T10:00:00Z',
            },
            {
              id: 'v-del-2',
              template_id: 'tpl-del',
              version_number: 2,
              created_at: '2026-10-26T10:01:00Z',
            },
            {
              id: 'v-keep-1',
              template_id: 'tpl-keep',
              version_number: 1,
              created_at: '2026-10-26T10:00:00Z',
            },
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
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
          t.stores.includes('template_versions')
      )
      assert.ok(deleteTx, 'deleteTemplate deve abrir uma única transação readwrite nos três stores')

      const snapshot = await dbMod.getBackupSnapshot({ includePrintHistory: true })
      assert.deepEqual(
        snapshot.templates.map((t) => t.id),
        ['tpl-keep']
      )
      assert.deepEqual(
        snapshot.drafts.map((d) => d.id),
        ['tpl-keep']
      )
      assert.deepEqual(
        snapshot.templateVersions.map((v) => v.id),
        ['v-keep-1']
      )
      assert.deepEqual(
        snapshot.printHistory.map((h) => h.id),
        ['job-del']
      )
    }
  )
})

test('deleteTemplate trata ausência de rascunho e zero versões como no-op sem erro', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [{ id: 'tpl-bare', name: 'Sem dependentes', label_profile: 'simple-50x30' }],
        },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod) => {
      await dbMod.deleteTemplate('tpl-bare')
      const remaining = await dbMod.listTemplates()
      assert.equal(remaining.length, 0)
    }
  )
})

test('saveDraft executa leitura e escrita em uma única transação readwrite e funciona para rascunho novo', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
    }
  )
})

test('saveDraft preserva ambos os patches quando chamadas concorrentes ocorrem no mesmo rascunho', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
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
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
    }
  )
})

test('updateTemplate abre uma única transação readwrite e aborta rejeitando quando o modelo não existe', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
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
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
      await assert.rejects(() => dbMod.updateTemplate('tpl-missing', { name: 'Inexistente' }), /Template tpl-missing not found/)
      assert.deepEqual(env.metrics.transactions, [{ stores: ['templates'], mode: 'readwrite' }])
    }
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
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
    }
  )
})

test('deletePrintJob e clearPrintHistory removem registros sem quebrar a paginação de getPrintHistory', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [makePrintJobRow(1), makePrintJobRow(2), makePrintJobRow(3)],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod) => {
      const page1Before = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1Before.total, 3)
      assert.deepEqual(
        page1Before.items.map((j) => j.id),
        ['job-003', 'job-002']
      )

      await dbMod.deletePrintJob('job-002')
      const page1AfterDelete = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1AfterDelete.total, 2)
      assert.deepEqual(
        page1AfterDelete.items.map((j) => j.id),
        ['job-003', 'job-001']
      )

      await dbMod.clearPrintHistory()
      const page1AfterClear = await dbMod.getPrintHistory(1, 2)
      assert.equal(page1AfterClear.total, 0)
      assert.deepEqual(page1AfterClear.items, [])
    }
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
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [],
        },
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
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
      assert.equal(
        settingsRows.some((s) => s.key === 'recovery_backup_snapshot'),
        false
      )
      assert.equal(
        settingsRows.some((s) => s.key === 'lastTemplateId' && s.value === 'tpl-1'),
        true
      )
    }
  )
})

test('getBackupSnapshot com opções padrão chama count() e não chama getAll() em print_history', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: [makePrintJobRow(1), makePrintJobRow(2), makePrintJobRow(3)],
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
    }
  )
})

test('executeDatabaseRestore em modo add-copies respeita o teto de 200 registros no print_history', async () => {
  const existingHistory = Array.from({ length: 150 }, (_, i) => makePrintJobRow(i))
  const incomingHistory = Array.from({ length: 100 }, (_, i) => makePrintJobRow(150 + i))

  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [],
        },
        print_history: {
          keyPath: 'id',
          indexes: { printed_at: 'printed_at' },
          rows: existingHistory,
        },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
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
    }
  )
})

test('getBackupSnapshot prioriza customLabelProfiles do IndexedDB sobre localStorage obsoleto (incluindo [] após replace) e faz fallback quando ausente ou malformado', async () => {
  const staleProfile = {
    id: 'custom-preset-stale',
    name: 'Stale 30x20',
    type: 'simple',
    canvasSize: { w: 240, h: 160 },
    labelType: 1,
    printDirection: 'top',
    custom: true,
    widthMm: 30,
    heightMm: 20,
  }
  const restoredProfile = {
    id: 'custom-preset-restored',
    name: 'Restored 40x20',
    type: 'simple',
    canvasSize: { w: 320, h: 160 },
    labelType: 1,
    printDirection: 'top',
    custom: true,
    widthMm: 40,
    heightMm: 20,
  }

  const storageMap = new Map([['niimbot-custom-label-profiles', JSON.stringify([staleProfile])]])
  const prevLocalStorage = globalThis.localStorage
  globalThis.localStorage = {
    getItem(key) {
      return storageMap.has(key) ? storageMap.get(key) : null
    },
    setItem(key, value) {
      storageMap.set(key, String(value))
    },
    removeItem(key) {
      storageMap.delete(key)
    },
    clear() {
      storageMap.clear()
    },
  }

  const baseStores = (settingsRows) => ({
    templates: { keyPath: 'id', rows: [] },
    drafts: { keyPath: 'id', rows: [] },
    template_versions: {
      keyPath: 'id',
      indexes: {
        template_id: 'template_id',
        created_at: 'created_at',
        template_id_version_number: ['template_id', 'version_number'],
      },
      rows: [],
    },
    print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
    settings: { keyPath: 'key', rows: settingsRows },
    personal_icons: { keyPath: 'id', rows: [] },
    material_configs: {
      keyPath: 'id',
      indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
      rows: [],
    },
  })

  try {
    // 1. IndexedDB has restored profiles while localStorage still has stale pre-restore profiles
    await withFakeIndexedDB(
      {
        initialVersion: 12,
        stores: baseStores([{ key: 'customLabelProfiles', value: JSON.stringify([restoredProfile]) }]),
      },
      async (dbMod) => {
        const snap = await dbMod.getBackupSnapshot()
        assert.equal(snap.customLabelProfiles.length, 1)
        assert.equal(snap.customLabelProfiles[0].id, restoredProfile.id)
      }
    )

    // 2. Replace restore writes '[]' to IndexedDB settings; snapshot must return [] despite stale localStorage
    await withFakeIndexedDB(
      {
        initialVersion: 12,
        stores: baseStores([{ key: 'customLabelProfiles', value: JSON.stringify([restoredProfile]) }]),
      },
      async (dbMod) => {
        await dbMod.executeDatabaseRestore({
          mode: 'replace',
          templates: [],
          drafts: [],
          personalIcons: [],
          templateVersions: [],
          materialConfigs: [],
          settingsToSet: [{ key: 'customLabelProfiles', value: '[]' }],
          idRemapping: { templates: {}, personalIcons: {}, materialConfigs: {} },
        })
        const snap = await dbMod.getBackupSnapshot()
        assert.deepEqual(snap.customLabelProfiles, [])
      }
    )

    // 3. Fallback to localStorage when IndexedDB has no customLabelProfiles row
    await withFakeIndexedDB(
      {
        initialVersion: 12,
        stores: baseStores([]),
      },
      async (dbMod) => {
        const snap = await dbMod.getBackupSnapshot()
        assert.equal(snap.customLabelProfiles.length, 1)
        assert.equal(snap.customLabelProfiles[0].id, staleProfile.id)
      }
    )

    // 4. Fallback to localStorage when IndexedDB customLabelProfiles is malformed JSON or non-array
    await withFakeIndexedDB(
      {
        initialVersion: 12,
        stores: baseStores([{ key: 'customLabelProfiles', value: '{not-valid-json' }]),
      },
      async (dbMod) => {
        const snap = await dbMod.getBackupSnapshot()
        assert.equal(snap.customLabelProfiles.length, 1)
        assert.equal(snap.customLabelProfiles[0].id, staleProfile.id)
      }
    )

    await withFakeIndexedDB(
      {
        initialVersion: 12,
        stores: baseStores([{ key: 'customLabelProfiles', value: '{"not":"an-array"}' }]),
      },
      async (dbMod) => {
        const snap = await dbMod.getBackupSnapshot()
        assert.equal(snap.customLabelProfiles.length, 1)
        assert.equal(snap.customLabelProfiles[0].id, staleProfile.id)
      }
    )
  } finally {
    if (prevLocalStorage === undefined) {
      delete globalThis.localStorage
    } else {
      globalThis.localStorage = prevLocalStorage
    }
  }
})

function makeTemplateForVersion(overrides = {}) {
  return {
    id: 'tpl-vtest',
    name: 'Etiqueta Padrão',
    label_profile: 'simple-50x30',
    mode: 'canvas',
    display_orientation: 'landscape',
    density: 3,
    corner_style: 'rect',
    material_config_id: null,
    canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Texto base' }]),
    html: null,
    variables: [{ name: 'codigo', type: 'text' }],
    variable_text: 'codigo=A1',
    print_rows: [{ codigo: 'A1' }],
    category: 'Armazém',
    favorite: false,
    created_at: '2026-10-26T10:00:00.000Z',
    updated_at: '2026-10-26T10:00:00.000Z',
    ...overrides,
  }
}

function makeTemplateVersionRow(templateId, versionNumber, overrides = {}) {
  return {
    id: `vs-${templateId}-${String(versionNumber).padStart(3, '0')}`,
    template_id: templateId,
    version_number: versionNumber,
    name: `Etiqueta v${versionNumber}`,
    label_profile: 'simple-50x30',
    mode: 'canvas',
    display_orientation: 'landscape',
    density: 3,
    corner_style: 'rect',
    material_config_id: null,
    canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: `Conteúdo v${versionNumber}` }]),
    html_content: null,
    variables: [{ name: 'codigo', type: 'text' }],
    variable_text: `codigo=V${versionNumber}`,
    print_rows: [{ codigo: `V${versionNumber}` }],
    created_at: '2026-10-26T10:00:00.000Z',
    reason: 'save',
    ...overrides,
  }
}

test('upgrade v0 → v12 e v11 → v12 cria índice composto template_id_version_number sem perda de dados', async () => {
  // Fresh DB (v0 → v12)
  await withFakeIndexedDB({ initialVersion: 0, stores: {} }, async (dbMod, env) => {
    const tpl = makeTemplateForVersion()
    const created = await dbMod.createTemplateVersion(tpl, 'save')
    assert.ok(created)
    assert.equal(created.version_number, 1)
    assert.equal(env.getVersion(), 12)
    const idx = env.getIndexDef('template_versions', 'template_id_version_number')
    assert.deepEqual(idx, {
      keyPath: ['template_id', 'version_number'],
      options: { unique: false },
    })
  })

  // Existing v11 DB → v12
  await withFakeIndexedDB(
    {
      initialVersion: 11,
      stores: {
        templates: { keyPath: 'id', rows: [makeTemplateForVersion()] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: { template_id: 'template_id', created_at: 'created_at' },
          rows: [makeTemplateVersionRow('tpl-vtest', 1), makeTemplateVersionRow('tpl-vtest', 2)],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod, env) => {
      const versionsBefore = await dbMod.listTemplateVersions('tpl-vtest')
      assert.equal(versionsBefore.length, 2)
      assert.equal(env.getVersion(), 12)
      const idx = env.getIndexDef('template_versions', 'template_id_version_number')
      assert.deepEqual(idx, {
        keyPath: ['template_id', 'version_number'],
        options: { unique: false },
      })

      const created = await dbMod.createTemplateVersion(makeTemplateForVersion({ name: 'Etiqueta v3' }), 'save')
      assert.ok(created)
      assert.equal(created.version_number, 3)
      assert.equal(env.getRows('template_versions').length, 3)
    }
  )
})

test('createTemplateVersion deduplica conteúdo idêntico, incrementa versão e lê apenas 1 registro com 100 versões', async () => {
  const versions = [
    ...Array.from({ length: 100 }, (_, i) => makeTemplateVersionRow('tpl-vtest', i + 1)),
    makeTemplateVersionRow('tpl-other', 500),
  ]

  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: { keyPath: 'id', rows: [makeTemplateForVersion({ name: 'Etiqueta v100' })] },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: versions,
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod, env) => {
      const sameAsLatest = makeTemplateForVersion({
        name: 'Etiqueta v100',
        canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Conteúdo v100' }]),
        variable_text: 'codigo=V100',
        print_rows: [{ codigo: 'V100' }],
      })

      const duplicate = await dbMod.createTemplateVersion(sameAsLatest, 'save')
      assert.equal(duplicate, null)
      assert.equal(env.metrics.getAllCalls.template_versions ?? 0, 0)
      assert.equal(env.metrics.indexGetAllCalls.template_versions ?? 0, 0)
      assert.equal(env.metrics.indexCursorReads.template_versions, 1)

      env.metrics.indexCursorReads.template_versions = 0
      const changed = makeTemplateForVersion({
        name: 'Etiqueta v101',
        canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Conteúdo v101' }]),
      })
      const created = await dbMod.createTemplateVersion(changed, 'save')
      assert.ok(created)
      assert.equal(created.version_number, 101)
      assert.equal(created.reason, 'save')
      assert.equal(env.metrics.getAllCalls.template_versions ?? 0, 0)
      assert.equal(env.metrics.indexGetAllCalls.template_versions ?? 0, 0)
      assert.equal(env.metrics.indexCursorReads.template_versions, 1)
    }
  )
})

test('restoreTemplateVersion cria ou pula recuperação corretamente, avalia isSameVersionContent no máximo uma vez e lê apenas 1 registro com 100 versões', async () => {
  const previousIDB = globalThis.indexedDB
  const previousKeyRange = globalThis.IDBKeyRange
  const versions = [
    ...Array.from({ length: 100 }, (_, i) => makeTemplateVersionRow('tpl-vtest', i + 1)),
    makeTemplateVersionRow('tpl-other', 999),
  ]

  const modifiedCurrent = makeTemplateForVersion({
    name: 'Alteração não salva',
    canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Mudança pendente' }]),
  })

  const env = createFakeIndexedDB({
    initialVersion: 12,
    stores: {
      templates: { keyPath: 'id', rows: [modifiedCurrent] },
      drafts: {
        keyPath: 'id',
        rows: [{ id: 'tpl-vtest', data: { name: 'Rascunho' }, updated_at: '2026-10-26T10:05:00.000Z' }],
      },
      template_versions: {
        keyPath: 'id',
        indexes: {
          template_id: 'template_id',
          created_at: 'created_at',
          template_id_version_number: ['template_id', 'version_number'],
        },
        rows: versions,
      },
      print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
      settings: { keyPath: 'key', rows: [] },
      personal_icons: { keyPath: 'id', rows: [] },
      material_configs: {
        keyPath: 'id',
        indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
        rows: [],
      },
    },
  })

  globalThis.indexedDB = env.indexedDB
  globalThis.IDBKeyRange = fakeIDBKeyRange
  const spy = await loadFreshDbModuleWithVersionSpy()
  try {
    // Caso 1: template atual difere da última versão → cria recuperação (101) e restauração (102)
    const res1 = await spy.mod.restoreTemplateVersion('tpl-vtest', 'vs-tpl-vtest-001')
    assert.equal(res1.restored.name, 'Etiqueta v1')
    assert.equal(res1.newVersion.version_number, 102)
    assert.equal(res1.newVersion.reason, 'restore')
    assert.equal(spy.getCalls(), 1, 'isSameVersionContent deve ser chamado exatamente uma vez')
    assert.equal(env.metrics.getAllCalls.template_versions ?? 0, 0)
    assert.equal(env.metrics.indexGetAllCalls.template_versions ?? 0, 0)
    assert.equal(env.metrics.indexCursorReads.template_versions, 1)

    const allAfterFirst = env.getRows('template_versions').filter((v) => v.template_id === 'tpl-vtest')
    const recovery = allAfterFirst.find((v) => v.version_number === 101)
    assert.ok(recovery)
    assert.equal(recovery.reason, 'manual')
    assert.equal(recovery.name, 'Alteração não salva')
    assert.equal(env.getRows('drafts').length, 0)

    // Caso 2: template atual agora é igual à última versão (102) → pula recuperação e grava restauração (103)
    spy.resetCalls()
    env.metrics.indexCursorReads.template_versions = 0
    const res2 = await spy.mod.restoreTemplateVersion('tpl-vtest', 'vs-tpl-vtest-002')
    assert.equal(res2.restored.name, 'Etiqueta v2')
    assert.equal(res2.newVersion.version_number, 103)
    assert.equal(res2.newVersion.reason, 'restore')
    assert.equal(spy.getCalls(), 1, 'isSameVersionContent deve ser chamado exatamente uma vez quando inalterado')
    assert.equal(env.metrics.getAllCalls.template_versions ?? 0, 0)
    assert.equal(env.metrics.indexGetAllCalls.template_versions ?? 0, 0)
    assert.equal(env.metrics.indexCursorReads.template_versions, 1)

    // Caso 3: versão inexistente rejeita com a mensagem esperada
    await assert.rejects(() => spy.mod.restoreTemplateVersion('tpl-vtest', 'vs-inexistente'), /Versão vs-inexistente não encontrada\./)
  } finally {
    spy.cleanup()
    globalThis.indexedDB = previousIDB
    globalThis.IDBKeyRange = previousKeyRange
  }
})

test('deleteTemplateVersion da maior versão faz o próximo save e restore usarem a maior versão restante', async () => {
  await withFakeIndexedDB(
    {
      initialVersion: 12,
      stores: {
        templates: {
          keyPath: 'id',
          rows: [
            makeTemplateForVersion({
              name: 'Etiqueta v2',
              canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Conteúdo v2' }]),
              variable_text: 'codigo=V2',
              print_rows: [{ codigo: 'V2' }],
            }),
          ],
        },
        drafts: { keyPath: 'id', rows: [] },
        template_versions: {
          keyPath: 'id',
          indexes: {
            template_id: 'template_id',
            created_at: 'created_at',
            template_id_version_number: ['template_id', 'version_number'],
          },
          rows: [makeTemplateVersionRow('tpl-vtest', 1), makeTemplateVersionRow('tpl-vtest', 2), makeTemplateVersionRow('tpl-vtest', 3)],
        },
        print_history: { keyPath: 'id', indexes: { printed_at: 'printed_at' }, rows: [] },
        settings: { keyPath: 'key', rows: [] },
        personal_icons: { keyPath: 'id', rows: [] },
        material_configs: {
          keyPath: 'id',
          indexes: { profile_id: 'profile_id', updated_at: 'updated_at' },
          rows: [],
        },
      },
    },
    async (dbMod) => {
      // Remove a maior versão (v3)
      await dbMod.deleteTemplateVersion('vs-tpl-vtest-003')

      // Próximo save igual à nova maior versão (v2) é deduplicado
      const dup = await dbMod.createTemplateVersion(
        makeTemplateForVersion({
          name: 'Etiqueta v2',
          canvas_json: JSON.stringify([{ id: 'n1', type: 'text', text: 'Conteúdo v2' }]),
          variable_text: 'codigo=V2',
          print_rows: [{ codigo: 'V2' }],
        }),
        'save'
      )
      assert.equal(dup, null)

      // Próximo save alterado assume v3 (2 + 1)
      const saved = await dbMod.createTemplateVersion(makeTemplateForVersion({ name: 'Nova v3' }), 'save')
      assert.ok(saved)
      assert.equal(saved.version_number, 3)

      // Remove a nova v3 e restaura v1 → usa v2 como maior restante (sem recuperação pois template atual == v2)
      await dbMod.deleteTemplateVersion(saved.id)
      const restored = await dbMod.restoreTemplateVersion('tpl-vtest', 'vs-tpl-vtest-001')
      assert.equal(restored.newVersion.version_number, 3)
      assert.equal(restored.newVersion.reason, 'restore')
    }
  )
})
