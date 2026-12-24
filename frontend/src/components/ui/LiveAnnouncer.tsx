import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  LiveAnnouncerContext,
  createLiveAnnouncerController,
  type FrameScheduler,
  type LiveAnnouncerContextValue,
  type LiveAnnouncerPoliteness,
} from './liveAnnouncerUtils'

export type { FrameScheduler, LiveAnnouncerContextValue, LiveAnnouncerPoliteness }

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
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="live-announcer-polite">
        {politeMessage}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only" data-testid="live-announcer-assertive">
        {assertiveMessage}
      </div>
    </LiveAnnouncerContext.Provider>
  )
}
