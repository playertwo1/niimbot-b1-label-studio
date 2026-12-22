let currentStates = null
let currentCursor = 0
let idCounter = 0

export function __beginRender(stateStore) {
  currentStates = stateStore
  currentCursor = 0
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

export function useId() {
  const idx = currentCursor++
  if (!(idx in currentStates.ids)) {
    currentStates.ids[idx] = 'uid-' + ++idCounter
  }
  return currentStates.ids[idx]
}

export function useEffect(fn, deps) {
  const idx = currentCursor++
  const prev = currentStates.effects[idx]
  const changed =
    !prev || !deps || deps.length !== prev.length || deps.some((d, i) => !Object.is(d, prev[i]))
  if (changed) {
    currentStates.effects[idx] = deps
    fn()
  }
}

export function useSyncExternalStore(_subscribe, getSnapshot) {
  return getSnapshot()
}

export function forwardRef(render) {
  function ForwardRefComponent(props) {
    return render(props, props?.ref ?? null)
  }
  ForwardRefComponent.displayName = render.displayName || render.name || 'ForwardRef'
  return ForwardRefComponent
}
