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

function isValidRestoreSvg(svg: string): boolean {
  if (typeof svg !== 'string' || !svg.toLowerCase().includes('<svg')) return false
  if (/\b(script|animate|foreignobject|iframe|embed|object)\b/i.test(svg)) return false
  if (/\bon[a-z]+\s*=/i.test(svg)) return false
  const clean = svg.replace(/xmlns[^=]*=["']https?:\/\/www\.w3\.org\/[^"']+["']/gi, '')
  if (/https?:\/\/|javascript:|\/\//i.test(clean)) return false
  return true
}

function isValidRestoreMaterial(mat: Partial<MaterialConfig>): boolean {
  if (!mat || typeof mat !== 'object') return false
  if (typeof mat.name !== 'string' || !mat.name.trim() || mat.name.length > 80) return false
  if (typeof mat.profile_id !== 'string' || !SUPPORTED_BACKUP_PROFILES.includes(mat.profile_id as any)) return false
  if (typeof mat.density !== 'number' || !Number.isInteger(mat.density) || mat.density < 1 || mat.density > 5) return false
  if (typeof mat.offset_x_dots !== 'number' || mat.offset_x_dots < -32 || mat.offset_x_dots > 32) return false
  if (typeof mat.offset_y_dots !== 'number' || mat.offset_y_dots < -64 || mat.offset_y_dots > 64) return false
  return true
}

export const SUPPORTED_BACKUP_PROFILES = ['simple-50x30', 'double-30x15', 'cable-40x30'] as const

export function genRestoreId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  }
  return Math.random().toString(36).slice(2, 14)
}

export function validateBackupForRestore(
  pkg: unknown,
): { valid: true; package: BackupPackage } | { valid: false; error: string } {
  if (!pkg || typeof pkg !== 'object') {
    return { valid: false, error: 'O arquivo informado não é um objeto JSON válido.' }
  }

  const record = pkg as Record<string, unknown>

  if (record.format !== 'niimbot-b1-backup') {
    return {
      valid: false,
      error: `Formato de backup inválido ou incompatível (esperado: "niimbot-b1-backup", recebido: "${String(record.format)}").`,
    }
  }

  if (record.version !== 1) {
    return {
      valid: false,
      error: `Versão do esquema de backup não suportada (versão esperada: 1, recebida: ${String(record.version)}).`,
    }
  }

  if (typeof record.exportedAt !== 'string' || Number.isNaN(Date.parse(record.exportedAt))) {
    return { valid: false, error: 'Data de exportação inválida no pacote de backup.' }
  }

  if (!Array.isArray(record.templates)) {
    return { valid: false, error: 'O pacote não contém uma lista válida de modelos ("templates").' }
  }

  for (let i = 0; i < record.templates.length; i++) {
    const tpl = record.templates[i] as Partial<Template>
    if (!tpl || typeof tpl !== 'object') {
      return { valid: false, error: `Modelo no índice ${i} é inválido.` }
    }
    if (typeof tpl.id !== 'string' || !tpl.id.trim()) {
      return { valid: false, error: `Modelo no índice ${i} não possui um ID válido.` }
    }
    if (typeof tpl.name !== 'string' || !tpl.name.trim()) {
      return { valid: false, error: `Modelo "${tpl.id}" não possui um nome válido.` }
    }
    if (tpl.mode !== 'canvas' && tpl.mode !== 'html') {
      return { valid: false, error: `Modelo "${tpl.name}" possui modo de edição desconhecido ("${String(tpl.mode)}").` }
    }
    const profile = tpl.label_profile
    if (typeof profile !== 'string' || !SUPPORTED_BACKUP_PROFILES.includes(profile as (typeof SUPPORTED_BACKUP_PROFILES)[number])) {
      return {
        valid: false,
        error: `O modelo "${tpl.name}" utiliza o perfil de etiqueta não suportado "${String(profile)}".`,
      }
    }
  }

  if (!Array.isArray(record.personalIcons)) {
    return { valid: false, error: 'O pacote não contém uma lista válida de ícones pessoais ("personalIcons").' }
  }

  for (let i = 0; i < record.personalIcons.length; i++) {
    const icon = record.personalIcons[i] as Partial<PersonalIcon>
    if (!icon || typeof icon !== 'object') {
      return { valid: false, error: `Ícone pessoal no índice ${i} é inválido.` }
    }
    if (typeof icon.id !== 'string' || !icon.id.trim()) {
      return { valid: false, error: `Ícone no índice ${i} não possui um ID válido.` }
    }
    if (typeof icon.name !== 'string' || !icon.name.trim()) {
      return { valid: false, error: `Ícone "${icon.id}" não possui um nome válido.` }
    }
    if (typeof icon.originalPng !== 'string' || !icon.originalPng.startsWith('data:image/png;base64,')) {
      return { valid: false, error: `O ícone "${icon.name}" possui dados de imagem PNG corrompidos ou ausentes.` }
    }
    if (icon.originalSvg !== undefined) {
      if (typeof icon.originalSvg !== 'string') {
        return { valid: false, error: `O ícone "${icon.name}" possui dados de fonte SVG corrompidos.` }
      }
      if (!isValidRestoreSvg(icon.originalSvg)) {
        return { valid: false, error: `O ícone "${icon.name}" possui código SVG incompatível ou inseguro.` }
      }
    }
  }

  if (record.materialConfigs !== undefined) {
    if (!Array.isArray(record.materialConfigs)) {
      return { valid: false, error: 'A coleção de configurações de material deve ser uma lista quando presente.' }
    }
    for (let i = 0; i < record.materialConfigs.length; i++) {
      const mat = record.materialConfigs[i] as Partial<MaterialConfig>
      if (!isValidRestoreMaterial(mat)) {
        return { valid: false, error: `Configuração de material no índice ${i} é inválida.` }
      }
    }
  }

  if (!Array.isArray(record.drafts)) {
    return { valid: false, error: 'A lista de rascunhos ("drafts") deve ser uma lista.' }
  }

  if (record.printHistory !== undefined && !Array.isArray(record.printHistory)) {
    return { valid: false, error: 'O histórico de impressão ("printHistory") deve ser uma lista quando presente.' }
  }

  return { valid: true, package: record as unknown as BackupPackage }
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

export function prepareRestorePayload(
  pkg: BackupPackage,
  currentSnapshot: RawDbSnapshot,
  options: RestoreOptions,
): PreparedRestoreData {
  const mode = options.mode
  const idRemapping = {
    templates: {} as Record<string, string>,
    personalIcons: {} as Record<string, string>,
  }

  if (mode === 'replace') {
    const recoveryBackup: BackupPackage = {
      format: 'niimbot-b1-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'niimbot-b1-label-studio',
      templates: currentSnapshot.templates || [],
      drafts: currentSnapshot.drafts || [],
      personalIcons: currentSnapshot.personalIcons || [],
      templateVersions: currentSnapshot.templateVersions || [],
      materialConfigs: currentSnapshot.materialConfigs || [],
      settings: {},
      printHistory: currentSnapshot.printHistory || [],
    }

    const settingsToSet: Array<{ key: string; value: string }> = []

    if (options.includeRelayUrl && pkg.settings?.backendUrl) {
      settingsToSet.push({ key: 'backendUrl', value: pkg.settings.backendUrl })
    }

    if (pkg.settings?.favoriteStarterKeys && Array.isArray(pkg.settings.favoriteStarterKeys)) {
      settingsToSet.push({
        key: 'starter_favorite_template_keys',
        value: JSON.stringify(pkg.settings.favoriteStarterKeys),
      })
    }

    if (pkg.settings?.lastTemplateId) {
      settingsToSet.push({ key: 'lastTemplateId', value: pkg.settings.lastTemplateId })
    }

    return {
      mode: 'replace',
      templates: pkg.templates || [],
      drafts: pkg.drafts || [],
      personalIcons: pkg.personalIcons || [],
      templateVersions: pkg.templateVersions || [],
      materialConfigs: (pkg.materialConfigs || []).map((m) => ({
        ...m,
        origin: 'imported_package' as const,
        test_status: 'untested' as const, // Regra E15: material importado não é promovido a aprovado
        updated_at: new Date().toISOString(),
      })),
      printHistory: options.includePrintHistory && Array.isArray(pkg.printHistory) ? pkg.printHistory : undefined,
      settingsToSet,
      recoveryBackup,
      idRemapping,
    }
  }

  // mode === 'add-copies'
  const existingTplNames = new Set((currentSnapshot.templates || []).map((t) => t.name.trim().toLowerCase()))
  const existingIconNames = new Set((currentSnapshot.personalIcons || []).map((i) => i.name.trim().toLowerCase()))

  const newTemplates: Template[] = []
  const now = new Date().toISOString()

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

    newTemplates.push({
      ...tpl,
      id: newId,
      name: newName,
      created_at: now,
      updated_at: now,
    })
  }

  const newDrafts: DraftRecord[] = []
  for (const draft of pkg.drafts || []) {
    const remappedId = idRemapping.templates[draft.id]
    if (remappedId) {
      newDrafts.push({
        ...draft,
        id: remappedId,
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
    newPrintHistory = pkg.printHistory.map((job) => ({
      ...job,
      id: genRestoreId(),
      template_id: idRemapping.templates[job.template_id] || job.template_id,
    }))
  }

  const newVersions: TemplateVersion[] = []
  for (const vs of pkg.templateVersions || []) {
    const remappedTemplateId = idRemapping.templates[vs.template_id]
    if (remappedTemplateId) {
      newVersions.push({
        ...vs,
        id: genRestoreId(),
        template_id: remappedTemplateId,
      })
    }
  }

  const settingsToSet: Array<{ key: string; value: string }> = []
  if (options.includeRelayUrl && pkg.settings?.backendUrl) {
    settingsToSet.push({ key: 'backendUrl', value: pkg.settings.backendUrl })
  }

  if (pkg.settings?.favoriteStarterKeys && Array.isArray(pkg.settings.favoriteStarterKeys)) {
    const existingSetting = (currentSnapshot.settings || []).find((s) => s.key === 'starter_favorite_template_keys')
    let currentFavorites: string[] = []
    if (existingSetting && typeof existingSetting.value === 'string') {
      try {
        const parsed = JSON.parse(existingSetting.value)
        if (Array.isArray(parsed)) currentFavorites = parsed
      } catch {
        // ignore malformed
      }
    }
    const merged = Array.from(new Set([...currentFavorites, ...pkg.settings.favoriteStarterKeys]))
    settingsToSet.push({
      key: 'starter_favorite_template_keys',
      value: JSON.stringify(merged),
    })
  }

  const newMaterials: MaterialConfig[] = []
  const existingMatNames = new Set((currentSnapshot.materialConfigs || []).map((m) => m.name.trim().toLowerCase()))
  for (const mat of pkg.materialConfigs || []) {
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
      id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: matName,
      origin: 'imported_package',
      test_status: 'untested', // Regra E15: isolamento estrito
      created_at: now,
      updated_at: now,
    })
  }

  return {
    mode: 'add-copies',
    templates: newTemplates,
    drafts: newDrafts,
    personalIcons: newIcons,
    templateVersions: newVersions,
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
      if (payload.recoveryBackup) {
        settingsStore.put({
          key: 'recovery_backup_snapshot',
          value: JSON.stringify(payload.recoveryBackup),
        })
      }
      tplStore.clear()
      draftStore.clear()
      iconStore.clear()
      vsStore.clear()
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
      for (const vs of payload.templateVersions) {
        vsStore.put(vs)
      }
    }

    if (payload.printHistory) {
      for (const job of payload.printHistory) {
        historyStore.put(job)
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
