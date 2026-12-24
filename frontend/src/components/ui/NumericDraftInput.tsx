import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react'
import { FORM_CONTROL_BASE_CLASS, FORM_CONTROL_FOCUS_CLASS, FORM_CONTROL_SIZE_CLASSES, type FormControlSize } from './formControlStyles'
import {
  formatNumericDraft,
  resolveNumericDraftCommit,
  stepNumericDraft,
  type NumericDraftCommitResult,
  type NumericDraftOptions,
} from './numericDraftUtils'

export type { NumericDraftCommitResult, NumericDraftOptions }

export interface NumericDraftInputHandle {
  commit: () => number
  revert: () => void
}

export interface NumericDraftInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step' | 'size'
> {
  value: number
  onCommit: (nextValue: number) => void
  min?: number
  max?: number
  step?: number
  allowNegative?: boolean
  normalize?: (value: number) => number
  size?: FormControlSize
}

export const NumericDraftInput = forwardRef<NumericDraftInputHandle, NumericDraftInputProps>(function NumericDraftInput(
  {
    value,
    onCommit,
    min,
    max,
    step = 1,
    allowNegative,
    normalize,
    autoComplete = 'off',
    inputMode = 'numeric',
    disabled,
    readOnly,
    onBlur,
    onKeyDown,
    size = 'sm',
    className = '',
    ...rest
  },
  ref
) {
  const formattedValue = formatNumericDraft(value)
  const [draft, setDraft] = useState<string>(formattedValue)
  const draftRef = useRef<string>(formattedValue)

  useEffect(() => {
    setDraft(formattedValue)
    draftRef.current = formattedValue
  }, [formattedValue])

  const commitDraft = useCallback((): number => {
    const result = resolveNumericDraftCommit(draftRef.current, value, {
      min,
      max,
      allowNegative,
      normalize,
    })
    setDraft(result.display)
    draftRef.current = result.display
    if (result.changed) {
      onCommit(result.committed)
    }
    return result.committed
  }, [value, min, max, allowNegative, normalize, onCommit])

  const revertDraft = useCallback(() => {
    setDraft(formattedValue)
    draftRef.current = formattedValue
  }, [formattedValue])

  useImperativeHandle(
    ref,
    () => ({
      commit: commitDraft,
      revert: revertDraft,
    }),
    [commitDraft, revertDraft]
  )

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    commitDraft()
    onBlur?.(e)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitDraft()
      onKeyDown?.(e)
      return
    }

    if (e.key === 'Escape') {
      if (draftRef.current !== formattedValue) {
        e.preventDefault()
        e.stopPropagation()
        e.nativeEvent?.stopPropagation?.()
        revertDraft()
        return
      }
      onKeyDown?.(e)
      return
    }

    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !disabled && !readOnly) {
      e.preventDefault()
      const direction = e.key === 'ArrowUp' ? 1 : -1
      const next = stepNumericDraft(draftRef.current, value, direction, step, {
        min,
        max,
        allowNegative,
        normalize,
      })
      const nextDisplay = formatNumericDraft(next)
      setDraft(nextDisplay)
      draftRef.current = nextDisplay
      if (next !== value) {
        onCommit(next)
      }
      onKeyDown?.(e)
      return
    }

    onKeyDown?.(e)
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode}
      autoComplete={autoComplete}
      disabled={disabled}
      readOnly={readOnly}
      className={`${FORM_CONTROL_BASE_CLASS} ${FORM_CONTROL_SIZE_CLASSES[size]} ${FORM_CONTROL_FOCUS_CLASS} ${className}`.trim()}
      value={draft}
      onChange={(e) => {
        const nextDraft = e.target.value
        setDraft(nextDraft)
        draftRef.current = nextDraft
      }}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  )
})
