/** Covers the editors' first debounced emission after they (re)mount. */
export const HYDRATION_RELEASE_MS = 800

/**
 * While active, change events come from an editor loading existing content, not from the user,
 * so they must not mark the template dirty or save a draft.
 * A newer begin()/release() always cancels the pending release of an older load.
 */
export function createHydrationGuard(releaseMs = HYDRATION_RELEASE_MS) {
  let active = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const cancelPendingRelease = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  return {
    isActive: () => active,
    begin() {
      cancelPendingRelease()
      active = true
    },
    release() {
      cancelPendingRelease()
      timer = setTimeout(() => {
        timer = null
        active = false
      }, releaseMs)
    },
  }
}
