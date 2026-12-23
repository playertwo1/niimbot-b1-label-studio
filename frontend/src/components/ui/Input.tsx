import { forwardRef, useId, type InputHTMLAttributes } from 'react'
import {
  FORM_CONTROL_BASE_CLASS,
  FORM_CONTROL_FOCUS_CLASS,
  FORM_CONTROL_INVALID_BASE_CLASS,
  FORM_CONTROL_SIZE_CLASSES,
  type FormControlSize,
} from './formControlStyles'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string
  size?: FormControlSize
  invalid?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, size = 'md', invalid = false, className = '', id, ...props },
  ref
) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const baseClass = invalid ? FORM_CONTROL_INVALID_BASE_CLASS : FORM_CONTROL_BASE_CLASS
  const inputElement = (
    <input
      ref={ref}
      id={inputId}
      className={`${baseClass} ${FORM_CONTROL_SIZE_CLASSES[size]} ${FORM_CONTROL_FOCUS_CLASS} ${className}`.trim()}
      {...props}
    />
  )

  if (!label) {
    return inputElement
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm text-gray-300">
        {label}
      </label>
      {inputElement}
    </div>
  )
})
