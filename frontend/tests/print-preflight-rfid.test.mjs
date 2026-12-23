import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  createPrintPreflightContext,
  getPrintPreflightWarnings,
  getRfidPreflightWarnings,
  hasRfidDimensionMismatch,
} from '../src/lib/print-preflight.ts'
import { formatInlineCustomProfileId, getProfileById } from '../src/types/label.ts'

test('getRfidPreflightWarnings emits dimension mismatch warning when roll differs from profile', () => {
  const warnings = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 40, paperHeightMm: 20, remainingPaper: 50 },
    requestedLabelCount: 1,
  })
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /40×20 mm/)
  assert.match(warnings[0], /50×30 mm/)
})

test('hasRfidDimensionMismatch accepts direct match, rotated match, and 0.5mm tolerance boundary', () => {
  const profile50x30 = getProfileById('simple-50x30')

  // Exact match
  assert.equal(hasRfidDimensionMismatch(profile50x30, { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30 }), false)
  // Rotated match (30x50 vs 50x30)
  assert.equal(hasRfidDimensionMismatch(profile50x30, { tagPresent: true, paperWidthMm: 30, paperHeightMm: 50 }), false)
  // Within 0.5 mm tolerance boundary
  assert.equal(hasRfidDimensionMismatch(profile50x30, { tagPresent: true, paperWidthMm: 50.5, paperHeightMm: 29.5 }), false)
  // Outside 0.5 mm tolerance boundary
  assert.equal(hasRfidDimensionMismatch(profile50x30, { tagPresent: true, paperWidthMm: 50.6, paperHeightMm: 30 }), true)
  // Missing tag -> never a mismatch
  assert.equal(hasRfidDimensionMismatch(profile50x30, { tagPresent: false, paperWidthMm: 40, paperHeightMm: 20 }), false)
})

test('getRfidPreflightWarnings notes composite layout for double/cable profiles', () => {
  const cableProfile = getProfileById('cable-40x30')
  const warnings = getRfidPreflightWarnings({
    profileId: cableProfile.id,
    labelProfile: cableProfile,
    rfid: { tagPresent: true, paperWidthMm: 40, paperHeightMm: 20, remainingPaper: 20 },
    requestedLabelCount: 1,
  })
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /perfil composto/i)
})

test('getRfidPreflightWarnings flags single and batch supply shortfalls and ignores exact/sufficient counts', () => {
  // Single shortfall: 10 requested, 8 remaining
  const singleShortfall = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 8 },
    requestedLabelCount: 10,
  })
  assert.equal(singleShortfall.length, 1)
  assert.match(singleShortfall[0], /10 etiquetas/)
  assert.match(singleShortfall[0], /8 restantes/)

  // Batch shortfall with 0 remaining
  const zeroRemaining = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 0 },
    requestedLabelCount: 15,
  })
  assert.equal(zeroRemaining.length, 1)
  assert.match(zeroRemaining[0], /0 etiquetas restantes/)

  // Exact match: 8 requested, 8 remaining -> no warning
  const exactSupply = getRfidPreflightWarnings({
    profileId: 'simple-50x30',
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 8 },
    requestedLabelCount: 8,
  })
  assert.deepEqual(exactSupply, [])
})

test('createPrintPreflightContext and getPrintPreflightWarnings remain backward-compatible when RFID is omitted', () => {
  const profile40x30Id = formatInlineCustomProfileId(40, 30, 'top', 1)
  const ctx = createPrintPreflightContext({
    canvasJson: null,
    printDirection: 'top',
    profileId: profile40x30Id,
  })
  assert.deepEqual(ctx.getWarnings({ bitmap: null, bitmapWidth: 0, bitmapHeight: 0 }), [])

  const withRfid = getPrintPreflightWarnings({
    canvasJson: null,
    printDirection: 'top',
    profileId: profile40x30Id,
    bitmap: null,
    bitmapWidth: 0,
    bitmapHeight: 0,
    rfid: { tagPresent: true, paperWidthMm: 50, paperHeightMm: 30, remainingPaper: 2 },
    requestedLabelCount: 5,
  })
  assert.equal(withRfid.length, 2)
})

test('PrinterPanel inline variant and PrintDialog wire RFID dimensions, refresh, and guarded inline apply-size', async () => {
  const [printerSrc, printDialogSrc] = await Promise.all([
    readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(printerSrc, /data-testid="inline-printer-rfid-size"/)
  assert.match(printerSrc, /data-testid="inline-refresh-rfid-btn"/)
  assert.match(printerSrc, /isSupplyInsufficient/)
  assert.match(printDialogSrc, /data-testid="print-dialog-apply-rfid-size-btn"/)
  assert.match(printDialogSrc, /!bitmapLocked &&[\s\S]*?labelProfile\.type === 'simple'/)
})
