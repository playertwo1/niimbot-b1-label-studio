import type { NodeConfig } from './LabelCanvas'

function svgFill(fill: string | undefined): string {
  return !fill || fill === 'transparent' ? 'none' : fill
}

export function NodeThumbnail({ node }: { node: NodeConfig }) {
  if (node.type === 'text') {
    const lines = node.text.split('\n')
    const lineHeight = Math.max(10, node.fontSize * 1.15)
    const anchor = node.align === 'center' ? 'middle' : node.align === 'right' ? 'end' : 'start'
    const textX = node.align === 'center' ? node.x + node.width / 2 : node.align === 'right' ? node.x + node.width : node.x
    return (
      <text
        x={textX}
        y={node.y + Math.max(node.fontSize, node.height ?? node.fontSize) / 2}
        fill={node.fill || '#000'}
        fontFamily={node.fontFamily || 'Arial, sans-serif'}
        fontSize={node.fontSize}
        fontWeight={node.fontStyle.includes('bold') ? 700 : 400}
        fontStyle={node.fontStyle.includes('italic') ? 'italic' : 'normal'}
        textAnchor={anchor}
      >
        {lines.map((line, index) => (
          <tspan key={`${node.id}-${index}`} x={textX} dy={index === 0 ? 0 : lineHeight}>
            {line}
          </tspan>
        ))}
      </text>
    )
  }
  if (node.type === 'rect') {
    return (
      <rect
        x={node.x}
        y={node.y}
        width={node.width}
        height={node.height}
        fill={svgFill(node.fill)}
        stroke={node.stroke || '#000'}
        strokeWidth={node.strokeWidth || 1}
      />
    )
  }
  if (node.type === 'circle') {
    return (
      <ellipse
        cx={node.x}
        cy={node.y}
        rx={node.radiusX}
        ry={node.radiusY}
        fill={svgFill(node.fill)}
        stroke={node.stroke || '#000'}
        strokeWidth={node.strokeWidth || 1}
      />
    )
  }
  if (node.type === 'line') {
    const pairs: string[] = []
    for (let index = 0; index + 1 < node.points.length; index += 2) {
      pairs.push(`${node.x + node.points[index]},${node.y + node.points[index + 1]}`)
    }
    return (
      <polyline
        points={pairs.join(' ')}
        fill="none"
        stroke={node.stroke || '#000'}
        strokeWidth={node.strokeWidth || 1}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    )
  }
  if (node.type === 'image' && node.src.startsWith('data:image/')) {
    return <image href={node.src} x={node.x} y={node.y} width={node.width} height={node.height} preserveAspectRatio="xMidYMid meet" />
  }
  if ((node.type === 'qr' || node.type === 'barcode') && node.src.startsWith('data:image/')) {
    return <image href={node.src} x={node.x} y={node.y} width={node.width} height={node.height} preserveAspectRatio="none" />
  }
  return null
}
