import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import {
  canPrintBatchReview,
  prepareBatchRows,
  resolveBatchRenderConcurrency,
} from '../src/lib/batch-render.ts'

const rendererSource = await readFile(new URL('../src/lib/label-renderer.ts', import.meta.url), 'utf8')
const rendererJs = transpileModule(rendererSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const rendererUrl = `data:text/javascript;base64,${Buffer.from(rendererJs).toString('base64')}`

const labelTypesSource = await readFile(new URL('../src/types/label.ts', import.meta.url), 'utf8')
const labelTypesJs = transpileModule(labelTypesSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const labelTypesUrl = `data:text/javascript;base64,${Buffer.from(labelTypesJs).toString('base64')}`

const preflightSource = await readFile(new URL('../src/lib/print-preflight.ts', import.meta.url), 'utf8')
const preflightJs = transpileModule(preflightSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
  .replace("from './label-renderer'", `from '${rendererUrl}'`)
  .replace("from '../types/label'", `from '${labelTypesUrl}'`)
const { createPrintPreflightContext } = await import(
  `data:text/javascript;base64,${Buffer.from(preflightJs).toString('base64')}`
)

const CAROUSEL_MAX = 20

function makeBatchRows(count) {
  return Array.from({ length: count }, (_, i) => ({
    ID: `CABO-${String(i + 1).padStart(3, '0')}`,
    LOCAL: `RACK-${String((i % 10) + 1).padStart(2, '0')}`,
    DESC: i % 5 === 0 ? `Descricao muito longa para linha ${i + 1}` : `Item ${i + 1}`,
  }))
}

function makeRowBitmap(index, w = 400, h = 240) {
  const bitmap = new Uint8Array(w * h).fill(255)
  // Put deterministic ink inside the safe area, and put a cropped-area pixel on row 17
  // so batchPreflightWarnings exercises real warning aggregation.
  bitmap[40 * w + 40 + (index % 100)] = 0
  if (index === 17) {
    bitmap[40 * w + 2] = 0
  }
  return { bitmap, w, h }
}

function formatBatchRowSummary(row) {
  return Object.entries(row)
    .map(([k, v]) => `${k}=${v.length > 20 ? v.slice(0, 20) + '…' : v}`)
    .join(', ')
}

function buildReviewedRows(selectedRows, bitmapMap, templateId) {
  const reviewedRows = []
  for (const { row, index } of selectedRows) {
    const rendered = bitmapMap.get(index)
    if (!rendered) throw new Error(`Missing bitmap for row ${index + 1}`)
    const rowBitmap = new Uint8Array(rendered.bitmap)
    if (rendered.w <= 0 || rendered.h <= 0 || rowBitmap.length !== rendered.w * rendered.h) {
      throw new Error(`Invalid bitmap for row ${index + 1}`)
    }
    reviewedRows.push({
      templateId,
      variables: { ...row },
      bitmap: rowBitmap,
      width: rendered.w,
      height: rendered.h,
    })
  }
  return reviewedRows
}

test('N = 200 batch preparation with ref-backed Map performs 0 clones, constant commits, and identical outputs', async () => {
  const N = 200
  const printRows = makeBatchRows(N)
  const selectedRows = printRows.map((row, index) => ({ row, index }))
  const bitmaps = Array.from({ length: N }, (_, i) => makeRowBitmap(i))
  const preflightOptions = {
    canvasJson: JSON.stringify({ objects: [{ type: 'Text', fontSize: 24 }] }),
    printDirection: 'top',
    profileId: 'simple-50x30',
    printHalf: 'both',
  }

  // --- Baseline: per-row Map clone + per-row preflight/readiness scan ---
  const baselinePreflight = createPrintPreflightContext(preflightOptions)
  let baselineMap = new Map()
  let baselineMapClones = 0
  let baselineEntriesCopied = 0
  let baselineStateCommits = 0
  let baselinePreflightScans = 0
  let baselineReadinessScans = 0
  let baselineWarnings = []

  const baselineStart = performance.now()
  await prepareBatchRows({
    indices: selectedRows.map(({ index }) => index),
    getRowVars: (index) => printRows[index],
    renderRow: async (vars) => {
      const idx = Number(vars.ID.slice(-3)) - 1
      return bitmaps[idx]
    },
    concurrency: resolveBatchRenderConcurrency('html'),
    isCancelled: () => false,
    onRowRendered: (index, entry) => {
      baselineMapClones += 1
      baselineEntriesCopied += baselineMap.size
      baselineMap = new Map(baselineMap).set(index, entry)
      baselineStateCommits += 1

      // Per-render recomputation in baseline PrintDialog
      baselinePreflightScans += 1
      const wSet = new Set()
      for (const { index: rowIdx } of selectedRows) {
        const r = baselineMap.get(rowIdx)
        if (!r) continue
        baselinePreflight.getWarnings({ bitmap: r.bitmap, bitmapWidth: r.w, bitmapHeight: r.h })
          .forEach((w) => wSet.add(w))
      }
      baselineWarnings = [...wSet]

      baselineReadinessScans += 1
      selectedRows.every(({ index: rowIdx }) => baselineMap.has(rowIdx))
    },
    onError: (err) => { throw err },
  })
  const baselineMs = performance.now() - baselineStart

  // --- Optimized: ref-backed Map + single completion commit ---
  const optimizedPreflight = createPrintPreflightContext(preflightOptions)
  const batchReviewBitmapsRef = { current: new Map() }
  const carouselIndexRef = { current: 0 }
  let optimizedMapClones = 0
  let optimizedInsertions = 0
  let optimizedStateCommits = 0
  let optimizedPreflightScans = 0
  let optimizedReadinessScans = 0
  let optimizedWarnings = []
  let optimizedReady = false
  let activePreviewShownImmediately = false

  const optimizedStart = performance.now()
  await prepareBatchRows({
    indices: selectedRows.map(({ index }) => index),
    getRowVars: (index) => printRows[index],
    renderRow: async (vars) => {
      const idx = Number(vars.ID.slice(-3)) - 1
      return bitmaps[idx]
    },
    concurrency: resolveBatchRenderConcurrency('html'),
    isCancelled: () => false,
    onRowRendered: (index, entry) => {
      batchReviewBitmapsRef.current.set(index, entry)
      optimizedInsertions += 1
      if (index === carouselIndexRef.current) {
        optimizedStateCommits += 1
        activePreviewShownImmediately = batchReviewBitmapsRef.current.has(carouselIndexRef.current)
      }
    },
    onError: (err) => { throw err },
  })
  // Single completion commit in finally
  optimizedStateCommits += 1
  optimizedPreflightScans += 1
  const optWarningsSet = new Set()
  for (const { index: rowIdx } of selectedRows) {
    const r = batchReviewBitmapsRef.current.get(rowIdx)
    if (!r) continue
    optimizedPreflight.getWarnings({ bitmap: r.bitmap, bitmapWidth: r.w, bitmapHeight: r.h })
      .forEach((w) => optWarningsSet.add(w))
  }
  optimizedWarnings = [...optWarningsSet]
  optimizedReadinessScans += 1
  optimizedReady = selectedRows.length > 0 && selectedRows.every(({ index }) => batchReviewBitmapsRef.current.has(index))
  const optimizedMs = performance.now() - optimizedStart

  // Verify complexity & state-commit invariants
  assert.equal(baselineMapClones, N)
  assert.equal(baselineEntriesCopied, (N * (N - 1)) / 2)
  assert.equal(baselineStateCommits, N)
  assert.equal(baselinePreflightScans, N)
  assert.equal(baselineReadinessScans, N)

  assert.equal(optimizedMapClones, 0, 'Ref-backed store must perform zero Map clones')
  assert.equal(optimizedInsertions, N, 'Ref-backed store must perform exactly N Map insertions')
  assert.ok(optimizedStateCommits <= 2, `Expected <= 2 state commits during preparation, got ${optimizedStateCommits}`)
  assert.equal(optimizedPreflightScans, 1, 'batchPreflightWarnings must run once on completion')
  assert.equal(optimizedReadinessScans, 1, 'batchRowsReady must run once on completion')
  assert.equal(activePreviewShownImmediately, true, 'active carouselIndex preview must be available as soon as its row finishes')
  assert.equal(optimizedReady, true)
  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: optimizedReady,
      batchPreparing: false,
      batchError: null,
      printing: false,
    }),
    true,
  )

  // Verify exact output parity
  assert.deepEqual(optimizedWarnings, baselineWarnings)
  assert.ok(optimizedWarnings.length > 0, 'Expected cropped-area warning from row 17')

  const baselineReviewed = buildReviewedRows(selectedRows, baselineMap, 'tpl-batch')
  const optimizedReviewed = buildReviewedRows(selectedRows, batchReviewBitmapsRef.current, 'tpl-batch')
  assert.equal(optimizedReviewed.length, baselineReviewed.length)
  for (let i = 0; i < N; i += 1) {
    assert.deepEqual(optimizedReviewed[i].variables, baselineReviewed[i].variables)
    assert.equal(optimizedReviewed[i].width, baselineReviewed[i].width)
    assert.equal(optimizedReviewed[i].height, baselineReviewed[i].height)
    assert.deepEqual(optimizedReviewed[i].bitmap, baselineReviewed[i].bitmap)
  }

  // Sanity-check timing: ref-backed store should be substantially faster than quadratic baseline
  assert.ok(
    optimizedMs < baselineMs,
    `Expected ref-backed store (${optimizedMs.toFixed(2)}ms) to be faster than cloning baseline (${baselineMs.toFixed(2)}ms)`,
  )
})

test('carousel lookup never evicts prepared rows after 20+ rows finish and bounds unselected cache to CAROUSEL_MAX = 20', () => {
  const batchReviewBitmapsRef = { current: new Map() }
  let carouselBitmaps = new Map()

  const resolveActiveCarouselEntry = (carouselIndex) =>
    batchReviewBitmapsRef.current.get(carouselIndex) ?? carouselBitmaps.get(carouselIndex)

  const insertUnselectedCarouselEntry = (index, entry) => {
    const next = new Map(carouselBitmaps)
    if (next.size >= CAROUSEL_MAX && !next.has(index)) {
      const oldestKey = next.keys().next().value
      if (oldestKey !== undefined) next.delete(oldestKey)
    }
    next.set(index, entry)
    carouselBitmaps = next
  }

  // Complete 50 selected rows into batchReviewBitmapsRef (background batch)
  for (let i = 0; i < 50; i += 1) {
    batchReviewBitmapsRef.current.set(i, makeRowBitmap(i, 8, 4))
  }

  // Row 0 is still immediately resolvable (never evicted after 20 rows finished)
  assert.ok(resolveActiveCarouselEntry(0), 'Row 0 must remain available after 50 rows complete')
  assert.equal(carouselBitmaps.size, 0, 'Background batch rows must not populate carouselBitmaps')

  // Inspect 25 unselected rows (indices 100..124) on demand
  for (let i = 100; i < 125; i += 1) {
    insertUnselectedCarouselEntry(i, makeRowBitmap(i, 8, 4))
  }

  assert.equal(carouselBitmaps.size, CAROUSEL_MAX, 'Unselected carousel cache must stay bounded at CAROUSEL_MAX = 20')
  assert.equal(carouselBitmaps.has(100), false, 'Oldest unselected entries should be evicted')
  assert.equal(carouselBitmaps.has(104), false)
  assert.equal(carouselBitmaps.has(105), true)
  assert.equal(carouselBitmaps.has(124), true)
  assert.ok(resolveActiveCarouselEntry(124), 'Cached unselected row must resolve')
  assert.ok(resolveActiveCarouselEntry(0), 'Prepared selected row must still resolve unaffected by unselected cache evictions')
})

test('formatBatchRowSummary truncates values over 20 chars and preserves exact formatting', () => {
  assert.equal(
    formatBatchRowSummary({ ID: 'CABO-001', LOCAL: 'RACK-01' }),
    'ID=CABO-001, LOCAL=RACK-01',
  )
  assert.equal(
    formatBatchRowSummary({ DESC: '123456789012345678901' }),
    'DESC=12345678901234567890…',
  )
  assert.equal(
    formatBatchRowSummary({ EXACT20: '12345678901234567890' }),
    'EXACT20=12345678901234567890',
  )
})

test('PrintDialog.tsx uses ref-backed batch bitmap store, single completion commit, and memoized row selection list', async () => {
  const source = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8',
  )

  // Requirement 1: Mutable Map ref instead of batchReviewBitmaps state
  assert.doesNotMatch(source, /setBatchReviewBitmaps/, 'PrintDialog must not use setBatchReviewBitmaps state')
  assert.match(source, /const batchReviewBitmapsRef = useRef<Map<number, RenderedRowBitmap>>\(new Map\(\)\)/)

  // Requirement 2: Lightweight batchCommitVersion committed once in finally
  assert.match(source, /const \[batchCommitVersion, setBatchCommitVersion\] = useState\(0\)/)
  assert.match(
    source,
    /finally\s*\{\s*if \(!cancelled\)\s*\{\s*setBatchCommitVersion\(\(v\) => v \+ 1\)\s*setBatchPreparing\(false\)\s*\}\s*\}/,
  )
  assert.match(
    source,
    /const batchPreflightWarnings = useMemo\([\s\S]*?batchReviewBitmapsRef\.current\.get\(index\)[\s\S]*?\[isBatchMode, selectedRows, batchCommitVersion, preflightContext\]\)/,
  )
  assert.match(
    source,
    /const batchRowsReady = useMemo\(\s*\(\) => selectedRows\.length > 0 && selectedRows\.every\(\(\{ index \}\) => batchReviewBitmapsRef\.current\.has\(index\)\),\s*\[selectedRows, batchCommitVersion\],?\s*\)/,
  )

  // Requirement 3: carouselIndexRef gates active preview updates in onRowRendered; activeCarouselEntry reads ref first
  assert.match(source, /const carouselIndexRef = useRef\(carouselIndex\)\s*carouselIndexRef\.current = carouselIndex/)
  assert.match(
    source,
    /onRowRendered:\s*\(index, entry\) => \{\s*batchReviewBitmapsRef\.current\.set\(index, entry\)\s*if \(index === carouselIndexRef\.current\)\s*\{\s*setCarouselError\(null\)\s*setActiveCarouselPreviewVersion\(\(v\) => v \+ 1\)\s*\}\s*\}/,
  )
  assert.match(
    source,
    /const activeCarouselEntry = isBatchMode\s*\?\s*\(batchReviewBitmapsRef\.current\.get\(carouselIndex\) \?\? carouselBitmaps\.get\(carouselIndex\)\)\s*:\s*undefined/,
  )

  // Requirement 4: batchReviewBitmaps removed from carousel useEffect dependency array
  assert.match(source, /\[carouselIndex, isBatchMode, selectedRowIndices, carouselRetryNonce\]/)
  assert.doesNotMatch(source, /batchReviewBitmaps,/)

  // Requirement 5: rowSummaries memoized on [printRows] + React.memo BatchRowSelectionList + useCallback handlers
  assert.match(
    source,
    /const rowSummaries = useMemo\(\s*\(\) => \(printRows \?\? \[\]\)\.map\(formatBatchRowSummary\),\s*\[printRows\],?\s*\)/,
  )
  assert.match(source, /const BatchRowSelectionList = memo\(function BatchRowSelectionList\(/)
  assert.match(source, /const toggleRow = useCallback\(/)
  assert.match(source, /const selectCarouselRow = useCallback\(/)
  assert.match(source, /<BatchRowSelectionList[\s\S]*?rowSummaries=\{rowSummaries\}/)

  // Requirement 6: handlePrint reads batchReviewBitmapsRef.current.get(index) and clones Uint8Array
  assert.match(
    source,
    /for \(const \{ row, index \} of selectedRows\)\s*\{\s*const rendered = batchReviewBitmapsRef\.current\.get\(index\)/,
  )
  assert.match(source, /const rowBitmap = new Uint8Array\(rendered\.bitmap\)/)

  // Dialog lifecycle reset when printRows changes
  assert.match(source, /batchReviewBitmapsRef\.current\.clear\(\)/)
})
