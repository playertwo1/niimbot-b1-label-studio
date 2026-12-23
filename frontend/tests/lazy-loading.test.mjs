import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { starterTemplates } from '../src/data/starter-templates.ts'
import { STARTER_TEMPLATES_COUNT } from '../src/data/starter-templates-meta.ts'
import { createBackgroundNode } from '../src/data/background-node.ts'

const FRONTEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = path.join(FRONTEND_DIR, 'src')

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs']

function resolveLocalModule(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier)
  if (existsSync(base) && !base.endsWith(path.sep)) {
    return base
  }
  for (const ext of EXTENSIONS) {
    if (existsSync(`${base}${ext}`)) return `${base}${ext}`
  }
  for (const ext of EXTENSIONS) {
    const indexPath = path.join(base, `index${ext}`)
    if (existsSync(indexPath)) return indexPath
  }
  return null
}

function collectEagerImportSpecifiers(filePath) {
  const sourceText = readFileSync(filePath, 'utf8')
  const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ESNext, false, scriptKind)
  const specifiers = []

  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt)) {
      const clause = stmt.importClause
      // Skip `import type ...`
      if (clause?.isTypeOnly) continue
      // Skip `import { type Foo, type Bar } from ...` when every named specifier is type-only and there's no default/namespace binding
      if (clause && !clause.name && clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        const hasValueImport = clause.namedBindings.elements.some((el) => !el.isTypeOnly)
        if (!hasValueImport) continue
      }
      if (ts.isStringLiteral(stmt.moduleSpecifier)) {
        specifiers.push(stmt.moduleSpecifier.text)
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && !stmt.isTypeOnly) {
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        const hasValueExport = stmt.exportClause.elements.some((el) => !el.isTypeOnly)
        if (!hasValueExport) continue
      }
      if (ts.isStringLiteral(stmt.moduleSpecifier)) {
        specifiers.push(stmt.moduleSpecifier.text)
      }
    }
  }

  return specifiers
}

function walkEagerImportGraph(entryFile) {
  const visitedFiles = new Set()
  const visitedPackages = new Set()
  const parentOf = new Map()
  const queue = [entryFile]
  visitedFiles.add(entryFile)

  while (queue.length > 0) {
    const current = queue.shift()
    for (const specifier of collectEagerImportSpecifiers(current)) {
      if (specifier.startsWith('.')) {
        if (specifier.endsWith('.css')) continue
        const resolved = resolveLocalModule(current, specifier)
        if (resolved && !visitedFiles.has(resolved)) {
          visitedFiles.add(resolved)
          parentOf.set(resolved, current)
          queue.push(resolved)
        }
      } else {
        if (!visitedPackages.has(specifier)) {
          visitedPackages.add(specifier)
          parentOf.set(specifier, current)
        }
      }
    }
  }

  return { visitedFiles, visitedPackages, parentOf }
}

function formatChain(target, parentOf) {
  const chain = [target]
  let cur = target
  while (parentOf.has(cur)) {
    cur = parentOf.get(cur)
    chain.push(cur)
  }
  return chain
    .reverse()
    .map((item) => (item.startsWith(FRONTEND_DIR) ? path.relative(FRONTEND_DIR, item) : item))
    .join(' -> ')
}

test('STARTER_TEMPLATES_COUNT permanece sincronizado com starterTemplates.length', () => {
  assert.equal(STARTER_TEMPLATES_COUNT, starterTemplates.length)
})

test('background-node.ts cria nós de fundo válidos e únicos sem importar o catálogo', () => {
  const fakeBackground = {
    id: 'background-test',
    name: 'Teste',
    category: 'Geométricos',
    description: 'Fundo de teste',
    createSvg: (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"></svg>`,
  }
  const nodeA = createBackgroundNode(fakeBackground, 400, 240)
  const nodeB = createBackgroundNode(fakeBackground, 400, 240)

  assert.equal(nodeA.type, 'image')
  assert.equal(nodeA.width, 400)
  assert.equal(nodeA.height, 240)
  assert.ok(nodeA.id.startsWith('background-'))
  assert.notEqual(nodeA.id, nodeB.id)
  assert.ok(nodeA.src.startsWith('data:image/svg+xml;charset=utf-8,'))
})

test('grafo estático a partir de src/main.tsx não contém arestas eager para html2canvas, catálogos ou modais lazy', () => {
  const entry = path.join(SRC_DIR, 'main.tsx')
  const { visitedFiles, visitedPackages, parentOf } = walkEagerImportGraph(entry)

  assert.ok(
    !visitedPackages.has('html2canvas'),
    `html2canvas não deve estar no grafo eager: ${formatChain('html2canvas', parentOf)}`,
  )
  assert.ok(
    !visitedPackages.has('pdfjs-dist'),
    `pdfjs-dist não deve estar no grafo eager: ${formatChain('pdfjs-dist', parentOf)}`,
  )

  const forbiddenFiles = [
    'src/lib/html-renderer.ts',
    'src/data/starter-templates.ts',
    'src/data/starter-templates-extra.ts',
    'src/data/frame-templates.ts',
    'src/data/frame-templates-extra.ts',
    'src/data/background-templates.ts',
    'src/components/printer/PrintDialog.tsx',
    'src/components/settings/BackupPanel.tsx',
    'src/components/projects/TemplateGallery.tsx',
    'src/components/designer/QuickLabelModal.tsx',
    'src/components/printer/PrintBasketModal.tsx',
    'src/components/settings/MaterialSettingsModal.tsx',
    'src/components/designer/FrameModal.tsx',
    'src/components/designer/HtmlEditor.tsx',
    'src/components/designer/IconModal.tsx',
    'src/components/designer/PdfImportModal.tsx',
  ]

  for (const relPath of forbiddenFiles) {
    const absPath = path.join(FRONTEND_DIR, relPath)
    assert.ok(
      !visitedFiles.has(absPath),
      `${relPath} não deve ser importado estaticamente no grafo inicial: ${formatChain(absPath, parentOf)}`,
    )
  }
})
