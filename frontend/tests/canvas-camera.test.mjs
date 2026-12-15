import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function loadTsModule(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
}

test('computeFitCamera fits simple-50x30 (400x240) on a 360px phone viewport with margins on all sides', async () => {
  const { computeFitCamera, labelToScreen } = await loadTsModule('../src/lib/canvas-camera.ts')
  // 360px screen minus 56px ToolSidebar = 304px canvas container width
  const viewport = { w: 304, h: 520 }
  const label = { w: 400, h: 240 }

  const cam = computeFitCamera(viewport, label)
  assert.ok(cam.scale >= 0.25 && cam.scale < 1, `Expected scaled-down fit zoom, got ${cam.scale}`)

  const topLeft = labelToScreen({ x: 0, y: 0 }, cam)
  const bottomRight = labelToScreen({ x: label.w, y: label.h }, cam)

  assert.ok(topLeft.x >= 12, `Expected left margin >= 12px, got ${topLeft.x}`)
  assert.ok(topLeft.y >= 12, `Expected top margin >= 12px, got ${topLeft.y}`)
  assert.ok(viewport.w - bottomRight.x >= 12, `Expected right margin >= 12px, got ${viewport.w - bottomRight.x}`)
  assert.ok(viewport.h - bottomRight.y >= 12, `Expected bottom margin >= 12px, got ${viewport.h - bottomRight.y}`)
  // Horizontally & vertically centered
  assert.ok(Math.abs(topLeft.x - (viewport.w - bottomRight.x)) < 0.01)
  assert.ok(Math.abs(topLeft.y - (viewport.h - bottomRight.y)) < 0.01)
})

test('computeFitCamera fits cable-40x30 (640x240) on a 768px tablet viewport with margins on all sides', async () => {
  const { computeFitCamera, labelToScreen } = await loadTsModule('../src/lib/canvas-camera.ts')
  // 768px screen minus 56px ToolSidebar = 712px canvas container width
  const viewport = { w: 712, h: 820 }
  const label = { w: 640, h: 240 }

  const cam = computeFitCamera(viewport, label)
  const topLeft = labelToScreen({ x: 0, y: 0 }, cam)
  const bottomRight = labelToScreen({ x: label.w, y: label.h }, cam)

  assert.ok(topLeft.x >= 16, `Expected left margin >= 16px, got ${topLeft.x}`)
  assert.ok(topLeft.y >= 16, `Expected top margin >= 16px, got ${topLeft.y}`)
  assert.ok(viewport.w - bottomRight.x >= 16, `Expected right margin >= 16px, got ${viewport.w - bottomRight.x}`)
  assert.ok(viewport.h - bottomRight.y >= 16, `Expected bottom margin >= 16px, got ${viewport.h - bottomRight.y}`)
})

test('zoomCameraAtPoint preserves the label point under the cursor across 25% to 800% zoom', async () => {
  const { zoomCameraAtPoint, screenToLabel, labelToScreen } = await loadTsModule('../src/lib/canvas-camera.ts')
  const initial = { scale: 1, x: 120, y: 80 }
  const anchor = { x: 260, y: 175 }
  const labelUnderCursorBefore = screenToLabel(anchor, initial)

  for (const targetScale of [0.25, 0.5, 2, 4, 8]) {
    const zoomed = zoomCameraAtPoint(initial, anchor, targetScale)
    assert.equal(zoomed.scale, targetScale)
    const screenAfter = labelToScreen(labelUnderCursorBefore, zoomed)
    assert.ok(Math.abs(screenAfter.x - anchor.x) < 1e-6)
    assert.ok(Math.abs(screenAfter.y - anchor.y) < 1e-6)
  }

  // Clamps out-of-range zoom values
  assert.equal(zoomCameraAtPoint(initial, anchor, 0.05).scale, 0.25)
  assert.equal(zoomCameraAtPoint(initial, anchor, 20).scale, 8)
})

test('pinchCamera zooms around initial midpoint while panning to current midpoint', async () => {
  const { pinchCamera, screenToLabel, labelToScreen } = await loadTsModule('../src/lib/canvas-camera.ts')
  const base = { scale: 0.7, x: 20, y: 140 }
  const startMid = { x: 150, y: 220 }
  const currentMid = { x: 190, y: 185 }
  const labelAnchor = screenToLabel(startMid, base)

  const next = pinchCamera(base, startMid, currentMid, 2)
  assert.ok(Math.abs(next.scale - 1.4) < 1e-6)

  const mapped = labelToScreen(labelAnchor, next)
  assert.ok(Math.abs(mapped.x - currentMid.x) < 1e-6)
  assert.ok(Math.abs(mapped.y - currentMid.y) < 1e-6)
})

test('screenToLabel and labelToScreen round-trip cleanly at 50%, 100%, and 400% zoom with non-zero pan', async () => {
  const { screenToLabel, labelToScreen } = await loadTsModule('../src/lib/canvas-camera.ts')
  const cameras = [
    { scale: 0.5, x: -45, y: 92 },
    { scale: 1.0, x: 130, y: -24 },
    { scale: 4.0, x: -320, y: -180 },
  ]
  const labelPoint = { x: 187.5, y: 94.25 }

  for (const cam of cameras) {
    const screen = labelToScreen(labelPoint, cam)
    const back = screenToLabel(screen, cam)
    assert.ok(Math.abs(back.x - labelPoint.x) < 1e-9)
    assert.ok(Math.abs(back.y - labelPoint.y) < 1e-9)
  }
})

test('LabelCanvas source enforces relativeTo: layerRef.current for snap rects, no double-zoom textarea, and fitToView handle', async () => {
  const [canvasSource, utilsSource] = await Promise.all([
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/canvas-utils.ts', import.meta.url), 'utf8'),
  ])

  // Snap guides and transform measurement use layer-relative rects
  const relativeToMatches = canvasSource.match(/relativeTo:\s*layerRef\.current/g) ?? []
  assert.ok(relativeToMatches.length >= 3, `Expected >= 3 relativeTo: layerRef.current calls, found ${relativeToMatches.length}`)

  // Inline textarea uses absPos directly without multiplying by zoom
  assert.match(canvasSource, /left:\s*stageRect\.left\s*\+\s*absPos\.x,/)
  assert.match(canvasSource, /top:\s*stageRect\.top\s*\+\s*absPos\.y,/)
  assert.doesNotMatch(canvasSource, /absPos\.x\s*\*\s*zoom/)
  assert.doesNotMatch(canvasSource, /absPos\.y\s*\*\s*zoom/)

  // Imperative handle exposes fitToView alongside resetZoom
  assert.match(canvasSource, /fitToView:\s*\(\)\s*=>\s*void/)

  // konvaStageToCanvas resets and restores stage scale & position around export
  assert.match(utilsSource, /stage\.scale\(\{\s*x:\s*1,\s*y:\s*1\s*\}\)/)
  assert.match(utilsSource, /stage\.position\(\{\s*x:\s*0,\s*y:\s*0\s*\}\)/)
  assert.match(utilsSource, /finally\s*\{[\s\S]*stage\.scale\(prevScale\)[\s\S]*stage\.position\(prevPos\)/)
})
