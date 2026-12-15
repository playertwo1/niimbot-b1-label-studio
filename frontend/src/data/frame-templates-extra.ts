import { svgToDataUrl, uid } from './frame-svg.ts'
import type { FrameDefinition } from './frame-templates.ts'

const r2 = (n: number): number => Math.round(n * 100) / 100

function makeSvgFrame(
  prefix: string,
  w: number,
  h: number,
  buildBody: (iw: number, ih: number) => string,
) {
  const x = 12
  const y = 8
  const iw = Math.max(40, w - 24)
  const ih = Math.max(40, h - 16)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${iw}" height="${ih}" viewBox="0 0 ${iw} ${ih}">${buildBody(iw, ih)}</svg>`
  return [
    {
      id: uid(prefix),
      type: 'image' as const,
      x,
      y,
      width: iw,
      height: ih,
      rotation: 0,
      src: svgToDataUrl(svg),
    },
  ]
}

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? outerR : innerR
    pts.push(`${r2(cx + Math.cos(angle) * r)},${r2(cy + Math.sin(angle) * r)}`)
  }
  return pts.join(' ')
}

function heartPath(cx: number, cy: number, size: number): string {
  const s = size / 2
  const topY = r2(cy - s * 0.35)
  const botY = r2(cy + s * 0.95)
  return [
    `M ${r2(cx)} ${botY}`,
    `C ${r2(cx - s * 1.1)} ${r2(cy + s * 0.25)}, ${r2(cx - s * 1.15)} ${r2(cy - s * 0.65)}, ${r2(cx - s * 0.5)} ${r2(cy - s * 0.75)}`,
    `C ${r2(cx - s * 0.15)} ${r2(cy - s * 0.8)}, ${r2(cx)} ${topY}, ${r2(cx)} ${topY}`,
    `C ${r2(cx)} ${topY}, ${r2(cx + s * 0.15)} ${r2(cy - s * 0.8)}, ${r2(cx + s * 0.5)} ${r2(cy - s * 0.75)}`,
    `C ${r2(cx + s * 1.15)} ${r2(cy - s * 0.65)}, ${r2(cx + s * 1.1)} ${r2(cy + s * 0.25)}, ${r2(cx)} ${botY} Z`,
  ].join(' ')
}

function flowerSvg(cx: number, cy: number, r: number): string {
  const petals: string[] = []
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    const px = r2(cx + Math.cos(a) * r * 0.58)
    const py = r2(cy + Math.sin(a) * r * 0.58)
    petals.push(`<circle cx="${px}" cy="${py}" r="${r2(r * 0.42)}" fill="#000000"/>`)
  }
  petals.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r * 0.3)}" fill="#ffffff" stroke="#000000" stroke-width="2"/>`)
  return petals.join('')
}

function leafSvg(x: number, y: number, angleDeg: number, len: number): string {
  const w = r2(len * 0.42)
  return `<g transform="translate(${r2(x)},${r2(y)}) rotate(${r2(angleDeg)})"><path d="M 0 0 Q ${r2(len * 0.5)} ${-w} ${r2(len)} 0 Q ${r2(len * 0.5)} ${w} 0 0 Z" fill="#000000"/></g>`
}

function pawSvg(cx: number, cy: number, s: number, rotDeg: number): string {
  return [
    `<g transform="translate(${r2(cx)},${r2(cy)}) rotate(${rotDeg})">`,
    `<ellipse cx="0" cy="${r2(s * 0.22)}" rx="${r2(s * 0.42)}" ry="${r2(s * 0.34)}" fill="#000000"/>`,
    `<circle cx="${r2(-s * 0.45)}" cy="${r2(-s * 0.2)}" r="${r2(s * 0.16)}" fill="#000000"/>`,
    `<circle cx="${r2(-s * 0.16)}" cy="${r2(-s * 0.44)}" r="${r2(s * 0.16)}" fill="#000000"/>`,
    `<circle cx="${r2(s * 0.16)}" cy="${r2(-s * 0.44)}" r="${r2(s * 0.16)}" fill="#000000"/>`,
    `<circle cx="${r2(s * 0.45)}" cy="${r2(-s * 0.2)}" r="${r2(s * 0.16)}" fill="#000000"/>`,
    `</g>`,
  ].join('')
}

export const EXTRA_FRAME_TEMPLATES: readonly FrameDefinition[] = [
  // 10. DUPLA ARREDONDADA
  {
    id: 'frame-double-rounded',
    name: 'Moldura Dupla Arredondada',
    category: 'Básicas',
    description: 'Borda externa arredondada de 3 px com filete interno paralelo para etiquetas elegantes.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-dbl-round', w, h, (iw, ih) => {
        const r1 = Math.min(20, Math.round(Math.min(iw, ih) * 0.18))
        const r2Val = Math.max(4, r1 - 5)
        return [
          `<rect x="3" y="3" width="${iw - 6}" height="${ih - 6}" rx="${r1}" ry="${r1}" fill="none" stroke="#000000" stroke-width="3"/>`,
          `<rect x="9" y="9" width="${iw - 18}" height="${ih - 18}" rx="${r2Val}" ry="${r2Val}" fill="none" stroke="#000000" stroke-width="2"/>`,
        ].join('')
      }),
  },

  // 11. TRACEJADA
  {
    id: 'frame-dashed',
    name: 'Moldura Tracejada',
    category: 'Básicas',
    description: 'Contorno tracejado limpo com cantos suavemente arredondados, ideal para cupons e recados.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-dashed', w, h, (iw, ih) => {
        const r = Math.min(14, Math.round(Math.min(iw, ih) * 0.12))
        return `<rect x="4" y="4" width="${iw - 8}" height="${ih - 8}" rx="${r}" ry="${r}" fill="none" stroke="#000000" stroke-width="3" stroke-dasharray="10 6" stroke-linecap="round"/>`
      }),
  },

  // 12. PONTILHADA
  {
    id: 'frame-dotted',
    name: 'Moldura Pontilhada',
    category: 'Básicas',
    description: 'Sequência uniforme de pontos pretos ao redor de toda a etiqueta com cantos alinhados.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-dotted', w, h, (iw, ih) => {
        const pad = 6
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const step = 11
        const nx = Math.max(4, Math.round((x1 - x0) / step))
        const ny = Math.max(4, Math.round((y1 - y0) / step))
        const dx = (x1 - x0) / nx
        const dy = (y1 - y0) / ny
        const dots: string[] = []
        for (let i = 0; i <= nx; i++) {
          const cx = r2(x0 + i * dx)
          dots.push(`<circle cx="${cx}" cy="${y0}" r="2.5" fill="#000000"/>`)
          dots.push(`<circle cx="${cx}" cy="${y1}" r="2.5" fill="#000000"/>`)
        }
        for (let j = 1; j < ny; j++) {
          const cy = r2(y0 + j * dy)
          dots.push(`<circle cx="${x0}" cy="${cy}" r="2.5" fill="#000000"/>`)
          dots.push(`<circle cx="${x1}" cy="${cy}" r="2.5" fill="#000000"/>`)
        }
        return dots.join('')
      }),
  },

  // 13. ONDULADA
  {
    id: 'frame-wavy',
    name: 'Moldura Ondulada',
    category: 'Básicas',
    description: 'Borda contínua em ondas suaves ao redor dos quatro lados, leve e versátil.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-wavy', w, h, (iw, ih) => {
        const pad = 8
        const amp = 4
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const nx = Math.max(4, Math.round((x1 - x0) / 18) * 2)
        const ny = Math.max(2, Math.round((y1 - y0) / 18) * 2)
        const sx = (x1 - x0) / nx
        const sy = (y1 - y0) / ny
        const parts: string[] = [`M ${x0} ${y0}`]
        for (let i = 0; i < nx; i++) {
          const mx = r2(x0 + (i + 0.5) * sx)
          const ex = r2(x0 + (i + 1) * sx)
          const cy = r2(y0 + (i % 2 === 0 ? -amp : amp))
          parts.push(`Q ${mx} ${cy} ${ex} ${y0}`)
        }
        for (let j = 0; j < ny; j++) {
          const my = r2(y0 + (j + 0.5) * sy)
          const ey = r2(y0 + (j + 1) * sy)
          const cx = r2(x1 + (j % 2 === 0 ? amp : -amp))
          parts.push(`Q ${cx} ${my} ${x1} ${ey}`)
        }
        for (let i = 0; i < nx; i++) {
          const mx = r2(x1 - (i + 0.5) * sx)
          const ex = r2(x1 - (i + 1) * sx)
          const cy = r2(y1 + (i % 2 === 0 ? amp : -amp))
          parts.push(`Q ${mx} ${cy} ${ex} ${y1}`)
        }
        for (let j = 0; j < ny; j++) {
          const my = r2(y1 - (j + 0.5) * sy)
          const ey = r2(y1 - (j + 1) * sy)
          const cx = r2(x0 + (j % 2 === 0 ? -amp : amp))
          parts.push(`Q ${cx} ${my} ${x0} ${ey}`)
        }
        parts.push('Z')
        return `<path d="${parts.join(' ')}" fill="none" stroke="#000000" stroke-width="2.5" stroke-linejoin="round"/>`
      }),
  },

  // 14. CANTOS ART DÉCO
  {
    id: 'frame-art-deco',
    name: 'Moldura Cantos Art Déco',
    category: 'Decorativas',
    description: 'Geometria simétrica dos anos 20 com degraus, linhas paralelas e losangos nos cantos.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-deco', w, h, (iw, ih) => {
        const s = Math.min(28, Math.round(Math.min(iw, ih) * 0.24))
        const d = 6
        const corners = [
          { sx: 1, sy: 1, ox: 4, oy: 4 },
          { sx: -1, sy: 1, ox: iw - 4, oy: 4 },
          { sx: 1, sy: -1, ox: 4, oy: ih - 4 },
          { sx: -1, sy: -1, ox: iw - 4, oy: ih - 4 },
        ]
        const deco = corners
          .map(({ sx, sy, ox, oy }) => {
            const p1x = ox + sx * s
            const p1y = oy + sy * s
            return [
              `<path d="M ${ox} ${oy + sy * s} L ${ox} ${oy} L ${ox + sx * s} ${oy}" fill="none" stroke="#000000" stroke-width="3"/>`,
              `<path d="M ${ox + sx * d} ${oy + sy * (s - d)} L ${ox + sx * d} ${oy + sy * d} L ${ox + sx * (s - d)} ${oy + sy * d}" fill="none" stroke="#000000" stroke-width="2"/>`,
              `<line x1="${ox}" y1="${oy}" x2="${p1x - sx * d}" y2="${p1y - sy * d}" stroke="#000000" stroke-width="2"/>`,
              `<polygon points="${ox + sx * (d * 2)},${oy + sy * d} ${ox + sx * (d * 2.7)},${oy + sy * (d * 1.7)} ${ox + sx * (d * 2)},${oy + sy * (d * 2.4)} ${ox + sx * (d * 1.3)},${oy + sy * (d * 1.7)}" fill="#000000"/>`,
            ].join('')
          })
          .join('')
        return [
          `<rect x="8" y="8" width="${iw - 16}" height="${ih - 16}" fill="none" stroke="#000000" stroke-width="2"/>`,
          deco,
        ].join('')
      }),
  },

  // 15. CANTOS VITORIANOS
  {
    id: 'frame-victorian',
    name: 'Moldura Cantos Vitorianos',
    category: 'Decorativas',
    description: 'Volutas clássicas e arabescos ornamentais nos quatro cantos com moldura dupla.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-victorian', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const s = Math.min(34, Math.max(24, Math.round(minDim * 0.25)))
        const dotR = minDim >= 180 ? 3.5 : 3
        const pad = 5
        const corners = [
          { sx: 1, sy: 1, ox: pad, oy: pad },
          { sx: -1, sy: 1, ox: iw - pad, oy: pad },
          { sx: 1, sy: -1, ox: pad, oy: ih - pad },
          { sx: -1, sy: -1, ox: iw - pad, oy: ih - pad },
        ]
        const curls = corners
          .map(({ sx, sy, ox, oy }) => {
            const ex = r2(ox + sx * s)
            const ey = r2(oy + sy * s)
            const ctrlX = r2(ox + sx * (s * 0.78))
            const ctrlY = r2(oy + sy * (s * 0.78))
            const dotX = r2(ox + sx * (s * 0.34))
            const dotY = r2(oy + sy * (s * 0.34))
            const tipX = r2(ox + sx * (s * 0.62))
            const tipY = r2(oy + sy * (s * 0.62))
            return [
              `<path d="M ${ox} ${ey} Q ${ctrlX} ${ctrlY} ${ex} ${oy}" fill="none" stroke="#000000" stroke-width="2.5" stroke-linecap="round"/>`,
              `<path d="M ${ox} ${r2(oy + sy * (s * 0.55))} Q ${r2(ox + sx * (s * 0.48))} ${r2(oy + sy * (s * 0.48))} ${r2(ox + sx * (s * 0.55))} ${oy}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"/>`,
              `<line x1="${dotX}" y1="${dotY}" x2="${tipX}" y2="${tipY}" stroke="#000000" stroke-width="2" stroke-linecap="round"/>`,
              `<circle cx="${dotX}" cy="${dotY}" r="${dotR}" fill="#000000"/>`,
            ].join('')
          })
          .join('')
        const innerOff = 12
        const spanStart = pad + s + 3
        const sideLines = [
          `<line x1="${spanStart}" y1="${innerOff}" x2="${iw - spanStart}" y2="${innerOff}" stroke="#000000" stroke-width="2"/>`,
          `<line x1="${spanStart}" y1="${ih - innerOff}" x2="${iw - spanStart}" y2="${ih - innerOff}" stroke="#000000" stroke-width="2"/>`,
          `<line x1="${innerOff}" y1="${spanStart}" x2="${innerOff}" y2="${ih - spanStart}" stroke="#000000" stroke-width="2"/>`,
          `<line x1="${iw - innerOff}" y1="${spanStart}" x2="${iw - innerOff}" y2="${ih - spanStart}" stroke="#000000" stroke-width="2"/>`,
        ].join('')
        return [
          `<rect x="${pad}" y="${pad}" width="${iw - pad * 2}" height="${ih - pad * 2}" rx="4" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          sideLines,
          curls,
        ].join('')
      }),
  },

  // 16. RECORTADA (SCALLOPED)
  {
    id: 'frame-scalloped',
    name: 'Moldura Recortada (Scalloped)',
    category: 'Decorativas',
    description: 'Borda contínua em arcos recortados ao estilo artesanal, ótima para doces e presentes.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-scallop', w, h, (iw, ih) => {
        const pad = 10
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const target = 16
        const nx = Math.max(4, Math.round((x1 - x0) / target))
        const ny = Math.max(3, Math.round((y1 - y0) / target))
        const rx = (x1 - x0) / (nx * 2)
        const ry = (y1 - y0) / (ny * 2)
        const parts: string[] = [`M ${x0} ${y0}`]
        for (let i = 0; i < nx; i++) {
          const ex = r2(x0 + (i + 1) * (rx * 2))
          parts.push(`A ${r2(rx)} ${r2(Math.min(7, rx))} 0 0 1 ${ex} ${y0}`)
        }
        for (let j = 0; j < ny; j++) {
          const ey = r2(y0 + (j + 1) * (ry * 2))
          parts.push(`A ${r2(Math.min(7, ry))} ${r2(ry)} 0 0 1 ${x1} ${ey}`)
        }
        for (let i = 0; i < nx; i++) {
          const ex = r2(x1 - (i + 1) * (rx * 2))
          parts.push(`A ${r2(rx)} ${r2(Math.min(7, rx))} 0 0 1 ${ex} ${y1}`)
        }
        for (let j = 0; j < ny; j++) {
          const ey = r2(y1 - (j + 1) * (ry * 2))
          parts.push(`A ${r2(Math.min(7, ry))} ${r2(ry)} 0 0 1 ${x0} ${ey}`)
        }
        parts.push('Z')
        return `<path d="${parts.join(' ')}" fill="none" stroke="#000000" stroke-width="2.5"/>`
      }),
  },

  // 17. FAIXA / FITA DECORATIVA
  {
    id: 'frame-ribbon-banner',
    name: 'Moldura com Faixa Decorativa',
    category: 'Decorativas',
    description: 'Moldura clássica com fita dobrada centralizada no topo e detalhe simétrico na base.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-ribbon', w, h, (iw, ih) => {
        const cx = iw / 2
        const bw = Math.min(130, Math.round(iw * 0.42))
        const bh = 16
        const lx = r2(cx - bw / 2)
        const rx = r2(cx + bw / 2)
        return [
          `<rect x="6" y="12" width="${iw - 12}" height="${ih - 22}" rx="6" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          // Faixa superior
          `<polygon points="${lx - 14},6 ${lx + 4},6 ${lx + 4},${6 + bh} ${lx - 14},${6 + bh} ${lx - 8},${6 + bh / 2}" fill="#000000"/>`,
          `<polygon points="${rx + 14},6 ${rx - 4},6 ${rx - 4},${6 + bh} ${rx + 14},${6 + bh} ${rx + 8},${6 + bh / 2}" fill="#000000"/>`,
          `<rect x="${lx}" y="3" width="${bw}" height="${bh}" rx="2" fill="#000000" stroke="#ffffff" stroke-width="2"/>`,
          // Detalhe inferior
          `<polygon points="${r2(cx - 10)},${ih - 10} ${r2(cx)},${ih - 16} ${r2(cx + 10)},${ih - 10} ${r2(cx)},${ih - 4}" fill="#000000" stroke="#ffffff" stroke-width="2"/>`,
        ].join('')
      }),
  },

  // 18. SELO POSTAL
  {
    id: 'frame-postage-stamp',
    name: 'Moldura Selo Postal',
    category: 'Decorativas',
    description: 'Borda serrilhada com picote de selo postal e filete interno para embalagens e cartas.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-stamp', w, h, (iw, ih) => {
        const pad = 4
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const pitch = 14
        const nx = Math.max(4, Math.round((x1 - x0) / pitch))
        const ny = Math.max(3, Math.round((y1 - y0) / pitch))
        const dx = (x1 - x0) / nx
        const dy = (y1 - y0) / ny
        const rNotchX = r2(dx * 0.28)
        const rNotchY = r2(dy * 0.28)
        const parts: string[] = [`M ${x0} ${y0}`]
        for (let i = 0; i < nx; i++) {
          const sx = x0 + i * dx
          const ex = x0 + (i + 1) * dx
          const a1 = r2(sx + dx * 0.22)
          const a2 = r2(sx + dx * 0.78)
          parts.push(`L ${a1} ${y0} A ${rNotchX} ${rNotchX} 0 0 0 ${a2} ${y0} L ${r2(ex)} ${y0}`)
        }
        for (let j = 0; j < ny; j++) {
          const sy = y0 + j * dy
          const ey = y0 + (j + 1) * dy
          const b1 = r2(sy + dy * 0.22)
          const b2 = r2(sy + dy * 0.78)
          parts.push(`L ${x1} ${b1} A ${rNotchY} ${rNotchY} 0 0 0 ${x1} ${b2} L ${x1} ${r2(ey)}`)
        }
        for (let i = 0; i < nx; i++) {
          const sx = x1 - i * dx
          const ex = x1 - (i + 1) * dx
          const a1 = r2(sx - dx * 0.22)
          const a2 = r2(sx - dx * 0.78)
          parts.push(`L ${a1} ${y1} A ${rNotchX} ${rNotchX} 0 0 0 ${a2} ${y1} L ${r2(ex)} ${y1}`)
        }
        for (let j = 0; j < ny; j++) {
          const sy = y1 - j * dy
          const ey = y1 - (j + 1) * dy
          const b1 = r2(sy - dy * 0.22)
          const b2 = r2(sy - dy * 0.78)
          parts.push(`L ${x0} ${b1} A ${rNotchY} ${rNotchY} 0 0 0 ${x0} ${b2} L ${x0} ${r2(ey)}`)
        }
        parts.push('Z')
        return [
          `<path d="${parts.join(' ')}" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          `<rect x="13" y="13" width="${iw - 26}" height="${ih - 26}" fill="none" stroke="#000000" stroke-width="2"/>`,
        ].join('')
      }),
  },

  // 19. ESTRELAS
  {
    id: 'frame-stars',
    name: 'Moldura Estrelas nos Cantos',
    category: 'Decorativas',
    description: 'Moldura arredondada com estrelas de cinco pontas nos cantos e brilhos centrais.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-stars', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const sr = minDim >= 180 ? 12.8 : 9.6
        const midSr = Math.max(6.8, r2(sr * 0.56))
        const pad = Math.round(sr * 0.85) + 2
        const pos = [
          [pad, pad],
          [iw - pad, pad],
          [pad, ih - pad],
          [iw - pad, ih - pad],
        ]
        const stars = pos
          .map(([cx, cy]) => {
            const pts = starPoints(cx, cy, sr, sr * 0.44)
            return `<polygon points="${pts}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><polygon points="${pts}" fill="#000000"/>`
          })
          .join('')
        const midX = r2(iw / 2)
        const midTopPts = starPoints(midX, pad, midSr, midSr * 0.44)
        const midBotPts = starPoints(midX, ih - pad, midSr, midSr * 0.44)
        const midStars = [
          `<polygon points="${midTopPts}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><polygon points="${midTopPts}" fill="#000000"/>`,
          `<polygon points="${midBotPts}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><polygon points="${midBotPts}" fill="#000000"/>`,
        ].join('')
        return [
          `<rect x="${pad}" y="${pad}" width="${iw - pad * 2}" height="${ih - pad * 2}" rx="10" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          stars,
          midStars,
        ].join('')
      }),
  },

  // 20. FLORAL E FOLHAS NOS CANTOS
  {
    id: 'frame-floral-corners',
    name: 'Moldura Floral nos Cantos',
    category: 'Floral & Natureza',
    description: 'Flores de cinco pétalas e folhas delicadas nos quatro cantos, ligadas por filete fino.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-floral', w, h, (iw, ih) => {
        const r = Math.min(12, Math.round(Math.min(iw, ih) * 0.1))
        const off = r + 3
        const leafLen = Math.min(18, Math.round(r * 1.45))
        return [
          `<rect x="10" y="10" width="${iw - 20}" height="${ih - 20}" rx="8" fill="none" stroke="#000000" stroke-width="2"/>`,
          // Top-left
          leafSvg(off + r * 0.5, off - 2, 10, leafLen),
          leafSvg(off - 2, off + r * 0.5, 80, leafLen),
          flowerSvg(off, off, r),
          // Top-right
          leafSvg(iw - off - r * 0.5, off - 2, 170, leafLen),
          leafSvg(iw - off + 2, off + r * 0.5, 100, leafLen),
          flowerSvg(iw - off, off, r),
          // Bottom-left
          leafSvg(off + r * 0.5, ih - off + 2, -10, leafLen),
          leafSvg(off - 2, ih - off - r * 0.5, -80, leafLen),
          flowerSvg(off, ih - off, r),
          // Bottom-right
          leafSvg(iw - off - r * 0.5, ih - off + 2, -170, leafLen),
          leafSvg(iw - off + 2, ih - off - r * 0.5, -100, leafLen),
          flowerSvg(iw - off, ih - off, r),
        ].join('')
      }),
  },

  // 21. RAMOS LATERAIS
  {
    id: 'frame-side-branches',
    name: 'Moldura Ramos Laterais',
    category: 'Floral & Natureza',
    description: 'Ramos botânicos com folhas simétricas nas laterais e traços limpos no topo e na base.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-branches', w, h, (iw, ih) => {
        const stemXLeft = 14
        const stemXRight = iw - 14
        const topY = 12
        const botY = ih - 12
        const count = Math.max(3, Math.floor((botY - topY) / 24))
        const step = (botY - topY) / (count + 1)
        const leafLen = Math.min(14, Math.round(ih * 0.11))
        const leaves: string[] = []
        for (let i = 1; i <= count; i++) {
          const ly = topY + i * step
          leaves.push(leafSvg(stemXLeft, ly, -42, leafLen))
          leaves.push(leafSvg(stemXLeft, ly, -138, leafLen * 0.85))
          leaves.push(leafSvg(stemXRight, ly, 222, leafLen))
          leaves.push(leafSvg(stemXRight, ly, -42, leafLen * 0.85))
        }
        return [
          `<line x1="28" y1="8" x2="${iw - 28}" y2="8" stroke="#000000" stroke-width="2"/>`,
          `<line x1="28" y1="${ih - 8}" x2="${iw - 28}" y2="${ih - 8}" stroke="#000000" stroke-width="2"/>`,
          `<path d="M ${stemXLeft} ${botY} Q ${stemXLeft - 4} ${ih / 2} ${stemXLeft} ${topY}" fill="none" stroke="#000000" stroke-width="2.2"/>`,
          `<path d="M ${stemXRight} ${botY} Q ${stemXRight + 4} ${ih / 2} ${stemXRight} ${topY}" fill="none" stroke="#000000" stroke-width="2.2"/>`,
          leaves.join(''),
        ].join('')
      }),
  },

  // 22. TREPADEIRA BOTÂNICA
  {
    id: 'frame-botanical-vine',
    name: 'Moldura Trepadeira Botânica',
    category: 'Floral & Natureza',
    description: 'Ramo contínuo com folhas alternadas presas ao caule ondulado nos quatro lados.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-vine', w, h, (iw, ih) => {
        const pad = 15
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const amp = 4.5
        const leafLen = Math.min(12, Math.max(9, Math.round(Math.min(iw, ih) * 0.09)))
        const stepTarget = Math.min(26, Math.max(18, Math.round(Math.min(iw, ih) * 0.18)))
        const nx = Math.max(3, Math.round((x1 - x0) / stepTarget))
        const ny = Math.max(3, Math.round((y1 - y0) / stepTarget))
        const dx = (x1 - x0) / nx
        const dy = (y1 - y0) / ny

        const stemParts: string[] = [`M ${x0} ${y0}`]
        const leaves: string[] = []

        // Top side (left to right)
        for (let i = 0; i < nx; i++) {
          const sx = x0 + i * dx
          const ex = x0 + (i + 1) * dx
          const mx = r2((sx + ex) / 2)
          const dir = i % 2 === 0 ? -1 : 1
          const cy = r2(y0 + dir * amp)
          const attachY = r2(y0 + dir * amp * 0.5)
          stemParts.push(`Q ${mx} ${cy} ${r2(ex)} ${y0}`)
          leaves.push(leafSvg(mx, attachY, dir < 0 ? -40 : 40, leafLen))
        }
        // Right side (top to bottom)
        for (let j = 0; j < ny; j++) {
          const sy = y0 + j * dy
          const ey = y0 + (j + 1) * dy
          const my = r2((sy + ey) / 2)
          const dir = j % 2 === 0 ? 1 : -1
          const cx = r2(x1 + dir * amp)
          const attachX = r2(x1 + dir * amp * 0.5)
          stemParts.push(`Q ${cx} ${my} ${x1} ${r2(ey)}`)
          leaves.push(leafSvg(attachX, my, dir > 0 ? 50 : 130, leafLen))
        }
        // Bottom side (right to left)
        for (let i = 0; i < nx; i++) {
          const sx = x1 - i * dx
          const ex = x1 - (i + 1) * dx
          const mx = r2((sx + ex) / 2)
          const dir = i % 2 === 0 ? 1 : -1
          const cy = r2(y1 + dir * amp)
          const attachY = r2(y1 + dir * amp * 0.5)
          stemParts.push(`Q ${mx} ${cy} ${r2(ex)} ${y1}`)
          leaves.push(leafSvg(mx, attachY, dir > 0 ? 140 : -140, leafLen))
        }
        // Left side (bottom to top)
        for (let j = 0; j < ny; j++) {
          const sy = y1 - j * dy
          const ey = y1 - (j + 1) * dy
          const my = r2((sy + ey) / 2)
          const dir = j % 2 === 0 ? -1 : 1
          const cx = r2(x0 + dir * amp)
          const attachX = r2(x0 + dir * amp * 0.5)
          stemParts.push(`Q ${cx} ${my} ${x0} ${r2(ey)}`)
          leaves.push(leafSvg(attachX, my, dir < 0 ? -130 : -50, leafLen))
        }
        stemParts.push('Z')

        // Corner leaves anchored directly on the stem corners
        leaves.push(leafSvg(x0, y0, -135, leafLen * 0.9))
        leaves.push(leafSvg(x1, y0, -45, leafLen * 0.9))
        leaves.push(leafSvg(x1, y1, 45, leafLen * 0.9))
        leaves.push(leafSvg(x0, y1, 135, leafLen * 0.9))

        return [
          `<path d="${stemParts.join(' ')}" fill="none" stroke="#000000" stroke-width="2.5" stroke-linejoin="round"/>`,
          leaves.join(''),
        ].join('')
      }),
  },

  // 23. CORAÇÕES
  {
    id: 'frame-hearts',
    name: 'Moldura Corações',
    category: 'Festa & Infantil',
    description: 'Borda suave com corações nos quatro cantos e no centro superior e inferior.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-hearts', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const hs = minDim >= 180 ? 27 : 20.5
        const midHs = Math.max(15.5, Math.round(hs * 0.6))
        const off = Math.round(hs * 0.5) + 2
        const pad = Math.round(off * 0.85)
        const corners = [
          [off, off],
          [iw - off, off],
          [off, ih - off],
          [iw - off, ih - off],
        ]
        const hearts = corners
          .map(([cx, cy]) => {
            const d = heartPath(cx, cy, hs)
            return `<path d="${d}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><path d="${d}" fill="#000000"/>`
          })
          .join('')
        const midX = iw / 2
        const midTopD = heartPath(midX, pad, midHs)
        const midBotD = heartPath(midX, ih - pad, midHs)
        return [
          `<rect x="${pad}" y="${pad}" width="${iw - pad * 2}" height="${ih - pad * 2}" rx="12" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          hearts,
          `<path d="${midTopD}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><path d="${midTopD}" fill="#000000"/>`,
          `<path d="${midBotD}" fill="#ffffff" stroke="#ffffff" stroke-width="3"/><path d="${midBotD}" fill="#000000"/>`,
        ].join('')
      }),
  },

  // 24. FESTA COM BANDEIRINHAS
  {
    id: 'frame-bunting-party',
    name: 'Moldura Festa com Bandeirinhas',
    category: 'Festa & Infantil',
    description: 'Cordão festivo de bandeirinhas alternadas no topo com moldura arredondada para lembrancinhas.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-bunting', w, h, (iw, ih) => {
        const x0 = 12
        const x1 = iw - 12
        const flagW = 20
        const count = Math.max(5, Math.floor((x1 - x0) / flagW))
        const fw = (x1 - x0) / count
        const fh = Math.min(15, Math.round(ih * 0.13))
        const flags: string[] = []
        for (let i = 0; i < count; i++) {
          const fx = x0 + i * fw
          const mx = r2(fx + fw / 2)
          const fill = i % 2 === 0 ? '#000000' : '#ffffff'
          flags.push(
            `<polygon points="${r2(fx + 1)},6 ${r2(fx + fw - 1)},6 ${mx},${6 + fh}" fill="${fill}" stroke="#000000" stroke-width="2" stroke-linejoin="round"/>`,
          )
        }
        return [
          `<rect x="4" y="6" width="${iw - 8}" height="${ih - 12}" rx="8" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          flags.join(''),
        ].join('')
      }),
  },

  // 25. LÁPIS ESCOLAR
  {
    id: 'frame-school-pencil',
    name: 'Moldura Lápis Escolar',
    category: 'Festa & Infantil',
    description: 'Moldura estilo caderno escolar decorada com lápis ilustrados no topo e na base.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-pencil', w, h, (iw, ih) => {
        const pLen = Math.min(110, Math.round(iw * 0.42))
        const px = 14
        const by = ih - 12
        const bx = iw - 14 - pLen
        return [
          `<rect x="6" y="10" width="${iw - 12}" height="${ih - 20}" rx="6" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          // Lápis superior (apontando para a direita)
          `<rect x="${px}" y="4" width="12" height="12" rx="2" fill="#000000"/>`,
          `<rect x="${px + 12}" y="4" width="6" height="12" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<rect x="${px + 18}" y="4" width="${pLen - 32}" height="12" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<line x1="${px + 18}" y1="10" x2="${px + pLen - 14}" y2="10" stroke="#000000" stroke-width="2"/>`,
          `<polygon points="${px + pLen - 14},4 ${px + pLen},10 ${px + pLen - 14},16" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<polygon points="${px + pLen - 5},8 ${px + pLen},10 ${px + pLen - 5},12" fill="#000000"/>`,
          // Lápis inferior (apontando para a esquerda)
          `<rect x="${bx + pLen - 12}" y="${by - 4}" width="12" height="12" rx="2" fill="#000000"/>`,
          `<rect x="${bx + pLen - 18}" y="${by - 4}" width="6" height="12" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<rect x="${bx + 14}" y="${by - 4}" width="${pLen - 32}" height="12" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<line x1="${bx + 14}" y1="${by + 2}" x2="${bx + pLen - 18}" y2="${by + 2}" stroke="#000000" stroke-width="2"/>`,
          `<polygon points="${bx + 14},${by - 4} ${bx},${by + 2} ${bx + 14},${by + 8}" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<polygon points="${bx + 5},${by} ${bx},${by + 2} ${bx + 5},${by + 4}" fill="#000000"/>`,
        ].join('')
      }),
  },

  // 26. PATINHAS
  {
    id: 'frame-paw-prints',
    name: 'Moldura Patinhas',
    category: 'Festa & Infantil',
    description: 'Borda tracejada com patinhas nos quatro cantos, perfeita para itens pet e infantis.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-paws', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const s = minDim >= 180 ? 20 : 15
        const off = Math.round(s * 0.72) + 3
        const pad = Math.round(off * 0.78)
        return [
          `<rect x="${pad}" y="${pad}" width="${iw - pad * 2}" height="${ih - pad * 2}" rx="10" fill="none" stroke="#000000" stroke-width="2.2" stroke-dasharray="7 5"/>`,
          `<circle cx="${r2(off)}" cy="${r2(off)}" r="${r2(s * 0.76)}" fill="#ffffff"/>`,
          `<circle cx="${r2(iw - off)}" cy="${r2(off)}" r="${r2(s * 0.76)}" fill="#ffffff"/>`,
          `<circle cx="${r2(off)}" cy="${r2(ih - off)}" r="${r2(s * 0.76)}" fill="#ffffff"/>`,
          `<circle cx="${r2(iw - off)}" cy="${r2(ih - off)}" r="${r2(s * 0.76)}" fill="#ffffff"/>`,
          pawSvg(off, off, s, -20),
          pawSvg(iw - off, off, s, 20),
          pawSvg(off, ih - off, s, 20),
          pawSvg(iw - off, ih - off, s, -20),
        ].join('')
      }),
  },

  // 27. NUVENS SUAVES
  {
    id: 'frame-clouds',
    name: 'Moldura Nuvens Suaves',
    category: 'Festa & Infantil',
    description: 'Contorno fofo em arcos convexos de nuvem nos quatro lados para enxoval e material infantil.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-clouds', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const pad = minDim >= 180 ? 15 : 13
        const x0 = pad
        const y0 = pad
        const x1 = iw - pad
        const y1 = ih - pad
        const spanW = x1 - x0
        const spanH = y1 - y0
        const target = Math.min(28, Math.max(19, Math.round(Math.min(spanW, spanH) * 0.28)))
        const nx = Math.max(3, Math.round(spanW / target))
        const ny = Math.max(3, Math.round(spanH / target))
        const dx = spanW / nx
        const dy = spanH / ny
        const r = r2(Math.max(dx, dy) * 0.54)
        const parts: string[] = [`M ${x0} ${y0}`]
        for (let i = 0; i < nx; i++) {
          const ex = r2(x0 + (i + 1) * dx)
          parts.push(`A ${r} ${r} 0 0 1 ${ex} ${y0}`)
        }
        for (let j = 0; j < ny; j++) {
          const ey = r2(y0 + (j + 1) * dy)
          parts.push(`A ${r} ${r} 0 0 1 ${x1} ${ey}`)
        }
        for (let i = 0; i < nx; i++) {
          const ex = r2(x1 - (i + 1) * dx)
          parts.push(`A ${r} ${r} 0 0 1 ${ex} ${y1}`)
        }
        for (let j = 0; j < ny; j++) {
          const ey = r2(y1 - (j + 1) * dy)
          parts.push(`A ${r} ${r} 0 0 1 ${x0} ${ey}`)
        }
        parts.push('Z')
        return `<path d="${parts.join(' ')}" fill="none" stroke="#000000" stroke-width="2.5" stroke-linejoin="round"/>`
      }),
  },

  // 28. BILHETE COM RECORTES LATERAIS
  {
    id: 'frame-ticket-notched',
    name: 'Moldura Bilhete com Recortes Laterais',
    category: 'Comércio & Cupom',
    description: 'Silhueta clássica de ingresso com entalhes semicirculares nas laterais e borda pontilhada.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-ticket-notch', w, h, (iw, ih) => {
        const x0 = 4
        const y0 = 4
        const x1 = iw - 4
        const y1 = ih - 4
        const nr = Math.min(13, Math.round(ih * 0.14))
        const midY = r2(ih / 2)
        const d = [
          `M ${x0} ${y0}`,
          `L ${x1} ${y0}`,
          `L ${x1} ${r2(midY - nr)}`,
          `A ${nr} ${nr} 0 0 0 ${x1} ${r2(midY + nr)}`,
          `L ${x1} ${y1}`,
          `L ${x0} ${y1}`,
          `L ${x0} ${r2(midY + nr)}`,
          `A ${nr} ${nr} 0 0 0 ${x0} ${r2(midY - nr)}`,
          'Z',
        ].join(' ')
        const ix = x0 + nr + 4
        const iy = y0 + 6
        return [
          `<path d="${d}" fill="none" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>`,
          `<rect x="${ix}" y="${iy}" width="${iw - ix * 2}" height="${ih - iy * 2}" fill="none" stroke="#000000" stroke-width="2" stroke-dasharray="6 4"/>`,
        ].join('')
      }),
  },

  // 29. ETIQUETA COM FURO (TAG)
  {
    id: 'frame-hang-tag',
    name: 'Moldura Etiqueta com Furo (Tag)',
    category: 'Comércio & Cupom',
    description: 'Formato de tag comercial com cantos chanfrados à esquerda e furo reforçado para cordão.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-tag', w, h, (iw, ih) => {
        const x0 = 4
        const y0 = 4
        const x1 = iw - 4
        const y1 = ih - 4
        const bev = Math.min(24, Math.round(Math.min(iw, ih) * 0.24))
        const holeX = x0 + bev + 2
        const holeY = r2(ih / 2)
        const holeR = Math.min(7, Math.round(ih * 0.07))
        const d = [
          `M ${x0 + bev} ${y0}`,
          `L ${x1 - 6} ${y0}`,
          `Q ${x1} ${y0} ${x1} ${y0 + 6}`,
          `L ${x1} ${y1 - 6}`,
          `Q ${x1} ${y1} ${x1 - 6} ${y1}`,
          `L ${x0 + bev} ${y1}`,
          `L ${x0} ${y1 - bev}`,
          `L ${x0} ${y0 + bev}`,
          'Z',
        ].join(' ')
        return [
          `<path d="${d}" fill="none" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>`,
          `<circle cx="${holeX}" cy="${holeY}" r="${holeR}" fill="#ffffff" stroke="#000000" stroke-width="2.5"/>`,
          `<rect x="${holeX + holeR + 8}" y="10" width="${x1 - (holeX + holeR + 14)}" height="${ih - 20}" rx="4" fill="none" stroke="#000000" stroke-width="2"/>`,
        ].join('')
      }),
  },

  // 30. ZEBRADA DE ALERTA NAS BORDAS
  {
    id: 'frame-hazard-zebra',
    name: 'Moldura Zebrada de Alerta',
    category: 'Industrial & Cabos',
    description: 'Faixas diagonais de segurança no topo e na base em preto e branco, com miolo totalmente livre.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-zebra', w, h, (iw, ih) => {
        const bandH = Math.min(14, Math.max(10, Math.round(ih * 0.13)))
        const x0 = 4
        const x1 = iw - 4
        const step = 18
        const stripeW = 9
        const clipId = `zebra-clip-${iw}-${ih}`
        const stripes: string[] = []
        const makeBand = (by: number) => {
          for (let sx = x0 - bandH - step; sx <= x1 + step; sx += step) {
            stripes.push(
              `<polygon points="${r2(sx + bandH)},${by} ${r2(sx + bandH + stripeW)},${by} ${r2(sx + stripeW)},${by + bandH} ${r2(sx)},${by + bandH}" fill="#000000"/>`,
            )
          }
        }
        makeBand(4)
        makeBand(ih - 4 - bandH)
        return [
          `<defs><clipPath id="${clipId}"><rect x="4" y="4" width="${iw - 8}" height="${bandH}" fill="#000000"/><rect x="4" y="${ih - 4 - bandH}" width="${iw - 8}" height="${bandH}" fill="#000000"/></clipPath></defs>`,
          `<g clip-path="url(#${clipId})">${stripes.join('')}</g>`,
          `<rect x="4" y="4" width="${iw - 8}" height="${ih - 8}" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          `<line x1="4" y1="${4 + bandH}" x2="${iw - 4}" y2="${4 + bandH}" stroke="#000000" stroke-width="2"/>`,
          `<line x1="4" y1="${ih - 4 - bandH}" x2="${iw - 4}" y2="${ih - 4 - bandH}" stroke="#000000" stroke-width="2"/>`,
        ].join('')
      }),
  },

  // 31. TÉCNICA COM MARCAS DE CORTE
  {
    id: 'frame-crop-marks',
    name: 'Moldura Técnica com Marcas de Corte',
    category: 'Industrial & Cabos',
    description: 'Marcas de registro, miras centrais e escala técnica nas bordas para uso laboratorial e fabril.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-crop', w, h, (iw, ih) => {
        const arm = 18
        const midX = r2(iw / 2)
        const midY = r2(ih / 2)
        const ticks: string[] = []
        const tickMargin = iw >= 160 ? 40 : Math.round(iw * 0.25)
        const span = Math.max(0, iw - tickMargin * 2)
        const tickCount = iw >= 160 ? Math.max(4, Math.floor(span / 24)) : Math.max(2, Math.floor(span / 16))
        const tStep = span / (tickCount + 1)
        for (let i = 1; i <= tickCount; i++) {
          const tx = r2(tickMargin + i * tStep)
          if (Math.abs(tx - midX) < 7) continue
          ticks.push(`<line x1="${tx}" y1="4" x2="${tx}" y2="9" stroke="#000000" stroke-width="2"/>`)
          ticks.push(`<line x1="${tx}" y1="${ih - 9}" x2="${tx}" y2="${ih - 4}" stroke="#000000" stroke-width="2"/>`)
        }
        return [
          `<rect x="10" y="10" width="${iw - 20}" height="${ih - 20}" fill="none" stroke="#000000" stroke-width="2"/>`,
          // Cantos com marcas de corte estendidas
          `<path d="M 4 ${arm} L 4 4 L ${arm} 4" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          `<path d="M ${iw - arm} 4 L ${iw - 4} 4 L ${iw - 4} ${arm}" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          `<path d="M 4 ${ih - arm} L 4 ${ih - 4} L ${arm} ${ih - 4}" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          `<path d="M ${iw - arm} ${ih - 4} L ${iw - 4} ${ih - 4} L ${iw - 4} ${ih - arm}" fill="none" stroke="#000000" stroke-width="2.5"/>`,
          // Miras de centro
          `<circle cx="${midX}" cy="10" r="4" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<circle cx="${midX}" cy="${ih - 10}" r="4" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<circle cx="10" cy="${midY}" r="4" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          `<circle cx="${iw - 10}" cy="${midY}" r="4" fill="#ffffff" stroke="#000000" stroke-width="2"/>`,
          ticks.join(''),
        ].join('')
      }),
  },

  // 32. PLACA COM PARAFUSOS
  {
    id: 'frame-riveted-plate',
    name: 'Moldura Placa com Parafusos',
    category: 'Industrial & Cabos',
    description: 'Estilo placa metálica de patrimônio ou maquinário com quatro parafusos fenda nos cantos.',
    createNodes: (w, h) =>
      makeSvgFrame('frame-plate', w, h, (iw, ih) => {
        const minDim = Math.min(iw, ih)
        const sr = minDim >= 180 ? 8.5 : 7
        const off = Math.round(sr) + 10
        const screws = [
          [off, off, -35],
          [iw - off, off, 35],
          [off, ih - off, 35],
          [iw - off, ih - off, -35],
        ]
          .map(([cx, cy, ang]) => {
            const rad = (ang * Math.PI) / 180
            const dx = r2(Math.cos(rad) * (sr - 2))
            const dy = r2(Math.sin(rad) * (sr - 2))
            return [
              `<circle cx="${cx}" cy="${cy}" r="${sr}" fill="#ffffff" stroke="#000000" stroke-width="2.5"/>`,
              `<line x1="${r2(cx - dx)}" y1="${r2(cy - dy)}" x2="${r2(cx + dx)}" y2="${r2(cy + dy)}" stroke="#000000" stroke-width="2.5" stroke-linecap="round"/>`,
            ].join('')
          })
          .join('')
        return [
          `<rect x="4" y="4" width="${iw - 8}" height="${ih - 8}" rx="8" fill="none" stroke="#000000" stroke-width="3"/>`,
          screws,
        ].join('')
      }),
  },
]
