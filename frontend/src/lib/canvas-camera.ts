export const CAMERA_MIN_ZOOM = 0.25
export const CAMERA_MAX_ZOOM = 8
export const CAMERA_ZOOM_STEP = 1.25

export interface CameraState {
  scale: number
  x: number
  y: number
}

export interface Point2D {
  x: number
  y: number
}

export interface Size2D {
  w: number
  h: number
}

export function clampCameraZoom(
  scale: number,
  minZoom = CAMERA_MIN_ZOOM,
  maxZoom = CAMERA_MAX_ZOOM
): number {
  if (!Number.isFinite(scale)) return 1
  return Math.max(minZoom, Math.min(maxZoom, scale))
}

export function computeFitPadding(viewport: Size2D): number {
  const minSide = Math.min(Math.max(0, viewport.w), Math.max(0, viewport.h))
  return Math.min(28, Math.max(16, Math.round(minSide * 0.06)))
}

export function computeFitCamera(
  viewport: Size2D,
  label: Size2D,
  options?: { padding?: number; maxScale?: number }
): CameraState {
  const vw = Math.max(1, viewport.w)
  const vh = Math.max(1, viewport.h)
  const lw = Math.max(1, label.w)
  const lh = Math.max(1, label.h)
  const pad = options?.padding ?? computeFitPadding({ w: vw, h: vh })
  const maxScale = options?.maxScale ?? 1.5

  const availW = Math.max(1, vw - pad * 2)
  const availH = Math.max(1, vh - pad * 2)
  const rawScale = Math.min(availW / lw, availH / lh, maxScale)
  const scale = clampCameraZoom(rawScale)

  return {
    scale,
    x: (vw - lw * scale) / 2,
    y: (vh - lh * scale) / 2,
  }
}

export function computeCenteredCamera(
  viewport: Size2D,
  label: Size2D,
  scale = 1
): CameraState {
  const clampedScale = clampCameraZoom(scale)
  return {
    scale: clampedScale,
    x: (viewport.w - label.w * clampedScale) / 2,
    y: (viewport.h - label.h * clampedScale) / 2,
  }
}

export function screenToLabel(point: Point2D, camera: CameraState): Point2D {
  const safeScale = camera.scale || 1
  return {
    x: (point.x - camera.x) / safeScale,
    y: (point.y - camera.y) / safeScale,
  }
}

export function labelToScreen(point: Point2D, camera: CameraState): Point2D {
  return {
    x: point.x * camera.scale + camera.x,
    y: point.y * camera.scale + camera.y,
  }
}

export function zoomCameraAtPoint(
  camera: CameraState,
  anchor: Point2D,
  targetScale: number
): CameraState {
  const nextScale = clampCameraZoom(targetScale)
  const labelPoint = screenToLabel(anchor, camera)
  return {
    scale: nextScale,
    x: anchor.x - labelPoint.x * nextScale,
    y: anchor.y - labelPoint.y * nextScale,
  }
}

export function panCamera(camera: CameraState, dx: number, dy: number): CameraState {
  return {
    scale: camera.scale,
    x: camera.x + dx,
    y: camera.y + dy,
  }
}

export function pinchCamera(
  baseCamera: CameraState,
  startMidpoint: Point2D,
  currentMidpoint: Point2D,
  scaleRatio: number
): CameraState {
  const nextScale = clampCameraZoom(baseCamera.scale * scaleRatio)
  const labelAnchor = screenToLabel(startMidpoint, baseCamera)
  return {
    scale: nextScale,
    x: currentMidpoint.x - labelAnchor.x * nextScale,
    y: currentMidpoint.y - labelAnchor.y * nextScale,
  }
}

export type CameraUpdater = CameraState | ((prev: CameraState) => CameraState)

export interface CameraFrameSchedulerOptions {
  getCurrentCamera: () => CameraState
  onCommit: (nextCamera: CameraState) => void
  requestFrame?: (callback: FrameRequestCallback) => number
  cancelFrame?: (id: number) => void
}

export interface CameraFrameScheduler {
  schedule: (updater: CameraUpdater) => CameraState
  getLatestCamera: () => CameraState
  hasPendingFrame: () => boolean
  cancel: () => void
}

/**
 * Buffers rapid camera input updates (wheel, mouse pan, touch pan/pinch) and
 * commits the latest state at most once per animation frame.
 */
export function createCameraFrameScheduler(
  options: CameraFrameSchedulerOptions
): CameraFrameScheduler {
  const requestFrame =
    options.requestFrame ??
    ((cb: FrameRequestCallback) => globalThis.requestAnimationFrame(cb))
  const cancelFrame =
    options.cancelFrame ??
    ((id: number) => globalThis.cancelAnimationFrame(id))

  let pendingCamera: CameraState | null = null
  let rafId: number | null = null

  const flush: FrameRequestCallback = () => {
    rafId = null
    const next = pendingCamera
    pendingCamera = null
    if (next !== null) {
      options.onCommit(next)
    }
  }

  return {
    schedule(updater: CameraUpdater): CameraState {
      const base = pendingCamera ?? options.getCurrentCamera()
      const next = typeof updater === 'function' ? updater(base) : updater
      pendingCamera = next
      if (rafId === null) {
        rafId = requestFrame(flush)
      }
      return next
    },
    getLatestCamera(): CameraState {
      return pendingCamera ?? options.getCurrentCamera()
    },
    hasPendingFrame(): boolean {
      return rafId !== null
    },
    cancel(): void {
      if (rafId !== null) {
        cancelFrame(rafId)
        rafId = null
      }
      pendingCamera = null
    },
  }
}
