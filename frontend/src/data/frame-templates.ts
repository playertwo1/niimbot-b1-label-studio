import type { NodeConfig } from '../components/designer/LabelCanvas'

export interface FrameDefinition {
  readonly id: string
  readonly name: string
  readonly category: 'Básicas' | 'Vintage & Botica' | 'Comércio & Cupom' | 'Industrial & Cabos'
  readonly description: string
  readonly createNodes: (canvasWidth: number, canvasHeight: number) => NodeConfig[]
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`
}

export const FRAME_TEMPLATES: readonly FrameDefinition[] = Object.freeze([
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
          fill: '#ffffff',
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
        fill: '#ffffff',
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
    createNodes: (w, h) => [
      {
        id: uid('frame-round'),
        type: 'rect',
        x: 20,
        y: 16,
        width: w - 40,
        height: h - 32,
        rotation: 0,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 3,
      },
    ],
  },

  // 4. MOLDURA INDUSTRIAL / ALERTA (Tarja Superior)
  {
    id: 'frame-industrial-alert',
    name: 'Moldura com Tarja de Alerta',
    category: 'Industrial & Cabos',
    description: 'Tarja superior preta sólida com texto invertido em branco e compartimento inferior com borda.',
    createNodes: (w, h) => [
      {
        id: uid('frame-alert-top'),
        type: 'rect',
        x: 20,
        y: 16,
        width: w - 40,
        height: 48,
        rotation: 0,
        fill: '#000000',
        stroke: '#000000',
        strokeWidth: 0,
      },
      {
        id: uid('frame-alert-txt'),
        type: 'text',
        x: 24,
        y: 22,
        width: w - 48,
        height: 36,
        rotation: 0,
        text: '⚠ ATENÇÃO / AVISO ⚠',
        fontSize: 22,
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
        y: 64,
        width: w - 40,
        height: h - 80,
        rotation: 0,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 3,
      },
    ],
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
      const splitX = 110
      return [
        {
          id: uid('ticket-box'),
          type: 'rect',
          x: 20,
          y: 16,
          width: w - 40,
          height: h - 32,
          rotation: 0,
          fill: '#ffffff',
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
          fill: '#ffffff',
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
    createNodes: (w, h) => [
      {
        id: uid('split-outer'),
        type: 'rect',
        x: 20,
        y: 16,
        width: w - 40,
        height: h - 32,
        rotation: 0,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 3,
      },
      {
        id: uid('split-line'),
        type: 'line',
        x: 26,
        y: 68,
        points: [0, 0, w - 52, 0],
        stroke: '#000000',
        strokeWidth: 2,
        draggable: true,
        rotation: 0,
      },
    ],
  },

  // 9. MOLDURA TRÍPLICE (Cabeçalho + Miolo + Rodapé)
  {
    id: 'frame-three-sections',
    name: 'Moldura Tríplice (3 Seções)',
    category: 'Básicas',
    description: 'Compartimentada em cabeçalho, corpo e rodapé para rótulos técnicos e lotes de produção.',
    createNodes: (w, h) => [
      {
        id: uid('tri-outer'),
        type: 'rect',
        x: 20,
        y: 16,
        width: w - 40,
        height: h - 32,
        rotation: 0,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 3,
      },
      {
        id: uid('tri-line-1'),
        type: 'line',
        x: 26,
        y: 64,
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
        y: h - 64,
        points: [0, 0, w - 52, 0],
        stroke: '#000000',
        strokeWidth: 2,
        draggable: true,
        rotation: 0,
      },
    ],
  },
])
