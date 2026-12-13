import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { clampRightAlignedDropdownLeft } from '../../lib/viewport'
import { useMenuFocus } from './useMenuFocus'
import { isTopmostOverlay } from './useDialogAccessibility'

export interface HeaderOverflowMenuItem {
  id: string
  label: string
  title?: string
  disabled?: boolean
  onSelect: () => void
}

interface HeaderOverflowMenuProps {
  items: HeaderOverflowMenuItem[]
}

const DEFAULT_MENU_WIDTH = 224

export function HeaderOverflowMenu({ items }: HeaderOverflowMenuProps) {
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return
    const rect = buttonRef.current.getBoundingClientRect()
    const menuWidth = menuRef.current?.offsetWidth || Math.min(DEFAULT_MENU_WIDTH, window.innerWidth - 16)
    setMenuPos({
      top: rect.bottom + 4,
      left: clampRightAlignedDropdownLeft(rect.right, menuWidth, window.innerWidth, 8),
    })
  }, [])

  const toggleMenu = () => {
    if (!open) {
      updatePosition()
    }
    setOpen((prev) => !prev)
  }

  const menuOverlayId = useMenuFocus(open, menuRef, buttonRef, () => setOpen(false), true)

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

  const menuNode = open ? (
    <div
      ref={menuRef}
      role="menu"
      aria-label={ptBR.header.moreTitle}
      style={
        menuPos
          ? {
              position: 'fixed',
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              zIndex: 100,
            }
          : undefined
      }
      className="w-56 max-w-[calc(100vw-16px)] bg-[#2a2a2a] border border-white/15 rounded-lg shadow-2xl py-1 overflow-hidden text-white"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          title={item.title}
          onClick={() => {
            if (item.disabled) return
            // Focus the trigger first so a dialog opened here can return focus to it.
            buttonRef.current?.focus()
            setOpen(false)
            item.onSelect()
          }}
          className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {item.label}
        </button>
      ))}
    </div>
  ) : null

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        title={ptBR.header.moreTitle}
        className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-gray-200 rounded transition-colors border border-white/10"
      >
        <span>{ptBR.header.more}</span>
        <span aria-hidden="true" className="text-gray-400">▾</span>
      </button>

      {menuNode && createPortal(menuNode, document.body)}
    </div>
  )
}
