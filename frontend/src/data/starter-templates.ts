import type { NodeConfig } from '../components/designer/LabelCanvas'
import type { Template } from '../types/project'

/**
 * Dados locais de origem para exemplos da galeria planejada em G5.3.
 * Coordenadas usam o canvas 400×240 do perfil simple-50x30 e ficam dentro
 * da área segura inicial: x=24..376, y=16..224.
 */
export interface StarterTemplateDefinition {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly description: string
  readonly content: Omit<Template, 'id' | 'created_at' | 'updated_at'>
}

const BLACK = '#000000'
const WHITE = '#FFFFFF'
const PROFILE = 'simple-50x30'

function textNode(
  id: string,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal',
): NodeConfig {
  return {
    id,
    type: 'text',
    x,
    y,
    width,
    height: fontSize + 10,
    rotation: 0,
    text,
    fontSize,
    fontStyle,
    fontFamily: 'Arial',
    align: 'left',
    fill: BLACK,
    heightMode: 'manual',
    verticalAlign: 'middle',
  }
}

function rectNode(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeWidth = 3,
  fill = WHITE,
): NodeConfig {
  return { id, type: 'rect', x, y, width, height, rotation: 0, fill, stroke: BLACK, strokeWidth }
}

function lineNode(id: string, x: number, y: number, points: number[], strokeWidth = 3): NodeConfig {
  return { id, type: 'line', x, y, points, stroke: BLACK, strokeWidth, draggable: true, rotation: 0 }
}

function circleNode(id: string, x: number, y: number, radiusX: number, radiusY = radiusX): NodeConfig {
  return {
    id,
    type: 'circle',
    x,
    y,
    radiusX,
    radiusY,
    fill: WHITE,
    stroke: BLACK,
    strokeWidth: 3,
    draggable: true,
    rotation: 0,
  }
}

function defineStarter(
  id: string,
  name: string,
  category: string,
  description: string,
  nodes: NodeConfig[],
): StarterTemplateDefinition {
  const canvasNodes = Object.freeze(nodes.map((node) => Object.freeze({ ...node }))) as unknown as NodeConfig[]
  const content: Omit<Template, 'id' | 'created_at' | 'updated_at'> = Object.freeze({
    name,
    mode: 'canvas',
    canvas_json: JSON.stringify({ version: 1, nodes: canvasNodes }),
    html: null,
    variables: Object.freeze([]) as unknown as Template['variables'],
    label_profile: PROFILE,
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 3,
    print_rows: Object.freeze([]) as unknown as Template['print_rows'],
    variable_text: null,
  })

  return Object.freeze({ id, name, category, description, content })
}

/** Catálogo original: consumidores devem criar uma cópia antes de editar ou persistir. */
export const starterTemplates: readonly StarterTemplateDefinition[] = Object.freeze([
  defineStarter(
    'starter-charger',
    'Carregador',
    'Eletrônicos',
    'Identificação de carregador com potência e conector editáveis.',
    [
      rectNode('charger-body', 42, 78, 48, 68, 5),
      lineNode('charger-prongs', 54, 67, [0, 0, 0, 11, 22, 0, 22, 11], 4),
      lineNode('charger-cable', 90, 109, [0, 0, 17, 0, 17, 18], 4),
      textNode('charger-title', 'CARREGADOR', 122, 76, 226, 34, 'bold'),
      textNode('charger-detail', 'USB-C · 65 W', 122, 118, 226, 26),
    ],
  ),
  defineStarter(
    'starter-cable',
    'Cabo',
    'Eletrônicos',
    'Identificação de cabo com conectores esquemáticos e tipo editável.',
    [
      lineNode('cable-wire', 42, 109, [0, 0, 18, 0, 24, -16, 41, -16, 47, 0, 64, 0], 4),
      rectNode('cable-left-connector', 32, 99, 12, 20, 3),
      rectNode('cable-right-connector', 104, 87, 16, 20, 3),
      lineNode('cable-right-tip', 120, 92, [0, 0, 8, 0, 8, 10, 0, 10], 3),
      textNode('cable-title', 'CABO USB-C', 142, 76, 206, 32, 'bold'),
      textNode('cable-detail', '1 m · dados e carga', 142, 118, 206, 22),
    ],
  ),
  defineStarter(
    'starter-box',
    'Caixa',
    'Organização',
    'Etiqueta de caixa com símbolo geométrico de embalagem e campo de conteúdo.',
    [
      rectNode('box-front', 42, 92, 54, 48, 3),
      lineNode('box-top', 42, 92, [0, 0, 27, -15, 54, 0], 3),
      lineNode('box-seam', 69, 77, [0, 0, 0, 63], 3),
      lineNode('box-flap', 42, 92, [27, 15, 54, 0], 3),
      textNode('box-title', 'CAIXA', 122, 76, 226, 34, 'bold'),
      textNode('box-detail', 'CONTEÚDO: ______', 122, 118, 226, 22),
    ],
  ),
  defineStarter(
    'starter-tool',
    'Ferramenta',
    'Oficina',
    'Identificação de ferramenta com pictograma original de chave e nome editável.',
    [
      lineNode('tool-handle', 56, 128, [0, 0, 31, -31], 8),
      circleNode('tool-joint', 55, 129, 8),
      lineNode('tool-jaw', 84, 100, [0, 0, 13, -13, 17, -9, 11, -3, 17, 3, 13, 7], 4),
      textNode('tool-title', 'FERRAMENTA', 122, 76, 226, 32, 'bold'),
      textNode('tool-detail', 'CHAVE · 10 mm', 122, 118, 226, 24),
    ],
  ),
  defineStarter(
    'starter-document',
    'Documento',
    'Escritório',
    'Identificação de documento com folha e linhas desenhadas por formas locais.',
    [
      rectNode('document-page', 48, 70, 54, 78, 3),
      lineNode('document-fold', 86, 70, [0, 0, 16, 16, 0, 16], 3),
      lineNode('document-line-1', 58, 101, [0, 0, 30, 0], 3),
      lineNode('document-line-2', 58, 113, [0, 0, 30, 0], 3),
      lineNode('document-line-3', 58, 125, [0, 0, 22, 0], 3),
      textNode('document-title', 'DOCUMENTO', 122, 76, 226, 32, 'bold'),
      textNode('document-detail', 'ARQUIVO · 2026', 122, 118, 226, 22),
    ],
  ),
])

