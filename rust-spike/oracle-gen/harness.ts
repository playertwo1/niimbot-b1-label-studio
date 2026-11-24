import Konva from 'konva'
import QRCode from 'qrcode'
import { renderB1Calibration } from '../../frontend/src/lib/b1-calibration'
import { canvasTo1BitBitmap, prepareBitmapForB1 } from '../../frontend/src/lib/label-renderer'
import { htmlTo1BitBitmap } from '../../frontend/src/lib/html-renderer'
import { defaultHtmlForProfile } from '../../frontend/src/lib/defaults'
import { starterTemplates } from '../../frontend/src/data/starter-templates'
import { CURATED_ICONS } from '../../frontend/src/data/curated-icons'
import { generateQRDataURL } from '../../frontend/src/lib/canvas-utils'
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

export async function renderNodesToB1(nodes: NodeConfig[], w = 400, h = 240): Promise<number[]> {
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

    for (const node of nodes) {
      if (node.type === 'text') {
        layer.add(new Konva.Text({
          id: node.id,
          x: node.x,
          y: node.y,
          width: node.width,
          ...(node.heightMode === 'manual' && node.height ? { height: node.height } : {}),
          ...(node.heightMode === 'manual' ? { verticalAlign: node.verticalAlign ?? 'top' } : {}),
          rotation: node.rotation ?? 0,
          text: node.text,
          fontSize: node.fontSize,
          fontStyle: node.fontStyle,
          fontFamily: node.fontFamily,
          align: node.align,
          fill: node.fill,
        }))
      } else if (node.type === 'rect') {
        layer.add(new Konva.Rect({
          id: node.id,
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
          rotation: node.rotation ?? 0,
          fill: node.fill,
          stroke: node.stroke,
          strokeWidth: node.strokeWidth,
        }))
      } else if (node.type === 'circle') {
        layer.add(new Konva.Ellipse({
          id: node.id,
          x: node.x,
          y: node.y,
          radiusX: node.radiusX,
          radiusY: node.radiusY,
          fill: node.fill,
          stroke: node.stroke,
          strokeWidth: node.strokeWidth,
          rotation: node.rotation ?? 0,
        }))
      } else if (node.type === 'line') {
        layer.add(new Konva.Line({
          id: node.id,
          x: node.x,
          y: node.y,
          points: node.points,
          stroke: node.stroke,
          strokeWidth: node.strokeWidth,
          rotation: node.rotation ?? 0,
        }))
      } else if (node.type === 'image' || node.type === 'qr') {
        const img = await loadImage(node.src)
        layer.add(new Konva.Image({
          id: node.id,
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
          rotation: node.rotation ?? 0,
          image: img,
        }))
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

    const { bitmap } = canvasTo1BitBitmap(whiteCanvas, w, h)
    const prepared = prepareBitmapForB1(bitmap, w, h, 'top')
    stage.destroy()
    return Array.from(prepared.bitmap)
  } finally {
    document.body.removeChild(container)
  }
}

export async function renderHtmlToB1(
  html: string,
  variableValues: Record<string, string> = {},
  w = 400,
  h = 240,
): Promise<{ bitmap: number[]; width: number; height: number }> {
  const { bitmap, width, height } = await htmlTo1BitBitmap(html, w, h, variableValues)
  const prepared = prepareBitmapForB1(bitmap, width, height, 'top')
  return {
    bitmap: Array.from(prepared.bitmap),
    width: prepared.width,
    height: prepared.height,
  }
}

export async function renderCalibrationToB1(): Promise<{ bitmap: number[]; width: number; height: number }> {
  const qr = QRCode.create('B1 50x30 CAL').modules
  const qrModules = Array.from({ length: qr.size }, (_, y) =>
    Array.from({ length: qr.size }, (_, x) => qr.get(x, y)),
  )
  const { bitmap, width, height } = renderB1Calibration(qrModules)
  const prepared = prepareBitmapForB1(bitmap, width, height, 'top')
  return {
    bitmap: Array.from(prepared.bitmap),
    width: prepared.width,
    height: prepared.height,
  }
}

export async function renderQrGoldenToB1(content: string): Promise<number[]> {
  const dataUrl = await generateQRDataURL(content, 160, 'M')
  const nodes: NodeConfig[] = [
    {
      id: 'qr-main',
      type: 'qr',
      x: 32,
      y: 40,
      width: 160,
      height: 160,
      rotation: 0,
      content,
      src: dataUrl,
      errorCorrectionLevel: 'M',
    },
    {
      id: 'qr-label',
      type: 'text',
      x: 208,
      y: 72,
      width: 168,
      height: 96,
      heightMode: 'manual',
      verticalAlign: 'middle',
      rotation: 0,
      text: 'QR CODE B1\nLeitura 203 DPI',
      fontSize: 20,
      fontStyle: 'bold',
      fontFamily: 'Arial',
      align: 'left',
      fill: '#000000',
    },
  ]
  return renderNodesToB1(nodes)
}

export async function renderSvgIconToB1(svgString: string, size = 128): Promise<number[]> {
  const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString)
  const nodes: NodeConfig[] = [
    {
      id: 'icon-svg',
      type: 'image',
      x: (400 - size) / 2,
      y: (240 - size) / 2,
      width: size,
      height: size,
      rotation: 0,
      src: dataUrl,
    },
  ]
  return renderNodesToB1(nodes)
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
    defaultHtml50x30: defaultHtmlForProfile('simple-50x30'),
    defaultHtmlFallback: defaultHtmlForProfile('default'),
    defaultHtmlCable: defaultHtmlForProfile('cable-40x30'),
    curatedIcons: CURATED_ICONS.slice(0, 20).map((i) => ({ id: i.id, name: i.name, svg: i.svg })),
  }
}

;(window as unknown as Record<string, unknown>).__ORACLE__ = {
  renderNodesToB1,
  renderHtmlToB1,
  renderCalibrationToB1,
  renderQrGoldenToB1,
  renderSvgIconToB1,
  getCatalogInfo,
}
