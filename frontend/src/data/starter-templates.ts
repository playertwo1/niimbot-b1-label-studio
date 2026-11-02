import type { NodeConfig } from '../components/designer/LabelCanvas'
import type { Template } from '../types/project'

/**
 * Dados locais de origem para exemplos da galeria de etiquetas.
 * Coordenadas usam o canvas 400×240 do perfil simple-50x30 e ficam dentro
 * da área segura inicial: x=24..376, y=16..224.
 */
export interface StarterTemplateDefinition {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly description: string
  readonly content: Omit<Template, 'id' | 'created_at' | 'updated_at'>
}

const BLACK = '#000000'
const WHITE = '#FFFFFF'
const PROFILE = 'simple-50x30'

function textNode(
  id: string,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal',
  align: 'left' | 'center' | 'right' = 'left',
  fill: string = BLACK,
  fontFamily: string = 'Arial',
): NodeConfig {
  return {
    id,
    type: 'text',
    x,
    y,
    width,
    height: fontSize + 10,
    rotation: 0,
    text,
    fontSize,
    fontStyle,
    fontFamily,
    align,
    fill,
    heightMode: 'manual',
    verticalAlign: 'middle',
  }
}

function rectNode(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeWidth = 3,
  fill = WHITE,
  stroke = BLACK,
): NodeConfig {
  return { id, type: 'rect', x, y, width, height, rotation: 0, fill, stroke, strokeWidth }
}

function lineNode(id: string, x: number, y: number, points: number[], strokeWidth = 3): NodeConfig {
  return { id, type: 'line', x, y, points, stroke: BLACK, strokeWidth, draggable: true, rotation: 0 }
}

function circleNode(id: string, x: number, y: number, radiusX: number, radiusY = radiusX): NodeConfig {
  return {
    id,
    type: 'circle',
    x,
    y,
    radiusX,
    radiusY,
    fill: WHITE,
    stroke: BLACK,
    strokeWidth: 3,
    draggable: true,
    rotation: 0,
  }
}

function defineStarter(
  id: string,
  name: string,
  category: string,
  description: string,
  nodes: NodeConfig[],
): StarterTemplateDefinition {
  const canvasNodes = Object.freeze(nodes.map((node) => Object.freeze({ ...node }))) as unknown as NodeConfig[]
  const content: Omit<Template, 'id' | 'created_at' | 'updated_at'> = Object.freeze({
    name,
    mode: 'canvas',
    canvas_json: JSON.stringify({ version: 1, nodes: canvasNodes }),
    html: null,
    variables: Object.freeze([]) as unknown as Template['variables'],
    label_profile: PROFILE,
    display_orientation: 'landscape',
    corner_style: 'rect',
    density: 3,
    print_rows: Object.freeze([]) as unknown as Template['print_rows'],
    variable_text: null,
  })

  return Object.freeze({ id, name, category, description, content })
}

/** Catálogo original: consumidores devem criar uma cópia antes de editar ou persistir. */
export const starterTemplates: readonly StarterTemplateDefinition[] = Object.freeze([
  // --- COZINHA & DESPENSA ---
  defineStarter(
    'starter-pantry',
    'Pote de Mantimentos',
    'Cozinha',
    'Identificação de potes com linha divisória, data e peso líquido.',
    [
      rectNode('pantry-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      textNode('pantry-title', 'ARROZ BRANCO', 36, 42, 328, 32, 'bold', 'center'),
      lineNode('pantry-div', 50, 96, [0, 0, 300, 0], 3),
      textNode('pantry-date', 'ENTRADA: __/__/____', 36, 114, 328, 22, 'normal', 'center'),
      textNode('pantry-weight', 'PESO LÍQUIDO: 1 kg', 36, 154, 328, 20, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-spice',
    'Tempero & Especiarias',
    'Cozinha',
    'Rótulo estético para frascos de especiarias com moldura dupla e gramatura.',
    [
      rectNode('spice-frame-out', 24, 16, 352, 208, 3, WHITE, BLACK),
      rectNode('spice-frame-in', 32, 24, 336, 192, 1, WHITE, BLACK),
      textNode('spice-tag', 'ESPECIARIAS NATURAIS', 40, 38, 320, 18, 'bold', 'center'),
      lineNode('spice-top-line', 100, 70, [0, 0, 200, 0], 2),
      textNode('spice-name', 'PÁPRICA DEFUMADA', 40, 88, 320, 26, 'bold', 'center'),
      lineNode('spice-bot-line', 100, 136, [0, 0, 200, 0], 2),
      textNode('spice-details', '100% PURA · 80 g', 40, 154, 320, 18, 'normal', 'center'),
    ],
  ),
  defineStarter(
    'starter-frozen',
    'Congelados & Marmitas',
    'Cozinha',
    'Etiqueta para marmitas e congelados com data de preparo e consumo limite.',
    [
      rectNode('frozen-banner', 24, 16, 352, 46, 0, BLACK, BLACK),
      textNode('frozen-banner-text', 'CONGELADO', 24, 22, 352, 26, 'bold', 'center', WHITE),
      rectNode('frozen-body', 24, 62, 352, 162, 3, WHITE, BLACK),
      textNode('frozen-food', 'ITEM: ____________________', 38, 86, 324, 22, 'bold'),
      lineNode('frozen-div', 24, 142, [0, 0, 352, 0], 2),
      textNode('frozen-fab', 'PREPARO: __/__/____', 38, 162, 160, 18, 'normal'),
      textNode('frozen-val', 'VALIDADE: __/__/____', 204, 162, 160, 18, 'bold'),
    ],
  ),

  // --- ORGANIZAÇÃO & CASA ---
  defineStarter(
    'starter-box',
    'Caixa',
    'Organização',
    'Etiqueta de caixa com símbolo geométrico de embalagem e campo de conteúdo.',
    [
      rectNode('box-front', 42, 92, 54, 48, 3),
      lineNode('box-top', 42, 92, [0, 0, 27, -15, 54, 0], 3),
      lineNode('box-seam', 69, 77, [0, 0, 0, 63], 3),
      lineNode('box-flap', 42, 92, [27, 15, 54, 0], 3),
      textNode('box-title', 'CAIXA', 122, 76, 226, 34, 'bold'),
      textNode('box-detail', 'CONTEÚDO: ______', 122, 118, 226, 22),
    ],
  ),
  defineStarter(
    'starter-storage',
    'Caixa Organizadora',
    'Organização',
    'Identificação ampla para caixas de armário, roupas de inverno ou itens sazonais.',
    [
      rectNode('storage-frame', 24, 16, 352, 208, 4, WHITE, BLACK),
      textNode('storage-title', 'ROUPAS DE INVERNO', 40, 36, 320, 28, 'bold', 'center'),
      lineNode('storage-line', 48, 80, [0, 0, 304, 0], 3),
      textNode('storage-items', '• Casacos e Jaquetas\n• Cachecóis e Luvas\n• Cobertores térmicos', 50, 98, 300, 20, 'normal', 'left'),
    ],
  ),
  defineStarter(
    'starter-asset',
    'Patrimônio Corporativo',
    'Organização',
    'Identificação patrimonial com tarja invertida e código de controle.',
    [
      rectNode('asset-banner', 24, 16, 352, 50, 0, BLACK, BLACK),
      textNode('asset-banner-text', 'CONTROLE PATRIMONIAL', 24, 24, 352, 26, 'bold', 'center', WHITE),
      rectNode('asset-border', 24, 66, 352, 158, 3, WHITE, BLACK),
      textNode('asset-code', 'PAT-0042', 36, 88, 328, 40, 'bold', 'center', BLACK, 'monospace'),
      lineNode('asset-div', 40, 150, [0, 0, 320, 0], 2),
      textNode('asset-sector', 'SETOR: TI / HARDWARE · NÃO REMOVER', 36, 168, 328, 18, 'bold', 'center'),
    ],
  ),

  // --- COMÉRCIO & PEQUENOS NEGÓCIOS ---
  defineStarter(
    'starter-price',
    'Preço com Código',
    'Comércio',
    'Etiqueta comercial de gôndola com nome do produto, código e preço em destaque.',
    [
      textNode('price-prod-name', 'PRODUTO ARTESANAL', 28, 22, 344, 24, 'bold', 'left'),
      lineNode('price-div', 28, 58, [0, 0, 344, 0], 2),
      lineNode('bar-1', 36, 74, [0, 0, 0, 60], 5),
      lineNode('bar-2', 46, 74, [0, 0, 0, 60], 2),
      lineNode('bar-3', 53, 74, [0, 0, 0, 60], 4),
      lineNode('bar-4', 62, 74, [0, 0, 0, 60], 6),
      lineNode('bar-5', 73, 74, [0, 0, 0, 60], 2),
      lineNode('bar-6', 80, 74, [0, 0, 0, 60], 5),
      lineNode('bar-7', 90, 74, [0, 0, 0, 60], 3),
      lineNode('bar-8', 98, 74, [0, 0, 0, 60], 6),
      lineNode('bar-9', 110, 74, [0, 0, 0, 60], 2),
      lineNode('bar-10', 117, 74, [0, 0, 0, 60], 4),
      textNode('bar-num', '789123456789', 28, 142, 105, 14, 'normal', 'center', BLACK, 'monospace'),
      textNode('price-val-label', 'PREÇO:', 160, 72, 210, 18, 'bold', 'right'),
      textNode('price-val', 'R$ 49,90', 150, 96, 224, 44, 'bold', 'right'),
      textNode('price-unit', 'UNIDADE COM 250 g', 150, 150, 224, 16, 'normal', 'right'),
    ],
  ),
  defineStarter(
    'starter-candle',
    'Vela & Cosméticos',
    'Comércio',
    'Rótulo minimalista estilo Pinterest para cosméticos, velas ou saboaria.',
    [
      rectNode('candle-frame', 28, 20, 344, 200, 2, WHITE, BLACK),
      textNode('candle-brand', 'ATELIÊ BOTÂNICO', 36, 36, 328, 18, 'bold', 'center'),
      lineNode('candle-div1', 120, 64, [0, 0, 160, 0], 2),
      textNode('candle-name', 'LAVANDA & BAUNILHA', 36, 78, 328, 26, 'bold', 'center'),
      textNode('candle-desc', '100% Cera Vegetal · Pavio de Algodão', 36, 120, 328, 18, 'normal', 'center'),
      lineNode('candle-div2', 120, 152, [0, 0, 160, 0], 2),
      textNode('candle-info', '150 g · LOTE #024 · 2026', 36, 166, 328, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-thankyou',
    'Agradecimento Cliente',
    'Comércio',
    'Adesivo de embalagem "Feito com amor" com agradecimento ao cliente.',
    [
      rectNode('ty-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      textNode('ty-head', 'FEITO COM CARINHO ♡', 36, 38, 328, 26, 'bold', 'center'),
      lineNode('ty-div', 80, 78, [0, 0, 240, 0], 2),
      textNode('ty-body', 'Obrigado por apoiar\no pequeno produtor!', 36, 96, 328, 22, 'normal', 'center'),
      textNode('ty-footer', 'Poste e marque @sualoja', 36, 162, 328, 18, 'bold', 'center'),
    ],
  ),

  // --- ELETRÔNICOS & CABOS ---
  defineStarter(
    'starter-charger',
    'Carregador',
    'Eletrônicos',
    'Identificação de carregador com potência e conector editáveis.',
    [
      rectNode('charger-body', 42, 78, 48, 68, 5),
      lineNode('charger-prongs', 54, 67, [0, 0, 0, 11, 22, 0, 22, 11], 4),
      lineNode('charger-cable', 90, 109, [0, 0, 17, 0, 17, 18], 4),
      textNode('charger-title', 'CARREGADOR', 122, 76, 226, 34, 'bold'),
      textNode('charger-detail', 'USB-C · 65 W', 122, 118, 226, 26),
    ],
  ),
  defineStarter(
    'starter-cable',
    'Cabo',
    'Eletrônicos',
    'Identificação de cabo com conectores esquemáticos e tipo editável.',
    [
      lineNode('cable-wire', 42, 109, [0, 0, 18, 0, 24, -16, 41, -16, 47, 0, 64, 0], 4),
      rectNode('cable-left-connector', 32, 99, 12, 20, 3),
      rectNode('cable-right-connector', 104, 87, 16, 20, 3),
      lineNode('cable-right-tip', 120, 92, [0, 0, 8, 0, 8, 10, 0, 10], 3),
      textNode('cable-title', 'CABO USB-C', 142, 76, 206, 32, 'bold'),
      textNode('cable-detail', '1 m · dados e carga', 142, 118, 206, 22),
    ],
  ),
  defineStarter(
    'starter-cable-flag',
    'Cabo Bandeira (Flag)',
    'Eletrônicos',
    'Etiqueta bandeira espelhada com dobra central para cabos de rede e energia.',
    [
      rectNode('flag-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      lineNode('flag-fold', 200, 16, [0, 0, 0, 208], 2),
      textNode('flag-a-head', 'ROTEADOR 01', 32, 40, 160, 20, 'bold', 'center'),
      textNode('flag-a-sub', 'PORTA 04\nCAT.6 GIGA', 32, 88, 160, 20, 'normal', 'center'),
      textNode('flag-a-tip', '◄ DOBRA', 32, 166, 160, 16, 'bold', 'center'),
      textNode('flag-b-head', 'ROTEADOR 01', 208, 40, 160, 20, 'bold', 'center'),
      textNode('flag-b-sub', 'PORTA 04\nCAT.6 GIGA', 208, 88, 160, 20, 'normal', 'center'),
      textNode('flag-b-tip', 'DOBRA ►', 208, 166, 160, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-power-supply',
    'Fonte AC/DC',
    'Eletrônicos',
    'Especificações elétricas de segurança para adaptadores AC/DC e carregadores.',
    [
      rectNode('pwr-bar', 24, 16, 352, 46, 0, BLACK, BLACK),
      textNode('pwr-bar-txt', 'FONTE AC / DC', 24, 22, 352, 26, 'bold', 'center', WHITE),
      rectNode('pwr-border', 24, 62, 352, 162, 3, WHITE, BLACK),
      textNode('pwr-out', 'TENSÃO / CORRENTE:', 38, 78, 324, 18, 'normal'),
      textNode('pwr-val', '12 V ⎓ 3.0 A (36 W)', 38, 104, 324, 28, 'bold'),
      lineNode('pwr-div', 38, 144, [0, 0, 324, 0], 2),
      textNode('pwr-pol', 'POLARIDADE: ⊝-C-⊕ CENTRAL', 38, 156, 324, 18, 'bold'),
      textNode('pwr-dev', 'USO: MODEM FIBRA OPTICA', 38, 184, 324, 18, 'normal'),
    ],
  ),

  // --- ESCRITÓRIO ---
  defineStarter(
    'starter-document',
    'Documento',
    'Escritório',
    'Identificação de documento com folha e linhas desenhadas por formas locais.',
    [
      rectNode('document-page', 48, 70, 54, 78, 3),
      lineNode('document-fold', 86, 70, [0, 0, 16, 16, 0, 16], 3),
      lineNode('document-line-1', 58, 101, [0, 0, 30, 0], 3),
      lineNode('document-line-2', 58, 113, [0, 0, 30, 0], 3),
      lineNode('document-line-3', 58, 125, [0, 0, 22, 0], 3),
      textNode('document-title', 'DOCUMENTO', 122, 76, 226, 32, 'bold'),
      textNode('document-detail', 'ARQUIVO · 2026', 122, 118, 226, 22),
    ],
  ),
  defineStarter(
    'starter-archive',
    'Arquivo Fiscal / Pastas',
    'Escritório',
    'Identificação para pastas suspensas, contratos e documentos contábeis.',
    [
      rectNode('arch-frame-out', 24, 16, 352, 208, 4, WHITE, BLACK),
      rectNode('arch-frame-in', 32, 24, 336, 192, 1, WHITE, BLACK),
      textNode('arch-head', 'ARQUIVO FISCAL & CONTÁBIL', 40, 40, 320, 20, 'bold', 'center'),
      lineNode('arch-div', 80, 72, [0, 0, 240, 0], 2),
      textNode('arch-title', 'COMPROVANTES', 40, 90, 320, 30, 'bold', 'center'),
      textNode('arch-sub', 'EXERCÍCIO: 2026 · GAVETA #03', 40, 148, 320, 18, 'normal', 'center'),
    ],
  ),

  // --- REDE & TI ---
  defineStarter(
    'starter-wifi',
    'Acesso Wi-Fi Visitas',
    'Rede',
    'Placa de identificação Wi-Fi com dados de conexão rápidos e legíveis.',
    [
      rectNode('wifi-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      circleNode('wifi-dot', 68, 180, 6),
      lineNode('wifi-arc1', 68, 180, [-18, -16, 0, -26, 18, -16], 4),
      lineNode('wifi-arc2', 68, 180, [-32, -32, 0, -48, 32, -32], 4),
      textNode('wifi-title', 'WI-FI CONVIDADOS', 120, 36, 240, 26, 'bold', 'left'),
      lineNode('wifi-div', 120, 72, [0, 0, 240, 0], 2),
      textNode('wifi-ssid-lbl', 'REDE (SSID):', 120, 88, 240, 16, 'normal'),
      textNode('wifi-ssid', 'MinhaRede_Visitante', 120, 108, 240, 20, 'bold'),
      textNode('wifi-pass-lbl', 'SENHA:', 120, 140, 240, 16, 'normal'),
      textNode('wifi-pass', 'InternetLivre2026', 120, 160, 240, 22, 'bold', 'left', BLACK, 'monospace'),
    ],
  ),

  // --- OFICINA & MANUTENÇÃO ---
  defineStarter(
    'starter-tool',
    'Ferramenta',
    'Oficina',
    'Identificação de ferramenta com pictograma original de chave e nome editável.',
    [
      lineNode('tool-handle', 56, 128, [0, 0, 31, -31], 8),
      circleNode('tool-joint', 55, 129, 8),
      lineNode('tool-jaw', 84, 100, [0, 0, 13, -13, 17, -9, 11, -3, 17, 3, 13, 7], 4),
      textNode('tool-title', 'FERRAMENTA', 122, 76, 226, 32, 'bold'),
      textNode('tool-detail', 'CHAVE · 10 mm', 122, 118, 226, 24),
    ],
  ),
  defineStarter(
    'starter-screw',
    'Parafusos & Fixadores',
    'Oficina',
    'Identificação de gaveteiros de peças com tamanho de rosca e medidas.',
    [
      rectNode('screw-bar', 24, 16, 352, 44, 0, BLACK, BLACK),
      textNode('screw-bar-t', 'FIXADORES & PARAFUSOS', 24, 22, 352, 24, 'bold', 'center', WHITE),
      rectNode('screw-frame', 24, 60, 352, 164, 3, WHITE, BLACK),
      textNode('screw-main', 'M4 × 16 mm', 40, 80, 320, 38, 'bold', 'center'),
      lineNode('screw-div', 60, 134, [0, 0, 280, 0], 2),
      textNode('screw-sub1', 'CABEÇA PANELA PHILIPS', 40, 148, 320, 20, 'bold', 'center'),
      textNode('screw-sub2', 'AÇO INOX 304 · 50 UNIDADES', 40, 180, 320, 18, 'normal', 'center'),
    ],
  ),

  // --- LOGÍSTICA & ENVIO ---
  defineStarter(
    'starter-fragile',
    'Aviso Frágil / Cuidado',
    'Logística',
    'Etiqueta de alerta para transporte e caixas frágeis com pictograma de taça.',
    [
      rectNode('fragile-bar', 24, 16, 352, 52, 0, BLACK, BLACK),
      textNode('fragile-bar-t', '⚠ ATENÇÃO: FRÁGIL ⚠', 24, 24, 352, 28, 'bold', 'center', WHITE),
      rectNode('fragile-frame', 24, 68, 352, 156, 3, WHITE, BLACK),
      lineNode('glass-bowl', 68, 92, [-18, 0, 18, 0, 12, 24, -12, 24, -18, 0], 3),
      lineNode('glass-stem', 68, 116, [0, 0, 0, 26], 4),
      lineNode('glass-base', 68, 142, [-16, 0, 16, 0], 4),
      textNode('fragile-msg', 'MANUSEIE COM CUIDADO', 110, 92, 250, 24, 'bold', 'center'),
      lineNode('fragile-div', 120, 130, [0, 0, 230, 0], 2),
      textNode('fragile-side', '↑↑ ESTE LADO P/ CIMA ↑↑', 110, 148, 250, 20, 'bold', 'center'),
    ],
  ),

  // --- SAÚDE & CUIDADOS ---
  defineStarter(
    'starter-medication',
    'Medicamento & Posologia',
    'Saúde',
    'Etiqueta para frascos de remédio com posologia e caixas de horários.',
    [
      rectNode('med-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      rectNode('cross-v', 58, 30, 14, 36, 0, BLACK, BLACK),
      rectNode('cross-h', 47, 41, 36, 14, 0, BLACK, BLACK),
      textNode('med-title', 'MEDICAMENTO', 100, 34, 260, 28, 'bold', 'left'),
      lineNode('med-div1', 34, 76, [0, 0, 332, 0], 2),
      textNode('med-name', 'NOME: ____________________', 34, 94, 332, 20, 'bold'),
      textNode('med-dose', 'DOSE: 1 COMPRIMIDO', 34, 130, 332, 18, 'normal'),
      lineNode('med-div2', 34, 164, [0, 0, 332, 0], 2),
      rectNode('chk-1', 40, 180, 18, 18, 2, WHITE, BLACK),
      textNode('lbl-1', 'Manhã', 64, 178, 60, 18, 'bold'),
      rectNode('chk-2', 150, 180, 18, 18, 2, WHITE, BLACK),
      textNode('lbl-2', 'Tarde', 174, 178, 60, 18, 'bold'),
      rectNode('chk-3', 260, 180, 18, 18, 2, WHITE, BLACK),
      textNode('lbl-3', 'Noite', 284, 178, 60, 18, 'bold'),
    ],
  ),

  // --- TENDÊNCIAS MINIMALISTAS (APOTHECARY, VELAS & CUPONS) ---
  defineStarter(
    'starter-apothecary-luxury',
    'Apothecary Pote Luxo',
    'Cozinha',
    'Estilo botica vintage minimalista com moldura dupla fina, tipografia em caixa alta, peso e lote.',
    [
      rectNode('apoth-outer', 24, 16, 352, 208, 2, WHITE, BLACK),
      rectNode('apoth-inner', 30, 22, 340, 196, 1, WHITE, BLACK),
      textNode('apoth-header', '— PROVISÕES & DESPENSA —', 40, 34, 320, 16, 'bold', 'center'),
      lineNode('apoth-line1', 50, 64, [0, 0, 300, 0], 2),
      textNode('apoth-title', 'CAFÉ EM GRÃOS', 40, 76, 320, 28, 'bold', 'center'),
      textNode('apoth-sub', 'TORRA MÉDIA • 100% ARÁBICA', 40, 114, 320, 16, 'normal', 'center'),
      lineNode('apoth-line2', 50, 146, [0, 0, 300, 0], 2),
      textNode('apoth-weight', 'PESO: 500 G', 45, 164, 140, 16, 'bold', 'left'),
      textNode('apoth-date', 'LOTE: #2026-A', 215, 164, 140, 16, 'bold', 'right'),
    ],
  ),

  defineStarter(
    'starter-artisan-candle',
    'Vela Aromática / Artesanal',
    'Comércio',
    'Design minimalista para velas, aromatizadores e cosméticos artesanais com notas e tempo de queima.',
    [
      textNode('candle-tag', 'VELA ARTESANAL DE CERA VEGETAL', 24, 20, 352, 16, 'bold', 'center'),
      lineNode('candle-div1', 40, 50, [0, 0, 320, 0], 2),
      textNode('candle-title', 'LAVANDA & BAUNILHA', 24, 64, 352, 26, 'bold', 'center'),
      textNode('candle-desc', 'NOTAS FLORAIS COM TOQUE AMADEIRADO', 24, 104, 352, 16, 'normal', 'center'),
      lineNode('candle-div2', 40, 138, [0, 0, 320, 0], 2),
      textNode('candle-burn', 'QUEIMA: ~35 HORAS', 40, 154, 150, 16, 'bold', 'left'),
      textNode('candle-weight', 'PESO LÍQ: 180 G', 210, 154, 150, 16, 'bold', 'right'),
      textNode('candle-batch', 'FEITO À MÃO • LOTE 042 • RIO DE JANEIRO', 24, 188, 352, 16, 'normal', 'center'),
    ],
  ),

  defineStarter(
    'starter-vintage-ticket',
    'Cupom / Ticket Retrô',
    'Comércio',
    'Layout retrô inspirado em bilhete com serrilhado, selo de desconto e mensagem de agradecimento.',
    [
      rectNode('ticket-frame', 20, 16, 360, 208, 2, WHITE, BLACK),
      lineNode('ticket-stub', 110, 20, [0, 0, 0, 200], 2),
      circleNode('ticket-punch-t', 110, 18, 10),
      circleNode('ticket-punch-b', 110, 222, 10),
      textNode('ticket-stub-txt', 'CUPOM', 22, 98, 80, 16, 'bold', 'center'),
      textNode('ticket-stub-num', 'Nº 0842', 22, 126, 80, 16, 'normal', 'center'),
      textNode('ticket-title', 'ESPECIAL PARA VOCÊ', 130, 32, 235, 20, 'bold', 'center'),
      textNode('ticket-msg', 'Obrigado pelo seu pedido!', 130, 64, 235, 18, 'normal', 'center'),
      rectNode('ticket-box', 145, 98, 205, 52, 2, BLACK, BLACK),
      textNode('ticket-promo', '10% DE DESCONTO', 150, 106, 195, 18, 'bold', 'center', WHITE),
      textNode('ticket-code', 'CÓDIGO: OBRIGADO10', 150, 126, 195, 16, 'bold', 'center', WHITE),
      textNode('ticket-exp', 'VÁLIDO POR 30 DIAS • APROVEITE', 130, 172, 235, 16, 'normal', 'center'),
    ],
  ),

  defineStarter(
    'starter-cable-flag-dual',
    'Identificador Duplo de Cabos',
    'Rede',
    'Etiqueta para cabos com layout espelhado nas duas faces para leitura em ambos os lados.',
    [
      rectNode('cable-frame', 20, 16, 360, 208, 2, WHITE, BLACK),
      lineNode('cable-fold', 200, 20, [0, 0, 0, 200], 2),
      textNode('cable-side-a-name', 'CABO REDE #01', 30, 30, 160, 20, 'bold', 'center'),
      textNode('cable-side-a-type', 'CAT 6 • GIGABIT', 30, 60, 160, 16, 'normal', 'center'),
      rectNode('cable-side-a-box', 40, 92, 140, 42, 2, BLACK, BLACK),
      textNode('cable-side-a-box-t', 'SW-01 / P-24', 42, 102, 136, 18, 'bold', 'center', WHITE),
      textNode('cable-side-a-tag', 'PATCH PANEL A', 30, 152, 160, 16, 'bold', 'center'),
      textNode('cable-side-b-name', 'CABO REDE #01', 210, 30, 160, 20, 'bold', 'center'),
      textNode('cable-side-b-type', 'CAT 6 • GIGABIT', 210, 60, 160, 16, 'normal', 'center'),
      rectNode('cable-side-b-box', 220, 92, 140, 42, 2, BLACK, BLACK),
      textNode('cable-side-b-box-t', 'SW-01 / P-24', 222, 102, 136, 18, 'bold', 'center', WHITE),
      textNode('cable-side-b-tag', 'PATCH PANEL A', 210, 152, 160, 16, 'bold', 'center'),
    ],
  ),
])
