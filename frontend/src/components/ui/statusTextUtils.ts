export const DEFAULT_STATUS_DEBOUNCE_MS = 300

export function normalizeStatusText(text?: string | null): string {
  return text && text.trim() ? text : ''
}

export function createDebouncedStatusController(
  onUpdate: (text: string) => void,
  timers: {
    setTimeout: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>
    clearTimeout: (id: ReturnType<typeof setTimeout>) => void
  } = {
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (id) => clearTimeout(id),
  }
) {
  let pendingTimer: ReturnType<typeof setTimeout> | null = null

  const update = (text: string | null | undefined, debounceMs: number) => {
    if (pendingTimer !== null) {
      timers.clearTimeout(pendingTimer)
      pendingTimer = null
    }

    const normalized = normalizeStatusText(text)
    if (!normalized || debounceMs <= 0) {
      onUpdate(normalized)
      return
    }

    pendingTimer = timers.setTimeout(() => {
      pendingTimer = null
      onUpdate(normalized)
    }, debounceMs)
  }

  const dispose = () => {
    if (pendingTimer !== null) {
      timers.clearTimeout(pendingTimer)
      pendingTimer = null
    }
  }

  return { update, dispose }
}
