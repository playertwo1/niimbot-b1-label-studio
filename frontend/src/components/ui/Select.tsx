import { forwardRef, type SelectHTMLAttributes } from 'react'
import {
  FORM_CONTROL_BASE_CLASS,
  FORM_CONTROL_FOCUS_CLASS,
  FORM_CONTROL_INVALID_BASE_CLASS,
  FORM_CONTROL_SIZE_CLASSES,
  type FormControlSize,
} from './formControlStyles'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string
  size?: FormControlSize
  invalid?: boolean
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, size = 'md', invalid = false, className = '', id, children, ...props },
  ref
) {
  const baseClass = invalid ? FORM_CONTROL_INVALID_BASE_CLASS : FORM_CONTROL_BASE_CLASS
  const selectElement = (
    <select
      ref={ref}
      id={id}
      className={`${baseClass} ${FORM_CONTROL_SIZE_CLASSES[size]} ${FORM_CONTROL_FOCUS_CLASS} ${className}`.trim()}
      {...props}
    >
      {children}
    </select>
  )

  if (!label) {
    return selectElement
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-gray-300">
        {label}
      </label>
      {selectElement}
    </div>
  )
})
