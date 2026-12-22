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
import {
  FORM_CONTROL_BASE_CLASS,
  FORM_CONTROL_FOCUS_CLASS,
  FORM_CONTROL_SIZE_CLASSES,
  type FormControlSize,
} from './formControlStyles'

const NUMERIC_DRAFT_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

export interface NumericDraftOptions {
  min?: number
  max?: number
  allowNegative?: boolean
  normalize?: (value: number) => number
}

export interface NumericDraftCommitResult {
  committed: number
  display: string
  changed: boolean
}

export interface NumericDraftInputHandle {
  commit: () => number
  revert: () => void
}

export interface NumericDraftInputProps
  extends Omit<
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

export function formatNumericDraft(value: number): string {
  if (!Number.isFinite(value)) return ''
  return String(Object.is(value, -0) ? 0 : value)
}

export function parseNumericDraft(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed || !NUMERIC_DRAFT_PATTERN.test(trimmed)) {
    return null
  }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    return null
  }
  return Object.is(parsed, -0) ? 0 : parsed
}

export function clampNumericValue(
  value: number,
  options: NumericDraftOptions = {}
): number {
  const { min, max, allowNegative, normalize } = options
  const effectiveAllowNegative = allowNegative ?? (min === undefined || min < 0)
  let next = value
  if (!effectiveAllowNegative && min === undefined && next < 0) {
    next = 0
  }
  if (min !== undefined && next < min) {
    next = min
  }
  if (max !== undefined && next > max) {
    next = max
  }
  if (normalize) {
    next = normalize(next)
  }
  return Object.is(next, -0) ? 0 : next
}

export function resolveNumericDraftCommit(
  draft: string,
  committedValue: number,
  options: NumericDraftOptions = {}
): NumericDraftCommitResult {
  const parsed = parseNumericDraft(draft)
  if (parsed === null) {
    return {
      committed: committedValue,
      display: formatNumericDraft(committedValue),
      changed: false,
    }
  }
  const committed = clampNumericValue(parsed, options)
  return {
    committed,
    display: formatNumericDraft(committed),
    changed: committed !== committedValue,
  }
}

function getStepPrecision(step: number): number {
  const text = String(step)
  const dotIndex = text.indexOf('.')
  return dotIndex === -1 ? 0 : text.length - dotIndex - 1
}

export function stepNumericDraft(
  draft: string,
  committedValue: number,
  direction: 1 | -1,
  step = 1,
  options: NumericDraftOptions = {}
): number {
  const effectiveStep = Number.isFinite(step) && step > 0 ? step : 1
  const parsed = parseNumericDraft(draft)
  const base = parsed ?? committedValue
  const rawNext = base + direction * effectiveStep
  const precision = getStepPrecision(effectiveStep)
  const rounded = precision > 0 ? Number(rawNext.toFixed(precision)) : rawNext
  return clampNumericValue(rounded, options)
}

export const NumericDraftInput = forwardRef<NumericDraftInputHandle, NumericDraftInputProps>(
  function NumericDraftInput(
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
  }
)
