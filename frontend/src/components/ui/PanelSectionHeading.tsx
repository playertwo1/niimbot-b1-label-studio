import type { HTMLAttributes, ReactNode } from 'react'

export type PanelSectionHeadingLevel = 'h2' | 'h3' | 'h4'
export type PanelSectionHeadingVariant = 'panel' | 'subsection'

export interface PanelSectionHeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  as?: PanelSectionHeadingLevel
  variant?: PanelSectionHeadingVariant
  children: ReactNode
}

const VARIANT_BASE_CLASSES: Record<PanelSectionHeadingVariant, string> = {
  panel: 'text-xs font-semibold uppercase tracking-wider',
  subsection: 'text-xs font-medium uppercase tracking-wider',
}

const VARIANT_COLOR_CLASSES: Record<PanelSectionHeadingVariant, string> = {
  panel: 'text-ink-secondary',
  subsection: 'text-ink-muted',
}

const TEXT_COLOR_CLASS_RE =
  /(?:^|\s)(?:[a-z-]+:)*text-(?:ink-|gray-|white|black|slate-|zinc-|neutral-|stone-|red-|orange-|amber-|yellow-|lime-|green-|emerald-|teal-|cyan-|sky-|blue-|indigo-|violet-|purple-|fuchsia-|pink-|rose-|\[)/

export function PanelSectionHeading({
  as = 'h2',
  variant = 'panel',
  className = '',
  children,
  ...rest
}: PanelSectionHeadingProps) {
  const Tag = as
  const colorClass = TEXT_COLOR_CLASS_RE.test(className) ? '' : VARIANT_COLOR_CLASSES[variant]
  const combinedClassName = `${VARIANT_BASE_CLASSES[variant]} ${colorClass} ${className}`
    .replace(/\s+/g, ' ')
    .trim()

  return (
    <Tag className={combinedClassName} {...rest}>
      {children}
    </Tag>
  )
}
