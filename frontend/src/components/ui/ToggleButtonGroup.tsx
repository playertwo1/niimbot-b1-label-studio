import { type ButtonHTMLAttributes, type ReactNode } from 'react'

export interface ToggleButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-pressed'> {
  pressed: boolean
  activeClassName?: string
  inactiveClassName?: string
  children: ReactNode
}

export function ToggleButton({
  pressed,
  className = '',
  activeClassName = 'border-accent bg-accent/20 text-white',
  inactiveClassName = 'border-white/20 text-ink-muted hover:border-white/40 hover:text-white',
  children,
  ...props
}: ToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50 disabled:cursor-not-allowed ${
        pressed ? activeClassName : inactiveClassName
      } ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  )
}

export interface ToggleButtonOption<T extends string> {
  value: T
  label: ReactNode
  title?: string
  ariaLabel?: string
  disabled?: boolean
}

export interface ToggleButtonGroupProps<T extends string> {
  options: readonly ToggleButtonOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
  disabled?: boolean
  className?: string
  buttonClassName?: string
  activeClassName?: string
  inactiveClassName?: string
  renderOption?: (option: ToggleButtonOption<T>, isPressed: boolean) => ReactNode
}

export function ToggleButtonGroup<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  className = 'flex gap-1',
  buttonClassName = 'flex-1 py-1 rounded text-xs border',
  activeClassName = 'border-accent bg-accent/20 text-white',
  inactiveClassName = 'border-white/20 text-ink-muted hover:border-white/40 hover:text-white',
  renderOption,
}: ToggleButtonGroupProps<T>) {
  return (
    <div
      role={ariaLabel ? 'group' : undefined}
      aria-label={ariaLabel}
      className={className}
    >
      {options.map((option) => {
        const isPressed = value === option.value
        return (
          <ToggleButton
            key={option.value}
            pressed={isPressed}
            disabled={disabled || option.disabled}
            title={option.title}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={buttonClassName}
            activeClassName={activeClassName}
            inactiveClassName={inactiveClassName}
          >
            {renderOption ? renderOption(option, isPressed) : option.label}
          </ToggleButton>
        )
      })}
    </div>
  )
}
