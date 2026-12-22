import { useId, useRef, type InputHTMLAttributes } from 'react'
import { ptBR } from '../../i18n/pt-BR'

export interface SearchInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  label: string
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  clearLabel?: string
  hideLabel?: boolean
  wrapperClassName?: string
}

export function SearchInput({
  label,
  value,
  onChange,
  onClear,
  clearLabel = ptBR.common.clearSearch,
  hideLabel = false,
  wrapperClassName = '',
  className = '',
  id,
  autoComplete = 'off',
  ...props
}: SearchInputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const inputRef = useRef<HTMLInputElement>(null)

  const handleClear = () => {
    if (onClear) {
      onClear()
    } else {
      onChange('')
    }
    inputRef.current?.focus()
  }

  return (
    <div className={hideLabel ? wrapperClassName : `flex flex-col gap-1 ${wrapperClassName}`}>
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : 'text-xs text-gray-300'}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full text-xs bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 ${value ? 'pr-7' : ''} ${className}`}
          {...props}
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white text-xs leading-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            title={clearLabel}
            aria-label={clearLabel}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
    </div>
  )
}
