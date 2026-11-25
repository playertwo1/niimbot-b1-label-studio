import Konva from 'konva'
import QRCode from 'qrcode'
import { renderB1Calibration } from '../../frontend/src/lib/b1-calibration'
import {
  canvasTo1BitBitmap,
  prepareBitmapForB1,
  type ImageDitherRegion,
} from '../../frontend/src/lib/label-renderer'
import { processIconForB1 } from '../../frontend/src/lib/icon-b1'
import { starterTemplates } from '../../frontend/src/data/starter-templates'
import { CURATED_ICONS } from '../../frontend/src/data/curated-icons'
import {
  applyVariables,
  generateQRDataURL,
  generateBarcodeDataURLAsync,
} from '../../frontend/src/lib/canvas-utils'
import type { NodeConfig } from '../../frontend/src/components/designer/LabelCanvas'

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error(`Failed to load image: ${src.slice(0, 80)}`))
    img.src = src
  })
  return img
}

async function prepareB1Image(
  node: Extract<NodeConfig, { type: 'image' }>,
): Promise<HTMLImageElement> {
  const original = await loadImage(node.src)
  const sc = document.createElement('canvas')
  sc.width = original.naturalWidth
  sc.height = original.naturalHeight
  const sctx = sc.getContext('2d', { willReadFrequently: true })!
  sctx.drawImage(original, 0, 0)
  const pixels = sctx.getImageData(0, 0, sc.width, sc.height)
  const settings = node.b1Preparation!
  const raster = processIconForB1(pixels.data, sc.width, sc.height, {
    crop: settings.crop,
    objectWidth: Math.max(1, Math.round(node.width)),
    objectHeight: Math.max(1, Math.round(node.height)),
    threshold: settings.threshold,
    thickening: settings.thickening,
  })
  const oc = document.createElement('canvas')
  oc.width = raster.width
  oc.height = raster.height
  oc.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(raster.rgba), raster.width, raster.height),
    0,
    0,
  )
  return loadImage(oc.toDataURL('image/png'))
}

export async function renderNodesToB1(
  rawNodes: NodeConfig[],
  w = 400,
  h = 240,
  printDirection: 'top' | 'left' = 'top',
  vars: Record<string, string> = {},
): Promise<{ bitmap: number[]; width: number; height: number; rawBitmap: number[] }> {
  const container = document.createElement('div')
  container.style.width = `${w}px`
  container.style.height = `${h}px`
  container.style.position = 'fixed'
  container.style.left = '-9999px'
  document.body.appendChild(container)

  try {
    const stage = new Konva.Stage({ container, width: w, height: h })
    const layer = new Konva.Layer()
    stage.add(layer)

    const imageRegions: ImageDitherRegion[] = []

    for (const node of rawNodes) {
      if (node.type === 'text') {
        layer.add(
          new Konva.Text({
            id: node.id,
            x: node.x,
            y: node.y,
            width: node.width,
            ...(node.heightMode === 'manual' && node.height ? { height: node.height } : {}),
            ...(node.heightMode === 'manual'
              ? { verticalAlign: node.verticalAlign ?? 'top' }
              : {}),
            rotation: node.rotation ?? 0,
            text: applyVariables(node.text, vars),
            fontSize: node.fontSize,
            fontStyle: node.fontStyle,
            fontFamily: node.fontFamily,
            align: node.align,
            fill: node.fill,
          }),
        )
      } else if (node.type === 'rect') {
        layer.add(
          new Konva.Rect({
            id: node.id,
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
            rotation: node.rotation ?? 0,
            fill: node.fill,
            stroke: node.stroke,
            strokeWidth: node.strokeWidth,
          }),
        )
      } else if (node.type === 'circle') {
        layer.add(
          new Konva.Ellipse({
            id: node.id,
            x: node.x,
            y: node.y,
            radiusX: node.radiusX,
            radiusY: node.radiusY,
            fill: node.fill,
            stroke: node.stroke,
            strokeWidth: node.strokeWidth,
            rotation: node.rotation ?? 0,
          }),
        )
      } else if (node.type === 'line') {
        layer.add(
          new Konva.Line({
            id: node.id,
            x: node.x,
            y: node.y,
            points: node.points,
            stroke: node.stroke,
            strokeWidth: node.strokeWidth,
            rotation: node.rotation ?? 0,
          }),
        )
      } else if (node.type === 'image') {
        const img = node.b1Preparation ? await prepareB1Image(node) : await loadImage(node.src)
        layer.add(
          new Konva.Image({
            id: node.id,
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
            rotation: node.rotation ?? 0,
            image: img,
          }),
        )
        if (!node.b1Preparation) {
          const algo = node.ditherAlgorithm ?? 'threshold'
          const thresh = node.ditherThreshold ?? 128
          if (algo !== 'threshold' || thresh !== 128) {
            imageRegions.push({
              x: node.x,
              y: node.y,
              w: node.width,
              h: node.height,
              algorithm: algo,
              threshold: thresh,
            })
          }
        }
      } else if (node.type === 'qr') {
        const content = applyVariables(node.content ?? '', vars)
        const src =
          content !== (node.content ?? '') || !node.src
            ? await generateQRDataURL(content, node.width, node.errorCorrectionLevel ?? 'M')
            : node.src
        const img = await loadImage(src)
        layer.add(
          new Konva.Image({
            id: node.id,
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
            rotation: node.rotation ?? 0,
            image: img,
          }),
        )
      } else if (node.type === 'barcode') {
        const content = applyVariables(node.content ?? '', vars)
        const src =
          content !== (node.content ?? '') || !node.src
            ? await generateBarcodeDataURLAsync(content, node.width, node.height)
            : node.src
        const img = await loadImage(src)
        layer.add(
          new Konva.Image({
            id: node.id,
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
            rotation: node.rotation ?? 0,
            image: img,
          }),
        )
      }
    }

    layer.draw()
    const srcCanvas = stage.toCanvas({ x: 0, y: 0, width: w, height: h, pixelRatio: 1 })
    const whiteCanvas = document.createElement('canvas')
    whiteCanvas.width = w
    whiteCanvas.height = h
    const ctx = whiteCanvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(srcCanvas, 0, 0)

    const { bitmap } = canvasTo1BitBitmap(whiteCanvas, w, h, imageRegions)
    const prepared = prepareBitmapForB1(bitmap, w, h, printDirection)
    stage.destroy()
    return {
      bitmap: Array.from(prepared.bitmap),
      width: prepared.width,
      height: prepared.height,
      rawBitmap: Array.from(bitmap),
    }
  } finally {
    document.body.removeChild(container)
  }
}

export async function renderCalibrationToB1(
  withQr: boolean,
): Promise<{ bitmap: number[]; width: number; height: number; rawBitmap: number[] }> {
  let qrModules: boolean[][] | undefined
  if (withQr) {
    const qr = QRCode.create('B1 50x30 CAL').modules
    // BitMatrix.get(row, col) takes (y, x); keep row-major layout expected by renderB1Calibration.
    qrModules = Array.from({ length: qr.size }, (_, y) =>
      Array.from({ length: qr.size }, (_, x) => qr.get(y, x)),
    )
  }
  const { bitmap, width, height } = renderB1Calibration(qrModules)
  const prepared = prepareBitmapForB1(bitmap, width, height, 'top')
  return {
    bitmap: Array.from(prepared.bitmap),
    width: prepared.width,
    height: prepared.height,
    rawBitmap: Array.from(bitmap),
  }
}

export async function makeQrDataUrl(
  content: string,
  size: number,
  ecl: 'L' | 'M' | 'Q' | 'H' = 'M',
) {
  return generateQRDataURL(content, size, ecl)
}

export async function makeBarcodeDataUrl(content: string, width: number, height: number) {
  return generateBarcodeDataURLAsync(content, width, height)
}

export function getCatalogInfo() {
  return {
    starterTemplates: starterTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      canvas_json: t.content.canvas_json,
    })),
    curatedIcons: CURATED_ICONS.map((i) => ({ id: i.id, name: i.name, svg: i.svg })),
  }
}

;(window as unknown as Record<string, unknown>).__R2_ORACLE__ = {
  renderNodesToB1,
  renderCalibrationToB1,
  makeQrDataUrl,
  makeBarcodeDataUrl,
  getCatalogInfo,
}
