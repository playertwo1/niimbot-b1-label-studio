export type LauncherDaemonStatus = 'starting' | 'ready' | 'unavailable'

export interface LauncherDiscoveryResult {
  status: LauncherDaemonStatus
  backendUrl: string
}

export interface DiscoverLauncherOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  retryDelaysMs?: ReadonlyArray<number>
  maxAttempts?: number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

export const DEFAULT_LAUNCHER_RETRY_DELAYS_MS: ReadonlyArray<number> = [
  250, 500, 750, 1000, 1000, 1500, 1500, 2000, 2000, 2500, 2500, 3000, 3000, 3000, 3000,
]

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * The Windows portable launcher serves `/launcher.json` with the readiness status and address of the
 * bundled print daemon. Anywhere else (Vite dev server, Docker, a static host) the path falls back
 * to index.html or 404, so anything that is not a JSON object is treated as `unavailable`.
 */
export async function fetchLauncherStatus(
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<LauncherDiscoveryResult> {
  if (signal?.aborted) {
    return { status: 'unavailable', backendUrl: '' }
  }

  try {
    const init: RequestInit = signal ? { cache: 'no-store', signal } : { cache: 'no-store' }
    const res = await fetchImpl('/launcher.json', init)
    if (!res.ok) return { status: 'unavailable', backendUrl: '' }
    if (!(res.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
      return { status: 'unavailable', backendUrl: '' }
    }
    const data = (await res.json()) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { status: 'unavailable', backendUrl: '' }
    }

    const payload = data as { status?: unknown; backendUrl?: unknown }
    const rawStatus = typeof payload.status === 'string' ? payload.status.trim() : undefined
    const backendUrl = typeof payload.backendUrl === 'string' ? payload.backendUrl.trim() : ''

    if (rawStatus === 'unavailable') {
      return { status: 'unavailable', backendUrl: '' }
    }
    if (backendUrl) {
      return { status: 'ready', backendUrl }
    }
    if (rawStatus === 'starting') {
      return { status: 'starting', backendUrl: '' }
    }
    return { status: 'unavailable', backendUrl: '' }
  } catch {
    return { status: 'unavailable', backendUrl: '' }
  }
}

/**
 * Single-shot helper returning the launcher's bundled daemon URL if immediately ready, or `''`.
 */
export async function fetchLauncherBackendUrl(
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const result = await fetchLauncherStatus(fetchImpl)
  return result.status === 'ready' ? result.backendUrl : ''
}

/**
 * Polls `/launcher.json` with bounded backoff only while the launcher reports `status: "starting"`.
 * Stops immediately on `ready`, `unavailable`, non-JSON/error responses, retry budget exhaustion,
 * or `AbortSignal` cancellation.
 */
export async function discoverLauncherBackendUrl(
  options: DiscoverLauncherOptions = {},
): Promise<string> {
  const {
    fetchImpl = fetch,
    signal,
    retryDelaysMs = DEFAULT_LAUNCHER_RETRY_DELAYS_MS,
    maxAttempts = retryDelaysMs.length + 1,
    sleep = sleepWithAbort,
  } = options

  const limit = Math.max(1, maxAttempts)

  for (let attempt = 0; attempt < limit; attempt += 1) {
    if (signal?.aborted) return ''

    const result = await fetchLauncherStatus(fetchImpl, signal)
    if (signal?.aborted) return ''

    if (result.status === 'ready' && result.backendUrl) {
      return result.backendUrl
    }

    if (result.status !== 'starting') {
      return ''
    }

    if (attempt + 1 >= limit) {
      return ''
    }

    const delayMs = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)] ?? 1000
    await sleep(delayMs, signal)
  }

  return ''
}
