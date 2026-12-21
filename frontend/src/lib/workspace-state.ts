import type { Template } from '../types/project'

/**
 * Resolves which template ID should be selected on startup based on the route
 * parameter and the persisted lastTemplateId setting.
 */
export function resolveStartupTemplateId(
  templates: ReadonlyArray<Pick<Template, 'id'>>,
  routeTemplateId?: string | null,
  lastTemplateId?: string | null
): string | null {
  if (routeTemplateId && templates.some((t) => t.id === routeTemplateId)) {
    return routeTemplateId
  }
  if (lastTemplateId && templates.some((t) => t.id === lastTemplateId)) {
    return lastTemplateId
  }
  return null
}

/**
 * Resolves the next active template ID after deleting a template.
 * - If a non-active template is deleted, keeps the current active selection.
 * - If the active template is deleted and other templates remain, selects the
 *   next template at the same index (or the new last template if the deleted
 *   one was at the end).
 * - If no templates remain, returns null.
 */
export function resolveNextSelectedTemplateId(
  templates: ReadonlyArray<Pick<Template, 'id'>>,
  deletedId: string,
  currentSelectedId: string | null
): string | null {
  if (currentSelectedId !== deletedId) {
    return currentSelectedId
  }
  const deletedIndex = templates.findIndex((t) => t.id === deletedId)
  const remaining = templates.filter((t) => t.id !== deletedId)
  if (remaining.length === 0) {
    return null
  }
  if (deletedIndex < 0) {
    return remaining[0].id
  }
  const nextIndex = Math.min(deletedIndex, remaining.length - 1)
  return remaining[nextIndex].id
}

/**
 * Sorts saved templates by most recently updated first, with an optional limit.
 */
export function sortRecentTemplates(
  templates: ReadonlyArray<Template>,
  limit = 6
): Template[] {
  return [...templates]
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
    .slice(0, limit)
}

export interface StartupTemplateLoadOptions {
  loadLocalState: () => Promise<{
    templates: Template[]
    lastTemplateId: string | null
    storedBackendUrl: string | null
  }>
  routeTemplateId?: string | null
  onLoaded: (templates: Template[], selectedTemplateId: string | null) => void
  onLoadingChange: (loading: boolean) => void
  resolveBackendUrl: (storedBackendUrl: string | null) => Promise<string | null>
  onBackendUrl: (url: string) => void
  isCancelled?: () => boolean
}

/**
 * Runs startup template loading decoupled from launcher backend discovery.
 * Guarantees onLoadingChange(false) runs in a finally block right after local
 * IndexedDB reads complete or fail, without waiting for fetchLauncherBackendUrl().
 */
export async function runStartupTemplateLoad({
  loadLocalState,
  routeTemplateId,
  onLoaded,
  onLoadingChange,
  resolveBackendUrl,
  onBackendUrl,
  isCancelled,
}: StartupTemplateLoadOptions): Promise<void> {
  let storedBackendUrl: string | null = null
  try {
    const localState = await loadLocalState()
    if (isCancelled?.()) return
    storedBackendUrl = localState.storedBackendUrl
    const initialSelectedId = resolveStartupTemplateId(
      localState.templates,
      routeTemplateId,
      localState.lastTemplateId
    )
    onLoaded(localState.templates, initialSelectedId)
  } finally {
    if (!isCancelled?.()) {
      onLoadingChange(false)
    }
  }

  const effectiveUrl = await resolveBackendUrl(storedBackendUrl)
  if (effectiveUrl && !isCancelled?.()) {
    onBackendUrl(effectiveUrl)
  }
}

export interface SyncRestoredBackendUrlOptions {
  currentBackendUrl: string
  storedBackendUrl: string | null | undefined
  connect: (url: string) => void
  disconnect: () => void
}

export type RestoredBackendUrlAction = 'preserve' | 'unchanged' | 'connect' | 'disconnect'

/**
 * Synchronizes the WebSocket relay connection with the persisted backendUrl
 * reloaded after a backup restore.
 *
 * - `storedBackendUrl === undefined`: IndexedDB read error; preserves the
 *   current URL and active socket.
 * - Empty or `null` `storedBackendUrl` (after trimming): disconnects the
 *   active relay socket.
 * - Same non-empty URL as `currentBackendUrl` (after trimming): keeps the
 *   live socket open without reconnecting.
 * - Changed non-empty URL: connects to the new relay URL.
 */
export function syncRestoredBackendUrl({
  currentBackendUrl,
  storedBackendUrl,
  connect,
  disconnect,
}: SyncRestoredBackendUrlOptions): { action: RestoredBackendUrlAction; nextBackendUrl: string } {
  if (storedBackendUrl === undefined) {
    return { action: 'preserve', nextBackendUrl: currentBackendUrl }
  }

  const normalizedCurrent = currentBackendUrl.trim()
  const normalizedNext = (storedBackendUrl ?? '').trim()

  if (!normalizedNext) {
    disconnect()
    return { action: 'disconnect', nextBackendUrl: '' }
  }

  if (normalizedNext === normalizedCurrent) {
    return { action: 'unchanged', nextBackendUrl: normalizedNext }
  }

  connect(normalizedNext)
  return { action: 'connect', nextBackendUrl: normalizedNext }
}
