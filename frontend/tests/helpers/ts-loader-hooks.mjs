import { statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const FRONTEND_SRC_URL = new URL('../../src/', import.meta.url).href
const RELATIVE_CANDIDATE_SUFFIXES = ['.ts', '.tsx', '/index.ts', '/index.tsx']
const KNOWN_FILE_EXTENSIONS = /\.(?:[cm]?[jt]s|tsx|jsx|json|node)$/i
const LOADER_SCOPE_PARAM = '__loaderScope'

let typescriptPromise = null
const scopedOverrides = new Map()

export function initialize(data) {
  const port = data?.port
  if (!port) return
  port.on('message', (message) => {
    if (!message || typeof message !== 'object') return
    if (message.type === 'setScope') {
      scopedOverrides.set(message.scopeId, message.overrides ?? {})
      port.postMessage({ type: 'ack', id: message.id })
    } else if (message.type === 'deleteScope') {
      scopedOverrides.delete(message.scopeId)
      port.postMessage({ type: 'ack', id: message.id })
    }
  })
}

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

function getScopeIdFromUrl(url) {
  if (!url || !url.startsWith('file:')) return null
  try {
    return new URL(url).searchParams.get(LOADER_SCOPE_PARAM)
  } catch {
    return null
  }
}

function withScopeParam(url, scopeId) {
  if (!scopeId || !url.startsWith(FRONTEND_SRC_URL)) {
    return url
  }
  const parsed = new URL(url)
  if (!parsed.searchParams.has(LOADER_SCOPE_PARAM)) {
    parsed.searchParams.set(LOADER_SCOPE_PARAM, scopeId)
  }
  return parsed.href
}

function resolveRelativeSourceFile(base, parentURL) {
  const basePath = fileURLToPath(new URL(base, parentURL))
  if (KNOWN_FILE_EXTENSIONS.test(base)) {
    return isExistingFile(basePath) ? pathToFileURL(basePath).href : null
  }
  for (const ext of RELATIVE_CANDIDATE_SUFFIXES) {
    const candidate = ext.startsWith('/')
      ? path.join(basePath, ext.slice(1))
      : `${basePath}${ext}`
    if (isExistingFile(candidate)) {
      return pathToFileURL(candidate).href
    }
  }
  return null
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
  const scopeId = getScopeIdFromUrl(context.parentURL)
  const overrides = scopeId ? scopedOverrides.get(scopeId) : null

  if (overrides && Object.prototype.hasOwnProperty.call(overrides, base)) {
    return {
      url: overrides[base],
      shortCircuit: true,
    }
  }

  if (
    (base.startsWith('./') || base.startsWith('../')) &&
    context.parentURL?.startsWith(FRONTEND_SRC_URL)
  ) {
    const resolvedFileUrl = resolveRelativeSourceFile(base, context.parentURL)
    if (resolvedFileUrl) {
      if (overrides && Object.prototype.hasOwnProperty.call(overrides, resolvedFileUrl)) {
        return {
          url: overrides[resolvedFileUrl],
          shortCircuit: true,
        }
      }
      return {
        url: withScopeParam(`${resolvedFileUrl}${suffix}`, scopeId),
        shortCircuit: true,
      }
    }
  }

  try {
    const resolved = await nextResolve(specifier, context)
    if (scopeId && resolved?.url?.startsWith(FRONTEND_SRC_URL)) {
      return {
        ...resolved,
        url: withScopeParam(resolved.url, scopeId),
      }
    }
    return resolved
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
