import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  buildB1PreparedImageCacheKey,
  createB1PreparedImageCache,
  DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT,
  renderB1PreparedCanvas,
} from '../src/lib/b1-prepared-image-cache.ts'
import { processIconForB1 } from '../src/lib/icon-b1.ts'
import { prepareBatchRows } from '../src/lib/batch-render.ts'

function makeNode(overrides = {}) {
  return {
    src: 'data:image/png;base64,ICON_A',
    width: 64,
    height: 48,
    b1Preparation: {
      crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
      threshold: 140,
      thickening: 1,
    },
    ...overrides,
  }
}

function createFakeCanvas(rgbaStore) {
  let width = 0
  let height = 0
  let lastImageData = null
  let toDataUrlCalls = 0
  return {
    get width() {
      return width
    },
    set width(v) {
      width = v
    },
    get height() {
      return height
    },
    set height(v) {
      height = v
    },
    get lastImageData() {
      return lastImageData
    },
    get toDataUrlCalls() {
      return toDataUrlCalls
    },
    getContext(type) {
      if (type !== '2d') return null
      return {
        drawImage() {},
        getImageData() {
          return { data: rgbaStore, width, height }
        },
        putImageData(imgData) {
          lastImageData = imgData
        },
      }
    },
    toDataURL() {
      toDataUrlCalls += 1
      throw new Error('toDataURL must not be called for B1 prepared icon canvases')
    },
  }
}

test('buildB1PreparedImageCacheKey rounds dimensions and distinguishes src, crop, threshold, and thickening', () => {
  const base = makeNode({ width: 64.2, height: 47.8 })
  const sameRounded = makeNode({ width: 63.7, height: 48.4 })
  assert.equal(
    buildB1PreparedImageCacheKey(base),
    buildB1PreparedImageCacheKey(sameRounded),
    'dimensions that round to the same integer pixels must share a cache key'
  )

  const variants = [
    makeNode({ src: 'data:image/png;base64,ICON_B' }),
    makeNode({ width: 65 }),
    makeNode({ height: 49 }),
    makeNode({ b1Preparation: { ...base.b1Preparation, crop: { x: 0.2, y: 0.1, width: 0.8, height: 0.8 } } }),
    makeNode({ b1Preparation: { ...base.b1Preparation, threshold: 160 } }),
    makeNode({ b1Preparation: { ...base.b1Preparation, thickening: 2 } }),
  ]

  const baseKey = buildB1PreparedImageCacheKey(base)
  for (const variant of variants) {
    assert.notEqual(buildB1PreparedImageCacheKey(variant), baseKey)
  }
})

test('createB1PreparedImageCache supports hits, misses, LRU touch/eviction, error non-caching, and clear', async () => {
  assert.equal(DEFAULT_B1_PREPARED_IMAGE_CACHE_LIMIT, 32)
  let buildCount = 0
  const cache = createB1PreparedImageCache({
    maxEntries: 2,
    createCanvas: async (node) => {
      buildCount += 1
      return { tag: `${node.src}#${buildCount}` }
    },
  })

  const n1 = makeNode({ src: 'icon-1' })
  const n2 = makeNode({ src: 'icon-2' })
  const n3 = makeNode({ src: 'icon-3' })

  const c1 = await cache.getOrCreate(n1)
  const c1Hit = await cache.getOrCreate(n1)
  assert.strictEqual(c1, c1Hit, 'second lookup for same key must hit cache')
  assert.equal(buildCount, 1)

  const c2 = await cache.getOrCreate(n2)
  assert.equal(buildCount, 2)
  assert.equal(cache.size(), 2)

  // Touch n1 so n2 becomes least-recently-used
  assert.strictEqual(await cache.getOrCreate(n1), c1)

  // Adding n3 must evict n2, keeping n1 and n3
  const c3 = await cache.getOrCreate(n3)
  assert.equal(buildCount, 3)
  assert.equal(cache.size(), 2)
  assert.equal(cache.has(n1), true)
  assert.equal(cache.has(n2), false, 'least-recently-used entry n2 must be evicted')
  assert.equal(cache.has(n3), true)
  assert.strictEqual(await cache.getOrCreate(n3), c3)

  // Re-requesting evicted n2 rebuilds it
  const c2Rebuilt = await cache.getOrCreate(n2)
  assert.notStrictEqual(c2Rebuilt, c2)
  assert.equal(buildCount, 4)

  // clear() empties cache
  cache.clear()
  assert.equal(cache.size(), 0)
  assert.equal(cache.has(n2), false)

  // Errors are not cached
  let failOnce = true
  const errCache = createB1PreparedImageCache({
    maxEntries: 4,
    createCanvas: async () => {
      if (failOnce) {
        failOnce = false
        throw new Error('transient decode failure')
      }
      return { tag: 'recovered' }
    },
  })
  await assert.rejects(errCache.getOrCreate(n1), /transient decode failure/)
  assert.equal(errCache.size(), 0)
  const recovered = await errCache.getOrCreate(n1)
  assert.deepEqual(recovered, { tag: 'recovered' })
})

test('20-row batch with a B1-prepared icon calls processIconForB1 once, skips toDataURL, and yields identical 1-bit pixels', async () => {
  // Build a deterministic 8x8 RGBA icon (dark square in center on white background)
  const srcW = 8
  const srcH = 8
  const srcRgba = new Uint8ClampedArray(srcW * srcH * 4).fill(255)
  for (let y = 2; y < 6; y++) {
    for (let x = 2; x < 6; x++) {
      const idx = (y * srcW + x) * 4
      srcRgba[idx] = 0
      srcRgba[idx + 1] = 0
      srcRgba[idx + 2] = 0
      srcRgba[idx + 3] = 255
    }
  }

  let processCalls = 0
  const createdCanvases = []
  const iconNode = makeNode({
    width: 8,
    height: 8,
    b1Preparation: {
      crop: { x: 0, y: 0, width: 1, height: 1 },
      threshold: 128,
      thickening: 0,
    },
  })

  const cache = createB1PreparedImageCache({
    maxEntries: 32,
    createCanvas: (node) =>
      renderB1PreparedCanvas(node, {
        loadImage: async () => ({ naturalWidth: srcW, naturalHeight: srcH }),
        createCanvasElement: () => {
          const c = createFakeCanvas(srcRgba)
          createdCanvases.push(c)
          return c
        },
        processIcon: (src, w, h, opts) => {
          processCalls += 1
          return processIconForB1(src, w, h, opts)
        },
        createImageData: (data, width, height) => ({
          data: new Uint8ClampedArray(data),
          width,
          height,
        }),
      }),
  })

  const renderedRows = []
  await prepareBatchRows({
    indices: Array.from({ length: 20 }, (_, i) => i),
    getRowVars: (i) => ({ label: `ROW-${i + 1}` }),
    renderRow: async () => {
      const canvas = await cache.getOrCreate(iconNode)
      // Derive 1-bit bitmap directly from output canvas ImageData (same luminance formula as canvasTo1BitBitmap)
      const { data, width, height } = canvas.lastImageData
      const bitmap = new Uint8Array(width * height)
      for (let i = 0; i < width * height; i++) {
        const a = data[i * 4 + 3] / 255
        const luma = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
        const gray = luma * a + 255 * (1 - a)
        bitmap[i] = gray < 128 ? 0 : 255
      }
      return { bitmap, w: width, h: height }
    },
    concurrency: 1,
    isCancelled: () => false,
    onRowRendered: (index, entry) => renderedRows.push({ index, entry }),
    onError: (err) => {
      throw err
    },
  })

  assert.equal(renderedRows.length, 20)
  assert.equal(processCalls, 1, 'processIconForB1 must be called only once across all 20 rows')
  assert.ok(
    createdCanvases.every((c) => c.toDataUrlCalls === 0),
    'toDataURL must never be called when preparing B1 icon canvases'
  )

  // Verify byte-identical 1-bit bitmap against direct processIconForB1 output
  const directRaster = processIconForB1(srcRgba, srcW, srcH, {
    crop: iconNode.b1Preparation.crop,
    objectWidth: 8,
    objectHeight: 8,
    threshold: 128,
    thickening: 0,
  })
  for (const row of renderedRows) {
    assert.deepEqual(row.entry.bitmap, directRaster.bitmap)
  }

  // Verify LabelCanvas no longer calls toDataURL('image/png') for B1 preparation and uses rasterizeIconForB1
  const labelCanvasSrc = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(labelCanvasSrc, /outputCanvas\.toDataURL\(['"]image\/png['"]\)/)
  assert.match(labelCanvasSrc, /processIcon:\s*rasterizeIconForB1/)
})

test('createB1PreparedImageCache deduplicates concurrent in-flight builds and clamps sub-1px keys', async () => {
  assert.equal(
    buildB1PreparedImageCacheKey(makeNode({ width: 0, height: 0.2 })),
    buildB1PreparedImageCacheKey(makeNode({ width: 1, height: 1 }))
  )

  let resolveBuild
  const deferred = new Promise((resolve) => {
    resolveBuild = resolve
  })
  let buildCalls = 0
  const cache = createB1PreparedImageCache({
    maxEntries: 8,
    createCanvas: () => {
      buildCalls += 1
      return deferred
    },
  })

  const node = makeNode({ src: 'concurrent-icon' })
  const p1 = cache.getOrCreate(node)
  const p2 = cache.getOrCreate(node)
  assert.equal(buildCalls, 1)
  assert.strictEqual(p1, p2)

  const canvas = { tag: 'shared-canvas' }
  resolveBuild(canvas)
  const [r1, r2] = await Promise.all([p1, p2])
  assert.strictEqual(r1, canvas)
  assert.strictEqual(r2, canvas)
  assert.equal(cache.size(), 1)
})
