import type { Template } from '../types/project'

export const DRAFT_SAVE_DEBOUNCE_MS = 500

export type DraftPatch = Partial<
  Pick<
    Template,
    | 'canvas_json'
    | 'html'
    | 'variables'
    | 'variable_text'
    | 'print_rows'
    | 'label_profile'
    | 'display_orientation'
    | 'density'
    | 'corner_style'
    | 'material_config_id'
    | 'mode'
  >
>

export interface DraftSaveQueueOptions {
  saveDraft: (templateId: string, patch: Partial<Template>) => Promise<void>
  debounceMs?: number
  onError?: (error: unknown) => void
}

export interface DraftSaveQueue {
  schedule: (templateId: string, patch: DraftPatch) => void
  flush: (templateId?: string) => Promise<void>
  discard: (templateId?: string) => Promise<void>
}

/**
 * Buffers debounced draft patches scoped to a single owning template ID.
 * Switching templates flushes the outgoing template's patch before buffering
 * edits for the incoming template, and tracks in-flight saves per template ID
 * so subsequent reads or writes serialize cleanly.
 */
export function createDraftSaveQueue(options: DraftSaveQueueOptions): DraftSaveQueue {
  const { saveDraft, debounceMs = DRAFT_SAVE_DEBOUNCE_MS, onError } = options

  let pending: { templateId: string; patch: DraftPatch } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const inFlightByTemplate = new Map<string, Promise<void>>()

  const clearPendingTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const enqueueSave = (templateId: string, patch: DraftPatch): Promise<void> => {
    const previous = inFlightByTemplate.get(templateId)
    const next = (async () => {
      if (previous) {
        await previous
      }
      try {
        await saveDraft(templateId, patch)
      } catch (error: unknown) {
        onError?.(error)
      }
    })()

    inFlightByTemplate.set(templateId, next)
    void next.finally(() => {
      if (inFlightByTemplate.get(templateId) === next) {
        inFlightByTemplate.delete(templateId)
      }
    })
    return next
  }

  const flush = (templateId?: string): Promise<void> => {
    if (templateId !== undefined) {
      if (pending && pending.templateId === templateId) {
        clearPendingTimer()
        const { patch } = pending
        pending = null
        return enqueueSave(templateId, patch)
      }
      return inFlightByTemplate.get(templateId) ?? Promise.resolve()
    }

    if (pending) {
      clearPendingTimer()
      const { templateId: pendingId, patch } = pending
      pending = null
      enqueueSave(pendingId, patch)
    }

    if (inFlightByTemplate.size === 0) {
      return Promise.resolve()
    }
    return Promise.all(inFlightByTemplate.values()).then(() => undefined)
  }

  const schedule = (templateId: string, patch: DraftPatch): void => {
    if (Object.keys(patch).length === 0) return

    if (pending && pending.templateId !== templateId) {
      void flush(pending.templateId)
    }

    pending = {
      templateId,
      patch: { ...(pending?.patch ?? {}), ...patch },
    }

    clearPendingTimer()
    timer = setTimeout(() => {
      timer = null
      void flush(templateId)
    }, debounceMs)
  }

  const discard = (templateId?: string): Promise<void> => {
    if (templateId !== undefined) {
      if (pending && pending.templateId === templateId) {
        clearPendingTimer()
        pending = null
      }
      return inFlightByTemplate.get(templateId) ?? Promise.resolve()
    }

    clearPendingTimer()
    pending = null
    if (inFlightByTemplate.size === 0) {
      return Promise.resolve()
    }
    return Promise.all(inFlightByTemplate.values()).then(() => undefined)
  }

  return { schedule, flush, discard }
}
