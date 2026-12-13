import { useEffect, type RefObject } from 'react'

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
) {
  useEffect(() => {
    const menu = menuRef.current
    if (!open || !menu) return
    const items = () =>
      Array.from(
        menu.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type="file"])')
      )
    items()[0]?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      const list = items()
      const index = list.indexOf(document.activeElement as HTMLElement)
      if (e.key === 'Tab') {
        const leaving = arrows || index === (e.shiftKey ? 0 : list.length - 1)
        if (!leaving) return
        // Forward Tab keeps its default, so it continues from the trigger.
        if (e.shiftKey) e.preventDefault()
        triggerRef.current?.focus()
        close()
        return
      }
      if (!arrows || !list.length) return
      const next =
        e.key === 'ArrowDown' ? (index + 1) % list.length
        : e.key === 'ArrowUp' ? (index - 1 + list.length) % list.length
        : e.key === 'Home' ? 0
        : e.key === 'End' ? list.length - 1
        : null
      if (next === null) return
      e.preventDefault()
      list[next].focus()
    }
    menu.addEventListener('keydown', handleKeyDown)
    return () => menu.removeEventListener('keydown', handleKeyDown)
  }, [open])
}
