export type FormControlSize = 'sm' | 'md'

export const FORM_CONTROL_FOCUS_CLASS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#1a1a1a]'

export const FORM_CONTROL_BASE_CLASS =
  'bg-[#1a1a1a] border border-control rounded text-white placeholder:text-ink-muted disabled:opacity-50'

export const FORM_CONTROL_INVALID_BASE_CLASS =
  'bg-[#1a1a1a] border border-red-500 rounded text-white placeholder:text-ink-muted disabled:opacity-50'

export const FORM_CONTROL_SIZE_CLASSES: Record<FormControlSize, string> = {
  sm: 'px-2 py-1 text-xs',
  md: 'px-3 py-1.5 text-sm',
}

export const DIALOG_FOCUS_FALLBACK_CLASS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400'
