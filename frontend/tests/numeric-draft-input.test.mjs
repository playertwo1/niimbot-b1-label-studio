import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  clampNumericValue,
  formatNumericDraft,
  parseNumericDraft,
  resolveNumericDraftCommit,
  stepNumericDraft,
} from '../src/components/ui/NumericDraftInput.tsx'
import {
  clampBarcodeFontSize,
  MAX_BARCODE_FONT_SIZE,
  MIN_BARCODE_FONT_SIZE,
} from '../src/lib/canvas-utils.ts'
import {
  MAX_OFFSET_X_DOTS,
  MAX_OFFSET_Y_DOTS,
  MIN_OFFSET_X_DOTS,
  MIN_OFFSET_Y_DOTS,
} from '../src/types/material.ts'

test('parseNumericDraft accepts valid numbers and rejects intermediate or non-numeric drafts', () => {
  assert.equal(parseNumericDraft('20'), 20)
  assert.equal(parseNumericDraft('-12'), -12)
  assert.equal(parseNumericDraft(' 42 '), 42)
  assert.equal(parseNumericDraft('0'), 0)
  assert.equal(parseNumericDraft('-0'), 0)
  assert.equal(parseNumericDraft('12.5'), 12.5)
  assert.equal(parseNumericDraft('.5'), 0.5)

  assert.equal(parseNumericDraft(''), null)
  assert.equal(parseNumericDraft('   '), null)
  assert.equal(parseNumericDraft('-'), null)
  assert.equal(parseNumericDraft('+'), null)
  assert.equal(parseNumericDraft('.'), null)
  assert.equal(parseNumericDraft('abc'), null)
  assert.equal(parseNumericDraft('12px'), null)
  assert.equal(parseNumericDraft('--12'), null)
})

test('formatNumericDraft normalizes finite numbers and avoids negative zero', () => {
  assert.equal(formatNumericDraft(20), '20')
  assert.equal(formatNumericDraft(-12), '-12')
  assert.equal(formatNumericDraft(-0), '0')
  assert.equal(formatNumericDraft(Number.NaN), '')
})

test('resolveNumericDraftCommit supports multi-digit barcode font size with clampBarcodeFontSize', () => {
  const options = {
    min: MIN_BARCODE_FONT_SIZE,
    max: MAX_BARCODE_FONT_SIZE,
    allowNegative: false,
    normalize: clampBarcodeFontSize,
  }

  // Clearing to "" or typing invalid text reverts without committing
  assert.deepEqual(resolveNumericDraftCommit('', 12, options), {
    committed: 12,
    display: '12',
    changed: false,
  })
  assert.deepEqual(resolveNumericDraftCommit('abc', 12, options), {
    committed: 12,
    display: '12',
    changed: false,
  })

  // Typing "20" commits 20 cleanly
  assert.deepEqual(resolveNumericDraftCommit('20', 12, options), {
    committed: 20,
    display: '20',
    changed: true,
  })

  // Out-of-range values clamp to [8, 32] on commit
  assert.deepEqual(resolveNumericDraftCommit('4', 12, options), {
    committed: 8,
    display: '8',
    changed: true,
  })
  assert.deepEqual(resolveNumericDraftCommit('99', 12, options), {
    committed: 32,
    display: '32',
    changed: true,
  })
  // Already at max: syncs display back to "32" without firing redundant change
  assert.deepEqual(resolveNumericDraftCommit('99', 32, options), {
    committed: 32,
    display: '32',
    changed: false,
  })
})

test('resolveNumericDraftCommit handles negative material offsets and clamps to physical bounds', () => {
  const offsetXOptions = {
    min: MIN_OFFSET_X_DOTS,
    max: MAX_OFFSET_X_DOTS,
    allowNegative: true,
  }
  const offsetYOptions = {
    min: MIN_OFFSET_Y_DOTS,
    max: MAX_OFFSET_Y_DOTS,
    allowNegative: true,
  }

  // Standalone "-" reverts on commit without mutating
  assert.deepEqual(resolveNumericDraftCommit('-', 0, offsetXOptions), {
    committed: 0,
    display: '0',
    changed: false,
  })

  // Valid negative offset commits cleanly
  assert.deepEqual(resolveNumericDraftCommit('-12', 0, offsetXOptions), {
    committed: -12,
    display: '-12',
    changed: true,
  })

  // Out-of-range negative offsetX (-40) clamps to -32
  assert.deepEqual(resolveNumericDraftCommit('-40', 0, offsetXOptions), {
    committed: -32,
    display: '-32',
    changed: true,
  })

  // Valid offsetY (-40) stays -40 within [-64, 64], while -90 clamps to -64
  assert.deepEqual(resolveNumericDraftCommit('-40', 0, offsetYOptions), {
    committed: -40,
    display: '-40',
    changed: true,
  })
  assert.deepEqual(resolveNumericDraftCommit('-90', 0, offsetYOptions), {
    committed: -64,
    display: '-64',
    changed: true,
  })
})

test('clampNumericValue enforces allowNegative=false when min is omitted', () => {
  assert.equal(clampNumericValue(-15, { allowNegative: false }), 0)
  assert.equal(clampNumericValue(-15, { allowNegative: true }), -15)
  assert.equal(clampNumericValue(25, { allowNegative: false }), 25)
})

test('stepNumericDraft nudges with ArrowUp/ArrowDown and respects bounds and normalize', () => {
  const barcodeOptions = {
    min: MIN_BARCODE_FONT_SIZE,
    max: MAX_BARCODE_FONT_SIZE,
    allowNegative: false,
    normalize: clampBarcodeFontSize,
  }

  assert.equal(stepNumericDraft('12', 12, 1, 1, barcodeOptions), 13)
  assert.equal(stepNumericDraft('8', 8, -1, 1, barcodeOptions), 8)
  assert.equal(stepNumericDraft('32', 32, 1, 1, barcodeOptions), 32)
  // Falls back to committedValue when draft is empty or "-"
  assert.equal(stepNumericDraft('', 12, 1, 1, barcodeOptions), 13)
  assert.equal(
    stepNumericDraft('-', 0, -1, 1, {
      min: MIN_OFFSET_X_DOTS,
      max: MAX_OFFSET_X_DOTS,
      allowNegative: true,
    }),
    -1
  )
  // Handles fractional step without floating-point drift
  assert.equal(stepNumericDraft('0.1', 0.1, 1, 0.2), 0.3)
})

test('NumericDraftInput component implements draft buffering, Enter/blur commit, Escape stopPropagation, Arrow stepping, and external resync', async () => {
  const src = await readFile(
    new URL('../src/components/ui/NumericDraftInput.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /type="text"/)
  assert.match(src, /inputMode=\{inputMode\}/)
  assert.match(src, /inputMode = 'numeric'/)
  assert.match(src, /useEffect\(\(\) => \{\s*setDraft\(formattedValue\)\s*draftRef\.current = formattedValue\s*\}, \[formattedValue\]\)/)
  assert.match(src, /if \(e\.key === 'Enter'\)/)
  assert.match(src, /if \(e\.key === 'Escape'\)[\s\S]*?draftRef\.current !== formattedValue[\s\S]*?e\.stopPropagation\(\)[\s\S]*?revertDraft\(\)/)
  assert.match(src, /e\.key === 'ArrowUp' \|\| e\.key === 'ArrowDown'/)
  assert.match(src, /useImperativeHandle\(/)
})

test('PropertiesPanel migrates all numeric inputs to NumericDraftInput and disables barcode-font-size when caption is hidden', async () => {
  const src = await readFile(
    new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ NumericDraftInput \} from '\.\.\/ui\/NumericDraftInput'/)
  assert.doesNotMatch(src, /type="number"/, 'PropertiesPanel must not retain any raw type="number" inputs')

  const expectedNames = [
    'name="font-size"',
    'name="text-min-font-size"',
    'name="text-height"',
    'name="barcode-font-size"',
    'name={key}',
    'name="width"',
    'name="height"',
    'name="radius-x"',
    'name="radius-y"',
    'name="rotation"',
    'name="stroke-width"',
    'name="line-length"',
    'name="line-angle"',
  ]
  for (const nameAttr of expectedNames) {
    assert.ok(src.includes(nameAttr), `Expected PropertiesPanel to preserve ${nameAttr}`)
  }

  // All 15 JSX NumericDraftInput usages (including auto-fit-min-font-size; x/y share one .map, width and stroke-width each appear twice across mutually exclusive node branches)
  assert.equal((src.match(/<NumericDraftInput\b/g) ?? []).length, 15)

  // barcode-font-size passes disabled={!state.barcodeDisplayValue} and normalize={clampBarcodeFontSize}
  assert.match(
    src,
    /<NumericDraftInput[\s\S]*?name="barcode-font-size"[\s\S]*?normalize=\{clampBarcodeFontSize\}[\s\S]*?disabled=\{!state\.barcodeDisplayValue\}/
  )
})

test('MaterialSettingsModal migrates offsetX/offsetY to NumericDraftInput and commits pending drafts on save', async () => {
  const src = await readFile(
    new URL('../src/components/settings/MaterialSettingsModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(src, /import \{ NumericDraftInput, type NumericDraftInputHandle \} from '\.\.\/ui\/NumericDraftInput'/)
  assert.doesNotMatch(src, /type="number"/, 'MaterialSettingsModal must not retain any raw type="number" inputs')
  assert.equal((src.match(/<NumericDraftInput\b/g) ?? []).length, 2)
  assert.match(src, /offsetXInputRef\.current \? offsetXInputRef\.current\.commit\(\) : offsetX/)
  assert.match(src, /offsetYInputRef\.current \? offsetYInputRef\.current\.commit\(\) : offsetY/)
  assert.match(src, /id=\{offsetXId\}[\s\S]*?min=\{MIN_OFFSET_X_DOTS\}[\s\S]*?max=\{MAX_OFFSET_X_DOTS\}[\s\S]*?allowNegative/)
  assert.match(src, /id=\{offsetYId\}[\s\S]*?min=\{MIN_OFFSET_Y_DOTS\}[\s\S]*?max=\{MAX_OFFSET_Y_DOTS\}[\s\S]*?allowNegative/)
})

test('PrintDialog, PrintBasketModal, SequenceModal, and DateFieldsModal migrate numeric inputs to NumericDraftInput', async () => {
  const cases = [
    {
      path: '../src/components/printer/PrintDialog.tsx',
      count: 1,
      extraPatterns: [
        /quantityInputRef\.current \? quantityInputRef\.current\.commit\(\) : quantity/,
        /min=\{1\}[\s\S]*?max=\{99\}[\s\S]*?allowNegative=\{false\}[\s\S]*?normalize=\{Math\.floor\}/,
      ],
    },
    {
      path: '../src/components/printer/PrintBasketModal.tsx',
      count: 1,
      extraPatterns: [
        /min=\{1\}[\s\S]*?max=\{1000\}[\s\S]*?allowNegative=\{false\}[\s\S]*?normalize=\{Math\.floor\}[\s\S]*?onCommit=\{\(next\) => handleQuantityChange\(item\.id, next\)\}/,
      ],
    },
    {
      path: '../src/components/designer/SequenceModal.tsx',
      count: 4,
      extraPatterns: [
        /startInputRef\.current \? startInputRef\.current\.commit\(\) : start/,
        /stepInputRef\.current \? stepInputRef\.current\.commit\(\) : step/,
        /countInputRef\.current \? countInputRef\.current\.commit\(\) : count/,
        /minDigitsInputRef\.current \? minDigitsInputRef\.current\.commit\(\) : minDigits/,
      ],
    },
    {
      path: '../src/components/designer/DateFieldsModal.tsx',
      count: 2,
      extraPatterns: [
        /expiryDaysInputRef\.current \? expiryDaysInputRef\.current\.commit\(\) : expiryDays/,
        /reviewDaysInputRef\.current \? reviewDaysInputRef\.current\.commit\(\) : reviewDays/,
      ],
    },
  ]

  for (const { path, count, extraPatterns } of cases) {
    const src = await readFile(new URL(path, import.meta.url), 'utf8')
    assert.match(src, /import \{ NumericDraftInput/, `${path} must import NumericDraftInput`)
    assert.doesNotMatch(src, /type="number"/, `${path} must not retain any raw type="number" inputs`)
    assert.equal((src.match(/<NumericDraftInput\b/g) ?? []).length, count, `${path} expected ${count} NumericDraftInput(s)`)
    for (const pattern of extraPatterns) {
      assert.match(src, pattern, `${path} failed contract ${pattern}`)
    }
  }
})
