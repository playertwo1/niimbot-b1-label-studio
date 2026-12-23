import { createElement, lazy, type ComponentProps, type ComponentType, type ReactElement } from 'react'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches React.lazy's ComponentType<any> constraint
export interface RetryableLazyComponent<T extends ComponentType<any>> {
  (props: ComponentProps<T>): ReactElement
  reset: () => void
}

/**
 * Wraps React.lazy so a rejected dynamic import can be retried in place
 * without reloading the page. Calling `reset()` allocates a fresh
 * React.lazy instance so the next render re-invokes `loader` without
 * interfering with React's Suspense -> ErrorBoundary rejection handoff.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches React.lazy's ComponentType<any> constraint
export function retryableLazy<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): RetryableLazyComponent<T> {
  let LazyComponent = lazy(loader)

  const reset = () => {
    LazyComponent = lazy(loader)
  }

  function RetryableLazyWrapper(props: ComponentProps<T>): ReactElement {
    return createElement(LazyComponent, props)
  }

  RetryableLazyWrapper.reset = reset
  return RetryableLazyWrapper
}
