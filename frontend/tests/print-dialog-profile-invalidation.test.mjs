import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

test('PrintDialog derives renderSignature, invalidates single and batch previews on profile/orientation changes, and redraws canvases on effectivePrintDirection changes', async () => {
  const dialogSrc = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.match(
    dialogSrc,
    /const renderSignature = `\$\{labelProfile\.id\}:\$\{labelProfile\.widthMm\}x\$\{labelProfile\.heightMm\}:\$\{template\.display_orientation\}:\$\{effectivePrintDirection\}`/
  )
  assert.match(dialogSrc, /const reviewedRenderSignatureRef = useRef\(renderSignature\)/)
  assert.match(dialogSrc, /const prevRenderSignatureRef = useRef\(renderSignature\)/)
  assert.match(dialogSrc, /reviewedRenderSignatureRef\.current === renderSignature/)
  assert.match(dialogSrc, /singleRenderRequestRef\.current \+= 1/)

  // All four drawOnCanvas effects must depend on effectivePrintDirection
  const drawOnCanvasEffects = [...dialogSrc.matchAll(/drawOnCanvas\([^)]+\)[\s\S]*?\}, \[([^\]]+)\]\)/g)]
  assert.equal(drawOnCanvasEffects.length, 4, 'expected 4 drawOnCanvas useEffects in PrintDialog.tsx')
  for (const match of drawOnCanvasEffects) {
    assert.match(match[1], /\beffectivePrintDirection\b/, `expected effectivePrintDirection in deps: [${match[1]}]`)
  }

  // handleProfileChange in App.tsx must cancel in-flight renders and clear stale bitmap
  const profileChangeMatch = appSrc.match(/const handleProfileChange = useCallback\([\s\S]*?\n {2}\}, \[/)
  assert.ok(profileChangeMatch, 'expected handleProfileChange in App.tsx')
  assert.match(profileChangeMatch[0], /cancelBitmapRendersRef\.current\(\)/)
  assert.match(profileChangeMatch[0], /setBitmap\(null\)/)
})
