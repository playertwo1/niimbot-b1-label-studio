import type { NodeConfig } from '../components/designer/LabelCanvas'
import {
  BLACK,
  WHITE,
  circleNode,
  defineStarter,
  iconNode,
  lineNode,
  rectNode,
  textNode,
} from './starter-nodes.ts'
import type { StarterTemplateDefinition } from './starter-templates.ts'

/**
 * Modelos adicionais da galeria (36): 24 em 50×30 mm, 6 em 2× 30×15 mm e 6 em cabo 40×30 mm.
 * Os textos são exemplos genéricos; campos em branco usam '__/__/____'.
 *
 * Geometria por perfil:
 * - simple-50x30 (400×240): tudo em x=24..376, y=16..224.
 * - double-30x15 (240×240): duas etiquetas de 240×120 (y 0-120 e 120-240); cada uma usa
 *   x=12..228 e 10 px de folga em y; nada cruza y=120.
 * - cable-40x30 (640×240): duas áreas de 320×120 à esquerda (y 0-120 e 120-240), com 12 px de
 *   folga; a haste (x 320-640) fica vazia.
 *
 * Os ícones são cópias literais dos paths de `curated-icons.ts` (que é carregado sob demanda e
 * por isso não é importado aqui).
 */

const ICON_HEART =
  '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>'
const ICON_SPARKLES =
  '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>'
const ICON_STAR =
  '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'
const ICON_BAG =
  '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>'
const ICON_SCISSORS =
  '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>'
const ICON_CALENDAR =
  '<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>'
const ICON_UTENSILS =
  '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>'
const ICON_FISH =
  '<path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z"/><path d="M18 12v.5"/><path d="m16 17.5 4.5 3.5"/><path d="m16 6.5 4.5-3.5"/>'
const ICON_PILL =
  '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>'
const ICON_LEAF =
  '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>'
const ICON_FLAME =
  '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'
const ICON_SNOWFLAKE =
  '<line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>'
const ICON_PENCIL =
  '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'
const ICON_BOX =
  '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'
const ICON_WIFI =
  '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>'
const ICON_WRENCH =
  '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
const ICON_ARCHIVE =
  '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>'
const ICON_CLIPBOARD =
  '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>'
const ICON_ROUTER =
  '<rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 18h.01"/><path d="M10 18h.01"/><path d="M14 18h.01"/><path d="M6 14V6"/><path d="M18 14V6"/>'
const ICON_CABLE =
  '<path d="M4 9a2 2 0 0 1-2-2V5h6v2a2 2 0 0 1-2 2Z"/><path d="M3 5V3"/><path d="M7 5V3"/><path d="M17 9a2 2 0 0 1-2-2V5h6v2a2 2 0 0 1-2 2Z"/><path d="M16 5V3"/><path d="M20 5V3"/><path d="M5 9v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/>'
const ICON_PLUG =
  '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 2v6"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>'
const ICON_BATTERY =
  '<rect width="16" height="10" x="2" y="7" rx="2" ry="2"/><line x1="22" x2="22" y1="11" y2="13"/>'
const ICON_MONITOR =
  '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>'
const ICON_HEADPHONES =
  '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>'

// ---------------------------------------------------------------------------
// 50×30 mm (simple-50x30) — canvas 400×240, área útil x=24..376, y=16..224
// ---------------------------------------------------------------------------

const SIMPLE_STARTERS: StarterTemplateDefinition[] = [
  defineStarter(
    'starter-festa-lembrancinha',
    'Lembrancinha de Festa',
    'Festas',
    'Etiqueta de lembrancinha com coração, saudação em destaque e campo de data.',
    [
      rectNode('lembr-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('lembr-icon', ICON_HEART, 44, 44, 80),
      textNode('lembr-title', 'Para você', 140, 44, 224, 36, 'bold'),
      textNode('lembr-sub', 'Lembrancinha', 140, 94, 224, 20, 'bold'),
      lineNode('lembr-div', 44, 142, [0, 0, 312, 0], 2),
      textNode('lembr-date', 'Data: __/__/____', 44, 156, 312, 18, 'bold'),
      textNode('lembr-note', 'Com carinho', 44, 186, 312, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-festa-aniversario',
    'Aniversário',
    'Festas',
    'Tarja preta com chamada da festa, parabéns gigante e campos do aniversariante.',
    [
      rectNode('niver-bar', 24, 16, 352, 44, 0, BLACK, BLACK),
      textNode('niver-bar-text', 'FESTA DE ANIVERSÁRIO', 24, 24, 352, 18, 'bold', 'center', WHITE),
      textNode('niver-title', 'Parabéns!', 24, 66, 352, 56, 'bold', 'center'),
      textNode('niver-name', 'Aniversariante: ________', 36, 140, 328, 20, 'bold'),
      textNode('niver-date', 'Dia __/__/____ às __h', 36, 176, 328, 18, 'bold'),
    ],
  ),
  defineStarter(
    'starter-festa-presente',
    'Presente De / Para',
    'Festas',
    'Cartão de presente com campos PARA e DE e símbolo de brilho.',
    [
      rectNode('presente-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      textNode('presente-title', 'PRESENTE', 40, 28, 250, 32, 'bold'),
      iconNode('presente-icon', ICON_SPARKLES, 320, 30, 40),
      lineNode('presente-div', 40, 82, [0, 0, 320, 0], 2),
      textNode('presente-para', 'PARA: ______________', 40, 98, 320, 22, 'bold'),
      textNode('presente-de', 'DE: ________________', 40, 138, 320, 22, 'bold'),
      textNode('presente-note', 'Com carinho', 40, 182, 320, 18, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-comercio-obrigado',
    'Obrigado pela Compra',
    'Comércio',
    'Adesivo de embalagem com tarja de agradecimento, sacola e convite para avaliar.',
    [
      rectNode('obrig-bar', 24, 16, 352, 56, 0, BLACK, BLACK),
      textNode('obrig-title', 'OBRIGADO!', 24, 26, 352, 36, 'bold', 'center', WHITE),
      iconNode('obrig-icon', ICON_BAG, 44, 92, 64),
      textNode('obrig-sub', 'pela sua compra', 124, 96, 240, 24, 'bold'),
      textNode('obrig-sub2', 'Volte sempre!', 124, 134, 240, 18, 'bold'),
      textNode('obrig-foot', 'Avalie e siga nosso perfil', 44, 182, 312, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-feito-a-mao',
    'Feito à Mão',
    'Comércio',
    'Selo de produto artesanal com tesoura, título centralizado e campo de lote.',
    [
      rectNode('mao-frame', 24, 16, 352, 208, 2, WHITE, BLACK),
      iconNode('mao-icon', ICON_SCISSORS, 172, 28, 56),
      textNode('mao-title', 'Feito à mão', 24, 90, 352, 40, 'bold', 'center'),
      textNode('mao-sub', 'com muito carinho', 24, 144, 352, 20, 'bold', 'center'),
      textNode('mao-lote', 'Lote __ · __/____', 24, 180, 352, 18, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-promocao-leve-pague',
    'Promoção Leve 3 Pague 2',
    'Comércio',
    'Etiqueta de oferta em duas colunas, com coluna preta e condição promocional.',
    [
      rectNode('promo-side', 24, 16, 150, 208, 0, BLACK, BLACK),
      textNode('promo-side-a', 'OFERTA', 24, 70, 150, 28, 'bold', 'center', WHITE),
      textNode('promo-side-b', 'ESPECIAL', 24, 112, 150, 20, 'bold', 'center', WHITE),
      textNode('promo-title', 'Leve 3', 186, 34, 190, 40, 'bold'),
      textNode('promo-sub', 'Pague 2', 186, 90, 190, 28, 'bold'),
      lineNode('promo-div', 190, 142, [0, 0, 170, 0], 2),
      textNode('promo-valid', 'Válido até __/__', 186, 154, 190, 18, 'bold'),
      textNode('promo-note', 'Estoque limitado', 186, 186, 190, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-preco-destaque',
    'Preço em Destaque',
    'Comércio',
    'Etiqueta de gôndola com preço gigante, unidade e formas de pagamento.',
    [
      textNode('preco-name', 'Produto artesanal', 36, 18, 328, 22, 'bold', 'center'),
      textNode('preco-value', 'R$ 29,90', 30, 54, 340, 64, 'bold', 'center'),
      lineNode('preco-div', 60, 138, [0, 0, 280, 0], 2),
      textNode('preco-unit', 'cada unidade · 250 g', 36, 150, 328, 18, 'bold', 'center'),
      textNode('preco-pay', 'Aceitamos Pix e cartão', 36, 184, 328, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-validade-aberto',
    'Validade Após Aberto',
    'Cozinha',
    'Tarja preta ABERTO EM, data gigante para consumo e calendário.',
    [
      rectNode('aberto-bar', 24, 16, 352, 50, 0, BLACK, BLACK),
      textNode('aberto-bar-text', 'ABERTO EM', 24, 26, 352, 28, 'bold', 'center', WHITE),
      textNode('aberto-label', 'Consumir em até', 44, 78, 270, 20, 'bold'),
      iconNode('aberto-icon', ICON_CALENDAR, 326, 74, 40),
      textNode('aberto-date', '__/__/____', 44, 116, 312, 48, 'bold', 'center'),
      textNode('aberto-note', 'Manter refrigerado', 44, 184, 312, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-marmita-do-dia',
    'Marmita do Dia',
    'Cozinha',
    'Marmita com talheres, título forte, sabor e instrução de aquecimento.',
    [
      rectNode('marm-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('marm-icon', ICON_UTENSILS, 44, 36, 72),
      textNode('marm-title', 'MARMITA', 128, 34, 236, 36, 'bold'),
      textNode('marm-sub', 'do dia · __/__', 128, 84, 236, 20, 'bold'),
      lineNode('marm-div', 44, 126, [0, 0, 312, 0], 2),
      textNode('marm-sabor', 'Sabor: ________________', 44, 138, 312, 20, 'bold'),
      textNode('marm-note', 'Aquecer por 3 minutos', 44, 176, 312, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-sem-gluten-lactose',
    'Sem Glúten / Sem Lactose',
    'Cozinha',
    'Aviso de alergênicos com título grande e quatro caixas de marcação.',
    [
      textNode('sg-title', 'Sem glúten', 24, 22, 352, 40, 'bold', 'center'),
      lineNode('sg-div', 60, 80, [0, 0, 280, 0], 2),
      rectNode('sg-box-1', 44, 102, 26, 26, 3, WHITE, BLACK),
      textNode('sg-lbl-1', 'Sem leite', 78, 99, 120, 20, 'bold'),
      rectNode('sg-box-2', 208, 102, 26, 26, 3, WHITE, BLACK),
      textNode('sg-lbl-2', 'Vegano', 242, 99, 120, 20, 'bold'),
      rectNode('sg-box-3', 44, 142, 26, 26, 3, WHITE, BLACK),
      textNode('sg-lbl-3', 'Sem ovo', 78, 139, 120, 20, 'bold'),
      rectNode('sg-box-4', 208, 142, 26, 26, 3, WHITE, BLACK),
      textNode('sg-lbl-4', 'Sem soja', 242, 139, 120, 20, 'bold'),
      textNode('sg-foot', 'Preparado em __/__/____', 44, 186, 312, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-pet-racao',
    'Ração do Pet',
    'Pets',
    'Pote de ração com símbolo de peixe, nome do pet, porção diária e data de abertura.',
    [
      rectNode('racao-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('racao-icon', ICON_FISH, 44, 36, 72),
      textNode('racao-title', 'RAÇÃO', 128, 32, 236, 40, 'bold'),
      textNode('racao-pet', 'Pet: ________', 128, 88, 236, 20, 'bold'),
      lineNode('racao-div', 44, 130, [0, 0, 312, 0], 2),
      textNode('racao-dose', 'Porção: ___ g · __x ao dia', 44, 142, 312, 18, 'bold'),
      textNode('racao-open', 'Aberto em __/__/____', 44, 182, 312, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-pet-remedio',
    'Remédio do Pet',
    'Pets',
    'Controle de medicação do pet com cápsula, dose e caixas de horário.',
    [
      rectNode('petmed-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('petmed-icon', ICON_PILL, 40, 30, 64),
      textNode('petmed-title', 'Remédio pet', 116, 30, 248, 28, 'bold'),
      textNode('petmed-name', 'Nome: ________', 116, 70, 248, 18, 'bold'),
      lineNode('petmed-div', 40, 110, [0, 0, 320, 0], 2),
      textNode('petmed-dose', 'Dose: ____ · __x ao dia', 40, 120, 320, 18, 'bold'),
      rectNode('petmed-box-1', 40, 162, 22, 22, 2, WHITE, BLACK),
      textNode('petmed-lbl-1', 'Manhã', 68, 158, 100, 18, 'bold'),
      rectNode('petmed-box-2', 200, 162, 22, 22, 2, WHITE, BLACK),
      textNode('petmed-lbl-2', 'Noite', 228, 158, 100, 18, 'bold'),
      textNode('petmed-until', 'Até __/__/____', 40, 190, 320, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-planta-rega',
    'Planta e Rega',
    'Plantas',
    'Identificação de vaso com folha, nome da planta, frequência de rega e adubo.',
    [
      rectNode('planta-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('planta-icon', ICON_LEAF, 40, 44, 80),
      textNode('planta-title', 'Samambaia', 132, 40, 232, 34, 'bold'),
      textNode('planta-water', 'Regar a cada 3 dias', 132, 90, 232, 18, 'bold'),
      textNode('planta-light', 'Luz indireta', 132, 120, 232, 18, 'bold'),
      lineNode('planta-div', 40, 156, [0, 0, 320, 0], 2),
      textNode('planta-fert', 'Adubar: __/__/____', 40, 162, 320, 18, 'bold'),
      textNode('planta-last', 'Última rega: __/__', 40, 192, 320, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-escola-material',
    'Material Escolar',
    'Escola',
    'Etiqueta de material com tarja preta, lápis e campos de nome, turma e escola.',
    [
      rectNode('escolar-bar', 24, 16, 352, 50, 0, BLACK, BLACK),
      textNode('escolar-bar-text', 'MATERIAL ESCOLAR', 24, 21, 352, 28, 'bold', 'center', WHITE),
      iconNode('escolar-icon', ICON_PENCIL, 44, 80, 48),
      textNode('escolar-nome', 'Nome: ________', 104, 86, 260, 22, 'bold'),
      lineNode('escolar-div', 44, 136, [0, 0, 312, 0], 2),
      textNode('escolar-turma', 'Turma: ______  Nº: ___', 44, 146, 312, 20, 'bold'),
      textNode('escolar-escola', 'Escola: ______________', 44, 182, 312, 18, 'bold'),
    ],
  ),
  defineStarter(
    'starter-escola-caderno',
    'Caderno / Disciplina',
    'Escola',
    'Capa de caderno com lombada preta, disciplina em destaque e campos do aluno.',
    [
      rectNode('caderno-spine', 24, 16, 40, 208, 0, BLACK, BLACK),
      textNode('caderno-title', 'MATEMÁTICA', 84, 40, 280, 36, 'bold'),
      lineNode('caderno-div', 84, 98, [0, 0, 280, 0], 2),
      textNode('caderno-num', 'Caderno nº __', 84, 110, 280, 22, 'bold'),
      textNode('caderno-nome', 'Nome: ________', 84, 148, 280, 20, 'bold'),
      textNode('caderno-ano', 'Ano: 20__', 84, 184, 280, 18, 'bold'),
    ],
  ),
  defineStarter(
    'starter-limpeza-diluicao',
    'Diluição de Limpeza',
    'Casa e Limpeza',
    'Frasco de produto de limpeza com proporção produto + água em duas caixas.',
    [
      textNode('dil-title', 'Desengordurante', 24, 20, 352, 32, 'bold', 'center'),
      rectNode('dil-box-a', 40, 76, 150, 104, 3, WHITE, BLACK),
      textNode('dil-a-lbl', 'Produto', 40, 90, 150, 20, 'bold', 'center'),
      textNode('dil-a-val', '1 parte', 40, 126, 150, 28, 'bold', 'center'),
      textNode('dil-plus', '+', 190, 102, 20, 28, 'bold', 'center'),
      rectNode('dil-box-b', 210, 76, 150, 104, 3, WHITE, BLACK),
      textNode('dil-b-lbl', 'Água', 210, 90, 150, 20, 'bold', 'center'),
      textNode('dil-b-val', '9 partes', 210, 126, 150, 28, 'bold', 'center'),
      textNode('dil-foot', 'Misture e use em até 24 h', 40, 194, 320, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-mudanca-comodo',
    'Caixa de Mudança',
    'Organização',
    'Caixa de mudança com cômodo gigante, número da caixa, caixa de papelão e marcações.',
    [
      textNode('mud-head', 'MUDANÇA · CAIXA 07', 40, 22, 280, 20, 'bold'),
      iconNode('mud-icon', ICON_BOX, 336, 20, 40),
      textNode('mud-title', 'COZINHA', 24, 66, 352, 56, 'bold', 'center'),
      lineNode('mud-div', 40, 140, [0, 0, 320, 0], 2),
      rectNode('mud-box-1', 40, 156, 24, 24, 3, WHITE, BLACK),
      textNode('mud-lbl-1', 'Frágil', 72, 154, 120, 20, 'bold'),
      rectNode('mud-box-2', 208, 156, 24, 24, 3, WHITE, BLACK),
      textNode('mud-lbl-2', 'Abrir 1º', 240, 154, 124, 20, 'bold'),
      textNode('mud-content', 'Conteúdo: ____________', 40, 192, 320, 18, 'bold'),
    ],
  ),
  defineStarter(
    'starter-roupas-estacao',
    'Roupas por Estação',
    'Organização',
    'Caixa de roupas sazonais com floco de neve, estação e local de guarda.',
    [
      iconNode('estacao-icon', ICON_SNOWFLAKE, 40, 36, 88),
      textNode('estacao-title', 'INVERNO', 144, 40, 220, 36, 'bold'),
      textNode('estacao-sub', 'Roupas de frio', 144, 92, 220, 20, 'bold'),
      lineNode('estacao-div', 40, 142, [0, 0, 320, 0], 2),
      textNode('estacao-place', 'Armário 2 · Prateleira __', 40, 152, 320, 18, 'bold'),
      textNode('estacao-date', 'Guardado em __/__/____', 40, 188, 320, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-cosmetico-artesanal',
    'Cosmético Artesanal',
    'Beleza',
    'Rótulo minimalista de moldura dupla com folha, nome do produto e lote.',
    [
      rectNode('cosm-out', 24, 16, 352, 208, 2, WHITE, BLACK),
      rectNode('cosm-in', 32, 24, 336, 192, 2, WHITE, BLACK),
      iconNode('cosm-icon', ICON_LEAF, 180, 34, 40),
      textNode('cosm-title', 'Manteiga Corporal', 44, 84, 312, 28, 'bold', 'center'),
      textNode('cosm-sub', 'Karité e lavanda', 44, 126, 312, 18, 'bold', 'center'),
      lineNode('cosm-div', 120, 164, [0, 0, 160, 0], 2),
      textNode('cosm-lote', 'Lote __ · Val. __/__', 44, 174, 312, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-sabonete',
    'Sabonete Artesanal',
    'Beleza',
    'Selo circular com folha, nome do sabonete, aroma e peso.',
    [
      circleNode('sab-circle', 96, 120, 52),
      iconNode('sab-icon', ICON_LEAF, 72, 96, 48),
      textNode('sab-title', 'Sabonete', 164, 70, 200, 34, 'bold'),
      textNode('sab-sub', 'Lavanda', 164, 116, 200, 20, 'bold'),
      textNode('sab-peso', 'Peso: 90 g', 164, 150, 200, 18, 'bold'),
      textNode('sab-foot', 'Artesanal · Lote 03', 44, 192, 320, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-wifi-visitantes',
    'Wi-Fi para Visitantes',
    'Rede',
    'Aviso de Wi-Fi com sinal, título gigante e campos de rede e senha em branco.',
    [
      rectNode('wifi2-frame', 24, 16, 352, 208, 3, WHITE, BLACK),
      iconNode('wifi2-icon', ICON_WIFI, 40, 32, 72),
      textNode('wifi2-title', 'Wi-Fi', 128, 28, 236, 56, 'bold'),
      textNode('wifi2-rede', 'Rede: _____________', 40, 112, 320, 22, 'bold'),
      textNode('wifi2-senha', 'Senha: _____________', 40, 150, 320, 22, 'bold'),
      textNode('wifi2-foot', 'Conecte-se e aproveite', 40, 190, 320, 16, 'bold', 'center'),
    ],
  ),
  defineStarter(
    'starter-ferramenta-emprestada',
    'Ferramenta Emprestada',
    'Oficina',
    'Controle de empréstimo com chave inglesa, nome, data de devolução e faixa preta.',
    [
      textNode('emp-title', 'Ferramenta', 40, 32, 250, 34, 'bold'),
      iconNode('emp-icon', ICON_WRENCH, 304, 32, 64),
      textNode('emp-sub', 'emprestada para:', 40, 80, 250, 20, 'bold'),
      textNode('emp-nome', 'Nome: _______________', 40, 122, 320, 20, 'bold'),
      textNode('emp-ret', 'Devolver até: __/__/____', 40, 158, 320, 18, 'bold'),
      rectNode('emp-bar', 24, 196, 352, 28, 0, BLACK, BLACK),
      textNode('emp-bar-text', 'DEVOLVA COM CARINHO', 24, 196, 352, 16, 'bold', 'center', WHITE),
    ],
  ),
  defineStarter(
    'starter-patrimonio-casa',
    'Patrimônio Doméstico',
    'Organização',
    'Controle patrimonial em duas colunas, com número na coluna preta e campos do item.',
    [
      rectNode('patr-side', 24, 16, 150, 208, 0, BLACK, BLACK),
      textNode('patr-side-a', 'PATRIMÔNIO', 24, 86, 150, 18, 'bold', 'center', WHITE),
      textNode('patr-side-b', '0042', 24, 114, 150, 36, 'bold', 'center', WHITE),
      iconNode('patr-icon', ICON_ARCHIVE, 196, 28, 48),
      textNode('patr-item', 'Item: _______', 196, 88, 180, 20, 'bold'),
      textNode('patr-setor', 'Setor: ______', 196, 124, 180, 20, 'bold'),
      textNode('patr-data', 'Data: __/__/__', 196, 162, 180, 18, 'bold'),
      textNode('patr-warn', 'Não remover', 196, 194, 180, 16, 'bold'),
    ],
  ),
  defineStarter(
    'starter-inspecao-manutencao',
    'Inspeção e Manutenção',
    'Oficina',
    'Etiqueta de inspeção com prancheta, datas da última e próxima revisão e status.',
    [
      iconNode('insp-icon', ICON_CLIPBOARD, 36, 28, 64),
      textNode('insp-title', 'Inspeção', 116, 30, 250, 36, 'bold'),
      textNode('insp-sub', 'Manutenção em dia', 116, 80, 250, 18, 'bold'),
      lineNode('insp-div', 36, 118, [0, 0, 328, 0], 2),
      textNode('insp-last', 'Última: __/__', 36, 128, 164, 18, 'bold'),
      textNode('insp-next', 'Próxima: __/__', 210, 128, 166, 18, 'bold'),
      textNode('insp-tec', 'Técnico: ________', 36, 160, 328, 18, 'bold'),
      rectNode('insp-ok', 36, 196, 18, 18, 2, WHITE, BLACK),
      textNode('insp-ok-t', 'OK', 60, 192, 60, 18, 'bold'),
      rectNode('insp-rev', 160, 196, 18, 18, 2, WHITE, BLACK),
      textNode('insp-rev-t', 'Revisar', 184, 192, 120, 18, 'bold'),
    ],
  ),
]

// ---------------------------------------------------------------------------
// 2× 30×15 mm (double-30x15) — canvas 240×240, duas etiquetas de 240×120.
// `top` é o início da etiqueta (0 ou 120); conteúdo em x=12..228, y=top+10..top+110.
// ---------------------------------------------------------------------------

function spiceLabel(p: string, top: number, icon: string, name: string, pote: string): NodeConfig[] {
  return [
    iconNode(`${p}-icon`, icon, 14, top + 30, 40),
    textNode(`${p}-title`, name, 60, top + 12, 168, 30, 'bold'),
    textNode(`${p}-pote`, pote, 60, top + 54, 168, 16, 'bold'),
    textNode(`${p}-val`, 'Val: __/__/__', 60, top + 80, 168, 16, 'bold'),
  ]
}

function smallPartLabel(p: string, top: number, name: string, spec: string, place: string): NodeConfig[] {
  return [
    textNode(`${p}-title`, name, 12, top + 12, 216, 28, 'bold', 'center'),
    lineNode(`${p}-div`, 40, top + 53, [0, 0, 160, 0], 2),
    textNode(`${p}-spec`, spec, 12, top + 56, 216, 18, 'bold', 'center'),
    textNode(`${p}-place`, place, 12, top + 84, 216, 16, 'bold', 'center'),
  ]
}

function schoolLabel(p: string, top: number, subject: string): NodeConfig[] {
  return [
    rectNode(`${p}-bar`, 12, top + 10, 216, 40, 0, BLACK, BLACK),
    textNode(`${p}-bar-t`, subject, 12, top + 13, 216, 24, 'bold', 'center', WHITE),
    textNode(`${p}-nome`, 'Nome: __________', 18, top + 56, 204, 18, 'bold'),
    textNode(`${p}-turma`, 'Turma: ____', 18, top + 84, 204, 16, 'bold'),
  ]
}

function jewelryLabel(p: string, top: number, icon: string, piece: string, material: string, price: string): NodeConfig[] {
  return [
    iconNode(`${p}-icon`, icon, 196, top + 12, 32),
    textNode(`${p}-name`, piece, 12, top + 30, 100, 18, 'bold'),
    textNode(`${p}-mat`, material, 12, top + 58, 100, 16, 'bold'),
    textNode(`${p}-price`, price, 112, top + 48, 116, 34, 'bold', 'right'),
  ]
}

function frozenLabel(p: string, top: number, name: string): NodeConfig[] {
  return [
    iconNode(`${p}-icon`, ICON_SNOWFLAKE, 14, top + 34, 44),
    textNode(`${p}-title`, name, 66, top + 12, 162, 32, 'bold'),
    textNode(`${p}-prep`, 'Preparo __/__', 66, top + 56, 162, 16, 'bold'),
    textNode(`${p}-val`, 'Val. __/__/__', 66, top + 82, 162, 16, 'bold'),
  ]
}

function chargerLabel(p: string, top: number, kind: string, spec: string): NodeConfig[] {
  return [
    rectNode(`${p}-bar`, 12, top + 10, 216, 40, 0, BLACK, BLACK),
    textNode(`${p}-bar-t`, kind, 12, top + 13, 216, 20, 'bold', 'center', WHITE),
    textNode(`${p}-main`, spec, 12, top + 60, 216, 26, 'bold', 'center'),
  ]
}

const DOUBLE_STARTERS: StarterTemplateDefinition[] = [
  defineStarter(
    'starter-duplo-temperos',
    'Temperos (2 etiquetas)',
    'Cozinha',
    'Duas etiquetas de tempero com ícone, nome, peso do pote e validade.',
    [
      ...spiceLabel('temp-a', 0, ICON_LEAF, 'Orégano', 'Pote 40 g'),
      ...spiceLabel('temp-b', 120, ICON_FLAME, 'Pimenta', 'Pote 25 g'),
    ],
    'double-30x15',
  ),
  defineStarter(
    'starter-duplo-potes',
    'Potes Pequenos (2 etiquetas)',
    'Organização',
    'Duas etiquetas de pote ou gaveta com nome centralizado, medida e posição.',
    [
      ...smallPartLabel('pote-a', 0, 'PARAFUSOS', 'M4 · 30 un', 'Gaveta A1'),
      ...smallPartLabel('pote-b', 120, 'ARRUELAS', 'M6 · 50 un', 'Gaveta A2'),
    ],
    'double-30x15',
  ),
  defineStarter(
    'starter-duplo-escolar',
    'Material Escolar (2 etiquetas)',
    'Escola',
    'Duas etiquetas de caderno com tarja preta da matéria, nome e turma.',
    [...schoolLabel('esc-a', 0, 'PORTUGUÊS'), ...schoolLabel('esc-b', 120, 'HISTÓRIA')],
    'double-30x15',
  ),
  defineStarter(
    'starter-duplo-joias',
    'Joias com Preço (2 etiquetas)',
    'Comércio',
    'Duas etiquetas de joia com peça, material, preço em destaque e brilho.',
    [
      ...jewelryLabel('joia-a', 0, ICON_SPARKLES, 'Brinco', 'Prata 925', 'R$ 45'),
      ...jewelryLabel('joia-b', 120, ICON_STAR, 'Colar', 'Aço inox', 'R$ 89'),
    ],
    'double-30x15',
  ),
  defineStarter(
    'starter-duplo-congelados',
    'Congelados (2 etiquetas)',
    'Cozinha',
    'Duas etiquetas de congelado com floco de neve, item, preparo e validade.',
    [...frozenLabel('cong-a', 0, 'Feijão'), ...frozenLabel('cong-b', 120, 'Frango')],
    'double-30x15',
  ),
  defineStarter(
    'starter-duplo-carregadores',
    'Cabos e Carregadores (2 etiquetas)',
    'Eletrônicos',
    'Duas etiquetas de gaveta de eletrônicos com tarja preta e especificação em destaque.',
    [
      ...chargerLabel('carr-a', 0, 'CARREGADOR', 'USB-C · 20 W'),
      ...chargerLabel('carr-b', 120, 'CABO HDMI', 'HDMI · 2 m'),
    ],
    'double-30x15',
  ),
]

// ---------------------------------------------------------------------------
// Cabo 40×30 mm (cable-40x30) — canvas 640×240.
// Áreas de 320×120 à esquerda (oy = 0 ou 120); conteúdo em x=12..308, y=oy+12..oy+108;
// a haste (x 320-640) fica vazia.
// ---------------------------------------------------------------------------

function networkCable(p: string, oy: number, icon: string, name: string, port: string): NodeConfig[] {
  return [
    iconNode(`${p}-icon`, icon, 20, oy + 30, 56),
    textNode(`${p}-title`, name, 88, oy + 18, 214, 28, 'bold'),
    textNode(`${p}-sub`, port, 88, oy + 58, 214, 18, 'bold'),
  ]
}

function powerCable(p: string, oy: number, icon: string, outlet: string, device: string): NodeConfig[] {
  return [
    rectNode(`${p}-bar`, 12, oy + 12, 296, 36, 0, BLACK, BLACK),
    textNode(`${p}-bar-t`, outlet, 12, oy + 15, 296, 22, 'bold', 'center', WHITE),
    iconNode(`${p}-icon`, icon, 20, oy + 54, 44),
    textNode(`${p}-main`, device, 76, oy + 58, 232, 26, 'bold'),
  ]
}

function hdmiCable(p: string, oy: number, port: string, device: string): NodeConfig[] {
  return [
    textNode(`${p}-title`, port, 20, oy + 18, 200, 36, 'bold'),
    iconNode(`${p}-icon`, ICON_MONITOR, 240, oy + 26, 56),
    textNode(`${p}-sub`, device, 20, oy + 68, 200, 18, 'bold'),
  ]
}

function cameraCable(p: string, oy: number, name: string, place: string): NodeConfig[] {
  return [
    rectNode(`${p}-frame`, 14, oy + 14, 292, 92, 2, WHITE, BLACK),
    textNode(`${p}-title`, name, 14, oy + 22, 292, 30, 'bold', 'center'),
    lineNode(`${p}-div`, 60, oy + 66, [0, 0, 200, 0], 2),
    textNode(`${p}-sub`, place, 14, oy + 70, 292, 18, 'bold', 'center'),
  ]
}

function serverCable(p: string, oy: number, unit: string, name: string, rack: string): NodeConfig[] {
  return [
    rectNode(`${p}-side`, 12, oy + 12, 96, 96, 0, BLACK, BLACK),
    textNode(`${p}-side-t`, unit, 12, oy + 36, 96, 40, 'bold', 'center', WHITE),
    textNode(`${p}-title`, name, 120, oy + 22, 188, 28, 'bold'),
    textNode(`${p}-sub`, rack, 120, oy + 64, 188, 16, 'bold'),
  ]
}

function audioCable(p: string, oy: number, channel: string, speaker: string): NodeConfig[] {
  return [
    textNode(`${p}-title`, channel, 20, oy + 22, 190, 28, 'bold'),
    textNode(`${p}-sub`, speaker, 20, oy + 62, 190, 16, 'bold'),
    lineNode(`${p}-div`, 222, oy + 22, [0, 0, 0, 76], 2),
    iconNode(`${p}-icon`, ICON_HEADPHONES, 238, oy + 26, 56),
  ]
}

const CABLE_STARTERS: StarterTemplateDefinition[] = [
  defineStarter(
    'starter-cabo-rede',
    'Cabo de Rede (2 áreas)',
    'Rede',
    'Duas áreas de bandeira para cabo de rede com ícone, equipamento e porta.',
    [
      ...networkCable('rede-a', 0, ICON_ROUTER, 'ROTEADOR', 'Porta 04 · Cat 6'),
      ...networkCable('rede-b', 120, ICON_CABLE, 'SWITCH 01', 'Porta 12 · Cat 6'),
    ],
    'cable-40x30',
  ),
  defineStarter(
    'starter-cabo-energia',
    'Cabo de Energia (2 áreas)',
    'Eletrônicos',
    'Duas áreas para cabo de força com tarja preta de tomada, ícone e equipamento.',
    [
      ...powerCable('ener-a', 0, ICON_PLUG, 'TOMADA 10 A', 'Régua do rack'),
      ...powerCable('ener-b', 120, ICON_BATTERY, 'TOMADA 20 A', 'Nobreak 1'),
    ],
    'cable-40x30',
  ),
  defineStarter(
    'starter-cabo-hdmi',
    'Cabo TV / HDMI (2 áreas)',
    'Eletrônicos',
    'Duas áreas para cabo HDMI com porta em destaque, aparelho e ícone de tela.',
    [...hdmiCable('hdmi-a', 0, 'HDMI 1', 'TV da sala'), ...hdmiCable('hdmi-b', 120, 'HDMI 2', 'Videogame')],
    'cable-40x30',
  ),
  defineStarter(
    'starter-cabo-camera',
    'Cabo de Câmera (2 áreas)',
    'Eletrônicos',
    'Duas áreas emolduradas para cabo de câmera com número e local de instalação.',
    [
      ...cameraCable('cam-a', 0, 'CÂMERA 02', 'Garagem · PoE'),
      ...cameraCable('cam-b', 120, 'CÂMERA 03', 'Quintal · PoE'),
    ],
    'cable-40x30',
  ),
  defineStarter(
    'starter-cabo-servidor',
    'Cabo de Servidor (2 áreas)',
    'Rede',
    'Duas áreas para cabo de servidor com posição no rack em bloco preto.',
    [
      ...serverCable('srv-a', 0, 'U14', 'Servidor', 'Rack A · Rede 10G'),
      ...serverCable('srv-b', 120, 'U16', 'Backup', 'Rack A · Rede 1G'),
    ],
    'cable-40x30',
  ),
  defineStarter(
    'starter-cabo-audio',
    'Cabo de Áudio (2 áreas)',
    'Eletrônicos',
    'Duas áreas para cabo de áudio com canal, posição da caixa e fones de ouvido.',
    [
      ...audioCable('aud-a', 0, 'Canal L', 'Caixa frontal'),
      ...audioCable('aud-b', 120, 'Canal R', 'Caixa traseira'),
    ],
    'cable-40x30',
  ),
]

export const EXTRA_STARTER_TEMPLATES: readonly StarterTemplateDefinition[] = Object.freeze([
  ...SIMPLE_STARTERS,
  ...DOUBLE_STARTERS,
  ...CABLE_STARTERS,
])
