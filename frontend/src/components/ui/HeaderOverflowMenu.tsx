import { Fragment } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { usePortaledMenu } from './usePortaledMenu'

export interface HeaderOverflowMenuItem {
  id: string
  label: string
  title?: string
  disabled?: boolean
  tone?: 'default' | 'warning'
  dividerAfter?: boolean
  onSelect: () => void
}

interface HeaderOverflowMenuProps {
  items: HeaderOverflowMenuItem[]
}

export function HeaderOverflowMenu({ items }: HeaderOverflowMenuProps) {
  const {
    open,
    setOpen,
    position: menuPos,
    containerRef,
    buttonRef,
    menuRef,
    toggleMenu,
  } = usePortaledMenu({ align: 'right', defaultWidth: 224, arrows: true })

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
        <Fragment key={item.id}>
          <button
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
            className={`w-full text-left px-3 py-2 text-xs hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
              item.tone === 'warning'
                ? 'text-amber-400 hover:text-amber-300'
                : 'text-gray-200 hover:text-white'
            }`}
          >
            {item.label}
          </button>
          {item.dividerAfter && (
            <div role="separator" className="my-1 border-t border-white/10" />
          )}
        </Fragment>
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
        className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-gray-200 rounded transition-colors border border-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span>{ptBR.header.more}</span>
        <span aria-hidden="true" className="text-gray-400">▾</span>
      </button>

      {menuNode && createPortal(menuNode, document.body)}
    </div>
  )
}
