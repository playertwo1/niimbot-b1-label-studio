import { statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const FRONTEND_SRC_URL = new URL('../../src/', import.meta.url).href
const RELATIVE_CANDIDATE_SUFFIXES = ['.ts', '.tsx', '/index.ts', '/index.tsx']
const KNOWN_FILE_EXTENSIONS = /\.(?:[cm]?[jt]s|tsx|jsx|json|node)$/i

let typescriptPromise = null

function isExistingFile(filePath) {
  try {
    return statSync(filePath).isFile()
  } catch {
    return false
  }
}

function splitSpecifierSuffix(specifier) {
  const queryIdx = specifier.indexOf('?')
  const hashIdx = specifier.indexOf('#')
  let splitIdx = -1
  if (queryIdx !== -1 && hashIdx !== -1) {
    splitIdx = Math.min(queryIdx, hashIdx)
  } else if (queryIdx !== -1) {
    splitIdx = queryIdx
  } else if (hashIdx !== -1) {
    splitIdx = hashIdx
  }
  if (splitIdx === -1) {
    return { base: specifier, suffix: '' }
  }
  return {
    base: specifier.slice(0, splitIdx),
    suffix: specifier.slice(splitIdx),
  }
}

function isBareSubpathSpecifier(specifier) {
  if (
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('node:') ||
    specifier.startsWith('file:') ||
    specifier.startsWith('data:')
  ) {
    return false
  }
  const slashIdx = specifier.indexOf('/')
  if (slashIdx === -1) return false
  // Scoped package root like "@scope/pkg" has only one slash and is not a subpath
  if (specifier.startsWith('@') && specifier.indexOf('/', slashIdx + 1) === -1) {
    return false
  }
  return true
}

export async function resolve(specifier, context, nextResolve) {
  const { base, suffix } = splitSpecifierSuffix(specifier)

  if (
    (base.startsWith('./') || base.startsWith('../')) &&
    context.parentURL?.startsWith(FRONTEND_SRC_URL) &&
    !KNOWN_FILE_EXTENSIONS.test(base)
  ) {
    const basePath = fileURLToPath(new URL(base, context.parentURL))
    for (const ext of RELATIVE_CANDIDATE_SUFFIXES) {
      const candidate = ext.startsWith('/')
        ? path.join(basePath, ext.slice(1))
        : `${basePath}${ext}`
      if (isExistingFile(candidate)) {
        return {
          url: `${pathToFileURL(candidate).href}${suffix}`,
          shortCircuit: true,
        }
      }
    }
  }

  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    const code = error?.code
    if (
      (code === 'ERR_MODULE_NOT_FOUND' || code === 'ERR_UNSUPPORTED_DIR_IMPORT') &&
      isBareSubpathSpecifier(base) &&
      !KNOWN_FILE_EXTENSIONS.test(base)
    ) {
      for (const fallback of [`${base}.js${suffix}`, `${base}/index.js${suffix}`]) {
        try {
          return await nextResolve(fallback, context)
        } catch {
          // Try next fallback candidate
        }
      }
    }
    throw error
  }
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:')) {
    const parsedUrl = new URL(url)
    if (parsedUrl.pathname.endsWith('.tsx')) {
      const filePath = fileURLToPath(parsedUrl)
      const [source, tsMod] = await Promise.all([
        readFile(filePath, 'utf8'),
        (typescriptPromise ??= import('typescript')),
      ])
      const ts = tsMod.default ?? tsMod
      const { outputText } = ts.transpileModule(source, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      })
      return {
        format: 'module',
        source: outputText,
        shortCircuit: true,
      }
    }
  }

  return nextLoad(url, context)
}
