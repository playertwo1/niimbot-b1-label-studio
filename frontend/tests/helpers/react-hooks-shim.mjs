let currentStates = null
let currentCursor = 0
let idCounter = 0

export function __beginRender(stateStore) {
  currentStates = stateStore
  currentCursor = 0
}

export function __flushEffects(stateStore) {
  const pending = stateStore.pendingEffects
  if (!pending || pending.length === 0) return
  stateStore.pendingEffects = []
  stateStore.cleanups ??= {}
  for (const { idx, fn } of pending) {
    const prevCleanup = stateStore.cleanups[idx]
    if (typeof prevCleanup === 'function') {
      stateStore.cleanups[idx] = null
      prevCleanup()
    }
    const nextCleanup = fn()
    stateStore.cleanups[idx] = typeof nextCleanup === 'function' ? nextCleanup : null
  }
}

export function __unmount(stateStore) {
  const cleanups = stateStore.cleanups
  if (!cleanups) return
  for (const key of Object.keys(cleanups)) {
    const cleanup = cleanups[key]
    cleanups[key] = null
    if (typeof cleanup === 'function') cleanup()
  }
}

export function useState(initial) {
  const store = currentStates
  const idx = currentCursor++
  if (!(idx in store.values)) {
    store.values[idx] = typeof initial === 'function' ? initial() : initial
  }
  const setState = (next) => {
    store.values[idx] = typeof next === 'function' ? next(store.values[idx]) : next
  }
  return [store.values[idx], setState]
}

export function useRef(initial) {
  const store = currentStates
  const idx = currentCursor++
  store.refs ??= {}
  if (!(idx in store.refs)) {
    store.refs[idx] = { current: initial }
  }
  return store.refs[idx]
}

export function useMemo(factory, deps) {
  const store = currentStates
  const idx = currentCursor++
  store.memos ??= {}
  const prev = store.memos[idx]
  const changed =
    !prev || !deps || deps.length !== prev.deps.length || deps.some((d, i) => !Object.is(d, prev.deps[i]))
  if (changed) {
    store.memos[idx] = { deps, value: factory() }
  }
  return store.memos[idx].value
}

export function useCallback(fn, deps) {
  return useMemo(() => fn, deps)
}

export function useId() {
  const idx = currentCursor++
  if (!(idx in currentStates.ids)) {
    currentStates.ids[idx] = 'uid-' + ++idCounter
  }
  return currentStates.ids[idx]
}

export function useEffect(fn, deps) {
  const store = currentStates
  const idx = currentCursor++
  const prev = store.effects[idx]
  const changed =
    !prev || !deps || deps.length !== prev.length || deps.some((d, i) => !Object.is(d, prev[i]))
  if (changed) {
    store.effects[idx] = deps
    if (store.deferEffects) {
      store.pendingEffects ??= []
      store.pendingEffects.push({ idx, fn })
      return
    }
    store.cleanups ??= {}
    const prevCleanup = store.cleanups[idx]
    if (typeof prevCleanup === 'function') {
      store.cleanups[idx] = null
      prevCleanup()
    }
    const nextCleanup = fn()
    store.cleanups[idx] = typeof nextCleanup === 'function' ? nextCleanup : null
  }
}

export const useLayoutEffect = useEffect

export function useSyncExternalStore(_subscribe, getSnapshot) {
  return getSnapshot()
}

export function memo(Component) {
  function MemoComponent(props) {
    return Component(props)
  }
  MemoComponent.type = Component
  MemoComponent.displayName = Component.displayName || Component.name || 'Memo'
  return MemoComponent
}

export function forwardRef(render) {
  function ForwardRefComponent(props) {
    return render(props, props?.ref ?? null)
  }
  ForwardRefComponent.displayName = render.displayName || render.name || 'ForwardRef'
  return ForwardRefComponent
}

export function useImperativeHandle(ref, createHandle, deps) {
  const handle = useMemo(createHandle, deps)
  if (typeof ref === 'function') {
    ref(handle)
  } else if (ref && typeof ref === 'object') {
    ref.current = handle
  }
}
