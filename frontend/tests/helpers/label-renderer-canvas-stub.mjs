export * from '../../src/lib/label-renderer.ts'
import { prepareB1PrintBitmap as realPrepareB1PrintBitmap } from '../../src/lib/label-renderer.ts'

export const prepareCalls = []

export function resetPrepareCalls() {
  prepareCalls.length = 0
}

export function bitmapToCanvas(bitmap, width, height) {
  return { bitmap, width, height }
}

export function prepareB1PrintBitmap(input) {
  prepareCalls.push(input)
  return realPrepareB1PrintBitmap(input)
}
