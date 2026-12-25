import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createDynamicCodeImageCache } from '../src/lib/dynamic-code-image-cache.ts'

test('createDynamicCodeImageCache deduplicates in-flight loads, caches hits, evicts LRU, and never caches errors', async () => {
  const cache = createDynamicCodeImageCache(2)
  let loadCalls = 0
  let resolveFirst
  const firstPromise = new Promise((resolve) => {
    resolveFirst = resolve
  })

  const keyA = { type: 'qr', content: 'A', width: 100, height: 100, errorCorrectionLevel: 'M' }
  const keyB = { type: 'qr', content: 'B', width: 100, height: 100, errorCorrectionLevel: 'M' }
  const keyC = {
    type: 'barcode',
    content: 'C',
    width: 140,
    height: 60,
    format: 'CODE128',
    displayValue: true,
  }
  const keyErr = { type: 'qr', content: 'ERR', width: 100, height: 100 }
  const keyStale = { type: 'qr', content: 'STALE', width: 100, height: 100 }

  const loaderA = () => {
    loadCalls += 1
    return firstPromise
  }

  // Two concurrent requests for the same key share one in-flight loader
  const p1 = cache.getOrCreate(keyA, loaderA)
  const p2 = cache.getOrCreate(keyA, loaderA)
  assert.equal(loadCalls, 1)
  resolveFirst({ id: 'img-A' })
  const [img1, img2] = await Promise.all([p1, p2])
  assert.equal(img1, img2)
  assert.equal(cache.size(), 1)
  assert.equal(cache.has(keyA), true)

  // Cached hit does not re-run loader
  const img3 = await cache.getOrCreate(keyA, () => {
    loadCalls += 1
    return Promise.resolve({ id: 'img-A-dup' })
  })
  assert.equal(img3, img1)
  assert.equal(loadCalls, 1)

  // Load B and touch A so B becomes least recently used
  await cache.getOrCreate(keyB, async () => {
    loadCalls += 1
    return { id: 'img-B' }
  })
  await cache.getOrCreate(keyA, async () => {
    loadCalls += 1
    return { id: 'should-not-run' }
  })

  // Load C -> evicts B, keeps A and C
  await cache.getOrCreate(keyC, async () => {
    loadCalls += 1
    return { id: 'img-C' }
  })
  assert.equal(cache.size(), 2)
  assert.equal(cache.has(keyA), true)
  assert.equal(cache.has(keyB), false)
  assert.equal(cache.has(keyC), true)

  // A is still cached; B must reload
  let bReloaded = false
  await cache.getOrCreate(keyA, async () => {
    throw new Error('A should still be cached')
  })
  await cache.getOrCreate(keyB, async () => {
    bReloaded = true
    return { id: 'img-B-2' }
  })
  assert.equal(bReloaded, true)

  // Failed loads are not cached
  let failAttempts = 0
  await assert.rejects(
    cache.getOrCreate(keyErr, async () => {
      failAttempts += 1
      throw new Error('boom')
    }),
    /boom/
  )
  const recovered = await cache.getOrCreate(keyErr, async () => {
    failAttempts += 1
    return { id: 'img-ERR-ok' }
  })
  assert.equal(failAttempts, 2)
  assert.deepEqual(recovered, { id: 'img-ERR-ok' })

  // clear() drops entries and prevents stale in-flight loads from repopulating
  let resolveStale
  const stalePromise = cache.getOrCreate(
    keyStale,
    () =>
      new Promise((resolve) => {
        resolveStale = resolve
      })
  )
  cache.clear()
  assert.equal(cache.size(), 0)
  resolveStale({ id: 'stale-img' })
  await stalePromise
  assert.equal(cache.size(), 0)
})

test('renderStageWithVariables reuses measurement canvas, indexes text configs via Map, caches dynamic codes, and avoids redundant batchDraw', async () => {
  const src = await readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8')

  assert.match(src, /textMeasureCtxRef/)
  assert.match(src, /dynamicCodeImageCacheRef\.current = createDynamicCodeImageCache<HTMLImageElement>\(\)/)
  assert.match(src, /dynamicCodeImageCacheRef\.current\?\.clear\(\)/)

  const renderFnMatch = src.match(/const renderStageWithVariables = useCallback\([\s\S]*?\n {4}\},\s*\[/)
  assert.ok(renderFnMatch, 'expected renderStageWithVariables in LabelCanvas.tsx')
  const renderFn = renderFnMatch[0]

  assert.match(renderFn, /textConfigById\.get\(/)
  assert.match(renderFn, /dynamicCodeImageCacheRef\.current!\.getOrCreate\(/)
  assert.doesNotMatch(renderFn, /stage\.batchDraw\(\)/)
  assert.match(renderFn, /if \(!textMeasureCtxRef\.current && typeof document !== 'undefined'\)/)
})
