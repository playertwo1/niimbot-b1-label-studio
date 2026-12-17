import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function loadTsModule(relativePath) {
  const fileUrl = new URL(relativePath, import.meta.url)
  let raw = await readFile(fileUrl, 'utf8')
  // Strip TypeScript annotations for Node execution
  raw = raw
    .replace(/^import type\s+.*$/gm, '')
    .replace(/\bas const\b/g, '')
    .replace(/:\s*[A-Za-z0-9_<>\[\]|&?\s]+(\s*[,=)])/g, '$1')
  const base64 = Buffer.from(raw).toString('base64')
  return import(`data:text/javascript;base64,${base64}`)
}

test('G9.1 - Dicionário pt-BR: estrutura, chaves e namespaces obrigatórios', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  assert.ok(ptBR, 'ptBR deve estar definido')
  assert.equal(typeof ptBR.common.save, 'string')
  assert.equal(ptBR.common.save, 'Salvar')
  assert.equal(ptBR.common.cancel, 'Cancelar')
  assert.equal(ptBR.common.loading, 'Carregando…')

  // Header
  assert.equal(ptBR.header.emptyWorkspace, 'Selecione um modelo no menu superior para abrir o editor')
  assert.equal(ptBR.header.saveFile, 'Salvar arquivo')

  // Empty workspace onboarding
  assert.equal(ptBR.emptyWorkspace.title, 'Comece sua primeira etiqueta')
  assert.equal(ptBR.emptyWorkspace.exploreGallery(60), 'Explorar Modelos Prontos (60)')
  assert.equal(ptBR.emptyWorkspace.quickLabel, 'Criar etiqueta rápida')
  assert.equal(ptBR.emptyWorkspace.blankTemplate, 'Novo modelo em branco (50×30 mm)')
  assert.equal(ptBR.emptyWorkspace.restoreBackup, 'Restaurar backup')
  const rawPtBr = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(rawPtBr, /barra lateral/i, 'pt-BR.ts não deve referenciar barra lateral inexistente')

  // Tools
  assert.equal(ptBR.tools.text.label, 'Texto')
  assert.equal(ptBR.tools.rect.label, 'Retângulo')
  assert.equal(ptBR.tools.circle.label, 'Círculo')
  assert.equal(ptBR.tools.barcode.label, 'Cód. Barras')

  // Properties
  assert.equal(ptBR.properties.text.alignLeft, 'Esquerda')
  assert.equal(ptBR.properties.text.alignCenter, 'Centro')
  assert.equal(ptBR.properties.text.alignRight, 'Direita')

  // Printer & Dialog
  assert.equal(ptBR.printer.connected, 'Conectada')
  assert.equal(ptBR.printer.disconnected, 'Desconectada')
  assert.equal(ptBR.printDialog.confirmPrint, 'Confirmar e Imprimir')
  assert.equal(ptBR.printDialog.cancel, 'Cancelar Revisão')

  // History & Layers
  assert.equal(ptBR.history.title, 'Histórico de Impressão')
  assert.equal(ptBR.history.reprint, 'Reimprimir')
  assert.equal(ptBR.layerPanel.title, 'Camadas')
})

test('G9.1 - Dicionário pt-BR: mensagens formatadas e funções auxiliares', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  assert.equal(ptBR.messages.printSuccess(2, 'B1-1234'), 'Impressão concluída: 2 etiqueta(s) em B1-1234.')
  assert.equal(ptBR.messages.batchPrintSuccess(10, 'B1-1234'), 'Lote concluído: 10 etiqueta(s) impressa(s) em B1-1234.')
  assert.equal(ptBR.messages.addedToBasket('Etiqueta A'), '"Etiqueta A" adicionado à cesta de impressão.')
  assert.equal(ptBR.history.loadMore(5), 'Carregar mais (5 restantes)')
  assert.equal(
    ptBR.messages.incompatibleMaterial('simple-50x30', 'cable-40x30'),
    'Material incompatível: a cesta contém itens para perfil "simple-50x30", mas o modelo usa "cable-40x30".'
  )
})

test('G9.1 - Preservação estrita: identificadores de perfil e chaves de dados permanecem invariantes', async () => {
  const labelSource = await readFile(new URL('../src/types/label.ts', import.meta.url), 'utf8')
  assert.match(labelSource, /'simple-50x30'/)
  assert.match(labelSource, /'double-30x15'/)
  assert.match(labelSource, /'cable-40x30'/)

  // Verifica se o template schema continua intacto
  const projectSource = await readFile(new URL('../src/types/project.ts', import.meta.url), 'utf8')
  assert.match(projectSource, /label_profile:\s*string/)
  assert.match(projectSource, /display_orientation:\s*LabelDisplayOrientation/)
  assert.match(projectSource, /canvas_json:\s*string\s*\|\s*null/)
})
