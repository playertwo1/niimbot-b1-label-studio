import { useEffect, useId, useRef, type RefObject } from 'react'
import { pushActiveOverlay, removeActiveOverlay } from './useDialogAccessibility'

export interface MenuKeyDownContext {
  items: HTMLElement[]
  activeElement: Element | null
  trigger: HTMLElement | null
  close: () => void
  arrows: boolean
}

export function handleMenuKeyDown(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault' | 'stopPropagation'>,
  context: MenuKeyDownContext
): boolean {
  const { items: list, activeElement, trigger, close, arrows } = context
  const index = list.indexOf(activeElement as HTMLElement)
  if (e.key === 'Tab') {
    const leaving = arrows || index === (e.shiftKey ? 0 : list.length - 1)
    if (!leaving) return false
    // Forward Tab keeps its default, so it continues from the trigger.
    if (e.shiftKey) e.preventDefault()
    e.stopPropagation()
    trigger?.focus()
    close()
    return true
  }
  if (!arrows || !list.length) return false
  const next =
    e.key === 'ArrowDown'
      ? (index + 1) % list.length
      : e.key === 'ArrowUp'
        ? (index - 1 + list.length) % list.length
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? list.length - 1
            : null
  if (next === null) return false
  e.preventDefault()
  e.stopPropagation()
  list[next].focus()
  return true
}

/**
 * Keyboard behaviour for a menu portaled to document.body: DOM order no longer
 * follows the trigger, so move focus in on open and hand it back on the way out.
 * With `arrows`, ↑/↓/Home/End move between items and any Tab leaves the menu.
 */
export function useMenuFocus(
  open: boolean,
  menuRef: RefObject<HTMLElement>,
  triggerRef: RefObject<HTMLElement>,
  close: () => void,
  arrows = false
): string {
  const rawId = useId()
  const overlayId = `menu-${rawId}`
  const closeRef = useRef(close)
  const arrowsRef = useRef(arrows)
  closeRef.current = close
  arrowsRef.current = arrows

  useEffect(() => {
    const menu = menuRef.current
    if (!open || !menu) return
    pushActiveOverlay(overlayId)

    const items = () => Array.from(menu.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type="file"])'))
    items()[0]?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      handleMenuKeyDown(e, {
        items: items(),
        activeElement: typeof document !== 'undefined' ? document.activeElement : null,
        trigger: triggerRef.current,
        close: () => closeRef.current(),
        arrows: arrowsRef.current,
      })
    }
    menu.addEventListener('keydown', handleKeyDown)
    return () => {
      menu.removeEventListener('keydown', handleKeyDown)
      removeActiveOverlay(overlayId)
    }
  }, [open, overlayId, menuRef, triggerRef])

  return overlayId
}
