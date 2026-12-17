import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const FRONTEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = path.join(FRONTEND_DIR, 'src')

async function walkSourceFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walkSourceFiles(fullPath)))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      files.push(fullPath)
    }
  }
  return files
}

import { retryableLazy } from '../src/lib/retryable-lazy.ts'

async function loadPtBR() {
  const raw = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')
  const js = transpileModule(raw, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}

test('retryableLazy re-invokes dynamic import after rejection and caches once resolved', async () => {
  let attempts = 0
  const DummyComponent = () => null

  const LazyModal = retryableLazy(async () => {
    attempts += 1
    if (attempts === 1) {
      throw new Error('Simulated chunk load failure')
    }
    return { default: DummyComponent }
  })

  // First render creates lazy element and triggers failing loader
  const firstEl = LazyModal({})
  const firstLazyType = firstEl.type
  let firstPending = null
  try {
    firstLazyType._init(firstLazyType._payload)
  } catch (pending) {
    firstPending = pending
  }
  assert.ok(firstPending && typeof firstPending.then === 'function', 'Expected pending lazy promise on first load')
  await assert.rejects(firstPending, /Simulated chunk load failure/)
  assert.equal(attempts, 1)

  // Before reset(), re-rendering keeps the rejected lazy instance so React's ErrorBoundary receives the error
  assert.equal(LazyModal({}).type, firstLazyType)

  // Calling reset() (invoked by ModalErrorBoundary.handleRetry / unmount) allocates a fresh React.lazy instance
  LazyModal.reset()
  const retryEl = LazyModal({})
  const retryLazyType = retryEl.type
  assert.notEqual(retryLazyType, firstLazyType, 'Retry after reset() must allocate a new React.lazy wrapper')

  // React.lazy._init throws the pending promise on first call; await it then verify resolution
  let thrownPromise = null
  try {
    retryLazyType._init(retryLazyType._payload)
  } catch (pending) {
    thrownPromise = pending
  }
  assert.ok(thrownPromise && typeof thrownPromise.then === 'function', 'Expected pending lazy promise on retry')
  await thrownPromise
  assert.equal(attempts, 2)
  assert.equal(retryLazyType._init(retryLazyType._payload), DummyComponent)

  // Subsequent renders reuse the cached resolved lazy component without re-invoking loader
  const cachedEl = LazyModal({})
  assert.equal(cachedEl.type, retryLazyType)
  assert.equal(attempts, 2)
})

test('LazyModalBoundary integrates useDialogAccessibility, loading status/cancel, and in-place retry without reload', async () => {
  const src = await readFile(new URL('../src/components/ui/LazyModalBoundary.tsx', import.meta.url), 'utf8')

  // Uses shared dialog accessibility hook for both loading and error overlays
  assert.match(src, /import \{ useDialogAccessibility \} from '\.\/useDialogAccessibility'/)
  assert.equal(
    (src.match(/useDialogAccessibility<HTMLDivElement>\(\{\s*onClose\s*\}\)/g) ?? []).length,
    2,
    'Both LazyModalLoadingOverlay and LazyModalErrorOverlay must register with useDialogAccessibility'
  )

  // No capture-phase Escape listener and no window.location.reload fallback
  assert.doesNotMatch(src, /addEventListener\('keydown'/, 'LazyModalBoundary must not register custom keydown listeners')
  assert.doesNotMatch(src, /window\.location\.reload/, 'LazyModalBoundary must not call window.location.reload()')

  // Loading overlay exposes status semantics, backdrop dismissal, and cancel button
  assert.match(src, /role="status"/)
  assert.match(src, /aria-live="polite"/)
  assert.match(src, /ptBR\.common\.cancel/)
  assert.equal(
    (src.match(/if \(e\.target === e\.currentTarget\) onClose\(\)/g) ?? []).length,
    2,
    'Both loading and error backdrops must dismiss only when clicking the backdrop itself'
  )

  // Error overlay exposes alertdialog semantics and ModalErrorBoundary wires onRetry with retryKey remount
  assert.match(src, /role="alertdialog"/)
  assert.match(src, /aria-modal="true"/)
  assert.match(src, /aria-labelledby=\{titleId\}/)
  assert.match(src, /aria-describedby=\{descriptionId\}/)
  assert.match(src, /<LazyModalErrorOverlay onClose=\{this\.props\.onClose\} onRetry=\{this\.handleRetry\} \/>/)
  assert.match(src, /retryKey:\s*prev\.retryKey \+ 1/)
  assert.match(src, /<Suspense[\s\S]*?key=\{this\.state\.retryKey\}/)
})

test('All eight lazy modals in App.tsx and TemplateDropdown.tsx use retryableLazy', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dropdownSrc = await readFile(new URL('../src/components/projects/TemplateDropdown.tsx', import.meta.url), 'utf8')

  const expectedAppLazyModals = [
    'TemplateGallery',
    'QuickLabelModal',
    'IconModal',
    'FrameModal',
    'MaterialSettingsModal',
    'PrintDialog',
    'BackupPanel',
    'PrintBasketModal',
  ]

  for (const name of expectedAppLazyModals) {
    assert.match(
      appSrc,
      new RegExp(`const ${name} = retryableLazy\\(`),
      `${name} in App.tsx must use retryableLazy`
    )
    assert.match(
      appSrc,
      new RegExp(`onRetry=\\{${name}\\.reset\\}`),
      `LazyModalBoundary for ${name} in App.tsx must wire onRetry={${name}.reset}`
    )
  }

  assert.match(
    dropdownSrc,
    /const TemplateGallery = retryableLazy\(/,
    'TemplateGallery in TemplateDropdown.tsx must use retryableLazy'
  )
  assert.match(
    dropdownSrc,
    /onRetry=\{TemplateGallery\.reset\}/,
    'LazyModalBoundary in TemplateDropdown.tsx must wire onRetry={TemplateGallery.reset}'
  )
})

test('Zero window.confirm() calls remain anywhere in frontend/src/', async () => {
  const files = await walkSourceFiles(SRC_DIR)
  const offenders = []

  for (const file of files) {
    const content = await readFile(file, 'utf8')
    if (/window\.confirm\s*\(/.test(content)) {
      offenders.push(path.relative(FRONTEND_DIR, file))
    }
  }

  assert.deepEqual(offenders, [], `Found remaining window.confirm() calls in: ${offenders.join(', ')}`)
})

test('All four destructive workflows adopt ConfirmDialog with pt-BR copy and busy canClose guard', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const versionsSrc = await readFile(new URL('../src/components/projects/TemplateVersionsModal.tsx', import.meta.url), 'utf8')
  const materialsSrc = await readFile(new URL('../src/components/settings/MaterialSettingsModal.tsx', import.meta.url), 'utf8')
  const myIconsSrc = await readFile(new URL('../src/components/designer/MyIconsPanel.tsx', import.meta.url), 'utf8')

  // App.tsx revert flow
  assert.match(appSrc, /import \{ ConfirmDialog \} from '\.\/components\/ui\/ConfirmDialog'/)
  assert.match(appSrc, /ptBR\.confirmDialogs\.revertTemplate\.title/)
  assert.match(appSrc, /ptBR\.confirmDialogs\.revertTemplate\.message/)
  assert.match(appSrc, /confirmVariant="danger"/)
  assert.match(appSrc, /canClose=\{!isReverting\}/)
  assert.doesNotMatch(appSrc, /Discard unsaved changes and revert to the last saved version\?/)

  // TemplateVersionsModal restore & delete flows
  assert.match(versionsSrc, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.match(versionsSrc, /ptBR\.confirmDialogs\.restoreVersion\.title/)
  assert.match(versionsSrc, /ptBR\.confirmDialogs\.deleteVersion\.title/)
  assert.match(versionsSrc, /confirmVariant=\{pendingConfirm\.action === 'restore' \? 'primary' : 'danger'\}/)
  assert.match(versionsSrc, /canClose=\{!actionBusy\}/)

  // MaterialSettingsModal delete flow
  assert.match(materialsSrc, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.match(materialsSrc, /ptBR\.confirmDialogs\.deleteMaterial\.title/)
  assert.match(materialsSrc, /ptBR\.confirmDialogs\.deleteMaterial\.message\(materialPendingDelete\.name\)/)
  assert.match(materialsSrc, /confirmVariant="danger"/)
  assert.match(materialsSrc, /canClose=\{!isDeletingMaterial\}/)

  // MyIconsPanel delete flow
  assert.match(myIconsSrc, /import \{ ConfirmDialog \} from '\.\.\/ui\/ConfirmDialog'/)
  assert.match(myIconsSrc, /ptBR\.confirmDialogs\.deletePersonalIcon\.title/)
  assert.match(myIconsSrc, /ptBR\.confirmDialogs\.deletePersonalIcon\.message\(iconPendingDelete\.name\)/)
  assert.match(myIconsSrc, /confirmVariant="danger"/)
  assert.match(myIconsSrc, /canClose=\{!isDeletingIcon\}/)
})

test('pt-BR dictionary exposes lazyModal and confirmDialogs copy in Portuguese', async () => {
  const { ptBR } = await loadPtBR()

  assert.equal(ptBR.lazyModal.errorTitle, 'Erro ao carregar recurso')
  assert.equal(ptBR.lazyModal.retry, 'Tentar novamente')

  assert.equal(ptBR.confirmDialogs.revertTemplate.title, 'Reverter alterações')
  assert.match(ptBR.confirmDialogs.revertTemplate.message, /alterações não salvas/i)

  assert.equal(ptBR.confirmDialogs.restoreVersion.title, 'Restaurar versão')
  assert.match(ptBR.confirmDialogs.restoreVersion.message(3), /versão 3/)

  assert.equal(ptBR.confirmDialogs.deleteVersion.title, 'Excluir versão')
  assert.match(ptBR.confirmDialogs.deleteVersion.message(4), /versão 4/)

  assert.equal(ptBR.confirmDialogs.deleteMaterial.title, 'Excluir material')
  assert.match(ptBR.confirmDialogs.deleteMaterial.message('Vinil Fosco'), /Vinil Fosco/)

  assert.equal(ptBR.confirmDialogs.deletePersonalIcon.title, 'Excluir ícone pessoal')
  assert.match(ptBR.confirmDialogs.deletePersonalIcon.message('Gato'), /Gato/)
})
