import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const readSrc = (relPath) => readFile(new URL(`../src/${relPath}`, import.meta.url), 'utf8')

test('Shared UI primitives enforce 24x24px minimum target size (WCAG 2.2 SC 2.5.8 / C42)', async () => {
  const iconButtonSrc = await readSrc('components/ui/IconButton.tsx')
  assert.match(iconButtonSrc, /\bmin-h-6\b/, 'IconButton must enforce min-h-6 (24px)')
  assert.match(iconButtonSrc, /\bmin-w-6\b/, 'IconButton must enforce min-w-6 (24px)')

  const buttonSrc = await readSrc('components/ui/Button.tsx')
  assert.match(buttonSrc, /\bmin-h-6\b/, 'Button must enforce min-h-6 (24px)')
  assert.match(buttonSrc, /\bmin-w-6\b/, 'Button must enforce min-w-6 (24px)')

  const modalSrc = await readSrc('components/ui/Modal.tsx')
  const modalCloseBtn = modalSrc.match(/<button[\s\S]*?aria-label=\{ptBR\.common\.close\}[\s\S]*?<\/button>/)
  assert.ok(modalCloseBtn, 'Modal must render a close button')
  assert.match(modalCloseBtn[0], /\bmin-h-6\b/, 'Modal close button must enforce min-h-6')
  assert.match(modalCloseBtn[0], /\bmin-w-6\b/, 'Modal close button must enforce min-w-6')
  assert.match(modalCloseBtn[0], /\binline-flex\b[\s\S]*\bitems-center\b[\s\S]*\bjustify-center\b/, 'Modal close button must center glyph')

  const feedbackSrc = await readSrc('components/ui/FeedbackOverlay.tsx')
  const feedbackDismissBtn = feedbackSrc.match(/<button[\s\S]*?onClick=\{onDismissError\}[\s\S]*?<\/button>/)
  assert.ok(feedbackDismissBtn, 'FeedbackOverlay must render an error dismiss button')
  assert.match(feedbackDismissBtn[0], /\bmin-h-6\b/, 'FeedbackOverlay dismiss button must enforce min-h-6')
  assert.match(feedbackDismissBtn[0], /\bmin-w-6\b/, 'FeedbackOverlay dismiss button must enforce min-w-6')
  assert.match(
    feedbackDismissBtn[0],
    /\binline-flex\b[\s\S]*\bitems-center\b[\s\S]*\bjustify-center\b/,
    'FeedbackOverlay dismiss button must center glyph'
  )
})

test('WsStatusDot keeps 8px visual dot centered inside a >=24x24px button', async () => {
  const settingsSrc = await readSrc('components/settings/SettingsPanel.tsx')
  const wsDot = settingsSrc.match(/export function WsStatusDot[\s\S]*?^}/m)
  assert.ok(wsDot, 'SettingsPanel must export WsStatusDot')
  assert.match(wsDot[0], /\bmin-h-6\b/, 'WsStatusDot button must enforce min-h-6')
  assert.match(wsDot[0], /\bmin-w-6\b/, 'WsStatusDot button must enforce min-w-6')
  assert.match(wsDot[0], /\bw-2 h-2 rounded-full\b/, 'WsStatusDot must preserve 8px visual indicator dot')
})

test('LayerPanel uses IconButton and >=24x24px targets for selection and move controls', async () => {
  const layerSrc = await readSrc('components/designer/LayerPanel.tsx')
  assert.match(layerSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.doesNotMatch(layerSrc, /\bw-5 h-5\b/, 'LayerPanel must not use undersized w-5 h-5 buttons')
  const checkboxLabel = layerSrc.match(/<label\b[^>]*>[\s\S]*?<input[\s\S]*?type="checkbox"[\s\S]*?<\/label>/)
  assert.ok(checkboxLabel, 'Layer selection checkbox must be wrapped in a <label> target')
  assert.match(checkboxLabel[0], /\bmin-h-6\b/, 'Layer selection checkbox label must enforce min-h-6 (24px)')
  assert.match(checkboxLabel[0], /\bmin-w-6\b/, 'Layer selection checkbox label must enforce min-w-6 (24px)')
  assert.match(
    checkboxLabel[0],
    /\binline-flex\b[\s\S]*\bitems-center\b[\s\S]*\bjustify-center\b/,
    'Layer selection checkbox label must center the checkbox visual'
  )
  assert.match(checkboxLabel[0], /\bw-3\.5 h-3\.5\b/, 'Layer selection checkbox must preserve compact 14x14px visual')
  assert.match(layerSrc, /aria-pressed=\{isSelected\}[\s\S]*?\bmin-h-6\b/, 'Layer selection button must enforce min-h-6')
  assert.equal(
    (layerSrc.match(/<IconButton\b/g) ?? []).length,
    4,
    'LayerPanel must use IconButton for move-to-front, move-up, move-down, and move-to-back controls'
  )
})

test('PrinterPanel, PrintDialog, QuickLabelModal, TemplateGallery, IconModal, EmptyWorkspace, and App enforce >=24x24px targets', async () => {
  const printerSrc = await readSrc('components/printer/PrinterPanel.tsx')
  assert.match(printerSrc, /onClick=\{onConnectBLE\}[\s\S]*?min-h-6/, 'Inline BLE button must enforce min-h-6')
  assert.match(printerSrc, /onClick=\{onConnectSerial\}[\s\S]*?min-h-6/, 'Inline USB button must enforce min-h-6')
  assert.match(printerSrc, /hidden sm:inline-flex[\s\S]*?min-h-6[\s\S]*?BLE/, 'Header BLE button must enforce min-h-6')
  assert.match(printerSrc, /hidden sm:inline-flex[\s\S]*?min-h-6[\s\S]*?USB/, 'Header USB button must enforce min-h-6')
  assert.match(
    printerSrc,
    /hidden sm:inline-flex[\s\S]*?min-h-6[\s\S]*?ptBR\.printer\.disconnect/,
    'Header disconnect button must enforce min-h-6'
  )

  const printDialogSrc = await readSrc('components/printer/PrintDialog.tsx')
  assert.match(printDialogSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.match(printDialogSrc, /<IconButton[\s\S]*?aria-label="Fechar revisão"/, 'PrintDialog close button must use IconButton')
  assert.match(
    printDialogSrc,
    /aria-label="Etiqueta anterior"[\s\S]*?min-h-6 min-w-6/,
    'PrintDialog previous carousel button must enforce min-h-6 min-w-6'
  )
  assert.match(
    printDialogSrc,
    /aria-label="Próxima etiqueta"[\s\S]*?min-h-6 min-w-6/,
    'PrintDialog next carousel button must enforce min-h-6 min-w-6'
  )

  const quickLabelSrc = await readSrc('components/designer/QuickLabelModal.tsx')
  assert.match(quickLabelSrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.match(quickLabelSrc, /<IconButton[\s\S]*?aria-label="Fechar criação rápida"/, 'QuickLabelModal close button must use IconButton')

  const gallerySrc = await readSrc('components/projects/TemplateGallery.tsx')
  assert.match(gallerySrc, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.match(gallerySrc, /<IconButton[\s\S]*?aria-label="Fechar galeria"/, 'TemplateGallery close button must use IconButton')

  const iconModalSrc = await readSrc('components/designer/IconModal.tsx')
  assert.equal((iconModalSrc.match(/<SearchInput\b/g) ?? []).length, 2, 'IconModal must use SearchInput for curated and library search')
  assert.doesNotMatch(iconModalSrc, /Limpar busca|clearSearch/, 'IconModal must not hand-roll its own search clear button')

  const searchInputSrc = await readSrc('components/ui/SearchInput.tsx')
  const searchClearBtn = searchInputSrc.match(/<button[\s\S]*?onClick=\{handleClear\}[\s\S]*?<\/button>/)
  assert.ok(searchClearBtn, 'SearchInput must render a clear button')
  assert.match(searchClearBtn[0], /\bmin-h-6 min-w-6\b/, 'SearchInput clear button must enforce min-h-6 min-w-6')

  const emptyWorkspaceSrc = await readSrc('components/projects/EmptyWorkspace.tsx')
  assert.match(
    emptyWorkspaceSrc,
    /onClick=\{onOpenBackup\}[\s\S]*?min-h-6 min-w-6/,
    'EmptyWorkspace restore backup button must enforce min-h-6 min-w-6'
  )

  const appSrc = await readSrc('App.tsx')
  assert.match(appSrc, /aria-controls=\{MOBILE_DRAWER_ID\}[\s\S]*?min-w-6/, 'App mobile drawer toggle must enforce min-w-6')
  assert.match(
    appSrc,
    /onClick=\{handleAddToBasket\}[\s\S]*?min-h-\[32px\][\s\S]*?min-w-6/,
    'App toolbar basket button must enforce min-h-[32px] and min-w-6'
  )
  assert.match(appSrc, /aria-controls="variables-pane"[\s\S]*?min-h-6/, 'App variable pane toggle must enforce min-h-6')
  assert.match(appSrc, /setShowSequenceModal\(true\)[\s\S]*?min-h-6/, 'App sequence button must enforce min-h-6')
  assert.match(appSrc, /setShowDateFieldsModal\(true\)[\s\S]*?min-h-6/, 'App dates button must enforce min-h-6')

  const propertiesSrc = await readSrc('components/designer/PropertiesPanel.tsx')
  const dateTokenBtn = propertiesSrc.match(
    /<button[\s\S]*?aria-label=\{ptBR\.properties\.text\.insertDateTokenAriaLabel\}[\s\S]*?<\/button>/
  )
  assert.ok(dateTokenBtn, 'PropertiesPanel must render DateTokenQuickInsert trigger button')
  assert.match(dateTokenBtn[0], /\bmin-h-6\b/, 'DateTokenQuickInsert trigger button must enforce min-h-6')
})
