const STRIPPED_ELEMENTS_SELECTOR =
  'script, base, link, meta, iframe, frame, frameset, object, embed, portal, form'

const STRIPPED_ATTRIBUTES = new Set([
  'action',
  'formaction',
  'srcdoc',
  'srcset',
  'poster',
  'background',
  'ping',
  'target',
  'download',
  'xlink:href',
])

export const HTML_SANDBOX_CSP =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; worker-src 'none'; manifest-src 'none'"

export function sanitizeHtmlDocument(html: string, width: number, height: number): string {
  const source = new DOMParser().parseFromString(html, 'text/html')
  source.querySelectorAll(STRIPPED_ELEMENTS_SELECTOR).forEach((node) => node.remove())

  source.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase()
      if (
        name.startsWith('on')
        || STRIPPED_ATTRIBUTES.has(name)
        || (name === 'href' && !attribute.value.trim().startsWith('#'))
        || (name === 'src' && !attribute.value.trim().toLowerCase().startsWith('data:image/'))
      ) {
        element.removeAttribute(attribute.name)
      }
    }
  })

  const inlineStyles = Array.from(source.head.querySelectorAll('style'), (style) => style.outerHTML).join('\n')
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${HTML_SANDBOX_CSP}"><style>html,body{box-sizing:border-box;margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#fff}*,*::before,*::after{box-sizing:border-box}</style>${inlineStyles}</head><body>${source.body.innerHTML}</body></html>`
}
