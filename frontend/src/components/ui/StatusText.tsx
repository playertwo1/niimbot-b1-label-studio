import { useEffect, useState } from 'react'

export const DEFAULT_STATUS_DEBOUNCE_MS = 300

export interface StatusTextProps {
  text?: string | null
  as?: 'span' | 'div' | 'p'
  debounceMs?: number
  className?: string
  emptyClassName?: string
  'data-testid'?: string
}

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

export function StatusText({
  text,
  as = 'span',
  debounceMs = 0,
  className,
  emptyClassName = 'sr-only',
  'data-testid': testId,
}: StatusTextProps) {
  const normalized = normalizeStatusText(text)
  const [announcedText, setAnnouncedText] = useState(normalized)

  useEffect(() => {
    if (!normalized || debounceMs <= 0) {
      setAnnouncedText(normalized)
      return
    }

    const timer = setTimeout(() => {
      setAnnouncedText(normalized)
    }, debounceMs)

    return () => {
      clearTimeout(timer)
    }
  }, [normalized, debounceMs])

  const Component = as

  return (
    <Component
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={announcedText ? className : emptyClassName}
      data-testid={testId}
    >
      {announcedText}
    </Component>
  )
}
