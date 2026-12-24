export interface TabListItemBase<T extends string> {
  value: T
  disabled?: boolean
}

export function getNextTabValue<T extends string>(tabs: readonly TabListItemBase<T>[], currentValue: T, key: string): T | null {
  const enabledTabs = tabs.filter((tab) => !tab.disabled)
  if (enabledTabs.length === 0) return null

  const currentIndex = enabledTabs.findIndex((tab) => tab.value === currentValue)
  if (currentIndex === -1) return null

  if (key === 'ArrowRight') {
    return enabledTabs[(currentIndex + 1) % enabledTabs.length].value
  }
  if (key === 'ArrowLeft') {
    return enabledTabs[(currentIndex - 1 + enabledTabs.length) % enabledTabs.length].value
  }
  if (key === 'Home') {
    return enabledTabs[0].value
  }
  if (key === 'End') {
    return enabledTabs[enabledTabs.length - 1].value
  }
  return null
}
