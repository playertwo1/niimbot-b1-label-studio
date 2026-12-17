import { useState, useEffect, useRef, useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { clampDropdownLeft, clampRightAlignedDropdownLeft } from '../../lib/viewport'
import { useMenuFocus } from './useMenuFocus'
import { isTopmostOverlay } from './useDialogAccessibility'

export interface UsePortaledMenuOptions {
  align: 'left' | 'right'
  defaultWidth: number
  margin?: number
  arrows?: boolean
}

export interface PortaledMenuPosition {
  top: number
  left: number
}

export interface UsePortaledMenuResult {
  open: boolean
  setOpen: Dispatch<SetStateAction<boolean>>
  position: PortaledMenuPosition | null
  containerRef: RefObject<HTMLDivElement>
  buttonRef: RefObject<HTMLButtonElement>
  menuRef: RefObject<HTMLDivElement>
  updatePosition: () => void
  toggleMenu: () => void
}

/**
 * Shared lifecycle hook for viewport-clamped menus portaled to document.body:
 * manages open state, anchored fixed positioning on resize/scroll, outside-click
 * dismissal, topmost-overlay Escape handling, and keyboard focus via useMenuFocus.
 */
export function usePortaledMenu({
  align,
  defaultWidth,
  margin = 8,
  arrows = false,
}: UsePortaledMenuOptions): UsePortaledMenuResult {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PortaledMenuPosition | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return
    const rect = buttonRef.current.getBoundingClientRect()
    const menuWidth = menuRef.current?.offsetWidth || Math.min(defaultWidth, window.innerWidth - 16)
    const left =
      align === 'right'
        ? clampRightAlignedDropdownLeft(rect.right, menuWidth, window.innerWidth, margin)
        : clampDropdownLeft(rect.left, menuWidth, window.innerWidth, margin)
    setPosition({
      top: rect.bottom + 4,
      left,
    })
  }, [align, defaultWidth, margin])

  const toggleMenu = useCallback(() => {
    if (!open) {
      updatePosition()
    }
    setOpen((prev) => !prev)
  }, [open, updatePosition])

  const menuOverlayId = useMenuFocus(open, menuRef, buttonRef, () => setOpen(false), arrows)

  useEffect(() => {
    if (!open) return
    updatePosition()

    const handleScrollOrResize = () => updatePosition()
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopmostOverlay(menuOverlayId)) {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
      }
    }

    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, updatePosition, menuOverlayId])

  return {
    open,
    setOpen,
    position,
    containerRef,
    buttonRef,
    menuRef,
    updatePosition,
    toggleMenu,
  }
}
