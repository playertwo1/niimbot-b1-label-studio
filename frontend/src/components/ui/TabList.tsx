import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { getNextTabValue } from './tabListUtils'

export interface TabListItem<T extends string> {
  value: T
  label: ReactNode
  id?: string
  panelId?: string
  disabled?: boolean
}

export interface TabListProps<T extends string> {
  tabs: readonly TabListItem<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  idPrefix?: string
  className?: string
  tabClassName?: string
  activeTabClassName?: string
  inactiveTabClassName?: string
}

export function TabList<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  className = 'flex border-b border-white/10 gap-1 pb-1',
  tabClassName = 'px-3 py-1.5 rounded text-xs font-medium transition-colors',
  activeTabClassName = 'bg-[#333] text-white border border-control',
  inactiveTabClassName = 'text-ink-muted hover:text-gray-200 hover:bg-[#222]',
}: TabListProps<T>) {
  const generatedPrefix = useId()
  const prefix = idPrefix ?? generatedPrefix
  const tabRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentValue: T) => {
    const nextValue = getNextTabValue(tabs, currentValue, event.key)
    if (!nextValue) return
    event.preventDefault()
    if (nextValue !== value) {
      onChange(nextValue)
    }
    tabRefs.current[nextValue]?.focus()
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className={className}>
      {tabs.map((tab) => {
        const isSelected = tab.value === value
        const tabId = tab.id ?? `${prefix}-tab-${tab.value}`
        return (
          <button
            key={tab.value}
            ref={(el) => {
              tabRefs.current[tab.value] = el
            }}
            id={tabId}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={tab.panelId}
            tabIndex={isSelected ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => handleKeyDown(e, tab.value)}
            className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 disabled:cursor-not-allowed ${tabClassName} ${
              isSelected ? activeTabClassName : inactiveTabClassName
            }`.trim()}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
