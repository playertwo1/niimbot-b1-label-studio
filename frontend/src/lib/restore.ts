import type { BackupPackage } from '../types/backup'
import type { Template } from '../types/project'
import type { PersonalIcon } from '../types/icon'
import type { TemplateVersion } from '../types/template-version'
import type { MaterialConfig } from '../types/material'
import type { DraftRecord, PrintJobRecord, RawDbSnapshot } from './db'
import type {
  PreparedRestoreData,
  RestoreOptions,
  RestorePreview,
} from '../types/restore'

import {
  CUSTOM_LABEL_PROFILES_SETTING_KEY,
  LEGACY_STARTER_FAVORITES_SETTING_KEY,
  STARTER_FAVORITES_SETTING_KEY,
  SUPPORTED_BACKUP_PROFILES,
  validateBackupPackage,
} from './backup'

export { SUPPORTED_BACKUP_PROFILES }

export const DEFAULT_PRINT_HISTORY_LIMIT = 200
export const DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT = 30

export function capTemplateVersionRecords(
  records: TemplateVersion[],
  maxPerTemplate: number = DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
): TemplateVersion[] {
  const limit = Math.max(0, Math.floor(maxPerTemplate))
  if (limit === 0 || records.length === 0) return []

  const grouped = new Map<string, TemplateVersion[]>()
  for (const record of records) {
    const key = typeof record.template_id === 'string' ? record.template_id : ''
    const list = grouped.get(key)
    if (list) list.push(record)
    else grouped.set(key, [record])
  }

  const kept: TemplateVersion[] = []
  for (const group of grouped.values()) {
    if (group.length <= limit) {
      kept.push(...group)
      continue
    }
    const sorted = [...group].sort((a, b) => {
      const aNum =
        typeof a.version_number === 'number' && Number.isFinite(a.version_number)
          ? a.version_number
          : Number.NEGATIVE_INFINITY
      const bNum =
        typeof b.version_number === 'number' && Number.isFinite(b.version_number)
          ? b.version_number
          : Number.NEGATIVE_INFINITY
      if (aNum !== bNum) return bNum - aNum
      const aTime = typeof a.created_at === 'string' ? a.created_at : ''
      const bTime = typeof b.created_at === 'string' ? b.created_at : ''
      if (aTime < bTime) return 1
      if (aTime > bTime) return -1
      return 0
    })
    kept.push(...sorted.slice(0, limit))
  }
  return kept
}

export function trimTemplateVersionsStore(
  store: IDBObjectStore,
  templateId: string,
  maxPerTemplate: number = DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
): void {
  const limit = Math.max(0, Math.floor(maxPerTemplate))
  if (
    typeof store.index !== 'function' ||
    typeof IDBKeyRange === 'undefined' ||
    typeof IDBKeyRange.bound !== 'function'
  ) {
    return
  }

  const index = store.index('template_id_version_number')
  const range = IDBKeyRange.bound(
    [templateId, Number.NEGATIVE_INFINITY],
    [templateId, Number.POSITIVE_INFINITY],
  )

  if (typeof index.count === 'function') {
    const countReq = index.count(range)
    countReq.onsuccess = () => {
      const excess = (countReq.result ?? 0) - limit
      if (excess <= 0) return

      let deleted = 0
      if (typeof index.openKeyCursor === 'function') {
        const cursorReq = index.openKeyCursor(range, 'next')
        cursorReq.onsuccess = (e) => {
          const cursor = (e.target as IDBRequest<IDBCursor | null>).result
          if (!cursor || deleted >= excess) return
          store.delete(cursor.primaryKey)
          deleted += 1
          if (deleted < excess) cursor.continue()
        }
      } else if (typeof index.openCursor === 'function') {
        const cursorReq = index.openCursor(range, 'next')
        cursorReq.onsuccess = (e) => {
          const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result
          if (!cursor || deleted >= excess) return
          cursor.delete()
          deleted += 1
          if (deleted < excess) cursor.continue()
        }
      }
    }
    return
  }

  const trimDescending = () => {
    let seen = 0
    if (typeof index.openKeyCursor === 'function') {
      const cursorReq = index.openKeyCursor(range, 'prev')
      cursorReq.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursor | null>).result
        if (!cursor) return
        seen += 1
        if (seen > limit) {
          store.delete(cursor.primaryKey)
        }
        cursor.continue()
      }
    } else if (typeof index.openCursor === 'function') {
      const cursorReq = index.openCursor(range, 'prev')
      cursorReq.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result
        if (!cursor) return
        seen += 1
        if (seen > limit) {
          cursor.delete()
        }
        cursor.continue()
      }
    }
  }

  // Defer cursor open behind queued put() requests in minimal IndexedDB mocks without index.count()
  if (typeof store.count === 'function') {
    const barrierReq = store.count()
    barrierReq.onsuccess = () => trimDescending()
  } else {
    trimDescending()
  }
}

export function capPrintHistoryRecords(
  records: PrintJobRecord[],
  maxRecords: number = DEFAULT_PRINT_HISTORY_LIMIT,
): PrintJobRecord[] {
  const limit = Math.max(0, Math.floor(maxRecords))
  if (limit === 0) return []
  if (records.length <= limit) return [...records]
  return [...records]
    .sort((a, b) => {
      const aTime = typeof a.printed_at === 'string' ? a.printed_at : ''
      const bTime = typeof b.printed_at === 'string' ? b.printed_at : ''
      if (aTime < bTime) return 1
      if (aTime > bTime) return -1
      return 0
    })
    .slice(0, limit)
}

export function trimPrintHistoryStore(
  store: IDBObjectStore,
  maxRecords: number = DEFAULT_PRINT_HISTORY_LIMIT,
): void {
  const limit = Math.max(0, Math.floor(maxRecords))
  const countReq = store.count()
  countReq.onsuccess = () => {
    const excess = (countReq.result ?? 0) - limit
    if (excess <= 0) return

    let deleted = 0
    const index = store.index('printed_at')
    if (typeof index.openKeyCursor === 'function') {
      const cursorReq = index.openKeyCursor(null, 'next')
      cursorReq.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursor | null>).result
        if (!cursor || deleted >= excess) return
        store.delete(cursor.primaryKey)
        deleted += 1
        if (deleted < excess) cursor.continue()
      }
    } else {
      const cursorReq = index.openCursor(null, 'next')
      cursorReq.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result
        if (!cursor || deleted >= excess) return
        cursor.delete()
        deleted += 1
        if (deleted < excess) cursor.continue()
      }
    }
  }
}

export function genRestoreId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  }
  return Math.random().toString(36).slice(2, 14)
}

export function validateBackupForRestore(
  pkg: unknown,
): { valid: true; package: BackupPackage } | { valid: false; error: string } {
  const result = validateBackupPackage(pkg)
  if (!result.valid) {
    return result
  }
  return { valid: true, package: result.data }
}

export function analyzeRestoreConflicts(
  pkg: BackupPackage,
  currentSnapshot: RawDbSnapshot,
): RestorePreview {
  const existingTpls = currentSnapshot.templates || []
  const existingIcons = currentSnapshot.personalIcons || []

  const existingTplIds = new Set(existingTpls.map((t) => t.id))
  const existingTplNames = new Map(existingTpls.map((t) => [t.name.trim().toLowerCase(), t.id]))

  const existingIconIds = new Set(existingIcons.map((i) => i.id))
  const existingIconNames = new Map(existingIcons.map((i) => [i.name.trim().toLowerCase(), i.id]))

  const templateIdCollisions: string[] = []
  const templateNameCollisions: Array<{ originalName: string; incomingId: string; existingId: string }> = []

  for (const tpl of pkg.templates || []) {
    if (existingTplIds.has(tpl.id)) {
      templateIdCollisions.push(tpl.id)
    }
    const matchId = existingTplNames.get(tpl.name.trim().toLowerCase())
    if (matchId) {
      templateNameCollisions.push({
        originalName: tpl.name,
        incomingId: tpl.id,
        existingId: matchId,
      })
    }
  }

  const personalIconIdCollisions: string[] = []
  const personalIconNameCollisions: Array<{ originalName: string; incomingId: string; existingId: string }> = []

  for (const icon of pkg.personalIcons || []) {
    if (existingIconIds.has(icon.id)) {
      personalIconIdCollisions.push(icon.id)
    }
    const matchId = existingIconNames.get(icon.name.trim().toLowerCase())
    if (matchId) {
      personalIconNameCollisions.push({
        originalName: icon.name,
        incomingId: icon.id,
        existingId: matchId,
      })
    }
  }

  const relayUrl = pkg.settings?.backendUrl?.trim() || undefined

  return {
    valid: true,
    format: pkg.format,
    version: pkg.version,
    exportedAt: pkg.exportedAt,
    templatesCount: (pkg.templates || []).length,
    personalIconsCount: (pkg.personalIcons || []).length,
    draftsCount: (pkg.drafts || []).length,
    versionsCount: (pkg.templateVersions || []).length,
    materialConfigsCount: (pkg.materialConfigs || []).length,
    customLabelProfilesCount: (pkg.customLabelProfiles || []).length,
    printHistoryCount: (pkg.printHistory || []).length,
    hasRelayUrl: Boolean(relayUrl),
    relayUrl,
    hasStarterFavorites: Boolean(pkg.settings?.favoriteStarterKeys && pkg.settings.favoriteStarterKeys.length > 0),
    conflicts: {
      templateNameCollisions,
      templateIdCollisions,
      personalIconNameCollisions,
      personalIconIdCollisions,
    },
  }
}

function remapMaterialConfigId(
  materialConfigId: string | null | undefined,
  materialIdMap: Record<string, string>,
): string | undefined {
  if (typeof materialConfigId !== 'string') return undefined
  return Object.prototype.hasOwnProperty.call(materialIdMap, materialConfigId)
    ? materialIdMap[materialConfigId]
    : undefined
}

export function prepareRestorePayload(
  pkg: BackupPackage,
  currentSnapshot: RawDbSnapshot,
  options: RestoreOptions,
): PreparedRestoreData {
  const mode = options.mode
  const idRemapping = {
    templates: {} as Record<string, string>,
    personalIcons: {} as Record<string, string>,
    materialConfigs: {} as Record<string, string>,
  }

  if (mode === 'replace') {
    const settingsToSet: Array<{ key: string; value: string }> = []

    if (options.includeRelayUrl) {
      if (pkg.settings?.backendUrl) {
        settingsToSet.push({ key: 'backendUrl', value: pkg.settings.backendUrl })
      }
    } else {
      const existingBackendUrl = (currentSnapshot.settings || []).find((s) => s.key === 'backendUrl')
      if (existingBackendUrl && typeof existingBackendUrl.value === 'string') {
        settingsToSet.push({ key: 'backendUrl', value: existingBackendUrl.value })
      }
    }

    if (pkg.settings?.favoriteStarterKeys && Array.isArray(pkg.settings.favoriteStarterKeys)) {
      settingsToSet.push({
        key: STARTER_FAVORITES_SETTING_KEY,
        value: JSON.stringify(pkg.settings.favoriteStarterKeys),
      })
    }

    if (pkg.settings?.lastTemplateId) {
      settingsToSet.push({ key: 'lastTemplateId', value: pkg.settings.lastTemplateId })
    }

    settingsToSet.push({
      key: CUSTOM_LABEL_PROFILES_SETTING_KEY,
      value: JSON.stringify(Array.isArray(pkg.customLabelProfiles) ? pkg.customLabelProfiles : []),
    })

    return {
      mode: 'replace',
      templates: pkg.templates || [],
      drafts: pkg.drafts || [],
      personalIcons: pkg.personalIcons || [],
      templateVersions: capTemplateVersionRecords(pkg.templateVersions || []),
      materialConfigs: (pkg.materialConfigs || []).map((m) => ({
        ...m,
        origin: 'imported_package' as const,
        test_status: 'untested' as const, // Regra E15: material importado não é promovido a aprovado
        updated_at: new Date().toISOString(),
      })),
      printHistory:
        options.includePrintHistory && Array.isArray(pkg.printHistory)
          ? capPrintHistoryRecords(pkg.printHistory)
          : undefined,
      settingsToSet,
      idRemapping,
    }
  }

  // mode === 'add-copies'
  const existingTplNames = new Set((currentSnapshot.templates || []).map((t) => t.name.trim().toLowerCase()))
  const existingIconNames = new Set((currentSnapshot.personalIcons || []).map((i) => i.name.trim().toLowerCase()))
  const existingMatNames = new Set((currentSnapshot.materialConfigs || []).map((m) => m.name.trim().toLowerCase()))

  const now = new Date().toISOString()

  const newMaterials: MaterialConfig[] = []
  for (const mat of pkg.materialConfigs || []) {
    const newId = `mat-${genRestoreId()}`
    idRemapping.materialConfigs[mat.id] = newId

    let matName = mat.name.trim()
    if (existingMatNames.has(matName.toLowerCase())) {
      let counter = 1
      while (existingMatNames.has(`${matName} (Cópia ${counter})`.toLowerCase())) {
        counter++
      }
      matName = `${matName} (Cópia ${counter})`
    }
    existingMatNames.add(matName.toLowerCase())
    newMaterials.push({
      ...mat,
      id: newId,
      name: matName,
      origin: 'imported_package',
      test_status: 'untested', // Regra E15: isolamento estrito
      created_at: now,
      updated_at: now,
    })
  }

  const newTemplates: Template[] = []

  for (const tpl of pkg.templates || []) {
    const newId = genRestoreId()
    idRemapping.templates[tpl.id] = newId

    let newName = tpl.name.trim()
    if (existingTplNames.has(newName.toLowerCase())) {
      let counter = 1
      while (existingTplNames.has(`${newName} (Cópia ${counter})`.toLowerCase())) {
        counter++
      }
      newName = `${newName} (Cópia ${counter})`
    }
    existingTplNames.add(newName.toLowerCase())

    const remappedMaterialId = remapMaterialConfigId(tpl.material_config_id, idRemapping.materialConfigs)

    newTemplates.push({
      ...tpl,
      id: newId,
      name: newName,
      ...(remappedMaterialId !== undefined ? { material_config_id: remappedMaterialId } : {}),
      created_at: now,
      updated_at: now,
    })
  }

  const newDrafts: DraftRecord[] = []
  for (const draft of pkg.drafts || []) {
    const remappedId = idRemapping.templates[draft.id]
    if (remappedId) {
      const remappedDraftMaterialId = remapMaterialConfigId(
        draft.data?.material_config_id,
        idRemapping.materialConfigs,
      )
      newDrafts.push({
        ...draft,
        id: remappedId,
        ...(remappedDraftMaterialId !== undefined
          ? {
              data: {
                ...draft.data,
                material_config_id: remappedDraftMaterialId,
              },
            }
          : {}),
        updated_at: now,
      })
    }
  }

  const newIcons: PersonalIcon[] = []
  for (const icon of pkg.personalIcons || []) {
    const newId = genRestoreId()
    idRemapping.personalIcons[icon.id] = newId

    let newName = icon.name.trim()
    if (existingIconNames.has(newName.toLowerCase())) {
      let counter = 1
      while (existingIconNames.has(`${newName} (Cópia ${counter})`.toLowerCase())) {
        counter++
      }
      newName = `${newName} (Cópia ${counter})`
    }
    existingIconNames.add(newName.toLowerCase())

    newIcons.push({
      ...icon,
      id: newId,
      name: newName,
      createdAt: now,
      updatedAt: now,
    })
  }

  let newPrintHistory: PrintJobRecord[] | undefined
  if (options.includePrintHistory && Array.isArray(pkg.printHistory)) {
    newPrintHistory = capPrintHistoryRecords(pkg.printHistory).map((job) => ({
      ...job,
      id: genRestoreId(),
      template_id: idRemapping.templates[job.template_id] || job.template_id,
    }))
  }

  const newVersions: TemplateVersion[] = []
  for (const vs of pkg.templateVersions || []) {
    const remappedTemplateId = idRemapping.templates[vs.template_id]
    if (remappedTemplateId) {
      const remappedVersionMaterialId = remapMaterialConfigId(
        vs.material_config_id,
        idRemapping.materialConfigs,
      )
      newVersions.push({
        ...vs,
        id: genRestoreId(),
        template_id: remappedTemplateId,
        ...(remappedVersionMaterialId !== undefined ? { material_config_id: remappedVersionMaterialId } : {}),
      })
    }
  }

  const settingsToSet: Array<{ key: string; value: string }> = []
  if (options.includeRelayUrl && pkg.settings?.backendUrl) {
    settingsToSet.push({ key: 'backendUrl', value: pkg.settings.backendUrl })
  }

  if (pkg.settings?.favoriteStarterKeys && Array.isArray(pkg.settings.favoriteStarterKeys)) {
    const currentSettings = currentSnapshot.settings || []
    const existingSetting =
      currentSettings.find((s) => s.key === STARTER_FAVORITES_SETTING_KEY) ??
      currentSettings.find((s) => s.key === LEGACY_STARTER_FAVORITES_SETTING_KEY)
    let currentFavorites: string[] = []
    if (existingSetting && typeof existingSetting.value === 'string') {
      try {
        const parsed = JSON.parse(existingSetting.value)
        if (Array.isArray(parsed)) {
          currentFavorites = parsed.filter((k): k is string => typeof k === 'string')
        }
      } catch {
        // ignore malformed
      }
    }
    const merged = Array.from(new Set([...currentFavorites, ...pkg.settings.favoriteStarterKeys]))
    settingsToSet.push({
      key: STARTER_FAVORITES_SETTING_KEY,
      value: JSON.stringify(merged),
    })
  }

  if (Array.isArray(pkg.customLabelProfiles) && pkg.customLabelProfiles.length > 0) {
    let currentProfiles: Array<{ id: string }> = []
    if (Array.isArray(currentSnapshot.customLabelProfiles)) {
      currentProfiles = [...currentSnapshot.customLabelProfiles]
    } else {
      const existingProfilesSetting = (currentSnapshot.settings || []).find(
        (s) => s.key === CUSTOM_LABEL_PROFILES_SETTING_KEY,
      )
      if (existingProfilesSetting && typeof existingProfilesSetting.value === 'string') {
        try {
          const parsed: unknown = JSON.parse(existingProfilesSetting.value)
          if (Array.isArray(parsed)) {
            currentProfiles = parsed.filter(
              (item): item is { id: string } =>
                Boolean(item) && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string',
            )
          }
        } catch {
          // ignore malformed existing custom profiles
        }
      }
    }
    const mergedById = new Map<string, unknown>()
    for (const existing of currentProfiles) {
      mergedById.set(existing.id, existing)
    }
    for (const incoming of pkg.customLabelProfiles) {
      if (!mergedById.has(incoming.id)) {
        mergedById.set(incoming.id, incoming)
      }
    }
    settingsToSet.push({
      key: CUSTOM_LABEL_PROFILES_SETTING_KEY,
      value: JSON.stringify(Array.from(mergedById.values())),
    })
  }

  return {
    mode: 'add-copies',
    templates: newTemplates,
    drafts: newDrafts,
    personalIcons: newIcons,
    templateVersions: capTemplateVersionRecords(newVersions),
    materialConfigs: newMaterials,
    printHistory: newPrintHistory,
    settingsToSet,
    idRemapping,
  }
}

export async function executeRestore(
  payload: PreparedRestoreData,
  openDatabaseFn: () => Promise<IDBDatabase>,
): Promise<{ templatesRestored: number; iconsRestored: number }> {
  const db = await openDatabaseFn()

  return new Promise((resolve, reject) => {
    let settled = false
    const stores = ['templates', 'drafts', 'personal_icons', 'settings', 'print_history', 'template_versions']
    const hasMaterials = typeof db.objectStoreNames?.contains === 'function' && db.objectStoreNames.contains('material_configs')
    if (hasMaterials) stores.push('material_configs')

    const tx = db.transaction(stores, 'readwrite')

    tx.onerror = () => {
      if (settled) return
      settled = true
      reject(tx.error ?? new Error('Falha durante a gravação atômica da restauração.'))
    }

    tx.onabort = () => {
      if (settled) return
      settled = true
      reject(tx.error ?? new Error('A transação de restauração foi abortada.'))
    }

    tx.oncomplete = () => {
      if (settled) return
      settled = true
      resolve({
        templatesRestored: payload.templates.length,
        iconsRestored: payload.personalIcons.length,
      })
    }

    const tplStore = tx.objectStore('templates')
    const draftStore = tx.objectStore('drafts')
    const iconStore = tx.objectStore('personal_icons')
    const vsStore = tx.objectStore('template_versions')
    const settingsStore = tx.objectStore('settings')
    const historyStore = tx.objectStore('print_history')
    const matStore = hasMaterials ? tx.objectStore('material_configs') : null

    if (payload.mode === 'replace') {
      tplStore.clear()
      draftStore.clear()
      iconStore.clear()
      vsStore.clear()
      settingsStore.clear()
      if (payload.printHistory) {
        historyStore.clear()
      }
      if (matStore) {
        matStore.clear()
      }
    }

    for (const tpl of payload.templates) {
      tplStore.put(tpl)
    }

    for (const draft of payload.drafts) {
      draftStore.put(draft)
    }

    for (const icon of payload.personalIcons) {
      iconStore.put(icon)
    }

    if (payload.templateVersions) {
      const cappedVersions = capTemplateVersionRecords(payload.templateVersions)
      const restoredTemplateIds = new Set<string>()
      for (const vs of cappedVersions) {
        vsStore.put(vs)
        if (vs.template_id) {
          restoredTemplateIds.add(vs.template_id)
        }
      }
      if (
        restoredTemplateIds.size > 0 &&
        typeof vsStore.index === 'function' &&
        typeof IDBKeyRange !== 'undefined' &&
        typeof IDBKeyRange.bound === 'function'
      ) {
        for (const templateId of restoredTemplateIds) {
          trimTemplateVersionsStore(vsStore, templateId, DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT)
        }
      }
    }

    if (payload.printHistory) {
      for (const job of capPrintHistoryRecords(payload.printHistory)) {
        historyStore.put(job)
      }
      if (
        payload.printHistory.length > 0 &&
        typeof historyStore.count === 'function' &&
        typeof historyStore.index === 'function'
      ) {
        trimPrintHistoryStore(historyStore, DEFAULT_PRINT_HISTORY_LIMIT)
      }
    }

    if (matStore && payload.materialConfigs) {
      for (const mat of payload.materialConfigs) {
        matStore.put(mat)
      }
    }

    for (const setting of payload.settingsToSet) {
      settingsStore.put(setting)
    }
  })
}
