/**
 * The Windows portable launcher serves `/launcher.json` with the address of the bundled print daemon.
 * Anywhere else (Vite dev server, Docker, a static host) the path falls back to index.html or 404,
 * so anything that is not a JSON object with a string `backendUrl` is treated as "no daemon".
 */
export async function fetchLauncherBackendUrl(
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  try {
    const res = await fetchImpl('/launcher.json', { cache: 'no-store' })
    if (!res.ok) return ''
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) return ''
    const data = (await res.json()) as { backendUrl?: unknown }
    return typeof data.backendUrl === 'string' ? data.backendUrl.trim() : ''
  } catch {
    return ''
  }
}
