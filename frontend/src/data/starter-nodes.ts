import type { NodeConfig } from '../components/designer/LabelCanvas'
import type { Template } from '../types/project'
import type { StarterTemplateDefinition } from './starter-templates.ts'

/** Perfis de etiqueta aceitos pelos modelos prontos. */
export type StarterProfileId = 'simple-50x30' | 'double-30x15' | 'cable-40x30'

export const BLACK = '#000000'
export const WHITE = '#FFFFFF'
export const DEFAULT_STARTER_PROFILE: StarterProfileId = 'simple-50x30'

export function textNode(
  id: string,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal',
  align: 'left' | 'center' | 'right' = 'left',
  fill: string = BLACK,
  fontFamily: string = 'Arial'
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
    fontFamily,
    align,
    fill,
    heightMode: 'manual',
    verticalAlign: 'middle',
  }
}

export function rectNode(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeWidth = 3,
  fill = WHITE,
  stroke = BLACK
): NodeConfig {
  return { id, type: 'rect', x, y, width, height, rotation: 0, fill, stroke, strokeWidth }
}

export function lineNode(id: string, x: number, y: number, points: number[], strokeWidth = 3): NodeConfig {
  return {
    id,
    type: 'line',
    x,
    y,
    points,
    stroke: BLACK,
    strokeWidth,
    draggable: true,
    rotation: 0,
  }
}

export function circleNode(id: string, x: number, y: number, radiusX: number, radiusY = radiusX): NodeConfig {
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

/**
 * Ícone vetorial local: `paths` é o miolo SVG (24×24, traço preto de 2) copiado de
 * `curated-icons.ts`, sem importá-lo (o acervo é carregado sob demanda).
 */
export function iconNode(id: string, paths: string, x: number, y: number, size: number): NodeConfig {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
  return {
    id,
    type: 'image',
    x,
    y,
    width: size,
    height: size,
    rotation: 0,
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  }
}

export function defineStarter(
  id: string,
  name: string,
  category: string,
  description: string,
  nodes: NodeConfig[],
  profile: StarterProfileId = DEFAULT_STARTER_PROFILE
): StarterTemplateDefinition {
  const canvasNodes = Object.freeze(nodes.map((node) => Object.freeze({ ...node }))) as unknown as NodeConfig[]
  const content: Omit<Template, 'id' | 'created_at' | 'updated_at'> = Object.freeze({
    name,
    mode: 'canvas',
    canvas_json: JSON.stringify({ version: 1, nodes: canvasNodes }),
    html: null,
    variables: Object.freeze([]) as unknown as Template['variables'],
    label_profile: profile,
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 3,
    print_rows: Object.freeze([]) as unknown as Template['print_rows'],
    variable_text: null,
  })

  return Object.freeze({ id, name, category, description, content })
}
