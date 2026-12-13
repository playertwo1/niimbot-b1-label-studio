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

test('virtualizer handles 5,000 synthetic icons with fast search and bounded navigation window', () => {
  const categories = 50
  const perCategory = 100
  const syntheticIcons = []
  for (let c = 0; c < categories; c++) {
    const category = `Category_${String(c).padStart(2, '0')}`
    for (let i = 0; i < perCategory; i++) {
      const idx = c * perCategory + i
      const suffix = idx % 250 === 0 ? '_needle' : ''
      syntheticIcons.push({
        filename: `${category}_icon_${idx}${suffix}.png`,
        category,
        name: `${category}_icon_${idx}${suffix}`,
      })
    }
  }

  const t0 = performance.now()
  const allGroups = groupIconsByCategory(syntheticIcons)
  const fullLayout = buildVirtualIconLayout(allGroups, 820, 'md')
  const topRange = getVisibleRowRange(fullLayout.rows, 0, 520, 3)

  // Navigate to a distant category near the end of the catalog
  const targetCategory = 'Category_45'
  const targetOffset = fullLayout.categoryOffsets.get(targetCategory)
  assert.equal(typeof targetOffset, 'number')
  const jumpedRange = getVisibleRowRange(fullLayout.rows, targetOffset, 520, 3)

  // Search filtering across 5,000 icons
  const query = 'needle'
  const filtered = syntheticIcons.filter((icon) => icon.name.toLowerCase().includes(query))
  const filteredGroups = groupIconsByCategory(filtered)
  const filteredLayout = buildVirtualIconLayout(filteredGroups, 820, 'md')
  const filteredRange = getVisibleRowRange(filteredLayout.rows, 0, 520, 3)

  // Empty search result
  const emptyLayout = buildVirtualIconLayout(groupIconsByCategory([]), 820, 'md')
  const emptyRange = getVisibleRowRange(emptyLayout.rows, 0, 520, 3)
  const elapsedMs = performance.now() - t0

  const countMounted = (rows, range) =>
    range.endIndex < range.startIndex
      ? 0
      : rows
          .slice(range.startIndex, range.endIndex + 1)
          .reduce((sum, row) => sum + (row.type === 'icons' ? row.items.length : 0), 0)

  const topMounted = countMounted(fullLayout.rows, topRange)
  const jumpedRows = fullLayout.rows.slice(jumpedRange.startIndex, jumpedRange.endIndex + 1)

  assert.equal(allGroups.length, 50)
  assert.ok(topMounted > 0 && topMounted < 200, `expected <200 mounted icons out of 5,000, got ${topMounted}`)
  assert.equal(
    jumpedRows.some((row) => row.type === 'header' && row.category === targetCategory),
    true,
    `expected jumped header ${targetCategory} in visible rows`
  )
  assert.equal(filtered.length, 20)
  const filteredMounted = countMounted(filteredLayout.rows, filteredRange)
  assert.ok(filteredMounted > 0 && filteredMounted <= 20, `expected bounded mounted count in (0, 20], got ${filteredMounted}`)
  assert.equal(emptyLayout.totalHeight, 0)
  assert.deepEqual(emptyRange, { startIndex: 0, endIndex: -1 })
  assert.ok(elapsedMs < 500, `expected 5,000-icon layout+search+navigation under 500ms, took ${elapsedMs.toFixed(2)}ms`)
})
