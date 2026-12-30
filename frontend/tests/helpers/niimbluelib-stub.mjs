export const encodedCanvases = []
export const encoderOverride = { cols: null }

export function resetNiimbluelibStub() {
  encodedCanvases.length = 0
  encoderOverride.cols = null
}

export class NiimbotBluetoothClient {}

export class NiimbotSerialClient {}

export const LabelType = {
  Invalid: 0,
  WithGaps: 1,
  Black: 2,
  Continuous: 3,
  Perforated: 4,
  Transparent: 5,
  PvcTag: 6,
  BlackMarkGap: 10,
  HeatShrinkTube: 11,
}

export const PacketGenerator = {
  setDensity: (density) => ({ kind: 'setDensity', density }),
  setLabelType: (labelType) => ({ kind: 'setLabelType', labelType }),
  printStart7b: (totalPages, color) => ({ kind: 'printStart7b', totalPages, color }),
  pageStart: () => ({ kind: 'pageStart' }),
  setPageSize6b: (rows, cols, quantity) => ({ kind: 'setPageSize6b', rows, cols, quantity }),
  writeImageData: (image, options) =>
    Array.from({ length: Math.max(1, image?.rows ?? 1) }, (_, row) => ({
      kind: 'imageRow',
      row,
      printheadPixels: options?.printheadPixels,
    })),
  pageEnd: () => ({ kind: 'pageEnd' }),
}

export const ImageEncoder = {
  encodeCanvas: (canvas, pageColor, printDirection) => {
    const dir = printDirection ?? pageColor
    encodedCanvases.push({
      bitmap: canvas?.bitmap,
      width: canvas?.width ?? 0,
      height: canvas?.height ?? 0,
      printDirection: dir,
    })
    const defaultCols = dir === 'left' ? (canvas?.height ?? 0) : (canvas?.width ?? 0)
    const rows = dir === 'left' ? (canvas?.width ?? 0) : (canvas?.height ?? 0)
    return {
      cols: encoderOverride.cols ?? defaultCols,
      rows,
    }
  },
}

export class NiimbotCapacitorBleClient {}
