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
