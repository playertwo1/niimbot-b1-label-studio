import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ICONS } from '../src/data/icon-list.ts'
import {
  buildVirtualIconLayout,
  getLibraryColumnCount,
  getVisibleRowRange,
  groupIconsByCategory,
} from '../src/lib/icon-virtualizer.ts'

test('buildVirtualIconLayout flattens all 1,483 library icons with accurate category offsets', () => {
  const groups = groupIconsByCategory(ICONS)
  const layout = buildVirtualIconLayout(groups, 820, 'md')

  let iconCount = 0
  let headerCount = 0
  for (const row of layout.rows) {
    if (row.type === 'header') {
      headerCount += 1
      assert.equal(layout.categoryOffsets.get(row.category), row.top)
    } else {
      iconCount += row.items.length
      assert.ok(row.items.length <= layout.columnCount)
    }
  }

  assert.equal(headerCount, groups.length)
  assert.equal(iconCount, ICONS.length)
  assert.ok(layout.totalHeight > 5000, 'full 1,483-icon virtual height should span many viewports')
})

test('getVisibleRowRange mounts only viewport rows plus overscan instead of all 1,483 icons', () => {
  const groups = groupIconsByCategory(ICONS)
  const layout = buildVirtualIconLayout(groups, 820, 'md')
  const { startIndex, endIndex } = getVisibleRowRange(layout.rows, 0, 520, 3)

  const visibleRows = layout.rows.slice(startIndex, endIndex + 1)
  const mountedIcons = visibleRows.reduce(
    (sum, row) => sum + (row.type === 'icons' ? row.items.length : 0),
    0
  )

  assert.ok(visibleRows.length > 0 && visibleRows.length < 25, `unexpected visible row count: ${visibleRows.length}`)
  assert.ok(mountedIcons > 0 && mountedIcons < 200, `expected <200 mounted icons, got ${mountedIcons}`)

  // Jumping to the last category places its header in the visible window
  const lastCategory = groups[groups.length - 1].category
  const targetOffset = layout.categoryOffsets.get(lastCategory)
  assert.equal(typeof targetOffset, 'number')

  const jumpedRange = getVisibleRowRange(layout.rows, targetOffset, 520, 3)
  const jumpedRows = layout.rows.slice(jumpedRange.startIndex, jumpedRange.endIndex + 1)
  assert.equal(
    jumpedRows.some((row) => row.type === 'header' && row.category === lastCategory),
    true,
    `expected category header "${lastCategory}" to be visible after jumping to offset ${targetOffset}`
  )
})

test('getLibraryColumnCount adapts to sm, md, and lg grid sizes', () => {
  const smCols = getLibraryColumnCount(820, 'sm')
  const mdCols = getLibraryColumnCount(820, 'md')
  const lgCols = getLibraryColumnCount(820, 'lg')

  assert.ok(smCols > mdCols, `expected sm (${smCols}) > md (${mdCols})`)
  assert.ok(mdCols > lgCols, `expected md (${mdCols}) > lg (${lgCols})`)
})
