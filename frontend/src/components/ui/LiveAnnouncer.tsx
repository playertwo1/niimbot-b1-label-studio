import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

export type LiveAnnouncerPoliteness = 'polite' | 'assertive'

export interface LiveAnnouncerContextValue {
  announce: (message: string, politeness?: LiveAnnouncerPoliteness) => void
}

const DEFAULT_CONTEXT: LiveAnnouncerContextValue = {
  announce: () => {},
}

const LiveAnnouncerContext = createContext<LiveAnnouncerContextValue>(DEFAULT_CONTEXT)

export interface FrameScheduler {
  requestFrame: (cb: () => void) => number
  cancelFrame: (id: number) => void
}

const defaultFrameScheduler: FrameScheduler = {
  requestFrame: (cb) => {
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame(cb)
    }
    return setTimeout(cb, 0) as unknown as number
  },
  cancelFrame: (id) => {
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(id)
    } else {
      clearTimeout(id)
    }
  },
}

export function createLiveAnnouncerController(
  onUpdate: (politeness: LiveAnnouncerPoliteness, message: string) => void,
  scheduler: FrameScheduler = defaultFrameScheduler
) {
  const pendingFrames: Record<LiveAnnouncerPoliteness, number | null> = {
    polite: null,
    assertive: null,
  }

  const announce = (message: string, politeness: LiveAnnouncerPoliteness = 'polite') => {
    const trimmed = message.trim()
    if (!trimmed) return

    const prevFrame = pendingFrames[politeness]
    if (prevFrame !== null) {
      scheduler.cancelFrame(prevFrame)
      pendingFrames[politeness] = null
    }

    // Clear first and write on the next animation frame so identical consecutive
    // announcements produce a fresh DOM mutation for screen readers.
    onUpdate(politeness, '')
    pendingFrames[politeness] = scheduler.requestFrame(() => {
      pendingFrames[politeness] = null
      onUpdate(politeness, trimmed)
    })
  }

  const dispose = () => {
    for (const channel of ['polite', 'assertive'] as const) {
      const frame = pendingFrames[channel]
      if (frame !== null) {
        scheduler.cancelFrame(frame)
        pendingFrames[channel] = null
      }
    }
  }

  return { announce, dispose }
}

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [politeMessage, setPoliteMessage] = useState('')
  const [assertiveMessage, setAssertiveMessage] = useState('')

  const controllerRef = useRef<ReturnType<typeof createLiveAnnouncerController> | null>(null)
  if (!controllerRef.current) {
    controllerRef.current = createLiveAnnouncerController((politeness, message) => {
      if (politeness === 'assertive') {
        setAssertiveMessage(message)
      } else {
        setPoliteMessage(message)
      }
    })
  }

  useEffect(() => {
    const controller = controllerRef.current
    return () => {
      controller?.dispose()
    }
  }, [])

  const announce = useCallback((message: string, politeness: LiveAnnouncerPoliteness = 'polite') => {
    controllerRef.current?.announce(message, politeness)
  }, [])

  const value = useMemo<LiveAnnouncerContextValue>(() => ({ announce }), [announce])

  return (
    <LiveAnnouncerContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="live-announcer-polite"
      >
        {politeMessage}
      </div>
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
        data-testid="live-announcer-assertive"
      >
        {assertiveMessage}
      </div>
    </LiveAnnouncerContext.Provider>
  )
}

export function useLiveAnnouncer(): LiveAnnouncerContextValue {
  return useContext(LiveAnnouncerContext)
}
