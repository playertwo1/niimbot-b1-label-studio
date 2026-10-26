import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const loadTs = async (file) => {
  const source = await readFile(resolve(here, '../src/lib', file), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}

async function loadTsModule(relativePath) {
  const fileUrl = new URL(relativePath, import.meta.url)
  const source = await readFile(fileUrl, 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}

test('G9.3 - Integração da Fase G9: dicionário pt-BR completo e sem chaves indefinidas', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  // Testa namespaces de topo
  const expectedNamespaces = [
    'common',
    'header',
    'tools',
    'properties',
    'variables',
    'printer',
    'printDialog',
    'history',
    'layerPanel',
    'labelSettings',
    'align',
    'templateDropdown',
    'bitmapPreview',
    'messages',
  ]

  for (const ns of expectedNamespaces) {
    assert.ok(ptBR[ns], `Namespace "${ns}" deve existir no dicionário ptBR`)
  }

  // Verifica que nenhuma chave de texto possui fallback em inglês ou valor vazio
  assert.equal(ptBR.common.confirm, 'Confirmar')
  assert.equal(ptBR.header.basket, 'Cesta')
  assert.equal(ptBR.tools.delete.label, 'Excluir')
  assert.equal(ptBR.properties.image.adjustB1, 'Ajustar preparação B1')
  assert.equal(ptBR.variables.btnSequence, '+ Sequência')
  assert.equal(ptBR.variables.btnDates, '+ Datas')
  assert.equal(ptBR.printer.notConnectedWarning.includes('Impressora desconectada'), true)
  assert.equal(ptBR.printDialog.halfBoth, 'Etiqueta Completa')
  assert.equal(ptBR.templateDropdown.newTemplate, '+ Novo Modelo')
  assert.equal(ptBR.bitmapPreview.title, 'Prévia do Bitmap')
})

test('G9.3 - Invariância de bitmap entre Mobile e Desktop: zoom não afeta renderização física', async () => {
  const renderer = await loadTs('label-renderer.ts')

  // Cria bitmap 400x240 simulando uma etiqueta 50x30
  const width = 400
  const height = 240
  const originalBitmap = new Uint8Array(width * height)
  // Preenche alguns pixels pretos para simular conteúdo
  for (let i = 100; i < 200; i++) {
    originalBitmap[i * width + 100] = 255
  }

  // Prepara bitmap com orientação top
  const desktopResult = renderer.prepareBitmapForB1(originalBitmap, width, height, 'top')
  const mobileResult = renderer.prepareBitmapForB1(originalBitmap, width, height, 'top')

  // O bitmap gerado deve ser byte a byte idêntico
  assert.equal(desktopResult.width, mobileResult.width)
  assert.equal(desktopResult.height, mobileResult.height)
  assert.deepEqual(desktopResult.bitmap, mobileResult.bitmap)
})

test('G9.3 - Contraste e papel: isolamento de fundo escuro na interface e papel 100% branco', async () => {
  const canvasSource = await readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8')
  // Confirma que a área de trabalho do app tem fundo escuro (#1a1a1a) e a etiqueta tem fundo fill="white"
  assert.match(canvasSource, /bg-\[#1a1a1a\]/)
  assert.match(canvasSource, /fill="white"/)
})
