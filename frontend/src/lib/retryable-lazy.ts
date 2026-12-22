import { createElement, lazy, type ComponentType, type ReactElement, type ReactNode } from 'react'

type LazyProps<T> = T extends (props: infer P) => ReactNode ? P : never

export interface RetryableLazyComponent<T extends (props: never) => ReactNode> {
  (props: LazyProps<T>): ReactElement
  reset: () => void
}

/**
 * Wraps React.lazy so a rejected dynamic import can be retried in place
 * without reloading the page. Calling `reset()` allocates a fresh
 * React.lazy instance so the next render re-invokes `loader` without
 * interfering with React's Suspense -> ErrorBoundary rejection handoff.
 */
export function retryableLazy<T extends (props: never) => ReactNode>(
  loader: () => Promise<{ default: T }>
): RetryableLazyComponent<T> {
  const typedLoader = loader as unknown as () => Promise<{ default: ComponentType<object> }>
  let LazyComponent = lazy(typedLoader)

  const reset = () => {
    LazyComponent = lazy(typedLoader)
  }

  function RetryableLazyWrapper(props: LazyProps<T>): ReactElement {
    return createElement(LazyComponent, props as object)
  }

  RetryableLazyWrapper.reset = reset
  return RetryableLazyWrapper
}
