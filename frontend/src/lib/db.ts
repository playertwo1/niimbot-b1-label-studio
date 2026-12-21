import type { Template } from '../types/project'
import type { PersonalIcon } from '../types/icon'
import type { PreparedRestoreData } from '../types/restore'
import type { TemplateVersion } from '../types/template-version'
import type { MaterialConfig } from '../types/material'
import {
  CUSTOM_PROFILES_SETTING_KEY,
  CUSTOM_PROFILES_STORAGE_KEY,
  parseCustomProfilesJson,
  type LabelProfile,
} from '../types/label'
import { DEFAULT_MATERIAL_CONFIGS } from '../types/material'
import {
  createVersionSnapshot,
  isSameVersionContent,
  reconstructTemplateFromVersion,
} from '../types/template-version'
import {
  DEFAULT_PRINT_HISTORY_LIMIT,
  DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
  executeRestore,
  trimPrintHistoryStore,
  trimTemplateVersionsStore,
} from './restore'

export { DEFAULT_PRINT_HISTORY_LIMIT, DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT }

const DB_NAME = 'niimbot-designer'
const DB_VERSION = 12

export interface PrintJobRecord {
  id: string
  template_id: string
  template_name?: string
  label_profile?: string
  bitmap_width?: number
  bitmap_height?: number
  printed_at: string
  variables_used: Record<string, string>
  bitmap_png_b64: string | null
  printer_name: string
  success: boolean
  error: string | null
}

export interface PrintHistoryResponse {
  items: PrintJobRecord[]
  total: number
  page: number
  per_page: number
}

export interface DraftRecord {
  id: string
  data: Partial<Template>
  updated_at: string
}

function genId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
}

function mapLabelSizeToProfileId(labelSize: string | undefined): string {
  switch (labelSize) {
    case '50x30': return 'simple-50x30'
    case '30x50': return 'simple-50x30'
    case '30x30': return 'double-30x15'
    default:      return 'simple-50x30'
  }
}

function stripCornerSuffix(presetId: string): string {
  return presetId.replace(/-(rect|rounded)$/, '')
}

export function migrateTemplateRecord(
  record: Record<string, unknown>,
  oldVersion: number,
): { record: Record<string, unknown>; dirty: boolean } {
  const next: Record<string, unknown> = { ...record }
  let dirty = false

  // v1 → v2: migrate label_size to preset_id, add display_orientation and density
  if (oldVersion < 2) {
    if (!('preset_id' in next) || next['preset_id'] == null) {
      next['preset_id'] = mapLabelSizeToProfileId(next['label_size'] as string | undefined)
      dirty = true
    }
    if (!('display_orientation' in next) || next['display_orientation'] == null) {
      next['display_orientation'] = 'landscape'
      dirty = true
    }
    if (!('density' in next) || next['density'] == null) {
      next['density'] = 3
      dirty = true
    }
  }

  // v2 → v3: add corner_style, strip -rect/-rounded suffix from preset_id
  if (oldVersion < 3) {
    if (!('corner_style' in next) || next['corner_style'] == null) {
      next['corner_style'] = 'rect'
      dirty = true
    }
    if (typeof next['preset_id'] === 'string' && /-(rect|rounded)$/.test(next['preset_id'])) {
      next['preset_id'] = stripCornerSuffix(next['preset_id'])
      dirty = true
    }
  }

  // v3 → v4: rename preset_id to label_profile
  if (oldVersion < 4) {
    if ('preset_id' in next) {
      next['label_profile'] = next['preset_id']
      delete next['preset_id']
      dirty = true
    }
  }

  // v4 → v5: drafts store created above; no data migration needed
  // v5 → v6: add neutral gallery metadata without replacing existing fields
  if (oldVersion < 6) {
    const category = next['category']
    if (typeof category !== 'string' || !category.trim()) {
      next['category'] = 'Outros'
      dirty = true
    }
    if (typeof next['favorite'] !== 'boolean') {
      next['favorite'] = false
      dirty = true
    }
  }

  return { record: next, dirty }
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    let opening: Promise<IDBDatabase>
    opening = new Promise((resolve, reject) => {
      let settled = false
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onerror = () => {
        if (settled) return
        settled = true
        if (dbPromise === opening) dbPromise = null
        reject(req.error ?? new Error('Não foi possível abrir o armazenamento local.'))
      }
      req.onblocked = () => {
        if (settled) return
        settled = true
        if (dbPromise === opening) dbPromise = null
        reject(new Error('A atualização do armazenamento está bloqueada por outra aba. Feche ou recarregue as outras abas do NIIMBOT e tente novamente.'))
      }
      req.onsuccess = () => {
        const db = req.result
        if (settled) {
          db.close()
          return
        }
        db.onversionchange = () => {
          db.close()
          if (dbPromise === opening) dbPromise = null
        }
        settled = true
        resolve(db)
      }
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result
        const oldVersion = e.oldVersion

        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('print_history')) {
          const hs = db.createObjectStore('print_history', { keyPath: 'id' })
          hs.createIndex('printed_at', 'printed_at', { unique: false })
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'id' })
        }
        // v6 → v7: add the personal icon store without changing existing records.
        if (!db.objectStoreNames.contains('personal_icons')) {
          db.createObjectStore('personal_icons', { keyPath: 'id' })
        }
        // v7 → v8: add template versions store with indices for template_id and created_at
        if (!db.objectStoreNames.contains('template_versions')) {
          const vs = db.createObjectStore('template_versions', { keyPath: 'id' })
          vs.createIndex('template_id', 'template_id', { unique: false })
          vs.createIndex('created_at', 'created_at', { unique: false })
          vs.createIndex('template_id_version_number', ['template_id', 'version_number'], { unique: false })
        }
        // v8 → v9: add material configs store with indices for profile_id and updated_at
        if (!db.objectStoreNames.contains('material_configs')) {
          const ms = db.createObjectStore('material_configs', { keyPath: 'id' })
          ms.createIndex('profile_id', 'profile_id', { unique: false })
          ms.createIndex('updated_at', 'updated_at', { unique: false })
        }

        const tx = (e.target as IDBOpenDBRequest).transaction
        if (!tx) return

        // v1 → v6: run all template schema migrations sequentially in a single cursor pass
        if (oldVersion > 0 && oldVersion < 6) {
          const store = tx.objectStore('templates')
          const cursorReq = store.openCursor()
          cursorReq.onsuccess = (ce) => {
            const cursor = (ce.target as IDBRequest<IDBCursorWithValue | null>).result
            if (!cursor) return
            const { record, dirty } = migrateTemplateRecord(
              cursor.value as Record<string, unknown>,
              oldVersion,
            )
            if (dirty) cursor.update(record)
            cursor.continue()
          }
        }

        // v9 → v10: sweep orphaned drafts and template versions referencing deleted templates
        if (oldVersion > 0 && oldVersion < 10) {
          const templateKeysReq = tx.objectStore('templates').getAllKeys()
          templateKeysReq.onsuccess = () => {
            const validTemplateIds = new Set(templateKeysReq.result ?? [])

            const draftStore = tx.objectStore('drafts')
            const draftKeysReq = draftStore.getAllKeys()
            draftKeysReq.onsuccess = () => {
              for (const draftId of draftKeysReq.result ?? []) {
                if (!validTemplateIds.has(draftId)) {
                  draftStore.delete(draftId)
                }
              }
            }

            const versionStore = tx.objectStore('template_versions')
            const versionCursorReq = versionStore.openCursor()
            versionCursorReq.onsuccess = (ce) => {
              const cursor = (ce.target as IDBRequest<IDBCursorWithValue | null>).result
              if (!cursor) return
              const version = cursor.value as { template_id?: IDBValidKey } | undefined
              if (!version || version.template_id == null || !validTemplateIds.has(version.template_id)) {
                cursor.delete()
              }
              cursor.continue()
            }
          }
        }

        // v10 → v11: enforce print_history retention cap and remove legacy recovery_backup_snapshot
        if (oldVersion > 0 && oldVersion < 11) {
          trimPrintHistoryStore(tx.objectStore('print_history'), DEFAULT_PRINT_HISTORY_LIMIT)
          tx.objectStore('settings').delete('recovery_backup_snapshot')
        }

        // v11 → v12: add compound index on template_versions for single-record latest version lookup
        if (oldVersion < 12) {
          const versionStore = tx.objectStore('template_versions')
          if (!versionStore.indexNames.contains('template_id_version_number')) {
            versionStore.createIndex(
              'template_id_version_number',
              ['template_id', 'version_number'],
              { unique: false },
            )
          }
        }
      }
    })
    dbPromise = opening
  }
  return dbPromise
}

function tx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeName, mode)
        const store = t.objectStore(storeName)
        const req = fn(store)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
  )
}

// Templates
export async function listTemplates(): Promise<Template[]> {
  return tx<Template[]>('templates', 'readonly', (store) => store.getAll())
}

export async function getTemplate(id: string): Promise<Template | null> {
  const result = await tx<Template | undefined>('templates', 'readonly', (store) => store.get(id))
  return result ?? null
}

export async function createTemplate(
  data: Omit<Template, 'id' | 'created_at' | 'updated_at'>
): Promise<Template> {
  const now = new Date().toISOString()
  const template: Template = {
    ...data,
    category: data.category?.trim() || 'Outros',
    favorite: data.favorite ?? false,
    id: genId(),
    created_at: now,
    updated_at: now,
  }
  await tx('templates', 'readwrite', (store) => store.put(template))
  return template
}

export async function updateTemplate(id: string, data: Partial<Template>): Promise<Template> {
  const db = await openDb()
  return new Promise<Template>((resolve, reject) => {
    const transaction = db.transaction('templates', 'readwrite')
    let updated: Template | null = null
    let writeError: Error | null = null

    transaction.oncomplete = () => {
      if (updated) resolve(updated)
      else reject(transaction.error ?? new Error(`Template ${id} not found`))
    }
    transaction.onerror = () =>
      reject(writeError ?? transaction.error ?? new Error(`Failed to update template ${id}`))
    transaction.onabort = () =>
      reject(writeError ?? transaction.error ?? new Error(`Failed to update template ${id}`))

    const store = transaction.objectStore('templates')
    const getReq = store.get(id)
    getReq.onsuccess = () => {
      const existing = getReq.result as Template | undefined
      if (!existing) {
        writeError = new Error(`Template ${id} not found`)
        try {
          transaction.abort()
        } catch {
          reject(writeError)
        }
        return
      }
      const next: Template = { ...existing, ...data, id, updated_at: new Date().toISOString() }
      const putReq = store.put(next)
      putReq.onsuccess = () => {
        updated = next
      }
    }
  })
}

export async function deleteTemplate(id: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['templates', 'drafts', 'template_versions'], 'readwrite')
    const tplStore = transaction.objectStore('templates')
    const draftStore = transaction.objectStore('drafts')
    const versionStore = transaction.objectStore('template_versions')

    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao excluir o modelo.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('A exclusão do modelo foi abortada.'))

    tplStore.delete(id)
    draftStore.delete(id)

    const versionKeysReq = versionStore.index('template_id').getAllKeys(id)
    versionKeysReq.onsuccess = () => {
      const keys = versionKeysReq.result ?? []
      for (const key of keys) {
        versionStore.delete(key)
      }
    }
  })
}

function personalIconWrite<T>(start: (
  store: IDBObjectStore,
  setResult: (result: T) => void,
  fail: (error: Error) => void,
) => void): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction('personal_icons', 'readwrite')
    let result: T
    let hasResult = false
    let writeError: Error | null = null
    transaction.oncomplete = () => {
      if (hasResult) resolve(result)
      else reject(transaction.error ?? new Error('Não foi possível concluir a gravação do ícone.'))
    }
    transaction.onabort = () => reject(writeError ?? transaction.error ?? new Error('A gravação do ícone foi cancelada.'))
    transaction.onerror = () => reject(writeError ?? transaction.error ?? new Error('Não foi possível gravar o ícone.'))
    start(transaction.objectStore('personal_icons'), (value) => {
      result = value
      hasResult = true
    }, (error) => {
      writeError = error
      try { transaction.abort() } catch { reject(error) }
    })
  }))
}

export async function listPersonalIcons(): Promise<PersonalIcon[]> {
  return tx<PersonalIcon[]>('personal_icons', 'readonly', (store) => store.getAll())
}

export async function createPersonalIcon(
  data: Omit<PersonalIcon, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<PersonalIcon> {
  const now = new Date().toISOString()
  const icon: PersonalIcon = { ...data, id: genId(), createdAt: now, updatedAt: now }
  return personalIconWrite((store, setResult) => {
    const request = store.add(icon)
    request.onsuccess = () => setResult(icon)
  })
}

export async function updatePersonalIcon(
  id: string,
  patch: Partial<Pick<PersonalIcon, 'name' | 'categories' | 'favorite' | 'generation' | 'processingParameters'>>,
): Promise<PersonalIcon> {
  return personalIconWrite((store, setResult, fail) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const existing = request.result as PersonalIcon | undefined
      if (!existing) {
        fail(new Error(`Ícone pessoal ${id} não encontrado.`))
        return
      }
      const updated: PersonalIcon = { ...existing, ...patch, id, updatedAt: new Date().toISOString() }
      const updateRequest = store.put(updated)
      updateRequest.onsuccess = () => setResult(updated)
    }
  })
}

export async function deletePersonalIcon(id: string): Promise<void> {
  return personalIconWrite((store, setResult) => {
    const request = store.delete(id)
    request.onsuccess = () => setResult(undefined)
  })
}

// Drafts
export async function saveDraft(id: string, patch: Partial<Template>): Promise<void> {
  const db = await openDb()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('drafts', 'readwrite')
    const store = transaction.objectStore('drafts')

    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao salvar o rascunho.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('O salvamento do rascunho foi abortado.'))

    const request = store.get(id)
    request.onsuccess = () => {
      const existing = request.result as DraftRecord | undefined
      const merged: DraftRecord = {
        id,
        data: { ...(existing?.data ?? {}), ...patch },
        updated_at: new Date().toISOString(),
      }
      store.put(merged)
    }
  })
}

export async function getDraft(id: string): Promise<DraftRecord | null> {
  const result = await tx<DraftRecord | undefined>('drafts', 'readonly', (store) => store.get(id))
  return result ?? null
}

export async function deleteDraft(id: string): Promise<void> {
  await tx<undefined>('drafts', 'readwrite', (store) => store.delete(id) as IDBRequest<undefined>)
}

// Settings
export async function getSetting(key: string): Promise<string | null> {
  const result = await tx<{ key: string; value: string } | undefined>(
    'settings',
    'readonly',
    (store) => store.get(key)
  )
  return result?.value ?? null
}

export async function setSetting(key: string, value: string): Promise<void> {
  await tx('settings', 'readwrite', (store) => store.put({ key, value }))
}

// Print history
export async function savePrintJob(
  data: Omit<PrintJobRecord, 'id'>,
  maxRecords: number = DEFAULT_PRINT_HISTORY_LIMIT,
): Promise<PrintJobRecord> {
  const job: PrintJobRecord = { ...data, id: genId() }
  const db = await openDb()
  return new Promise<PrintJobRecord>((resolve, reject) => {
    const transaction = db.transaction('print_history', 'readwrite')
    const store = transaction.objectStore('print_history')
    transaction.oncomplete = () => resolve(job)
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Falha ao salvar o histórico de impressão.'))
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('A gravação do histórico de impressão foi abortada.'))
    store.put(job)
    trimPrintHistoryStore(store, maxRecords)
  })
}

export async function deletePrintJob(id: string): Promise<void> {
  await tx<undefined>('print_history', 'readwrite', (store) => store.delete(id) as IDBRequest<undefined>)
}

export async function clearPrintHistory(): Promise<void> {
  await tx<undefined>('print_history', 'readwrite', (store) => store.clear() as IDBRequest<undefined>)
}

export async function getPrintHistory(page = 1, perPage = 20): Promise<PrintHistoryResponse> {
  const offset = (page - 1) * perPage
  const limit = perPage

  const db = await openDb()

  const total = await new Promise<number>((resolve, reject) => {
    const t = db.transaction('print_history', 'readonly')
    const store = t.objectStore('print_history')
    const req = store.count()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

  const items = await new Promise<PrintJobRecord[]>((resolve, reject) => {
    const t = db.transaction('print_history', 'readonly')
    const store = t.objectStore('print_history')
    const index = store.index('printed_at')
    const request = index.openCursor(null, 'prev')
    const results: PrintJobRecord[] = []
    let skipped = 0
    request.onsuccess = (e) => {
      const cursor = (e.target as IDBRequest).result as IDBCursorWithValue | null
      if (!cursor || results.length >= limit) { resolve(results); return }
      if (skipped < offset) { skipped++; cursor.continue(); return }
      results.push(cursor.value as PrintJobRecord)
      cursor.continue()
    }
    request.onerror = () => reject(request.error)
  })

  return { items, total, page, per_page: perPage }
}

export function getBitmapDataUrl(job: PrintJobRecord): string | null {
  if (!job.bitmap_png_b64) return null
  return `data:image/png;base64,${job.bitmap_png_b64}`
}

export interface RawDbSnapshot {
  templates: Template[]
  drafts: DraftRecord[]
  personalIcons: PersonalIcon[]
  templateVersions: TemplateVersion[]
  templateVersionsCount?: number
  settings: Array<{ key: string; value: string }>
  printHistory: PrintJobRecord[]
  printHistoryCount?: number
  materialConfigs: MaterialConfig[]
  customLabelProfiles?: LabelProfile[]
}

export interface BackupSnapshotOptions {
  includePrintHistory?: boolean
  includeTemplateVersions?: boolean
}

export async function getBackupSnapshot(
  options: BackupSnapshotOptions = {},
): Promise<RawDbSnapshot> {
  const includePrintHistory = options.includePrintHistory ?? false
  const includeTemplateVersions = options.includeTemplateVersions ?? true
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const stores = ['templates', 'drafts', 'personal_icons', 'settings', 'print_history', 'template_versions']
    const hasMaterials = db.objectStoreNames.contains('material_configs')
    if (hasMaterials) stores.push('material_configs')

    const transaction = db.transaction(stores, 'readonly')
    const templatesReq = transaction.objectStore('templates').getAll() as IDBRequest<Template[]>
    const draftsReq = transaction.objectStore('drafts').getAll() as IDBRequest<DraftRecord[]>
    const iconsReq = transaction.objectStore('personal_icons').getAll() as IDBRequest<PersonalIcon[]>
    const versionsStore = transaction.objectStore('template_versions')
    const versionsReq = includeTemplateVersions
      ? (versionsStore.getAll() as IDBRequest<TemplateVersion[]>)
      : null
    const versionsCountReq = includeTemplateVersions ? null : versionsStore.count()
    const settingsReq = transaction.objectStore('settings').getAll() as IDBRequest<Array<{ key: string; value: string }>>
    const historyStore = transaction.objectStore('print_history')
    const historyReq = includePrintHistory ? (historyStore.getAll() as IDBRequest<PrintJobRecord[]>) : null
    const historyCountReq = includePrintHistory ? null : historyStore.count()
    const materialsReq = hasMaterials ? (transaction.objectStore('material_configs').getAll() as IDBRequest<MaterialConfig[]>) : null

    transaction.oncomplete = () => {
      const templateVersions = versionsReq ? (versionsReq.result ?? []) : []
      const templateVersionsCount = versionsReq
        ? templateVersions.length
        : (versionsCountReq?.result ?? 0)
      const printHistory = historyReq ? (historyReq.result ?? []) : []
      const printHistoryCount = historyReq ? printHistory.length : (historyCountReq?.result ?? 0)
      const settings = settingsReq.result ?? []
      let customLabelProfiles: LabelProfile[] = []
      let hasIndexedDbProfiles = false
      const storedSetting = settings.find((s) => s.key === CUSTOM_PROFILES_SETTING_KEY)
      const parsedStored = parseCustomProfilesJson(storedSetting?.value)
      if (parsedStored) {
        customLabelProfiles = parsedStored.filter(
          (item): item is LabelProfile => Boolean(item) && typeof item === 'object',
        )
        hasIndexedDbProfiles = true
      }
      if (!hasIndexedDbProfiles && typeof localStorage !== 'undefined') {
        try {
          const parsedLocal = parseCustomProfilesJson(localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY))
          if (parsedLocal) {
            customLabelProfiles = parsedLocal.filter(
              (item): item is LabelProfile => Boolean(item) && typeof item === 'object',
            )
          }
        } catch {
          // ignore malformed localStorage entry
        }
      }
      resolve({
        templates: templatesReq.result ?? [],
        drafts: draftsReq.result ?? [],
        personalIcons: iconsReq.result ?? [],
        templateVersions,
        templateVersionsCount,
        settings,
        printHistory,
        printHistoryCount,
        materialConfigs: materialsReq?.result ?? [],
        customLabelProfiles,
      })
    }
    transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao ler dados do banco para o backup.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('A transação de leitura do backup foi abortada.'))
  })
}

// Template Versions
export async function listTemplateVersions(templateId: string): Promise<TemplateVersion[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('template_versions', 'readonly')
    const store = transaction.objectStore('template_versions')
    const index = store.index('template_id')
    const req = index.getAll(templateId) as IDBRequest<TemplateVersion[]>
    req.onsuccess = () => {
      const list = req.result ?? []
      list.sort((a, b) => b.version_number - a.version_number)
      resolve(list)
    }
    req.onerror = () => reject(req.error)
  })
}

function getLatestTemplateVersion(
  store: IDBObjectStore,
  templateId: string,
  onSuccess: (latest: TemplateVersion | undefined) => void,
  onError: (error: DOMException | null) => void,
): void {
  const index = store.index('template_id_version_number')
  const range = IDBKeyRange.bound(
    [templateId, Number.NEGATIVE_INFINITY],
    [templateId, Number.POSITIVE_INFINITY],
  )
  const req = index.openCursor(range, 'prev')
  req.onsuccess = () => {
    const cursor = req.result
    onSuccess(cursor ? (cursor.value as TemplateVersion) : undefined)
  }
  req.onerror = () => onError(req.error)
}

export async function createTemplateVersion(
  template: Template,
  reason: 'save' | 'restore' | 'manual' = 'save',
  maxPerTemplate: number = DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
): Promise<TemplateVersion | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    let settled = false
    let createdVersion: TemplateVersion | null = null
    let writeError: Error | null = null

    const settleResolve = (value: TemplateVersion | null) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const settleReject = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error)
    }

    const transaction = db.transaction('template_versions', 'readwrite')
    const store = transaction.objectStore('template_versions')

    transaction.oncomplete = () => settleResolve(createdVersion)
    transaction.onerror = () =>
      settleReject(writeError ?? transaction.error ?? new Error('Falha ao salvar versão do modelo.'))
    transaction.onabort = () =>
      settleReject(writeError ?? transaction.error ?? new Error('A gravação da versão do modelo foi abortada.'))

    getLatestTemplateVersion(
      store,
      template.id,
      (latest) => {
        if (latest && isSameVersionContent(template, latest)) {
          return
        }

        const nextVersionNumber = (latest?.version_number ?? 0) + 1
        const version = createVersionSnapshot(template, nextVersionNumber, reason, genId())
        createdVersion = version
        const putReq = store.put(version)
        putReq.onerror = () => {
          writeError = putReq.error ?? new Error('Falha ao salvar versão do modelo.')
        }
        trimTemplateVersionsStore(store, template.id, maxPerTemplate)
      },
      (err) => {
        writeError = err ?? new Error('Falha ao ler versões do modelo.')
        try {
          transaction.abort()
        } catch {
          settleReject(writeError)
        }
      },
    )
  })
}

export async function deleteTemplateVersion(id: string): Promise<void> {
  await tx<undefined>('template_versions', 'readwrite', (store) => store.delete(id) as IDBRequest<undefined>)
}

export async function restoreTemplateVersion(
  templateId: string,
  versionId: string,
  maxPerTemplate: number = DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
): Promise<{ restored: Template; newVersion: TemplateVersion }> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['templates', 'drafts', 'template_versions'], 'readwrite')
    const tplStore = transaction.objectStore('templates')
    const draftStore = transaction.objectStore('drafts')
    const vsStore = transaction.objectStore('template_versions')

    const vsReq = vsStore.get(versionId) as IDBRequest<TemplateVersion | undefined>

    let restoredResult: Template | null = null
    let newVersionResult: TemplateVersion | null = null

    transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao restaurar versão do modelo.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('A transação de restauração da versão foi abortada.'))

    transaction.oncomplete = () => {
      if (restoredResult && newVersionResult) {
        resolve({ restored: restoredResult, newVersion: newVersionResult })
      } else {
        reject(new Error(`Não foi possível concluir a restauração da versão ${versionId}.`))
      }
    }

    vsReq.onsuccess = () => {
      const targetVersion = vsReq.result
      if (!targetVersion) {
        try { transaction.abort() } catch { /* ignore */ }
        reject(new Error(`Versão ${versionId} não encontrada.`))
        return
      }

      const curTplReq = tplStore.get(templateId) as IDBRequest<Template | undefined>
      curTplReq.onsuccess = () => {
        const currentTemplate = curTplReq.result
        getLatestTemplateVersion(
          vsStore,
          templateId,
          (latest) => {
            const needsRecovery = Boolean(
              currentTemplate && (!latest || !isSameVersionContent(currentTemplate, latest)),
            )
            const maxNum = Math.max(0, latest?.version_number ?? 0)

            // Preserva versão de recuperação do estado anterior se alterado
            if (needsRecovery && currentTemplate) {
              const recoveryNum = maxNum + 1
              const recoveryVersion = createVersionSnapshot(currentTemplate, recoveryNum, 'manual', genId())
              vsStore.put(recoveryVersion)
            }

            // Reconstrói e grava modelo
            const restored = reconstructTemplateFromVersion(targetVersion, currentTemplate)
            tplStore.put(restored)
            restoredResult = restored

            // Limpa rascunho
            draftStore.delete(templateId)

            // Grava nova versão restaurada
            const nextNum = maxNum + (needsRecovery ? 2 : 1)
            const newVersion = createVersionSnapshot(restored, nextNum, 'restore', genId())
            vsStore.put(newVersion)
            newVersionResult = newVersion
            trimTemplateVersionsStore(vsStore, templateId, maxPerTemplate)
          },
          (err) => {
            try { transaction.abort() } catch { /* ignore */ }
            reject(err ?? new Error('Falha ao restaurar versão do modelo.'))
          },
        )
      }
    }
  })
}

export async function executeDatabaseRestore(payload: PreparedRestoreData): Promise<{ templatesRestored: number; iconsRestored: number }> {
  return executeRestore(payload, openDb)
}

// Material Configurations (E15 - G10.1)
export async function listMaterialConfigs(): Promise<MaterialConfig[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('material_configs', 'readwrite')
    const store = transaction.objectStore('material_configs')
    const req = store.getAll() as IDBRequest<MaterialConfig[]>
    req.onsuccess = () => {
      let items = req.result ?? []
      if (items.length === 0) {
        for (const def of DEFAULT_MATERIAL_CONFIGS) {
          store.put(def)
        }
        items = [...DEFAULT_MATERIAL_CONFIGS]
      }
      resolve(items)
    }
    req.onerror = () => reject(req.error)
  })
}

export async function saveMaterialConfig(config: MaterialConfig): Promise<void> {
  await tx<IDBValidKey>('material_configs', 'readwrite', (store) => store.put(config))
}

export async function deleteMaterialConfig(id: string): Promise<void> {
  await tx<undefined>('material_configs', 'readwrite', (store) => store.delete(id) as IDBRequest<undefined>)
}
