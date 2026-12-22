import { type InputHTMLAttributes } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
}

export function Input({ label, className = '', id, ...props }: InputProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={id} className="text-sm text-gray-300">
          {label}
        </label>
      )}
      <input
        id={id}
        className={`bg-[#1a1a1a] border border-control rounded px-3 py-1.5 text-sm text-white placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus ${className}`}
        {...props}
      />
    </div>
  )
}
