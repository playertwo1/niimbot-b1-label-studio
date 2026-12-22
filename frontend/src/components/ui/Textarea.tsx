import { forwardRef, type TextareaHTMLAttributes } from 'react'
import {
  FORM_CONTROL_BASE_CLASS,
  FORM_CONTROL_FOCUS_CLASS,
  FORM_CONTROL_INVALID_BASE_CLASS,
  FORM_CONTROL_SIZE_CLASSES,
  type FormControlSize,
} from './formControlStyles'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  size?: FormControlSize
  invalid?: boolean
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, size = 'md', invalid = false, className = '', id, ...props },
  ref
) {
  const baseClass = invalid ? FORM_CONTROL_INVALID_BASE_CLASS : FORM_CONTROL_BASE_CLASS
  const textareaElement = (
    <textarea
      ref={ref}
      id={id}
      className={`${baseClass} ${FORM_CONTROL_SIZE_CLASSES[size]} ${FORM_CONTROL_FOCUS_CLASS} ${className}`.trim()}
      {...props}
    />
  )

  if (!label) {
    return textareaElement
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-gray-300">
        {label}
      </label>
      {textareaElement}
    </div>
  )
})
