import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CURATED_ICONS } from '../src/data/curated-icons.ts'
import { ICONS } from '../src/data/icon-list.ts'
import {
  buildCuratedSearchIndex,
  buildVirtualCuratedIconLayout,
  buildVirtualIconLayout,
  filterCuratedIcons,
  getCuratedColumnCount,
  getLibraryColumnCount,
  getVisibleRowRange,
  groupIconsByCategory,
} from '../src/lib/icon-virtualizer.ts'
import { normalizeSearch } from '../src/lib/search-text.ts'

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

test('getCuratedColumnCount matches responsive grid breakpoints for sm, md, and lg', () => {
  assert.equal(getCuratedColumnCount(360, 'sm'), 3)
  assert.equal(getCuratedColumnCount(640, 'sm'), 5)
  assert.equal(getCuratedColumnCount(768, 'sm'), 8)
  assert.equal(getCuratedColumnCount(1024, 'sm'), 10)

  assert.equal(getCuratedColumnCount(360, 'md'), 2)
  assert.equal(getCuratedColumnCount(640, 'md'), 4)
  assert.equal(getCuratedColumnCount(768, 'md'), 6)
  assert.equal(getCuratedColumnCount(1024, 'md'), 8)

  assert.equal(getCuratedColumnCount(360, 'lg'), 2)
  assert.equal(getCuratedColumnCount(640, 'lg'), 3)
  assert.equal(getCuratedColumnCount(768, 'lg'), 4)
  assert.equal(getCuratedColumnCount(1024, 'lg'), 5)
})

test('buildVirtualCuratedIconLayout and getVisibleRowRange window all 514 curated icons', () => {
  for (const gridSize of ['sm', 'md', 'lg']) {
    const layout = buildVirtualCuratedIconLayout(CURATED_ICONS, 1120, gridSize)
    const flattened = layout.rows.flatMap((row) => row.items)

    assert.equal(flattened.length, CURATED_ICONS.length)
    assert.equal(flattened[0].id, CURATED_ICONS[0].id)
    assert.equal(flattened[flattened.length - 1].id, CURATED_ICONS[CURATED_ICONS.length - 1].id)
    assert.ok(layout.totalHeight > 520)

    for (let i = 1; i < layout.rows.length; i++) {
      const prev = layout.rows[i - 1]
      const curr = layout.rows[i]
      assert.equal(curr.top, prev.top + prev.height)
    }

    const topRange = getVisibleRowRange(layout.rows, 0, 520, 3)
    const visibleRows = layout.rows.slice(topRange.startIndex, topRange.endIndex + 1)
    const mountedIcons = visibleRows.reduce((sum, row) => sum + row.items.length, 0)
    assert.ok(mountedIcons > 0 && mountedIcons < CURATED_ICONS.length / 2, `expected bounded curated window for ${gridSize}, got ${mountedIcons}`)

    const bottomRange = getVisibleRowRange(layout.rows, layout.totalHeight - 520, 520, 3)
    assert.equal(bottomRange.endIndex, layout.rows.length - 1)
    assert.ok(bottomRange.startIndex > 0)
  }

  const emptyLayout = buildVirtualCuratedIconLayout([], 1120, 'md')
  assert.equal(emptyLayout.rows.length, 0)
  assert.equal(emptyLayout.totalHeight, 0)
  assert.deepEqual(getVisibleRowRange(emptyLayout.rows, 0, 520, 3), { startIndex: 0, endIndex: -1 })
})

test('filterCuratedIcons matches unindexed normalizeSearch behavior across all 514 curated icons', () => {
  const index = buildCuratedSearchIndex(CURATED_ICONS)

  const legacyFilter = (query, category) => {
    const q = normalizeSearch(query)
    return CURATED_ICONS.filter((icon) => {
      if (category && icon.category !== category) return false
      if (!q) return true
      return (
        normalizeSearch(icon.name).includes(q) ||
        normalizeSearch(icon.category).includes(q) ||
        icon.keywords.some((k) => normalizeSearch(k).includes(q))
      )
    })
  }

  const cases = [
    ['', null],
    ['   ', null],
    ['cafe', null],
    ['CAFÉ', null],
    ['comemoracao', null],
    ['Comemoração', null],
    ['eletronicos', null],
    ['saúde', null],
    ['lapis', null],
    ['LÁPIS', null],
    ['tesoura', 'Escritório'],
    ['cafe', 'Cozinha'],
    ['cafe', 'Oficina'],
    ['nao-existe-termo-xyz', null],
  ]

  for (const [query, category] of cases) {
    const actual = filterCuratedIcons(index, query, category).map((icon) => icon.id)
    const expected = legacyFilter(query, category).map((icon) => icon.id)
    assert.deepEqual(actual, expected, `mismatch for query="${query}" category="${category}"`)
  }

  // Verify field boundaries are preserved (no false cross-field matches)
  const crossField = filterCuratedIcons(index, 'xicaracozinha', null)
  assert.deepEqual(crossField, [])
})
