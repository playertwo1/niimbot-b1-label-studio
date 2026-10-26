export interface SequenceOptions {
  targetVariable: string
  prefix?: string
  suffix?: string
  start: number
  step: number
  count: number
  minDigits: number
}

export type SequenceApplyMode = 'replace' | 'append'

export interface SequenceValidationResult {
  valid: boolean
  errors: string[]
}

export interface SequencePreview {
  first: string
  last: string
  count: number
}
