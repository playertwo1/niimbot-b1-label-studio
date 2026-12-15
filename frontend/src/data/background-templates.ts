import type { NodeConfig } from '../components/designer/LabelCanvas'

export interface BackgroundDefinition {
  readonly id: string // 'background-...'
  readonly name: string
  readonly category: 'Geométricos' | 'Natureza' | 'Festa & Infantil' | 'Texturas'
  readonly description: string
  readonly createSvg: (width: number, height: number) => string
}

let nodeSequence = 0

function createUniqueBackgroundId(): string {
  nodeSequence += 1
  return `background-${Date.now().toString(36)}-${nodeSequence.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/** PRNG determinístico (Mulberry32) para padrões dispersos com semente fixa. */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface PanelBox {
  x: number
  y: number
  w: number
  h: number
  rx: number
}

function computeCenterPanel(width: number, height: number): PanelBox {
  const w = Math.max(1, Math.round(width * 0.74))
  const h = Math.max(1, Math.round(height * 0.66))
  const x = Math.round((width - w) / 2)
  const y = Math.round((height - h) / 2)
  const rx = Math.max(6, Math.min(16, Math.round(Math.min(w, h) * 0.08)))
  return { x, y, w, h, rx }
}

function renderPanel(panel: PanelBox, doubleBorder = false): string {
  const main = `<rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" rx="${panel.rx}" fill="#ffffff" stroke="#000000" stroke-width="2.5"/>`
  if (!doubleBorder) return main
  const inset = 5
  const innerRx = Math.max(3, panel.rx - 3)
  const inner = `<rect x="${panel.x + inset}" y="${panel.y + inset}" width="${panel.w - inset * 2}" height="${panel.h - inset * 2}" rx="${innerRx}" fill="none" stroke="#000000" stroke-width="2"/>`
  return `${main}${inner}`
}

function wrapSvg(width: number, height: number, defs: string, body: string): string {
  const defsBlock = defs ? `<defs>${defs}</defs>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defsBlock}<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>${body}</svg>`
}

function buildPatternSvg(
  width: number,
  height: number,
  patternId: string,
  tileW: number,
  tileH: number,
  tileContent: string,
  doublePanel = false,
): string {
  const panel = computeCenterPanel(width, height)
  const defs = `<pattern id="${patternId}" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse">${tileContent}</pattern>`
  const body = `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#${patternId})"/>${renderPanel(panel, doublePanel)}`
  return wrapSvg(width, height, defs, body)
}

function starPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? outerR : innerR
    const px = (cx + Math.cos(angle) * r).toFixed(1)
    const py = (cy + Math.sin(angle) * r).toFixed(1)
    pts.push(`${i === 0 ? 'M' : 'L'}${px} ${py}`)
  }
  return `${pts.join(' ')} Z`
}

function heartPath(cx: number, cy: number, size: number): string {
  const s = size
  const topY = (cy - s * 0.25).toFixed(1)
  const botY = (cy + s * 0.65).toFixed(1)
  const leftX = (cx - s * 0.85).toFixed(1)
  const rightX = (cx + s * 0.85).toFixed(1)
  const ctrlTopY = (cy - s * 0.85).toFixed(1)
  const ctrlMidY = (cy + s * 0.15).toFixed(1)
  return `M${cx.toFixed(1)} ${botY} C${leftX} ${ctrlMidY} ${leftX} ${ctrlTopY} ${cx.toFixed(1)} ${topY} C${rightX} ${ctrlTopY} ${rightX} ${ctrlMidY} ${cx.toFixed(1)} ${botY} Z`
}

function pawSvg(cx: number, cy: number, scale: number, angleDeg: number): string {
  return `<g transform="translate(${cx} ${cy}) rotate(${angleDeg}) scale(${scale})">
    <ellipse cx="0" cy="3" rx="4.2" ry="3.4" fill="#000000"/>
    <circle cx="-5.2" cy="-2.2" r="1.7" fill="#000000"/>
    <circle cx="-2" cy="-4.6" r="1.7" fill="#000000"/>
    <circle cx="2" cy="-4.6" r="1.7" fill="#000000"/>
    <circle cx="5.2" cy="-2.2" r="1.7" fill="#000000"/>
  </g>`
}

function flowerSvg(cx: number, cy: number, r: number): string {
  const petals: string[] = []
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2
    const px = (cx + Math.cos(a) * r * 0.72).toFixed(1)
    const py = (cy + Math.sin(a) * r * 0.72).toFixed(1)
    petals.push(`<circle cx="${px}" cy="${py}" r="${(r * 0.48).toFixed(1)}" fill="#ffffff" stroke="#000000" stroke-width="2"/>`)
  }
  return `${petals.join('')}<circle cx="${cx}" cy="${cy}" r="${(r * 0.36).toFixed(1)}" fill="#000000"/>`
}

export const BACKGROUND_TEMPLATES: readonly BackgroundDefinition[] = Object.freeze([
  // 1. Bolinhas
  {
    id: 'background-bolinhas',
    name: 'Bolinhas Clássicas',
    category: 'Festa & Infantil',
    description: 'Poá clássico com bolinhas intercaladas e painel central arredondado.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-bolinhas',
        24,
        24,
        '<circle cx="6" cy="6" r="3.2" fill="#000000"/><circle cx="18" cy="18" r="3.2" fill="#000000"/>',
      ),
  },

  // 2. Listras diagonais
  {
    id: 'background-listras-diagonais',
    name: 'Listras Diagonais',
    category: 'Geométricos',
    description: 'Faixas diagonais a 45 graus com espaçamento amplo para impressão nítida.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-listras-diagonais',
        16,
        16,
        '<path d="M-4 4 L4 -4 M0 16 L16 0 M12 20 L20 12" stroke="#000000" stroke-width="3" stroke-linecap="square"/>',
      ),
  },

  // 3. Listras verticais
  {
    id: 'background-listras-verticais',
    name: 'Listras Verticais',
    category: 'Geométricos',
    description: 'Listras verticais clássicas em ritmo uniforme ao redor do painel.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-listras-verticais',
        14,
        14,
        '<rect x="0" y="0" width="4" height="14" fill="#000000"/>',
      ),
  },

  // 4. Xadrez vichy
  {
    id: 'background-xadrez-vichy',
    name: 'Xadrez Vichy',
    category: 'Texturas',
    description: 'Xadrez estilo toalha de piquenique adaptado em traços 1 bit sem borrões.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-xadrez-vichy',
        20,
        20,
        '<rect x="0" y="0" width="8" height="8" fill="#000000"/>' +
          '<rect x="10" y="0" width="2" height="8" fill="#000000"/>' +
          '<rect x="14" y="0" width="2" height="8" fill="#000000"/>' +
          '<rect x="18" y="0" width="2" height="8" fill="#000000"/>' +
          '<rect x="0" y="10" width="8" height="2" fill="#000000"/>' +
          '<rect x="0" y="14" width="8" height="2" fill="#000000"/>' +
          '<rect x="0" y="18" width="8" height="2" fill="#000000"/>',
      ),
  },

  // 5. Xadrez de corrida
  {
    id: 'background-xadrez-corrida',
    name: 'Xadrez de Corrida',
    category: 'Geométricos',
    description: 'Quadriculado estilo bandeira de chegada com respiro branco entre os quadros.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-xadrez-corrida',
        20,
        20,
        '<rect x="0.5" y="0.5" width="9" height="9" fill="#000000"/>' +
          '<rect x="10.5" y="10.5" width="9" height="9" fill="#000000"/>',
        true,
      ),
  },

  // 6. Losangos
  {
    id: 'background-losangos',
    name: 'Losangos',
    category: 'Geométricos',
    description: 'Malha de losangos geométricos com ponto central em cada célula.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-losangos',
        24,
        24,
        '<path d="M12 0 L24 12 L12 24 L0 12 Z" fill="none" stroke="#000000" stroke-width="2.2"/>' +
          '<circle cx="12" cy="12" r="2" fill="#000000"/>',
      ),
  },

  // 7. Hexágonos
  {
    id: 'background-hexagonos',
    name: 'Hexágonos',
    category: 'Geométricos',
    description: 'Trama hexagonal estilo colmeia com linhas contínuas de alta definição.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-hexagonos',
        36,
        21,
        '<path d="M0 10.5 L6 0 L18 0 L24 10.5 L18 21 L6 21 Z M24 10.5 L36 10.5" fill="none" stroke="#000000" stroke-width="2.2" stroke-linejoin="round"/>',
      ),
  },

  // 8. Triângulos
  {
    id: 'background-triangulos',
    name: 'Triângulos',
    category: 'Geométricos',
    description: 'Mosaico moderno de triângulos vazados e núcleos sólidos.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-triangulos',
        24,
        24,
        '<path d="M0 0 L24 0 L12 24 Z M0 24 L24 24" fill="none" stroke="#000000" stroke-width="2" stroke-linejoin="round"/>' +
          '<path d="M12 5 L16 13 L8 13 Z" fill="#000000"/>',
      ),
  },

  // 9. Zigue-zague
  {
    id: 'background-zigue-zague',
    name: 'Zigue-Zague',
    category: 'Geométricos',
    description: 'Ondulação angular em chevron com ritmo marcante e ótima leitura.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-zigue-zague',
        24,
        16,
        '<path d="M-12 4 L0 12 L12 4 L24 12 L36 4" fill="none" stroke="#000000" stroke-width="3" stroke-linejoin="miter"/>',
      ),
  },

  // 10. Ondas
  {
    id: 'background-ondas',
    name: 'Ondas',
    category: 'Natureza',
    description: 'Curvas fluidas em ondas suaves para embalagens e produtos artesanais.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-ondas',
        32,
        16,
        '<path d="M0 8 Q8 2 16 8 T32 8" fill="none" stroke="#000000" stroke-width="2.5" stroke-linecap="round"/>',
      ),
  },

  // 11. Escamas
  {
    id: 'background-escamas',
    name: 'Escamas',
    category: 'Texturas',
    description: 'Arcos sobrepostos em fileiras alternadas formando escamas contínuas.',
    createSvg: (w, h) => {
      const rows = [
        { y: 30, xs: [-12, 12, 36] },
        { y: 20, xs: [0, 24] },
        { y: 10, xs: [-12, 12, 36] },
        { y: 0, xs: [0, 24] },
        { y: -10, xs: [-12, 12, 36] },
      ]
      const circles = rows
        .flatMap(({ y, xs }) =>
          xs.map(
            (x) =>
              `<circle cx="${x}" cy="${y}" r="12" fill="#ffffff" stroke="#000000" stroke-width="2.2"/>`,
          ),
        )
        .join('')
      return buildPatternSvg(w, h, 'pat-escamas', 24, 20, circles)
    },
  },

  // 12. Folhas
  {
    id: 'background-folhas',
    name: 'Folhas',
    category: 'Natureza',
    description: 'Estampa botânica de folhas contornadas com nervura central.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-folhas',
        36,
        36,
        '<g transform="translate(10 10) rotate(-35)">' +
          '<path d="M0 -8 C5 -4 5 4 0 8 C-5 4 -5 -4 0 -8 Z" fill="#ffffff" stroke="#000000" stroke-width="2"/>' +
          '<line x1="0" y1="-6" x2="0" y2="8" stroke="#000000" stroke-width="2"/>' +
          '</g>' +
          '<g transform="translate(28 28) rotate(35)">' +
          '<path d="M0 -8 C5 -4 5 4 0 8 C-5 4 -5 -4 0 -8 Z" fill="#ffffff" stroke="#000000" stroke-width="2"/>' +
          '<line x1="0" y1="-6" x2="0" y2="8" stroke="#000000" stroke-width="2"/>' +
          '</g>',
      ),
  },

  // 13. Flores
  {
    id: 'background-flores',
    name: 'Flores',
    category: 'Natureza',
    description: 'Margaridas delicadas de cinco pétalas com miolo sólido e pontinhos.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-flores',
        40,
        40,
        `${flowerSvg(11, 11, 7)}${flowerSvg(31, 31, 6.5)}<circle cx="31" cy="10" r="1.8" fill="#000000"/><circle cx="10" cy="31" r="1.8" fill="#000000"/>`,
      ),
  },

  // 14. Galhos
  {
    id: 'background-galhos',
    name: 'Galhos Botânicos',
    category: 'Natureza',
    description: 'Raminhos botânicos com caule curvo e folhas alternadas em direções variadas.',
    createSvg: (w, h) => {
      const sprigLeaf = (x: number, y: number, angleDeg: number, len: number): string => {
        const halfW = (len * 0.36).toFixed(1)
        const midX = (len * 0.48).toFixed(1)
        return `<g transform="translate(${x} ${y}) rotate(${angleDeg})"><path d="M0 0 Q${midX} -${halfW} ${len} 0 Q${midX} ${halfW} 0 0 Z" fill="#000000"/></g>`
      }
      const sprig = (cx: number, cy: number, angleDeg: number): string =>
        `<g transform="translate(${cx} ${cy}) rotate(${angleDeg})">` +
        '<path d="M0 13 Q-2.5 0 1.5 -13" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"/>' +
        sprigLeaf(-0.7, 8.6, -138, 8.5) +
        sprigLeaf(-0.9, 5.5, -42, 8.5) +
        sprigLeaf(-0.9, 0.0, -135, 8.5) +
        sprigLeaf(-0.6, -3.1, -40, 8.0) +
        sprigLeaf(0.2, -7.8, -128, 7.5) +
        sprigLeaf(0.8, -10.4, -42, 7.5) +
        sprigLeaf(1.5, -13.0, -78, 6.5) +
        '</g>'
      const tile =
        sprig(18, 19, -24) +
        sprig(54, 19, 32) +
        sprig(18, 55, 152) +
        sprig(54, 55, -142)
      return buildPatternSvg(w, h, 'pat-galhos', 72, 72, tile)
    },
  },

  // 15. Confete
  {
    id: 'background-confete',
    name: 'Confete',
    category: 'Festa & Infantil',
    description: 'Confetes e serpentinas festivas espalhados de forma equilibrada.',
    createSvg: (w, h) => {
      const panel = computeCenterPanel(w, h)
      const rng = createSeededRng(202615)
      const items: string[] = []
      const cell = 26
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(h / cell)
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = Math.round(c * cell + 5 + rng() * (cell - 10))
          const cy = Math.round(r * cell + 5 + rng() * (cell - 10))
          if (
            cx > panel.x + 6 &&
            cx < panel.x + panel.w - 6 &&
            cy > panel.y + 6 &&
            cy < panel.y + panel.h - 6
          ) {
            continue
          }
          const kind = Math.floor(rng() * 3)
          const rot = Math.round(rng() * 160)
          if (kind === 0) {
            items.push(`<circle cx="${cx}" cy="${cy}" r="2.6" fill="#000000"/>`)
          } else if (kind === 1) {
            items.push(
              `<rect x="${cx - 4}" y="${cy - 1.5}" width="8" height="3" rx="1" fill="#000000" transform="rotate(${rot} ${cx} ${cy})"/>`,
            )
          } else {
            items.push(
              `<path d="M${cx - 4} ${cy + 3} L${cx} ${cy - 4} L${cx + 4} ${cy + 3} Z" fill="none" stroke="#000000" stroke-width="2" transform="rotate(${rot} ${cx} ${cy})"/>`,
            )
          }
        }
      }
      return wrapSvg(w, h, '', `${items.join('')}${renderPanel(panel)}`)
    },
  },

  // 16. Estrelas
  {
    id: 'background-estrelas',
    name: 'Estrelas',
    category: 'Festa & Infantil',
    description: 'Estrelas de cinco pontas em dois tamanhos com brilho clássico.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-estrelas',
        36,
        36,
        `<path d="${starPath(10, 10, 7, 3)}" fill="#ffffff" stroke="#000000" stroke-width="2" stroke-linejoin="round"/>` +
          `<path d="${starPath(28, 28, 5.5, 2.4)}" fill="#000000"/>` +
          '<circle cx="28" cy="9" r="1.8" fill="#000000"/>' +
          '<circle cx="9" cy="28" r="1.8" fill="#000000"/>',
      ),
  },

  // 17. Corações
  {
    id: 'background-coracoes',
    name: 'Corações',
    category: 'Festa & Infantil',
    description: 'Corações alternados entre contorno e preenchimento sólido.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-coracoes',
        32,
        32,
        `<path d="${heartPath(9, 10, 7)}" fill="#000000"/>` +
          `<path d="${heartPath(25, 25, 6.5)}" fill="#ffffff" stroke="#000000" stroke-width="2" stroke-linejoin="round"/>`,
      ),
  },

  // 18. Patinhas
  {
    id: 'background-patinhas',
    name: 'Patinhas',
    category: 'Festa & Infantil',
    description: 'Pegadas de patinhas divertidas para identificação escolar e pets.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-patinhas',
        38,
        38,
        `${pawSvg(11, 11, 1, -18)}${pawSvg(29, 29, 0.9, 16)}`,
      ),
  },

  // 19. Grade pontilhada
  {
    id: 'background-grade-pontilhada',
    name: 'Grade Pontilhada',
    category: 'Texturas',
    description: 'Grade minimalista de pontos regulares inspirada em cadernos pontilhados.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-grade-pontilhada',
        14,
        14,
        '<circle cx="7" cy="7" r="2" fill="#000000"/>',
        true,
      ),
  },

  // 20. Tijolinhos
  {
    id: 'background-tijolinhos',
    name: 'Tijolinhos',
    category: 'Texturas',
    description: 'Textura de parede de tijolos alinhados em fileiras alternadas.',
    createSvg: (w, h) =>
      buildPatternSvg(
        w,
        h,
        'pat-tijolinhos',
        32,
        20,
        '<path d="M0 0 L32 0 M0 10 L32 10 M16 0 L16 10 M0 10 L0 20 M32 10 L32 20" fill="none" stroke="#000000" stroke-width="2.2"/>',
      ),
  },
])

/** Um nó image do tamanho da área; id começa com 'background-' e é único a cada chamada. */
export function createBackgroundNode(
  background: BackgroundDefinition,
  width: number,
  height: number,
): NodeConfig {
  const svg = background.createSvg(width, height)
  return {
    id: createUniqueBackgroundId(),
    type: 'image',
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  }
}
