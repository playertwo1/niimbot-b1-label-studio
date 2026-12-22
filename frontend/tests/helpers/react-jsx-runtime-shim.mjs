export const Fragment = Symbol.for('test.fragment')

function normalizeChildren(children) {
  if (children === undefined) return []
  return Array.isArray(children) ? children.flat(Infinity) : [children]
}

export function jsx(type, props, key) {
  const { children, ...rest } = props ?? {}
  const nextProps = { ...rest, children: normalizeChildren(children) }
  if (key !== undefined) {
    nextProps.key = key
  }
  return { type, props: nextProps }
}

export const jsxs = jsx
export const jsxDEV = jsx
