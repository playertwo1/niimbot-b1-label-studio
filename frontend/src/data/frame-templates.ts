import type { NodeConfig } from '../components/designer/LabelCanvas'
import { svgToDataUrl, uid } from './frame-svg.ts'

export { svgToDataUrl, uid }

export type FrameCategory =
  | 'Básicas'
  | 'Vintage & Botica'
  | 'Comércio & Cupom'
  | 'Industrial & Cabos'
  | 'Floral & Natureza'
  | 'Festa & Infantil'
  | 'Decorativas'

export interface FrameDefinition {
  readonly id: string
  readonly name: string
  readonly category: FrameCategory
  readonly description: string
  readonly createNodes: (canvasWidth: number, canvasHeight: number) => NodeConfig[]
}

const BASE_FRAME_TEMPLATES: readonly FrameDefinition[] = [
  // 1. MOLDURA DUPLA APOTHECARY (Top 1 Pinterest & Etsy)
  {
    id: 'frame-double-apothecary',
    name: 'Moldura Dupla Clássica (Apothecary)',
    category: 'Vintage & Botica',
    description: 'Borda externa sólida com filete interno fino. Estilo luxo para potes de despensa, temperos e cosméticos.',
    createNodes: (w, h) => {
      const pad = 20
      return [
        {
          id: uid('frame-outer'),
          type: 'rect',
          x: pad,
          y: 16,
          width: w - pad * 2,
          height: h - 32,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 3,
        },
        {
          id: uid('frame-inner'),
          type: 'rect',
          x: pad + 6,
          y: 22,
          width: w - pad * 2 - 12,
          height: h - 44,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 1.5,
        },
      ]
    },
  },

  // 2. MOLDURA SIMPLES SÓLIDA
  {
    id: 'frame-simple-solid',
    name: 'Moldura Simples Retangular',
    category: 'Básicas',
    description: 'Borda retangular uniforme de 3 px delimitando toda a área útil de impressão.',
    createNodes: (w, h) => [
      {
        id: uid('frame-solid'),
        type: 'rect',
        x: 20,
        y: 16,
        width: w - 40,
        height: h - 32,
        rotation: 0,
        fill: 'transparent',
        stroke: '#000000',
        strokeWidth: 3,
      },
    ],
  },

  // 3. MOLDURA COM CANTOS ARREDONDADOS
  {
    id: 'frame-rounded',
    name: 'Moldura Cantos Arredondados',
    category: 'Básicas',
    description: 'Borda suave com cantos arredondados para caixas organizadoras e identificação pessoal.',
    createNodes: (w, h) => {
      const x = 12
      const y = 8
      const iw = w - 24
      const ih = h - 16
      const r = Math.min(20, Math.round(Math.min(iw, ih) * 0.18))
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${iw}" height="${ih}" viewBox="0 0 ${iw} ${ih}"><rect x="4" y="4" width="${iw - 8}" height="${ih - 8}" rx="${r}" ry="${r}" fill="none" stroke="#000000" stroke-width="3"/></svg>`
      return [
        {
          id: uid('frame-round'),
          type: 'image',
          x,
          y,
          width: iw,
          height: ih,
          rotation: 0,
          src: svgToDataUrl(svg),
        },
      ]
    },
  },

  // 4. MOLDURA INDUSTRIAL / ALERTA (Tarja Superior)
  {
    id: 'frame-industrial-alert',
    name: 'Moldura com Tarja de Alerta',
    category: 'Industrial & Cabos',
    description: 'Tarja superior preta sólida com texto invertido em branco e compartimento inferior com borda.',
    createNodes: (w, h) => {
      const isStandard = w >= 300 && h >= 200
      const innerH = h - 32
      const barH = isStandard
        ? 48
        : Math.max(26, Math.min(48, Math.round(innerH * 0.28), Math.round(w * 0.3)))
      const textX = isStandard ? 24 : 22
      const textW = isStandard ? w - 48 : w - 44
      const textPadY = isStandard ? 6 : 3
      const textH = barH - textPadY * 2
      const fontSize = isStandard
        ? 22
        : Math.max(9, Math.min(22, Math.floor(textH * 0.65), Math.floor(textW / 13.5)))
      return [
        {
          id: uid('frame-alert-top'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: barH,
          rotation: 0,
          fill: '#000000',
          stroke: '#000000',
          strokeWidth: 0,
        },
        {
          id: uid('frame-alert-txt'),
          type: 'text',
          x: textX,
          y: 16 + textPadY,
          width: textW,
          height: textH,
          rotation: 0,
          text: '⚠ ATENÇÃO / AVISO ⚠',
          fontSize,
          fontStyle: 'bold',
          fontFamily: 'Arial',
          align: 'center',
          fill: '#ffffff',
          heightMode: 'manual',
          verticalAlign: 'middle',
        },
        {
          id: uid('frame-alert-body'),
          type: 'rect',
          x: 20,
          y: 16 + barH,
          width: w - 40,
          height: h - 32 - barH,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 3,
        },
      ]
    },
  },

  // 5. MOLDURA CANTOS EM L (Corner Ticks / Minimalista)
  {
    id: 'frame-corner-ticks',
    name: 'Moldura Cantos Marcados (L-Ticks)',
    category: 'Básicas',
    description: 'Estilo arquitetônico minimalista com cantos marcados em L e centro aberto.',
    createNodes: (w, h) => {
      const arm = 30
      const x1 = 20
      const y1 = 16
      const x2 = w - 20
      const y2 = h - 16
      return [
        {
          id: uid('corner-tl'),
          type: 'line',
          x: x1,
          y: y1,
          points: [0, arm, 0, 0, arm, 0],
          stroke: '#000000',
          strokeWidth: 3,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('corner-tr'),
          type: 'line',
          x: x2,
          y: y1,
          points: [-arm, 0, 0, 0, 0, arm],
          stroke: '#000000',
          strokeWidth: 3,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('corner-bl'),
          type: 'line',
          x: x1,
          y: y2,
          points: [0, -arm, 0, 0, arm, 0],
          stroke: '#000000',
          strokeWidth: 3,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('corner-br'),
          type: 'line',
          x: x2,
          y: y2,
          points: [-arm, 0, 0, 0, 0, -arm],
          stroke: '#000000',
          strokeWidth: 3,
          draggable: true,
          rotation: 0,
        },
      ]
    },
  },

  // 6. MOLDURA TICKET / SERRILHADA COM PICOTE
  {
    id: 'frame-ticket-stub',
    name: 'Moldura Cupom / Bilhete com Picote',
    category: 'Comércio & Cupom',
    description: 'Design de ticket retrô com divisória vertical de canhoto e recortes circulares de picote.',
    createNodes: (w, h) => {
      const splitX = w >= 300 ? 110 : Math.min(110, Math.round(20 + (w - 40) * 0.34))
      return [
        {
          id: uid('ticket-box'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: h - 32,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 2,
        },
        {
          id: uid('ticket-line'),
          type: 'line',
          x: splitX,
          y: 20,
          points: [0, 0, 0, h - 40],
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('ticket-punch-top'),
          type: 'circle',
          x: splitX,
          y: 16,
          radiusX: 10,
          radiusY: 10,
          fill: '#ffffff',
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('ticket-punch-bottom'),
          type: 'circle',
          x: splitX,
          y: h - 16,
          radiusX: 10,
          radiusY: 10,
          fill: '#ffffff',
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
      ]
    },
  },

  // 7. MOLDURA BANDEIRA DE CABOS (Dupla Face)
  {
    id: 'frame-cable-flag',
    name: 'Moldura Divisória para Cabos (Flag)',
    category: 'Industrial & Cabos',
    description: 'Moldura dividida ao meio por linha central de dobra para leitura espelhada nos dois lados do cabo.',
    createNodes: (w, h) => {
      const midX = Math.round(w / 2)
      return [
        {
          id: uid('cable-outer'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: h - 32,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 2,
        },
        {
          id: uid('cable-fold-line'),
          type: 'line',
          x: midX,
          y: 20,
          points: [0, 0, 0, h - 40],
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
      ]
    },
  },

  // 8. MOLDURA COM CABEÇALHO DIVIDIDO
  {
    id: 'frame-split-header',
    name: 'Moldura com Cabeçalho e Divisória',
    category: 'Básicas',
    description: 'Borda externa retangular com linha horizontal separando a área de título do conteúdo.',
    createNodes: (w, h) => {
      const isStandard = w >= 300 && h >= 200
      const headerOffset = isStandard
        ? 52
        : Math.max(22, Math.min(52, Math.round((h - 32) * 0.26)))
      return [
        {
          id: uid('split-outer'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: h - 32,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 3,
        },
        {
          id: uid('split-line'),
          type: 'line',
          x: 26,
          y: 16 + headerOffset,
          points: [0, 0, w - 52, 0],
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
      ]
    },
  },

  // 9. MOLDURA TRÍPLICE (Cabeçalho + Miolo + Rodapé)
  {
    id: 'frame-three-sections',
    name: 'Moldura Tríplice (3 Seções)',
    category: 'Básicas',
    description: 'Compartimentada em cabeçalho, corpo e rodapé para rótulos técnicos e lotes de produção.',
    createNodes: (w, h) => {
      const isStandard = w >= 300 && h >= 200
      const secOffset = isStandard
        ? 48
        : Math.max(20, Math.min(48, Math.round((h - 32) * 0.24)))
      return [
        {
          id: uid('tri-outer'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: h - 32,
          rotation: 0,
          fill: 'transparent',
          stroke: '#000000',
          strokeWidth: 3,
        },
        {
          id: uid('tri-line-1'),
          type: 'line',
          x: 26,
          y: 16 + secOffset,
          points: [0, 0, w - 52, 0],
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
        {
          id: uid('tri-line-2'),
          type: 'line',
          x: 26,
          y: h - 16 - secOffset,
          points: [0, 0, w - 52, 0],
          stroke: '#000000',
          strokeWidth: 2,
          draggable: true,
          rotation: 0,
        },
      ]
    },
  },
]

import { EXTRA_FRAME_TEMPLATES } from './frame-templates-extra.ts'

export const FRAME_TEMPLATES: readonly FrameDefinition[] = Object.freeze([
  ...BASE_FRAME_TEMPLATES,
  ...EXTRA_FRAME_TEMPLATES,
])
