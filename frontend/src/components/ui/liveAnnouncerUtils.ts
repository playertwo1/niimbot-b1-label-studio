import { createContext, useContext } from 'react'

export type LiveAnnouncerPoliteness = 'polite' | 'assertive'

export interface LiveAnnouncerContextValue {
  announce: (message: string, politeness?: LiveAnnouncerPoliteness) => void
}

const DEFAULT_CONTEXT: LiveAnnouncerContextValue = {
  announce: () => {},
}

export const LiveAnnouncerContext = createContext<LiveAnnouncerContextValue>(DEFAULT_CONTEXT)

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

export function useLiveAnnouncer(): LiveAnnouncerContextValue {
  return useContext(LiveAnnouncerContext)
}
