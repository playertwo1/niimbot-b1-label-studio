import { useEffect, useState } from 'react'
import { DEFAULT_STATUS_DEBOUNCE_MS, normalizeStatusText } from './statusTextUtils'

export { DEFAULT_STATUS_DEBOUNCE_MS }

export interface StatusTextProps {
  text?: string | null
  as?: 'span' | 'div' | 'p'
  debounceMs?: number
  className?: string
  emptyClassName?: string
  'data-testid'?: string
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
