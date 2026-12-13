import { useEffect, useId, useRef, useState, type RefObject } from 'react'

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

const activeOverlayStack: string[] = []

export function pushActiveOverlay(id: string): void {
  const existingIndex = activeOverlayStack.indexOf(id)
  if (existingIndex !== -1) {
    activeOverlayStack.splice(existingIndex, 1)
  }
  activeOverlayStack.push(id)
}

export function removeActiveOverlay(id: string): void {
  const existingIndex = activeOverlayStack.indexOf(id)
  if (existingIndex !== -1) {
    activeOverlayStack.splice(existingIndex, 1)
  }
}

export function isTopmostOverlay(id: string): boolean {
  return activeOverlayStack.length > 0 && activeOverlayStack[activeOverlayStack.length - 1] === id
}

export function hasActiveOverlay(): boolean {
  return activeOverlayStack.length > 0
}

export function pushActiveDialog(id: string): void {
  pushActiveOverlay(id)
}

export function removeActiveDialog(id: string): void {
  removeActiveOverlay(id)
}

export function isTopmostDialog(id: string): boolean {
  return isTopmostOverlay(id)
}

function isEditableElement(element: unknown): boolean {
  if (!element || typeof element !== 'object') return false
  const candidate = element as {
    tagName?: unknown
    isContentEditable?: unknown
    hasAttribute?: (name: string) => boolean
    getAttribute?: (name: string) => string | null
    closest?: (selector: string) => unknown
  }
  const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toLowerCase() : ''
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (candidate.isContentEditable === true) return true
  if (typeof candidate.getAttribute === 'function') {
    const contentEditable = candidate.getAttribute('contenteditable')
    if (contentEditable !== null && contentEditable.toLowerCase() !== 'false') return true
  } else if (typeof candidate.hasAttribute === 'function' && candidate.hasAttribute('contenteditable')) {
    return true
  }
  if (typeof candidate.closest === 'function') {
    if (candidate.closest('.monaco-editor')) return true
    if (candidate.closest('[contenteditable]:not([contenteditable="false"])')) return true
  }
  return false
}

export function shouldIgnoreGlobalShortcut(
  event?: Pick<KeyboardEvent, 'target'> | null,
  activeElement: Element | null = typeof document !== 'undefined' ? document.activeElement : null
): boolean {
  if (hasActiveOverlay()) return true
  if (isEditableElement(event?.target)) return true
  if (isEditableElement(activeElement)) return true
  return false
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
