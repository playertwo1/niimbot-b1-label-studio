import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/label-dates.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const {
  addDaysToCalendarDate,
  calculateDateFields,
  formatCalendarDate,
  formatCalendarDateToIso,
  getDaysInMonth,
  isLeapYear,
  isValidCalendarDate,
  parseFormattedDate,
  parseIsoDate,
  validateDateFieldsOptions,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('critério de aceite: data-base 28/02/2028 com prazo de 1 dia produz 29/02/2028 (ano bissexto)', () => {
  const base = { year: 2028, month: 2, day: 28 }
  assert.equal(isLeapYear(2028), true)
  assert.equal(getDaysInMonth(2028, 2), 29)

  const result = addDaysToCalendarDate(base, 1)
  assert.equal(result.year, 2028)
  assert.equal(result.month, 2)
  assert.equal(result.day, 29)
  assert.equal(formatCalendarDate(result), '29/02/2028')
})

test('ano comum: data-base 28/02/2029 com prazo de 1 dia produz 01/03/2029', () => {
  const base = { year: 2029, month: 2, day: 28 }
  assert.equal(isLeapYear(2029), false)
  assert.equal(getDaysInMonth(2029, 2), 28)

  const result = addDaysToCalendarDate(base, 1)
  assert.equal(result.year, 2029)
  assert.equal(result.month, 3)
  assert.equal(result.day, 1)
  assert.equal(formatCalendarDate(result), '01/03/2029')
})

test('virada de ano e prazos longos calculam calendário com exatidão', () => {
  const base = { year: 2026, month: 12, day: 31 }
  const nextDay = addDaysToCalendarDate(base, 1)
  assert.equal(formatCalendarDate(nextDay), '01/01/2027')

  // Prazo de 365 dias a partir de 01/01/2026 (ano comum)
  const baseJan = { year: 2026, month: 1, day: 1 }
  const oneYear = addDaysToCalendarDate(baseJan, 365)
  assert.equal(formatCalendarDate(oneYear), '01/01/2027')
})

test('prazo zero produz a mesma data da base', () => {
  const base = { year: 2026, month: 10, day: 26 }
  const sameDay = addDaysToCalendarDate(base, 0)
  assert.deepEqual(sameDay, base)
  assert.equal(formatCalendarDate(sameDay), '26/10/2026')
})

test('validação bloqueia datas inexistentes no calendário e prazos negativos', () => {
  // 29 de fevereiro em ano não bissexto
  assert.equal(isValidCalendarDate(2027, 2, 29), false)
  // 31 de abril (abril tem 30 dias)
  assert.equal(isValidCalendarDate(2026, 4, 31), false)
  // Mês 13
  assert.equal(isValidCalendarDate(2026, 13, 1), false)

  // Opções com prazo negativo
  const v = validateDateFieldsOptions({
    baseDate: { year: 2026, month: 10, day: 26 },
    targetBaseVar: 'fab',
    includeExpiry: true,
    expiryDays: -5,
    targetExpiryVar: 'val',
  })
  assert.equal(v.valid, false)
  assert.ok(v.errors.some(e => e.includes('negativo')))
})

test('parse e formatação entre ISO e formato nacional dd/MM/aaaa', () => {
  const parsed = parseIsoDate('2028-02-29')
  assert.ok(parsed)
  assert.equal(formatCalendarDate(parsed), '29/02/2028')
  assert.equal(formatCalendarDateToIso(parsed), '2028-02-29')

  const parsedBR = parseFormattedDate('15/08/2026')
  assert.ok(parsedBR)
  assert.equal(parsedBR.year, 2026)
  assert.equal(parsedBR.month, 8)
  assert.equal(parsedBR.day, 15)
})

test('calculateDateFields gera campos de fabricação, validade e revisão com fuso exibido', () => {
  const res = calculateDateFields({
    baseDate: { year: 2026, month: 10, day: 26 },
    targetBaseVar: 'fab',
    includeExpiry: true,
    expiryDays: 90,
    targetExpiryVar: 'val',
    includeReview: true,
    reviewDays: 180,
    targetReviewVar: 'rev',
  })

  assert.equal(res.baseDateFormatted, '26/10/2026')
  assert.equal(res.expiryDateFormatted, '24/01/2027')
  assert.equal(res.reviewDateFormatted, '24/04/2027')
  assert.ok(typeof res.timeZone === 'string' && res.timeZone.length > 0)
})
