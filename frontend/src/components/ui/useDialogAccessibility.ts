import { useEffect, useId, useRef, useState, type RefObject } from 'react'

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

const activeDialogStack: string[] = []

export function pushActiveDialog(id: string): void {
  const existingIndex = activeDialogStack.indexOf(id)
  if (existingIndex !== -1) {
    activeDialogStack.splice(existingIndex, 1)
  }
  activeDialogStack.push(id)
}

export function removeActiveDialog(id: string): void {
  const existingIndex = activeDialogStack.indexOf(id)
  if (existingIndex !== -1) {
    activeDialogStack.splice(existingIndex, 1)
  }
}

export function isTopmostDialog(id: string): boolean {
  return activeDialogStack.length > 0 && activeDialogStack[activeDialogStack.length - 1] === id
}

function isElementVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden')) return false
  if (element.getAttribute('aria-hidden') === 'true') return false
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return true
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isElementVisible)
}

export interface DialogKeyDownContext {
  dialogId: string
  container: HTMLElement | null
  activeElement: Element | null
  canClose: boolean
  onClose: () => void
}

export function handleDialogKeyDown(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault' | 'stopPropagation'>,
  context: DialogKeyDownContext
): boolean {
  if (!isTopmostDialog(context.dialogId)) return false

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (context.canClose) {
      context.onClose()
    }
    return true
  }

  if (event.key !== 'Tab' || !context.container) return false

  const focusable = getFocusableElements(context.container)
  if (focusable.length === 0) {
    event.preventDefault()
    context.container.focus()
    return true
  }

  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = context.activeElement

  if (!active || !context.container.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return true
  }

  if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
    return true
  }

  if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
    return true
  }

  return false
}

export interface UseDialogAccessibilityOptions {
  onClose: () => void
  canClose?: boolean
}

export interface UseDialogAccessibilityResult<T extends HTMLElement = HTMLDivElement> {
  dialogRef: RefObject<T>
  titleId: string
}

export function useDialogAccessibility<T extends HTMLElement = HTMLDivElement>({
  onClose,
  canClose = true,
}: UseDialogAccessibilityOptions): UseDialogAccessibilityResult<T> {
  const rawId = useId()
  const dialogId = `dialog-${rawId}`
  const titleId = `dialog-title-${rawId}`
  const dialogRef = useRef<T>(null)
  const onCloseRef = useRef(onClose)
  const canCloseRef = useRef(canClose)

  onCloseRef.current = onClose
  canCloseRef.current = canClose

  // Captured during the first render: by effect time an `autoFocus` field inside
  // the dialog already holds focus, and the opener would be lost.
  const [previouslyFocused] = useState(() =>
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  )

  useEffect(() => {
    pushActiveDialog(dialogId)

    const container = dialogRef.current
    if (container && typeof document !== 'undefined' && !container.contains(document.activeElement)) {
      const focusable = getFocusableElements(container)
      if (focusable.length > 0) {
        focusable[0].focus()
      } else {
        container.focus()
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      handleDialogKeyDown(event, {
        dialogId,
        container: dialogRef.current,
        activeElement: typeof document !== 'undefined' ? document.activeElement : null,
        canClose: canCloseRef.current,
        onClose: () => onCloseRef.current(),
      })
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      removeActiveDialog(dialogId)
      if (!previouslyFocused || !previouslyFocused.isConnected || typeof previouslyFocused.focus !== 'function') {
        return
      }
      const isDisabled = 'disabled' in previouslyFocused && Boolean((previouslyFocused as HTMLButtonElement).disabled)
      if (!isDisabled) {
        previouslyFocused.focus()
        return
      }
      if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return
      const observer = new MutationObserver(() => {
        const stillDisabled = 'disabled' in previouslyFocused && Boolean((previouslyFocused as HTMLButtonElement).disabled)
        if (!stillDisabled) {
          observer.disconnect()
          window.clearTimeout(timer)
          if (
            previouslyFocused.isConnected &&
            (document.activeElement === null || document.activeElement === document.body)
          ) {
            previouslyFocused.focus()
          }
        }
      })
      observer.observe(previouslyFocused, { attributes: true, attributeFilter: ['disabled'] })
      const timer = window.setTimeout(() => observer.disconnect(), 1000)
    }
  }, [dialogId, previouslyFocused])

  return { dialogRef, titleId }
}
