import type { NodeConfig } from '../components/designer/LabelCanvas'
import type { LabelArea } from './label-areas.ts'

export const BACKGROUND_ID_PREFIX = 'background-'
export const FRAME_ID_PREFIX = 'frame-'

export function isBackgroundId(id: string): boolean {
  return id.startsWith(BACKGROUND_ID_PREFIX)
}

export function isDecorationId(id: string): boolean {
  return isBackgroundId(id) || id.startsWith(FRAME_ID_PREFIX)
}

/** Gera os nós de cada área (create recebe a largura e a altura) e os desloca para a posição dela. */
export function placeInAreas(areas: readonly LabelArea[], create: (width: number, height: number) => NodeConfig[]): NodeConfig[] {
  return areas.flatMap((area) =>
    create(area.width, area.height).map(
      (node) =>
        ({
          ...node,
          x: node.x + area.x,
          y: node.y + area.y,
        }) as NodeConfig
    )
  )
}

/** Remove fundos anteriores e põe os novos no início (atrás de tudo). */
export function insertBackground(existing: readonly NodeConfig[], nodes: readonly NodeConfig[]): NodeConfig[] {
  return [...nodes, ...existing.filter((node) => !isBackgroundId(node.id))]
}

/** Insere a moldura logo depois dos fundos e antes do resto do conteúdo. */
export function insertFrame(existing: readonly NodeConfig[], nodes: readonly NodeConfig[]): NodeConfig[] {
  const framed = nodes.map((node) =>
    node.id.startsWith(FRAME_ID_PREFIX) ? node : ({ ...node, id: `${FRAME_ID_PREFIX}${node.id}` } as NodeConfig)
  )
  let index = 0
  while (index < existing.length && isBackgroundId(existing[index].id)) index += 1
  return [...existing.slice(0, index), ...framed, ...existing.slice(index)]
}
