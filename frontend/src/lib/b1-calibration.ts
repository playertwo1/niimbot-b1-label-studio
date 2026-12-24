// Calibration label for 50x30 mm labels on the NIIMBOT B1.
// Canvas is 400x240 (8 px/mm). The B1 prints only columns 8..391 (384 dots).
// Every draw goes through fillRect, which clips to that window.

const WIDTH = 400
const HEIGHT = 240
const WIN_LEFT = 8
const WIN_RIGHT = 391 // inclusive
const QR_MAX_SIZE = 143 // columns 244..386: right of the centre cross, clear of the frame

// 5x7 font with only digits, B, M and space. '1' is ink.
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
}

function fillRect(bitmap: Uint8Array, x: number, y: number, w: number, h: number, value = 0): void {
  const x0 = Math.max(x, WIN_LEFT)
  const x1 = Math.min(x + w, WIN_RIGHT + 1)
  for (let py = Math.max(y, 0); py < Math.min(y + h, HEIGHT); py++) {
    bitmap.fill(value, py * WIDTH + x0, py * WIDTH + x1)
  }
}

function drawText(bitmap: Uint8Array, text: string, x: number, y: number, scale: number): void {
  for (let i = 0; i < text.length; i++) {
    GLYPHS[text[i]].forEach((row, gy) => {
      for (let gx = 0; gx < 5; gx++) {
        if (row[gx] === '1') fillRect(bitmap, x + (i * 6 + gx) * scale, y + gy * scale, scale, scale)
      }
    })
  }
}

/**
 * `qrModules[row][col]`, true = dark. Drawn in the bottom-right corner with a 4-module white quiet zone.
 */
export function renderB1Calibration(qrModules?: boolean[][]): {
  bitmap: Uint8Array
  width: number
  height: number
} {
  const bitmap = new Uint8Array(WIDTH * HEIGHT).fill(255)
  const windowWidth = WIN_RIGHT - WIN_LEFT + 1

  // Window frame
  fillRect(bitmap, WIN_LEFT, 0, 1, HEIGHT)
  fillRect(bitmap, WIN_RIGHT, 0, 1, HEIGHT)
  fillRect(bitmap, WIN_LEFT, 0, windowWidth, 1)
  fillRect(bitmap, WIN_LEFT, HEIGHT - 1, windowWidth, 1)

  // mm scale at 8 px/mm, rows 1..8. The 48 mm mark would be x=392, one past the window,
  // so it coincides with the right frame at column 391.
  for (let k = 0; k < 48; k++) fillRect(bitmap, WIN_LEFT + 8 * k, 1, 1, k % 5 === 0 ? 8 : 4)

  // Centre cross on (199.5, 119.5), 40 px arms
  fillRect(bitmap, 199, 80, 2, 80)
  fillRect(bitmap, 160, 119, 80, 2)

  // Stroke samples: 1, 2, 3 and 4 px bars, 96 px long, 5 px apart
  let y = 86
  for (const thickness of [1, 2, 3, 4]) {
    fillRect(bitmap, 20, y, 96, thickness)
    y += thickness + 5
  }

  // Negative sample: 1 px white cross inside a 64x32 black box
  fillRect(bitmap, 20, 122, 64, 32)
  fillRect(bitmap, 22, 137, 60, 1, 255)
  fillRect(bitmap, 51, 124, 1, 28, 255)

  // Letter sizes at scale 2, 3, 4 (cap height 14, 21, 28 px)
  drawText(bitmap, 'B1 384', 16, 16, 2)
  drawText(bitmap, '384MM', 16, 36, 3)
  drawText(bitmap, '48', 296, 36, 4)

  if (qrModules) {
    const span = qrModules.length + 8
    const scale = span * 3 <= QR_MAX_SIZE ? 3 : 2
    const size = span * scale
    if (size > QR_MAX_SIZE) throw new RangeError('QR code does not fit the calibration corner')
    const x0 = 387 - size // right edge at column 386, four clear columns before the frame
    const y0 = 235 - size // bottom edge at row 234, four clear rows before the frame
    fillRect(bitmap, x0, y0, size, size, 255)
    qrModules.forEach((row, my) =>
      row.forEach((dark, mx) => {
        if (dark) fillRect(bitmap, x0 + (mx + 4) * scale, y0 + (my + 4) * scale, scale, scale)
      })
    )
  }

  return { bitmap, width: WIDTH, height: HEIGHT }
}
