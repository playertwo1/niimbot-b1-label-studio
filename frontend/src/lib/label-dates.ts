import type {
  CalendarDate,
  DateFieldsOptions,
  DateFieldsResult,
  DateValidationResult,
} from '../types/label-dates'

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function getDaysInMonth(year: number, month: number): number {
  const daysPerMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return daysPerMonth[month - 1] ?? 31
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return false
  if (!Number.isInteger(month) || month < 1 || month > 12) return false
  if (!Number.isInteger(day) || day < 1 || day > getDaysInMonth(year, month)) return false
  return true
}

export function parseIsoDate(iso: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return null
  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  if (!isValidCalendarDate(year, month, day)) return null
  return { year, month, day }
}

export function parseFormattedDate(formatted: string): CalendarDate | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(formatted.trim())
  if (!match) return null
  const day = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const year = parseInt(match[3], 10)
  if (!isValidCalendarDate(year, month, day)) return null
  return { year, month, day }
}

export function formatCalendarDate(date: CalendarDate): string {
  const day = String(date.day).padStart(2, '0')
  const month = String(date.month).padStart(2, '0')
  const year = String(date.year).padStart(4, '0')
  return `${day}/${month}/${year}`
}

export function formatCalendarDateToIso(date: CalendarDate): string {
  const day = String(date.day).padStart(2, '0')
  const month = String(date.month).padStart(2, '0')
  const year = String(date.year).padStart(4, '0')
  return `${year}-${month}-${day}`
}

export function addDaysToCalendarDate(date: CalendarDate, days: number): CalendarDate {
  // Use pure UTC arithmetic with day offset: UTC has no DST, so 86400s per day is exact
  const utcDate = new Date(Date.UTC(date.year, date.month - 1, date.day + days))
  return {
    year: utcDate.getUTCFullYear(),
    month: utcDate.getUTCMonth() + 1,
    day: utcDate.getUTCDate(),
  }
}

export function getTodayCalendarDate(): CalendarDate {
  const now = new Date()
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  }
}

export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function validateDateFieldsOptions(opts: Partial<DateFieldsOptions>): DateValidationResult {
  const errors: string[] = []

  if (!opts.baseDate || !isValidCalendarDate(opts.baseDate.year, opts.baseDate.month, opts.baseDate.day)) {
    errors.push('A data-base selecionada é inválida ou inexistente no calendário.')
  }

  const baseVar = (opts.targetBaseVar ?? '').trim()
  if (!baseVar) {
    errors.push('O nome da variável para data de fabricação/base é obrigatório.')
  } else if (!/^[a-zA-Z0-9_\-\u00C0-\u00FF]+$/.test(baseVar)) {
    errors.push('O nome da variável de fabricação contém caracteres inválidos.')
  }

  if (opts.includeExpiry) {
    const expDays = opts.expiryDays
    if (expDays === undefined || expDays === null || typeof expDays !== 'number' || !Number.isInteger(expDays)) {
      errors.push('O prazo de validade em dias deve ser um número inteiro.')
    } else if (expDays < 0) {
      errors.push('O prazo de validade em dias não pode ser negativo.')
    } else if (expDays > 36500) {
      errors.push('O prazo de validade excede o limite máximo suportado (100 anos).')
    }

    const expVar = (opts.targetExpiryVar ?? '').trim()
    if (!expVar) {
      errors.push('O nome da variável para data de validade é obrigatório.')
    } else if (!/^[a-zA-Z0-9_\-\u00C0-\u00FF]+$/.test(expVar)) {
      errors.push('O nome da variável de validade contém caracteres inválidos.')
    }
  }

  if (opts.includeReview) {
    const revDays = opts.reviewDays
    if (revDays === undefined || revDays === null || typeof revDays !== 'number' || !Number.isInteger(revDays)) {
      errors.push('O prazo de revisão em dias deve ser um número inteiro.')
    } else if (revDays < 0) {
      errors.push('O prazo de revisão em dias não pode ser negativo.')
    } else if (revDays > 36500) {
      errors.push('O prazo de revisão excede o limite máximo suportado (100 anos).')
    }

    const revVar = (opts.targetReviewVar ?? '').trim()
    if (!revVar) {
      errors.push('O nome da variável para data de revisão é obrigatório.')
    } else if (!/^[a-zA-Z0-9_\-\u00C0-\u00FF]+$/.test(revVar)) {
      errors.push('O nome da variável de revisão contém caracteres inválidos.')
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export function calculateDateFields(opts: DateFieldsOptions): DateFieldsResult {
  const baseDateFormatted = formatCalendarDate(opts.baseDate)
  let expiryDateFormatted: string | undefined
  let reviewDateFormatted: string | undefined

  if (opts.includeExpiry) {
    const expDate = addDaysToCalendarDate(opts.baseDate, opts.expiryDays)
    expiryDateFormatted = formatCalendarDate(expDate)
  }

  if (opts.includeReview) {
    const revDate = addDaysToCalendarDate(opts.baseDate, opts.reviewDays)
    reviewDateFormatted = formatCalendarDate(revDate)
  }

  return {
    baseDateFormatted,
    expiryDateFormatted,
    reviewDateFormatted,
    timeZone: getUserTimezone(),
  }
}

export type DateOffsetUnit = 'y' | 'M' | 'w' | 'd' | 'h' | 'm' | 's'

export const DEFAULT_DYNAMIC_DATE_FORMAT = 'DD/MM/YYYY'
export const DEFAULT_DYNAMIC_DATETIME_FORMAT = 'DD/MM/YYYY HH:mm'

const DYNAMIC_DATE_TOKEN_REGEX = /\{\{now(?:([+-]\d+)([yMwdhms]))?(?:\|([^}]+))?\}\}/g
const FORMAT_PART_REGEX = /YYYY|YY|MM|M|DD|D|HH|H|mm|m|ss|s/g

export interface DynamicDateTokenPreset {
  readonly id: string
  readonly label: string
  readonly token: string
}

export const DYNAMIC_DATE_TOKEN_PRESETS: readonly DynamicDateTokenPreset[] = Object.freeze([
  { id: 'today', label: 'Hoje', token: '{{now}}' },
  { id: 'datetime', label: 'Data e hora', token: '{{now|DD/MM/YYYY HH:mm}}' },
  { id: 'time', label: 'Hora', token: '{{now|HH:mm}}' },
  { id: 'expiry30d', label: 'Validade +30d', token: '{{now+30d}}' },
  { id: 'iso', label: 'ISO', token: '{{now|YYYY-MM-DD}}' },
])

export function addDateOffset(date: Date, amount: number, unit: DateOffsetUnit): Date {
  const result = new Date(date.getTime())
  if (amount === 0) return result

  switch (unit) {
    case 'y': {
      const targetYear = result.getFullYear() + amount
      const month = result.getMonth() + 1
      const clampedDay = Math.min(result.getDate(), getDaysInMonth(targetYear, month))
      result.setFullYear(targetYear, month - 1, clampedDay)
      return result
    }
    case 'M': {
      const totalMonths = result.getFullYear() * 12 + result.getMonth() + amount
      const targetYear = Math.floor(totalMonths / 12)
      const targetMonthIndex = ((totalMonths % 12) + 12) % 12
      const clampedDay = Math.min(result.getDate(), getDaysInMonth(targetYear, targetMonthIndex + 1))
      result.setFullYear(targetYear, targetMonthIndex, clampedDay)
      return result
    }
    case 'w':
      result.setDate(result.getDate() + amount * 7)
      return result
    case 'd':
      result.setDate(result.getDate() + amount)
      return result
    case 'h':
      result.setHours(result.getHours() + amount)
      return result
    case 'm':
      result.setMinutes(result.getMinutes() + amount)
      return result
    case 's':
      result.setSeconds(result.getSeconds() + amount)
      return result
  }
}

export function formatDateWithPattern(date: Date, pattern: string): string {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = date.getSeconds()

  return pattern.replace(FORMAT_PART_REGEX, (token) => {
    switch (token) {
      case 'YYYY':
        return String(year).padStart(4, '0')
      case 'YY':
        return String(year % 100).padStart(2, '0')
      case 'MM':
        return String(month).padStart(2, '0')
      case 'M':
        return String(month)
      case 'DD':
        return String(day).padStart(2, '0')
      case 'D':
        return String(day)
      case 'HH':
        return String(hours).padStart(2, '0')
      case 'H':
        return String(hours)
      case 'mm':
        return String(minutes).padStart(2, '0')
      case 'm':
        return String(minutes)
      case 'ss':
        return String(seconds).padStart(2, '0')
      case 's':
        return String(seconds)
      default:
        return token
    }
  })
}

export function resolveDynamicDateTokens(text: string, referenceDate?: Date): string {
  if (!text.includes('{{now')) return text
  const baseDate = referenceDate ?? new Date()
  if (Number.isNaN(baseDate.getTime())) return text

  return text.replace(
    DYNAMIC_DATE_TOKEN_REGEX,
    (fullMatch, offsetAmountStr?: string, offsetUnit?: DateOffsetUnit, customFormat?: string) => {
      let targetDate = baseDate
      if (offsetAmountStr && offsetUnit) {
        const amount = Number.parseInt(offsetAmountStr, 10)
        if (!Number.isFinite(amount)) return fullMatch
        targetDate = addDateOffset(baseDate, amount, offsetUnit)
      }

      if (customFormat !== undefined) {
        if (customFormat.trim().length === 0) return fullMatch
        FORMAT_PART_REGEX.lastIndex = 0
        if (!FORMAT_PART_REGEX.test(customFormat)) return fullMatch
        return formatDateWithPattern(targetDate, customFormat)
      }

      return formatDateWithPattern(targetDate, DEFAULT_DYNAMIC_DATE_FORMAT)
    },
  )
}

export function buildDynamicDateToken(offsetDays = 0, includeTime = false): string {
  const offsetPart = offsetDays === 0 ? '' : offsetDays > 0 ? `+${offsetDays}d` : `${offsetDays}d`
  const formatPart = includeTime ? `|${DEFAULT_DYNAMIC_DATETIME_FORMAT}` : ''
  return `{{now${offsetPart}${formatPart}}}`
}
