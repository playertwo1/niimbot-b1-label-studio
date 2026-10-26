export interface CalendarDate {
  year: number
  month: number // 1 - 12
  day: number   // 1 - 31
}

export interface DateFieldsOptions {
  baseDate: CalendarDate
  targetBaseVar: string
  includeExpiry: boolean
  expiryDays: number
  targetExpiryVar: string
  includeReview: boolean
  reviewDays: number
  targetReviewVar: string
}

export interface DateFieldsResult {
  baseDateFormatted: string
  expiryDateFormatted?: string
  reviewDateFormatted?: string
  timeZone: string
}

export interface DateValidationResult {
  valid: boolean
  errors: string[]
}
