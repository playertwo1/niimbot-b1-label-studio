import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDateOffset, buildDynamicDateToken, formatDateWithPattern, resolveDynamicDateTokens } from '../src/lib/label-dates.ts'
import { applyVariables } from '../src/lib/canvas-utils.ts'
import { starterTemplates } from '../src/data/starter-templates.ts'

test('resolveDynamicDateTokens evaluates {{now}}, signed offsets, and custom formats deterministically', () => {
  const ref = new Date(2026, 2, 15, 9, 5, 42) // 15/03/2026 09:05:42

  assert.equal(resolveDynamicDateTokens('{{now}}', ref), '15/03/2026')
  assert.equal(resolveDynamicDateTokens('{{now+7d}}', ref), '22/03/2026')
  assert.equal(resolveDynamicDateTokens('{{now+30d}}', ref), '14/04/2026')
  assert.equal(resolveDynamicDateTokens('{{now-1d}}', ref), '14/03/2026')
  assert.equal(resolveDynamicDateTokens('{{now+2w}}', ref), '29/03/2026')
  assert.equal(resolveDynamicDateTokens('{{now+1M}}', ref), '15/04/2026')
  assert.equal(resolveDynamicDateTokens('{{now+1y}}', ref), '15/03/2027')
  assert.equal(resolveDynamicDateTokens('{{now|DD/MM/YYYY HH:mm}}', ref), '15/03/2026 09:05')
  assert.equal(resolveDynamicDateTokens('{{now|YYYY-MM-DD HH:mm:ss}}', ref), '2026-03-15 09:05:42')
  assert.equal(resolveDynamicDateTokens('{{now+7d|DD/MM/YY}}', ref), '22/03/26')
  assert.equal(resolveDynamicDateTokens('{{now+30m|HH:mm}}', ref), '09:35')
})

test('addDateOffset clamps month-end and leap-year transitions cleanly', () => {
  // Non-leap year: Jan 31, 2025 + 1M -> Feb 28, 2025
  assert.equal(formatDateWithPattern(addDateOffset(new Date(2025, 0, 31), 1, 'M'), 'DD/MM/YYYY'), '28/02/2025')
  // Leap year: Jan 31, 2024 + 1M -> Feb 29, 2024
  assert.equal(formatDateWithPattern(addDateOffset(new Date(2024, 0, 31), 1, 'M'), 'DD/MM/YYYY'), '29/02/2024')
  // Leap day + 1y -> Feb 28, 2025
  assert.equal(formatDateWithPattern(addDateOffset(new Date(2024, 1, 29), 1, 'y'), 'DD/MM/YYYY'), '28/02/2025')
})

test('resolveDynamicDateTokens leaves invalid or non-date tokens intact', () => {
  const ref = new Date(2026, 5, 1, 14, 30, 0)
  assert.equal(
    resolveDynamicDateTokens('{{produto}} {{now+abc}} {{now+1x}} {{now|invalid}}', ref),
    '{{produto}} {{now+abc}} {{now+1x}} {{now|invalid}}'
  )
})

test('applyVariables resolves static variables and nested dynamic date tokens using referenceDate', () => {
  const ref = new Date(2026, 9, 20, 18, 7, 0) // 20/10/2026 18:07
  const rendered = applyVariables(
    'ITEM: {{produto}} | FAB: {{now}} | VAL: {{validade}}',
    { produto: 'Marmita Fit', validade: '{{now+30d}}' },
    ref
  )
  assert.equal(rendered, 'ITEM: Marmita Fit | FAB: 20/10/2026 | VAL: 19/11/2026')
})

test('buildDynamicDateToken constructs canonical tokens for default and custom offsets/time', () => {
  assert.equal(buildDynamicDateToken(), '{{now}}')
  assert.equal(buildDynamicDateToken(7, false), '{{now+7d}}')
  assert.equal(buildDynamicDateToken(-2, false), '{{now-2d}}')
  assert.equal(buildDynamicDateToken(0, true), '{{now|DD/MM/YYYY HH:mm}}')
  assert.equal(buildDynamicDateToken(30, false), '{{now+30d}}')
  assert.equal(buildDynamicDateToken(30, true), '{{now+30d|DD/MM/YYYY HH:mm}}')
})

test('starter-frozen template uses dynamic print-time date tokens for preparo and validade', () => {
  const frozen = starterTemplates.find((tpl) => tpl.id === 'starter-frozen')
  assert.ok(frozen, 'Expected starter-frozen template in starterTemplates')
  const serialized = JSON.stringify(frozen)
  assert.match(serialized, /PREPARO: \{\{now\}\}/)
  assert.match(serialized, /VALIDADE: \{\{now\+30d\}\}/)
})
