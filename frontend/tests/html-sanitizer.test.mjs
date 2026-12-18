import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'frame', 'hr', 'img',
  'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
])

const RAW_TEXT_TAGS = new Set(['script', 'style'])

class MockTextNode {
  constructor(text) {
    this.text = text
    this.parent = null
  }
  get outerHTML() {
    return this.text
  }
  remove() {
    if (!this.parent) return
    const idx = this.parent.children.indexOf(this)
    if (idx !== -1) this.parent.children.splice(idx, 1)
    this.parent = null
  }
}

class MockElement {
  constructor(tagName) {
    this.tagName = tagName.toLowerCase()
    this.attrs = []
    this.children = []
    this.parent = null
  }

  get attributes() {
    return this.attrs
  }

  setAttribute(name, value) {
    const existing = this.attrs.find((a) => a.name === name)
    if (existing) {
      existing.value = value
    } else {
      this.attrs.push({ name, value })
    }
  }

  removeAttribute(name) {
    const idx = this.attrs.findIndex((a) => a.name === name)
    if (idx !== -1) this.attrs.splice(idx, 1)
  }

  appendChild(child) {
    child.parent = this
    this.children.push(child)
    return child
  }

  remove() {
    if (!this.parent) return
    const idx = this.parent.children.indexOf(this)
    if (idx !== -1) this.parent.children.splice(idx, 1)
    this.parent = null
  }

  querySelectorAll(selector) {
    const parts = selector.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const matchAll = parts.includes('*')
    const tagSet = new Set(parts)
    const results = []
    const walk = (node) => {
      for (const child of node.children) {
        if (child instanceof MockElement) {
          if (matchAll || tagSet.has(child.tagName)) {
            results.push(child)
          }
          walk(child)
        }
      }
    }
    walk(this)
    return results
  }

  get innerHTML() {
    return this.children.map((c) => c.outerHTML).join('')
  }

  get outerHTML() {
    const attrText = this.attrs
      .map((a) => ` ${a.name}="${String(a.value).replace(/"/g, '&quot;')}"`)
      .join('')
    if (VOID_TAGS.has(this.tagName)) {
      return `<${this.tagName}${attrText}>`
    }
    return `<${this.tagName}${attrText}>${this.innerHTML}</${this.tagName}>`
  }
}

function parseAttributes(attrString) {
  const attrs = []
  const attrRegex = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let match
  while ((match = attrRegex.exec(attrString)) !== null) {
    attrs.push({
      name: match[1],
      value: match[2] ?? match[3] ?? match[4] ?? '',
    })
  }
  return attrs
}

function parseHtmlTree(html) {
  const cleaned = html.replace(/<!doctype[^>]*>/i, '')
  const root = new MockElement('document')
  const stack = [root]
  let i = 0

  while (i < cleaned.length) {
    const current = stack[stack.length - 1]
    if (current instanceof MockElement && RAW_TEXT_TAGS.has(current.tagName)) {
      const closePattern = new RegExp(`</${current.tagName}\\s*>`, 'i')
      const rest = cleaned.slice(i)
      const closeMatch = closePattern.exec(rest)
      if (!closeMatch) {
        current.appendChild(new MockTextNode(rest))
        break
      }
      if (closeMatch.index > 0) {
        current.appendChild(new MockTextNode(rest.slice(0, closeMatch.index)))
      }
      i += closeMatch.index + closeMatch[0].length
      stack.pop()
      continue
    }

    const lt = cleaned.indexOf('<', i)
    if (lt === -1) {
      current.appendChild(new MockTextNode(cleaned.slice(i)))
      break
    }
    if (lt > i) {
      current.appendChild(new MockTextNode(cleaned.slice(i, lt)))
    }

    if (cleaned.startsWith('<!--', lt)) {
      const commentEnd = cleaned.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? cleaned.length : commentEnd + 3
      continue
    }

    const gt = cleaned.indexOf('>', lt + 1)
    if (gt === -1) {
      current.appendChild(new MockTextNode(cleaned.slice(lt)))
      break
    }

    const tagBody = cleaned.slice(lt + 1, gt).trim()
    i = gt + 1

    if (!tagBody) continue
    if (tagBody.startsWith('/')) {
      const closingTag = tagBody.slice(1).trim().toLowerCase()
      for (let s = stack.length - 1; s > 0; s -= 1) {
        if (stack[s].tagName === closingTag) {
          stack.length = s
          break
        }
      }
      continue
    }

    const selfClosing = tagBody.endsWith('/')
    const content = selfClosing ? tagBody.slice(0, -1).trim() : tagBody
    const spaceIdx = content.search(/\s/)
    const tagName = (spaceIdx === -1 ? content : content.slice(0, spaceIdx)).toLowerCase()
    const attrPart = spaceIdx === -1 ? '' : content.slice(spaceIdx + 1)

    const el = new MockElement(tagName)
    for (const attr of parseAttributes(attrPart)) {
      el.setAttribute(attr.name, attr.value)
    }
    current.appendChild(el)
    if (!selfClosing && !VOID_TAGS.has(tagName)) {
      stack.push(el)
    }
  }

  let head = root.querySelectorAll('head')[0]
  let body = root.querySelectorAll('body')[0]
  if (!head) {
    head = new MockElement('head')
    root.appendChild(head)
  }
  if (!body) {
    body = new MockElement('body')
    for (const child of [...root.children]) {
      if (child === head) continue
      child.remove()
      if (child instanceof MockElement && child.tagName === 'style') {
        head.appendChild(child)
      } else {
        body.appendChild(child)
      }
    }
    root.appendChild(body)
  }

  return {
    head,
    body,
    querySelectorAll: (selector) => root.querySelectorAll(selector),
  }
}

class MockDOMParser {
  parseFromString(html) {
    return parseHtmlTree(html)
  }
}

globalThis.DOMParser = MockDOMParser

const sanitizerSource = await readFile(new URL('../src/lib/html-sanitizer.ts', import.meta.url), 'utf8')
const compiledSanitizer = transpileModule(sanitizerSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const { sanitizeHtmlDocument, HTML_SANDBOX_CSP } = await import(
  `data:text/javascript;base64,${Buffer.from(compiledSanitizer).toString('base64')}`
)

test('sanitizeHtmlDocument strips active elements, event handlers, and external URLs', () => {
  const maliciousHtml = `<!DOCTYPE html>
  <html>
    <head>
      <base href="https://evil.example/">
      <link rel="stylesheet" href="https://evil.example/a.css">
      <meta http-equiv="refresh" content="0;url=https://evil.example">
      <script>window.__pwned = true</script>
      <style>.title { font-size: 20px; color: #000; }</style>
    </head>
    <body onload="alert(1)">
      <div class="title" onclick="steal()" ONMOUSEOVER="steal2()">Etiqueta</div>
      <iframe src="https://evil.example/frame" srcdoc="<script>alert(1)</script>"></iframe>
      <frame src="https://evil.example/f"></frame>
      <frameset><frame src="x"></frameset>
      <object data="https://evil.example/x.swf"></object>
      <embed src="https://evil.example/x.swf">
      <portal src="https://evil.example/p"></portal>
      <form action="https://evil.example/exfil"><button formaction="https://evil.example/b">Go</button></form>
      <img src="https://evil.example/track.png" srcset="https://evil.example/2x.png 2x" onerror="alert(2)">
      <a href="https://evil.example/phish" ping="https://evil.example/ping" target="_blank" download="x">Link</a>
      <a href="javascript:alert(3)">JS Link</a>
      <video poster="https://evil.example/poster.jpg"></video>
      <table background="https://evil.example/bg.png"></table>
      <svg><use xlink:href="https://evil.example/icon.svg#x"></use></svg>
    </body>
  </html>`

  const output = sanitizeHtmlDocument(maliciousHtml, 400, 240)

  // Active elements removed
  assert.doesNotMatch(output, /<script\b/i)
  assert.doesNotMatch(output, /<base\b/i)
  assert.doesNotMatch(output, /<link\b/i)
  assert.doesNotMatch(output, /http-equiv="refresh"/i)
  assert.doesNotMatch(output, /<iframe\b/i)
  assert.doesNotMatch(output, /<frame\b/i)
  assert.doesNotMatch(output, /<frameset\b/i)
  assert.doesNotMatch(output, /<object\b/i)
  assert.doesNotMatch(output, /<embed\b/i)
  assert.doesNotMatch(output, /<portal\b/i)
  assert.doesNotMatch(output, /<form\b/i)

  // Inline event handlers removed
  assert.doesNotMatch(output, /\bon(load|click|mouseover|error)=/i)

  // External / dangerous URLs removed
  assert.doesNotMatch(output, /https:\/\/evil\.example/i)
  assert.doesNotMatch(output, /javascript:/i)
  assert.doesNotMatch(output, /\b(srcdoc|srcset|poster|background|ping|target|download|xlink:href|action|formaction)=/i)

  // Safe content and inline CSS preserved
  assert.match(output, /\.title \{ font-size: 20px; color: #000; \}/)
  assert.match(output, /<div class="title">Etiqueta<\/div>/)
})

test('sanitizeHtmlDocument preserves data:image/ sources, anchor hrefs, dimensions, and strict CSP', () => {
  const dataImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const safeHtml = `<!DOCTYPE html>
  <html>
    <head>
      <style>body { font-family: Arial, sans-serif; }</style>
    </head>
    <body>
      <img src="${dataImg}" alt="Logo">
      <a href="#section">Anchor</a>
    </body>
  </html>`

  const output = sanitizeHtmlDocument(safeHtml, 320, 180)

  assert.ok(output.includes(dataImg), 'data:image/ src should be preserved')
  assert.ok(output.includes('href="#section"'), 'in-document #anchor href should be preserved')
  assert.ok(output.includes('width:320px;height:180px'), 'document dimensions should be applied')
  assert.ok(output.includes('body { font-family: Arial, sans-serif; }'), 'inline styles should be preserved')
  assert.ok(output.includes(`<meta http-equiv="Content-Security-Policy" content="${HTML_SANDBOX_CSP}">`))
  assert.ok(HTML_SANDBOX_CSP.includes("default-src 'none'"))
  assert.ok(HTML_SANDBOX_CSP.includes("script-src 'none'"))
  assert.ok(HTML_SANDBOX_CSP.includes("style-src 'unsafe-inline'"))
  assert.ok(HTML_SANDBOX_CSP.includes('img-src data:'))
  assert.ok(HTML_SANDBOX_CSP.includes('font-src data:'))
})

test('html-renderer.ts invokes shared sanitizer and sandboxes iframe without allow-scripts', async () => {
  const htmlRendererSrc = await readFile(new URL('../src/lib/html-renderer.ts', import.meta.url), 'utf8')

  assert.match(htmlRendererSrc, /import\s*\{\s*sanitizeHtmlDocument\s*\}\s*from\s*['"]\.\/html-sanitizer['"]/)
  assert.match(htmlRendererSrc, /sanitizeHtmlDocument\(\s*processedHtml\s*,\s*w\s*,\s*h\s*\)/)
  assert.match(htmlRendererSrc, /iframe\.setAttribute\(\s*['"]sandbox['"]\s*,\s*['"]allow-same-origin['"]\s*\)/)
  assert.doesNotMatch(htmlRendererSrc, /allow-scripts/)
  assert.match(htmlRendererSrc, /iframe\.referrerPolicy\s*=\s*['"]no-referrer['"]/)
  assert.match(htmlRendererSrc, /useCORS:\s*false/)
  assert.match(htmlRendererSrc, /iframe\.contentDocument\?\.body/)
  assert.match(htmlRendererSrc, /finally\s*\{\s*document\.body\.removeChild\(iframe\)/)
})

test('TemplateGallery.tsx reuses shared sanitizer and keeps sandboxed no-referrer iframe', async () => {
  const gallerySrc = await readFile(new URL('../src/components/projects/TemplateGallery.tsx', import.meta.url), 'utf8')

  assert.match(gallerySrc, /import\s*\{\s*sanitizeHtmlDocument\s*\}\s*from\s*['"]\.\.\/\.\.\/lib\/html-sanitizer['"]/)
  assert.match(gallerySrc, /sanitizeHtmlDocument\(\s*html\s*,\s*w\s*,\s*h\s*\)/)
  assert.doesNotMatch(gallerySrc, /function\s+safeHtmlThumbnailDocument/)
  assert.match(gallerySrc, /sandbox=""/)
  assert.match(gallerySrc, /referrerPolicy="no-referrer"/)
})
