/**
 * Acervo curado de ícones vetoriais otimizados para impressão térmica NIIMBOT B1 (203 DPI).
 * Baseado nas bibliotecas abertas Lucide Icons, Tabler Icons e Material Symbols (licenças MIT / Apache 2.0).
 * Todos os ícones possuem traço uniforme e geometria sólida para garantir alta legibilidade térmica 1-bit.
 */

export interface CuratedIcon {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly keywords: readonly string[]
  readonly source: 'Lucide' | 'Tabler' | 'Material'
  readonly svg: string
}

import { EXTRA_CURATED_ICONS } from './curated-icons-extra.ts'

function svg(paths: string, fill = 'none', strokeWidth = 2): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${fill}" stroke="#000000" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
}

function mdiSvg(pathD: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="#000000"><path d="${pathD}"/></svg>`
}

export const CURATED_ICONS: readonly CuratedIcon[] = Object.freeze([
  {
    id: 'food-coffee',
    name: 'Café / Xícara',
    category: 'Cozinha',
    keywords: ['cafe', 'cha', 'xicara', 'bebida', 'quente', 'despensa'],
    source: 'Lucide',
    svg: svg(
      '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M6 8h11v7a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4Z"/><line x1="6" x2="18" y1="22" y2="22"/>'
    ),
  },
  {
    id: 'food-utensils',
    name: 'Talheres / Refeição',
    category: 'Cozinha',
    keywords: ['garfo', 'faca', 'comida', 'refeicao', 'marmita', 'talheres'],
    source: 'Lucide',
    svg: svg(
      '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>'
    ),
  },
  {
    id: 'food-apple',
    name: 'Maçã / Frutas',
    category: 'Cozinha',
    keywords: ['maca', 'fruta', 'saudavel', 'lanche', 'feira', 'hortifruti'],
    source: 'Lucide',
    svg: svg(
      '<path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z"/><path d="M10 2c1 .5 2 2 2 5"/>'
    ),
  },
  {
    id: 'food-wine',
    name: 'Taça / Bebidas',
    category: 'Cozinha',
    keywords: ['vinho', 'taca', 'bebida', 'brinde', 'festa', 'drink'],
    source: 'Lucide',
    svg: svg(
      '<path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z"/>'
    ),
  },
  {
    id: 'food-cookie',
    name: 'Cookie / Biscoito',
    category: 'Cozinha',
    keywords: ['biscoito', 'cookie', 'doce', 'confeitaria', 'lanche'],
    source: 'Lucide',
    svg: svg(
      '<path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/>'
    ),
  },
  {
    id: 'food-leaf',
    name: 'Folha / Orgânico / Chá',
    category: 'Cozinha',
    keywords: ['folha', 'cha', 'organico', 'vegano', 'erva', 'tempero', 'natural'],
    source: 'Lucide',
    svg: svg(
      '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>'
    ),
  },
  {
    id: 'food-flame',
    name: 'Fogo / Pimenta / Quente',
    category: 'Cozinha',
    keywords: ['fogo', 'pimenta', 'quente', 'fogao', 'chama', 'ardido'],
    source: 'Lucide',
    svg: svg(
      '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'
    ),
  },
  {
    id: 'food-snowflake',
    name: 'Gelo / Congelado',
    category: 'Cozinha',
    keywords: ['gelo', 'congelado', 'freezer', 'marmita', 'frio', 'temperatura'],
    source: 'Lucide',
    svg: svg(
      '<line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>'
    ),
  },
  {
    id: 'food-carrot',
    name: 'Cenoura / Legumes',
    category: 'Cozinha',
    keywords: ['cenoura', 'legumes', 'verdura', 'hortifruti', 'horta', 'vegano'],
    source: 'Lucide',
    svg: svg(
      '<path d="M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7z"/><path d="M8.64 14l-2.05-2.04"/><path d="m22 2-5.5 5.5"/><path d="m17 2 2 5"/><path d="m22 7-5-2"/>'
    ),
  },
  {
    id: 'food-wheat',
    name: 'Trigo / Grãos / Farinha',
    category: 'Cozinha',
    keywords: ['trigo', 'farinha', 'graos', 'gluten', 'cereal', 'padaria'],
    source: 'Lucide',
    svg: svg(
      '<path d="m2 22 10-10"/><path d="m16 8-1.5 1.5"/><path d="M16.8 5.2a3 3 0 0 0-4 4L11 11"/><path d="m18.8 3.2a3 3 0 0 0-4 4L13 9"/><path d="m9.5 14.5 1.5-1.5"/><path d="M7.2 16.8a3 3 0 0 0 4-4L13 11"/><path d="M5.2 18.8a3 3 0 0 0 4-4L11 13"/>'
    ),
  },
  {
    id: 'food-drumstick',
    name: 'Carne / Frango',
    category: 'Cozinha',
    keywords: ['carne', 'frango', 'coxa', 'acougue', 'proteina', 'marmita'],
    source: 'Lucide',
    svg: svg(
      '<path d="m15.4 15.6 2.4-2.4a5.1 5.1 0 0 0 0-7.2 5.1 5.1 0 0 0-7.2 0l-2.4 2.4c-2.4 2.4-2.4 6.2 0 8.6a6.1 6.1 0 0 0 8.6 0"/><path d="M9.8 14.2 3.6 20.4"/><circle cx="3" cy="21" r="1"/><circle cx="5" cy="19" r="1"/>'
    ),
  },
  {
    id: 'food-fish',
    name: 'Peixe / Pescados',
    category: 'Cozinha',
    keywords: ['peixe', 'pescado', 'frutos do mar', 'proteina', 'congelado'],
    source: 'Lucide',
    svg: svg(
      '<path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z"/><path d="M18 12v.5"/><path d="m16 17.5 4.5 3.5"/><path d="m16 6.5 4.5-3.5"/>'
    ),
  },
  {
    id: 'org-box',
    name: 'Caixa / Pacote',
    category: 'Organização',
    keywords: ['caixa', 'pacote', 'mudanca', 'estoque', 'armazenamento', 'deposito'],
    source: 'Lucide',
    svg: svg(
      '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'
    ),
  },
  {
    id: 'org-archive',
    name: 'Gaveteiro / Arquivo',
    category: 'Organização',
    keywords: ['gaveta', 'arquivo', 'armario', 'pastas', 'documentos', 'organizacao'],
    source: 'Lucide',
    svg: svg('<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>'),
  },
  {
    id: 'org-folder',
    name: 'Pasta / Diretório',
    category: 'Organização',
    keywords: ['pasta', 'documento', 'diretorio', 'arquivar', 'papelada'],
    source: 'Lucide',
    svg: svg(
      '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>'
    ),
  },
  {
    id: 'org-tag',
    name: 'Etiqueta / Preço',
    category: 'Organização',
    keywords: ['etiqueta', 'tag', 'rotulo', 'preco', 'identificacao'],
    source: 'Lucide',
    svg: svg('<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/>'),
  },
  {
    id: 'org-key',
    name: 'Chave / Acesso',
    category: 'Organização',
    keywords: ['chave', 'acesso', 'seguranca', 'portao', 'porta', 'casa'],
    source: 'Lucide',
    svg: svg('<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>'),
  },
  {
    id: 'org-lock',
    name: 'Cadeado / Trancado',
    category: 'Organização',
    keywords: ['cadeado', 'tranca', 'privado', 'seguro', 'restrito'],
    source: 'Lucide',
    svg: svg('<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  },
  {
    id: 'org-trash',
    name: 'Lixeira / Descarte',
    category: 'Organização',
    keywords: ['lixo', 'lixeira', 'descarte', 'limpeza', 'reciclar'],
    source: 'Lucide',
    svg: svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'),
  },
  {
    id: 'org-layers',
    name: 'Camadas / Categorias',
    category: 'Organização',
    keywords: ['camadas', 'pilha', 'niveis', 'divisoria', 'classificacao'],
    source: 'Lucide',
    svg: svg('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>'),
  },
  {
    id: 'org-bookmark',
    name: 'Marcador / Tag',
    category: 'Organização',
    keywords: ['marcador', 'favorito', 'pagina', 'livro', 'destaque'],
    source: 'Lucide',
    svg: svg('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>'),
  },
  {
    id: 'org-pin',
    name: 'Alfinete / Fixar',
    category: 'Organização',
    keywords: ['alfinete', 'fixar', 'mural', 'aviso', 'lembrete'],
    source: 'Lucide',
    svg: svg(
      '<line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>'
    ),
  },
  {
    id: 'org-check-square',
    name: 'Checklist / Concluído',
    category: 'Organização',
    keywords: ['checklist', 'tarefa', 'ok', 'visto', 'concluido', 'feito'],
    source: 'Lucide',
    svg: svg('<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
  },
  {
    id: 'elec-plug',
    name: 'Tomada / Plugue',
    category: 'Eletrônicos',
    keywords: ['tomada', 'plugue', 'energia', 'cabo', 'eletricidade', 'forca'],
    source: 'Lucide',
    svg: svg('<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 2v6"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>'),
  },
  {
    id: 'elec-battery',
    name: 'Bateria / Pilha',
    category: 'Eletrônicos',
    keywords: ['bateria', 'pilha', 'carga', 'energia', 'recarregavel'],
    source: 'Lucide',
    svg: svg('<rect width="16" height="10" x="2" y="7" rx="2" ry="2"/><line x1="22" x2="22" y1="11" y2="13"/>'),
  },
  {
    id: 'elec-zap',
    name: 'Raio / Voltagem / Energia',
    category: 'Eletrônicos',
    keywords: ['raio', 'energia', 'alta voltagem', '110v', '220v', 'eletrico', 'forca'],
    source: 'Lucide',
    svg: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
  },
  {
    id: 'elec-cpu',
    name: 'Processador / Chip',
    category: 'Eletrônicos',
    keywords: ['chip', 'cpu', 'processador', 'placa', 'circuito', 'hardware'],
    source: 'Lucide',
    svg: svg(
      '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>'
    ),
  },
  {
    id: 'elec-hard-drive',
    name: 'Disco Rígido / HD / Armazenamento',
    category: 'Eletrônicos',
    keywords: ['hd', 'disco', 'ssd', 'armazenamento', 'dados', 'backup'],
    source: 'Lucide',
    svg: svg(
      '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>'
    ),
  },
  {
    id: 'elec-laptop',
    name: 'Notebook / Computador',
    category: 'Eletrônicos',
    keywords: ['notebook', 'laptop', 'computador', 'pc', 'ti', 'informatica'],
    source: 'Lucide',
    svg: svg('<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>'),
  },
  {
    id: 'elec-monitor',
    name: 'Monitor / Tela',
    category: 'Eletrônicos',
    keywords: ['monitor', 'tela', 'display', 'video', 'tv', 'computador'],
    source: 'Lucide',
    svg: svg(
      '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>'
    ),
  },
  {
    id: 'elec-smartphone',
    name: 'Celular / Smartphone',
    category: 'Eletrônicos',
    keywords: ['celular', 'smartphone', 'mobile', 'telefone', 'aparelho'],
    source: 'Lucide',
    svg: svg('<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><line x1="12" x2="12.01" y1="18" y2="18"/>'),
  },
  {
    id: 'elec-mouse',
    name: 'Mouse de Computador',
    category: 'Eletrônicos',
    keywords: ['mouse', 'periferico', 'computador', 'pc', 'setup'],
    source: 'Lucide',
    svg: svg('<rect x="5" y="2" width="14" height="20" rx="7"/><line x1="12" y1="6" x2="12" y2="10"/>'),
  },
  {
    id: 'elec-keyboard',
    name: 'Teclado',
    category: 'Eletrônicos',
    keywords: ['teclado', 'digitacao', 'periferico', 'computador', 'setup'],
    source: 'Lucide',
    svg: svg(
      '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.001"/><path d="M10 8h.001"/><path d="M14 8h.001"/><path d="M18 8h.001"/><path d="M6 12h.001"/><path d="M18 12h.001"/><path d="M10 12h4"/>'
    ),
  },
  {
    id: 'elec-headphones',
    name: 'Fones de Ouvido / Headset',
    category: 'Eletrônicos',
    keywords: ['fone', 'headset', 'audio', 'som', 'musica', 'headphone'],
    source: 'Lucide',
    svg: svg(
      '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>'
    ),
  },
  {
    id: 'elec-camera',
    name: 'Câmera / CFTV / Vídeo',
    category: 'Eletrônicos',
    keywords: ['camera', 'foto', 'cftv', 'seguranca', 'video', 'lente'],
    source: 'Lucide',
    svg: svg(
      '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>'
    ),
  },
  {
    id: 'comm-cart',
    name: 'Carrinho de Compras',
    category: 'Comércio',
    keywords: ['carrinho', 'compras', 'mercado', 'loja', 'varejo', 'ecommerce'],
    source: 'Lucide',
    svg: svg(
      '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>'
    ),
  },
  {
    id: 'comm-bag',
    name: 'Sacola de Compras',
    category: 'Comércio',
    keywords: ['sacola', 'loja', 'presente', 'boutique', 'varejo', 'compras'],
    source: 'Lucide',
    svg: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>'),
  },
  {
    id: 'comm-barcode',
    name: 'Código de Barras',
    category: 'Comércio',
    keywords: ['codigo', 'barras', 'ean', 'sku', 'produto', 'etiqueta'],
    source: 'Lucide',
    svg: svg('<path d="M3 5v14"/><path d="M8 5v14"/><path d="M12 5v14"/><path d="M17 5v14"/><path d="M21 5v14"/>'),
  },
  {
    id: 'comm-qr',
    name: 'QR Code',
    category: 'Comércio',
    keywords: ['qr', 'qrcode', 'pix', 'pagamento', 'link', 'celular'],
    source: 'Lucide',
    svg: svg(
      '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>'
    ),
  },
  {
    id: 'comm-credit-card',
    name: 'Cartão de Pagamento',
    category: 'Comércio',
    keywords: ['cartao', 'credito', 'debito', 'pagamento', 'banco', 'loja'],
    source: 'Lucide',
    svg: svg('<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>'),
  },
  {
    id: 'comm-receipt',
    name: 'Recibo / Nota Fiscal',
    category: 'Comércio',
    keywords: ['recibo', 'nota', 'fiscal', 'comprovante', 'conta', 'cupom'],
    source: 'Lucide',
    svg: svg(
      '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/>'
    ),
  },
  {
    id: 'comm-percent',
    name: 'Porcentagem / Promoção',
    category: 'Comércio',
    keywords: ['porcentagem', 'desconto', 'promocao', 'liquida', 'oferta', 'percentual'],
    source: 'Lucide',
    svg: svg('<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'),
  },
  {
    id: 'comm-heart',
    name: 'Coração / Artesanal / Feito com Amor',
    category: 'Comércio',
    keywords: ['coracao', 'amor', 'artesanal', 'carinho', 'lembrancinha', 'afeto'],
    source: 'Lucide',
    svg: svg(
      '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>'
    ),
  },
  {
    id: 'comm-star',
    name: 'Estrela / Avaliação / Destaque',
    category: 'Comércio',
    keywords: ['estrela', 'nota', 'avaliacao', 'destaque', 'qualidade', 'premio'],
    source: 'Lucide',
    svg: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
  },
  {
    id: 'comm-sparkles',
    name: 'Brilho / Especial / Novidade',
    category: 'Comércio',
    keywords: ['brilho', 'especial', 'novidade', 'novo', 'lancamento', 'premium'],
    source: 'Lucide',
    svg: svg(
      '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>'
    ),
  },
  {
    id: 'comm-truck-fast',
    name: 'Entrega Expressa / Delivery',
    category: 'Comércio',
    keywords: ['delivery', 'entrega', 'rapido', 'express', 'pedido', 'motoboy'],
    source: 'Lucide',
    svg: svg(
      '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-5l-3-4h-5v10Z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/><line x1="2" x2="6" y1="8" y2="8"/><line x1="3" x2="7" y1="11" y2="11"/>'
    ),
  },
  {
    id: 'comm-badge-percent',
    name: 'Selo de Desconto / Oferta',
    category: 'Comércio',
    keywords: ['selo', 'desconto', 'oferta', 'promocao', 'black friday', 'liquida'],
    source: 'Lucide',
    svg: svg('<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/>'),
  },
  {
    id: 'comm-store',
    name: 'Loja / Estabelecimento',
    category: 'Comércio',
    keywords: ['loja', 'fachada', 'comercio', 'mercado', 'negocio', 'ponto'],
    source: 'Lucide',
    svg: svg(
      '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>'
    ),
  },
  {
    id: 'tool-wrench',
    name: 'Chave de Boca / Ajuste',
    category: 'Oficina',
    keywords: ['chave', 'ferramenta', 'oficina', 'mecanica', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
    ),
  },
  {
    id: 'tool-hammer',
    name: 'Martelo',
    category: 'Oficina',
    keywords: ['martelo', 'ferramenta', 'prego', 'obra', 'marcenaria'],
    source: 'Lucide',
    svg: svg(
      '<path d="m15 12-8.5 8.5a2.12 2.12 0 0 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 3.26-6.36 6.36"/><path d="m10.74 5.38 6.36-6.36"/>'
    ),
  },
  {
    id: 'tool-scissors',
    name: 'Tesoura / Corte',
    category: 'Oficina',
    keywords: ['tesoura', 'corte', 'costura', 'artesanato', 'papel'],
    source: 'Lucide',
    svg: svg(
      '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>'
    ),
  },
  {
    id: 'tool-ruler',
    name: 'Régua / Medidas',
    category: 'Oficina',
    keywords: ['regua', 'medida', 'milimetros', 'tamanho', 'desenho'],
    source: 'Lucide',
    svg: svg(
      '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>'
    ),
  },
  {
    id: 'tool-gear',
    name: 'Engrenagem / Configurações',
    category: 'Oficina',
    keywords: ['engrenagem', 'mecanica', 'ajuste', 'motor', 'pecas'],
    source: 'Lucide',
    svg: svg(
      '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'
    ),
  },
  {
    id: 'tool-paint-roller',
    name: 'Rolo de Pintura / Tintas',
    category: 'Oficina',
    keywords: ['tinta', 'rolo', 'pintura', 'reforma', 'parede', 'verniz'],
    source: 'Lucide',
    svg: svg(
      '<rect width="16" height="6" x="2" y="2" rx="2"/><path d="M10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect width="4" height="6" x="8" y="16" rx="1"/>'
    ),
  },
  {
    id: 'tool-flashlight',
    name: 'Lanterna / Iluminação',
    category: 'Oficina',
    keywords: ['lanterna', 'luz', 'iluminacao', 'foco', 'led'],
    source: 'Lucide',
    svg: svg(
      '<path d="M18 6c0 2-2 4-2 7v5a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-5c0-3-2-5-2-7V2h12v4Z"/><line x1="6" x2="18" y1="6" y2="6"/><line x1="12" x2="12" y1="12" y2="12"/>'
    ),
  },
  {
    id: 'tool-construction',
    name: 'Cavalete / Obra',
    category: 'Oficina',
    keywords: ['obra', 'construcao', 'cavalete', 'reforma', 'bloqueio', 'trabalho'],
    source: 'Lucide',
    svg: svg(
      '<rect x="2" y="6" width="20" height="8" rx="1"/><path d="M17 14v7"/><path d="M7 14v7"/><path d="M17 3v3"/><path d="M7 3v3"/>'
    ),
  },
  {
    id: 'tool-paint-brush',
    name: 'Pincel / Pintura',
    category: 'Oficina',
    keywords: ['pincel', 'pintura', 'acabamento', 'arte', 'verniz'],
    source: 'Lucide',
    svg: svg(
      '<path d="m14 12-8.5 8.5a2.12 2.12 0 1 1-3-3L11 9"/><path d="M18 10a8 8 0 0 0-8-8 8 8 0 0 0-8 8c0 1.5.5 3 1.5 4L9 8l6 6c1 1 2.5 1.5 4 1.5Z"/>'
    ),
  },
  {
    id: 'net-wifi',
    name: 'Sinal Wi-Fi',
    category: 'Rede',
    keywords: ['wifi', 'internet', 'sem fio', 'rede', 'conexao', 'roteador'],
    source: 'Lucide',
    svg: svg(
      '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>'
    ),
  },
  {
    id: 'net-router',
    name: 'Roteador / Modem',
    category: 'Rede',
    keywords: ['roteador', 'modem', 'switch', 'rede', 'ti', 'fibra'],
    source: 'Lucide',
    svg: svg(
      '<rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 18h.01"/><path d="M10 18h.01"/><path d="M14 18h.01"/><path d="M6 14V6"/><path d="M18 14V6"/>'
    ),
  },
  {
    id: 'net-cloud',
    name: 'Nuvem / Backup',
    category: 'Rede',
    keywords: ['nuvem', 'cloud', 'backup', 'internet', 'servidor'],
    source: 'Lucide',
    svg: svg('<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>'),
  },
  {
    id: 'net-server',
    name: 'Servidor / Rack',
    category: 'Rede',
    keywords: ['servidor', 'rack', 'dados', 'datacenter', 'ti'],
    source: 'Lucide',
    svg: svg(
      '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>'
    ),
  },
  {
    id: 'net-globe',
    name: 'Globo / Web / Site',
    category: 'Rede',
    keywords: ['globo', 'web', 'internet', 'site', 'url', 'online'],
    source: 'Lucide',
    svg: svg(
      '<circle cx="12" cy="12" r="10"/><line x1="2" x2="22" y1="12" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'
    ),
  },
  {
    id: 'net-shield-check',
    name: 'Firewall / Rede Protegida',
    category: 'Rede',
    keywords: ['firewall', 'vpn', 'seguranca', 'protegido', 'ssl', 'antivirus'],
    source: 'Lucide',
    svg: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>'),
  },
  {
    id: 'net-download',
    name: 'Download / Baixar',
    category: 'Rede',
    keywords: ['download', 'baixar', 'receber', 'transferencia', 'arquivo'],
    source: 'Lucide',
    svg: svg(
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>'
    ),
  },
  {
    id: 'net-upload',
    name: 'Upload / Enviar',
    category: 'Rede',
    keywords: ['upload', 'enviar', 'subir', 'nuvem', 'transferencia'],
    source: 'Lucide',
    svg: svg(
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>'
    ),
  },
  {
    id: 'net-cable',
    name: 'Cabo de Rede / Conector RJ45',
    category: 'Rede',
    keywords: ['cabo', 'rj45', 'ethernet', 'patchcord', 'lan', 'ti'],
    source: 'Lucide',
    svg: svg(
      '<path d="M4 9a2 2 0 0 1-2-2V5h6v2a2 2 0 0 1-2 2Z"/><path d="M3 5V3"/><path d="M7 5V3"/><path d="M17 9a2 2 0 0 1-2-2V5h6v2a2 2 0 0 1-2 2Z"/><path d="M16 5V3"/><path d="M20 5V3"/><path d="M5 9v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/>'
    ),
  },
  {
    id: 'warn-alert',
    name: 'Alerta / Atenção',
    category: 'Logística',
    keywords: ['alerta', 'atencao', 'cuidado', 'aviso', 'perigo'],
    source: 'Lucide',
    svg: svg(
      '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/>'
    ),
  },
  {
    id: 'warn-fragile',
    name: 'Frágil / Taça Quebrada',
    category: 'Logística',
    keywords: ['fragil', 'quebravel', 'taca', 'cuidado', 'transporte', 'envio'],
    source: 'Lucide',
    svg: svg(
      '<path d="M12 2v7l2-2 2 3-3 4"/><path d="M19 3H5a2 2 0 0 0-2 2v6a7 7 0 0 0 14 0V5a2 2 0 0 0-2-2Z"/><path d="M12 18v4"/><path d="M8 22h8"/>'
    ),
  },
  {
    id: 'warn-up',
    name: 'Setas Este Lado Para Cima',
    category: 'Logística',
    keywords: ['setas', 'cima', 'este lado para cima', 'caixa', 'mudanca', 'transporte'],
    source: 'Lucide',
    svg: svg('<path d="m3 9 4-4 4 4"/><path d="M7 5v14"/><path d="m13 9 4-4 4 4"/><path d="M17 5v14"/>'),
  },
  {
    id: 'warn-truck',
    name: 'Caminhão / Frete / Entrega',
    category: 'Logística',
    keywords: ['caminhao', 'frete', 'entrega', 'envio', 'transportadora'],
    source: 'Lucide',
    svg: svg(
      '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-5l-3-4h-5v10Z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'
    ),
  },
  {
    id: 'warn-shield',
    name: 'Escudo / Proteção',
    category: 'Logística',
    keywords: ['escudo', 'garantia', 'seguro', 'protecao', 'antiviolacao'],
    source: 'Lucide',
    svg: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  },
  {
    id: 'warn-umbrella',
    name: 'Guarda-chuva / Manter Seco',
    category: 'Logística',
    keywords: ['guarda chuva', 'chuva', 'umidade', 'manter seco', 'transporte', 'protecao'],
    source: 'Lucide',
    svg: svg('<path d="M22 12a10.06 10.06 0 0 0-20 0Z"/><path d="M12 12v8a2 2 0 0 0 4 0"/><path d="M12 2v1"/>'),
  },
  {
    id: 'warn-ban',
    name: 'Proibido / Bloqueio',
    category: 'Logística',
    keywords: ['proibido', 'bloqueado', 'nao entre', 'interditado', 'acesso restrito'],
    source: 'Lucide',
    svg: svg('<circle cx="12" cy="12" r="10"/><line x1="4.93" x2="19.07" y1="4.93" y2="19.07"/>'),
  },
  {
    id: 'warn-recycle',
    name: 'Reciclagem / Ecológico',
    category: 'Logística',
    keywords: ['reciclagem', 'ecologico', 'sustentavel', 'meio ambiente', 'descarte'],
    source: 'Lucide',
    svg: svg(
      '<path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16 3 3 3-3"/><path d="M8.293 13.596 5.188 8.165a1.83 1.83 0 0 1 0-1.777 1.83 1.83 0 0 1 1.572-.888h7.94"/><path d="m11 6 3-3 3 3"/>'
    ),
  },
  {
    id: 'warn-skull',
    name: 'Caveira / Risco Fatal / Tóxico',
    category: 'Logística',
    keywords: ['caveira', 'toxico', 'veneno', 'perigo', 'mortal', 'risco'],
    source: 'Lucide',
    svg: svg(
      '<path d="m12.5 17-.5-1-.5 1h1z"/><path d="M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="12" r="1"/>'
    ),
  },
  {
    id: 'health-plus',
    name: 'Cruz Médica / Farmácia',
    category: 'Saúde',
    keywords: ['cruz', 'farmacia', 'remedio', 'hospital', 'saude', 'medico'],
    source: 'Lucide',
    svg: svg('<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="16"/><line x1="8" x2="16" y1="12" y2="12"/>'),
  },
  {
    id: 'health-pill',
    name: 'Pílula / Comprimido',
    category: 'Saúde',
    keywords: ['pilula', 'comprimido', 'medicamento', 'capsula', 'dose'],
    source: 'Lucide',
    svg: svg('<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>'),
  },
  {
    id: 'health-heartbeat',
    name: 'Batimento / ECG / Vida',
    category: 'Saúde',
    keywords: ['batimento', 'cardiaco', 'coracao', 'ecg', 'pulso', 'saude'],
    source: 'Lucide',
    svg: svg('<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>'),
  },
  {
    id: 'health-thermometer',
    name: 'Termômetro',
    category: 'Saúde',
    keywords: ['termometro', 'temperatura', 'febre', 'graus', 'calor'],
    source: 'Lucide',
    svg: svg('<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>'),
  },
  {
    id: 'health-bandage',
    name: 'Curativo / Primeiros Socorros',
    category: 'Saúde',
    keywords: ['curativo', 'band-aid', 'primeiros socorros', 'machucado', 'ferimento'],
    source: 'Lucide',
    svg: svg(
      '<path d="m8.5 8.5 7 7"/><path d="m14 7 3 3"/><path d="m7 14 3 3"/><path d="M18.5 5.5a4.95 4.95 0 0 1 0 7l-7 7a4.95 4.95 0 0 1-7-7l7-7a4.95 4.95 0 0 1 7 0Z"/>'
    ),
  },
  {
    id: 'health-eye',
    name: 'Olho / Proteção Ocular / Ótica',
    category: 'Saúde',
    keywords: ['olho', 'visao', 'oculos', 'otica', 'oftalmo', 'protecao ocular'],
    source: 'Lucide',
    svg: svg('<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'),
  },
  {
    id: 'health-stethoscope',
    name: 'Estetoscópio / Consulta Médica',
    category: 'Saúde',
    keywords: ['estetoscopio', 'medico', 'consulta', 'exame', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/>'
    ),
  },
  {
    id: 'health-syringe',
    name: 'Seringa / Vacina / Injeção',
    category: 'Saúde',
    keywords: ['seringa', 'vacina', 'injecao', 'dose', 'farmacia', 'laboratorio'],
    source: 'Lucide',
    svg: svg(
      '<path d="m18 2 4 4"/><path d="m17 7 3-3"/><path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5"/><path d="m9 11 4 4"/><path d="m5 19-3 3"/><path d="m14 4 6 6"/>'
    ),
  },
  {
    id: 'off-file-text',
    name: 'Documento / Arquivo',
    category: 'Escritório',
    keywords: ['documento', 'folha', 'texto', 'arquivo', 'relatorio', 'contrato'],
    source: 'Lucide',
    svg: svg(
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>'
    ),
  },
  {
    id: 'off-clipboard',
    name: 'Prancheta / Checklist',
    category: 'Escritório',
    keywords: ['prancheta', 'tarefas', 'checklist', 'visto', 'inspecao'],
    source: 'Lucide',
    svg: svg(
      '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>'
    ),
  },
  {
    id: 'off-calendar',
    name: 'Calendário / Data',
    category: 'Escritório',
    keywords: ['calendario', 'data', 'prazo', 'agendamento', 'validade'],
    source: 'Lucide',
    svg: svg(
      '<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>'
    ),
  },
  {
    id: 'off-mail',
    name: 'Carta / E-mail / Envio',
    category: 'Escritório',
    keywords: ['carta', 'envelope', 'email', 'correio', 'destinatario'],
    source: 'Lucide',
    svg: svg('<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'),
  },
  {
    id: 'off-printer',
    name: 'Impressora / Térmica',
    category: 'Escritório',
    keywords: ['impressora', 'imprimir', 'etiquetadora', 'b1', 'hardware'],
    source: 'Lucide',
    svg: svg(
      '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>'
    ),
  },
  {
    id: 'off-paperclip',
    name: 'Clipe de Papel / Anexo',
    category: 'Escritório',
    keywords: ['clipe', 'anexo', 'papel', 'juntar', 'escritorio'],
    source: 'Lucide',
    svg: svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l7.9-7.9"/>'),
  },
  {
    id: 'off-pencil',
    name: 'Lápis / Redação / Nota',
    category: 'Escritório',
    keywords: ['lapis', 'escrever', 'anotacao', 'redacao', 'desenho'],
    source: 'Lucide',
    svg: svg(
      '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'
    ),
  },
  {
    id: 'off-calculator',
    name: 'Calculadora / Contas',
    category: 'Escritório',
    keywords: ['calculadora', 'contas', 'matematica', 'financas', 'preco', 'soma'],
    source: 'Lucide',
    svg: svg(
      '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>'
    ),
  },
  {
    id: 'off-briefcase',
    name: 'Maleta / Trabalho',
    category: 'Escritório',
    keywords: ['maleta', 'pasta', 'trabalho', 'negocios', 'corporativo', 'empresa'],
    source: 'Lucide',
    svg: svg('<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>'),
  },
  {
    id: 'off-check-circle',
    name: 'Aprovado / Sucesso / Visto',
    category: 'Escritório',
    keywords: ['aprovado', 'sucesso', 'ok', 'visto', 'concluido', 'positivo'],
    source: 'Lucide',
    svg: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>'),
  },
  // --- EXPANSÃO MATERIAL DESIGN ICONS (MDI) (300+ ÍCONES TÉRMICOS) ---
  {
    id: 'food-bread',
    name: 'Pão / Padaria',
    category: 'Cozinha',
    keywords: ['pao', 'padaria', 'torrada', 'farinha', 'cafe'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2C17.5,2 22,5.36 22,9.5C22,11.19 21.26,12.75 20,14V22H4V14C2.74,12.75 2,11.19 2,9.5C2,5.36 6.5,2 12,2M8,18H12V14H8V18Z'
    ),
  },
  {
    id: 'food-croissant',
    name: 'Croissant / Folhado',
    category: 'Cozinha',
    keywords: ['croissant', 'folhado', 'confeitaria', 'cafe'],
    source: 'Material',
    svg: mdiSvg(
      'M22,19L19,17L22,15V19M15,15L19,9L22,13L18,16L15,15M5,17L2,19V15L5,17M9,15L6,16L2,13L5,9L9,15M14,6L18,8L13,15H11L6,8L10,6H14Z'
    ),
  },
  {
    id: 'food-cupcake',
    name: 'Cupcake / Bolinho',
    category: 'Cozinha',
    keywords: ['cupcake', 'muffin', 'doce', 'confeitaria', 'festa'],
    source: 'Material',
    svg: mdiSvg(
      'M12,1.5A2.5,2.5 0 0,1 14.5,4A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 9.5,4A2.5,2.5 0 0,1 12,1.5M15.87,5C18,5 20,7 20,9C22.7,9 22.7,13 20,13H4C1.3,13 1.3,9 4,9C4,7 6,5 8.13,5C8.57,6.73 10.14,8 12,8C13.86,8 15.43,6.73 15.87,5M5,15H8L9,22H7L5,15M10,15H14L13,22H11L10,15M16,15H19L17,22H15L16,15Z'
    ),
  },
  {
    id: 'food-cheese',
    name: 'Queijo / Laticínio',
    category: 'Cozinha',
    keywords: ['queijo', 'laticinio', 'frios', 'queijaria'],
    source: 'Material',
    svg: mdiSvg(
      'M11 17.5C11 16.67 11.67 16 12.5 16C12.79 16 13.06 16.09 13.29 16.23L20.75 11.93C20.35 11.22 19.9 10.55 19.41 9.9C19.29 9.96 19.15 10 19 10C18.45 10 18 9.55 18 9C18 8.8 18.08 8.62 18.18 8.46C16.45 6.64 14.34 5.2 12 4.25C11.85 5.24 11 6 10 6C8.9 6 8 5.11 8 4C8 3.72 8.06 3.45 8.16 3.21C7.3 3.08 6.41 3 5.5 3C5.33 3 5.17 3 5 3.03V9.05C6.14 9.28 7 10.29 7 11.5S6.14 13.72 5 13.95V21L11 17.54C11 17.53 11 17.5 11 17.5M14 9C15.11 9 16 9.9 16 11S15.11 13 14 13 12 12.11 12 11 12.9 9 14 9M9 16C8.45 16 8 15.55 8 15S8.45 14 9 14 10 14.45 10 15 9.55 16 9 16M9 10C8.45 10 8 9.55 8 9S8.45 8 9 8 10 8.45 10 9 9.55 10 9 10Z'
    ),
  },
  {
    id: 'food-egg',
    name: 'Ovo / Granja',
    category: 'Cozinha',
    keywords: ['ovo', 'granja', 'clara', 'gema', 'receita'],
    source: 'Material',
    svg: mdiSvg('M19.5,14.5A7.5,7.5 0 0,1 12,22A7.5,7.5 0 0,1 4.5,14.5C4.5,10.36 7.86,2 12,2C16.14,2 19.5,10.36 19.5,14.5Z'),
  },
  {
    id: 'food-mushroom',
    name: 'Cogumelo / Champignon',
    category: 'Cozinha',
    keywords: ['cogumelo', 'champignon', 'legumes', 'horta', 'pizza'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2A10,10 0 0,1 22,12A2,2 0 0,1 20,14H4A2,2 0 0,1 2,12A10,10 0 0,1 12,2M12,8A2,2 0 0,0 14,6A2,2 0 0,0 12,4A2,2 0 0,0 10,6A2,2 0 0,0 12,8M17,12A2,2 0 0,0 19,10A2,2 0 0,0 17,8A2,2 0 0,0 15,10A2,2 0 0,0 17,12M7,12A2,2 0 0,0 9,10A2,2 0 0,0 7,8A2,2 0 0,0 5,10A2,2 0 0,0 7,12M15,15L16.27,19.45L16.35,20C16.35,21.1 15.45,22 14.35,22H9.65A2,2 0 0,1 7.65,20L7.73,19.45L9,15H15Z'
    ),
  },
  {
    id: 'food-chili',
    name: 'Pimenta / Picante',
    category: 'Cozinha',
    keywords: ['pimenta', 'picante', 'ardido', 'tempero', 'molho'],
    source: 'Material',
    svg: mdiSvg(
      'M16 10V22C16 22 8 20 8 11V10C8 9.27 8.4 8.63 9 8.28L10.25 9L12 8L13.75 9L15 8.28C15.6 8.63 16 9.27 16 10M12 6.5L13.75 7.5L15.27 6.63C14.72 5.66 13.91 4.94 12.97 4.65C12.79 3.16 11.54 2 10 2V4C10.44 4 10.8 4.29 10.94 4.69C10.03 5 9.26 5.7 8.73 6.63L10.25 7.5L12 6.5Z'
    ),
  },
  {
    id: 'food-shaker',
    name: 'Tempero / Pimenteiro',
    category: 'Cozinha',
    keywords: ['alho', 'tempero', 'despensa', 'condimento', 'sal'],
    source: 'Material',
    svg: mdiSvg(
      'M16.88 4L16.88 4L19.03 6.1L13.5 10.5L12.5 9.5L16.87 4L16.88 4M16.88 2C16.3 2 15.73 2.24 15.33 2.72L9.8 9.65L13.34 13.19L20.28 7.67C21.18 6.91 21.25 5.54 20.41 4.7L18.3 2.59C17.9 2.19 17.39 2 16.88 2M9.1 10.36L8.39 11.07C8 11.46 8 12.09 8.39 12.5L10.5 14.6C10.71 14.8 10.96 14.89 11.22 14.89S11.73 14.8 11.93 14.6L12.63 13.9L9.1 10.36M6 15C5.45 15 5 15.45 5 16C5 16.55 5.45 17 6 17C6.55 17 7 16.55 7 16C7 15.45 6.55 15 6 15M9 16C8.45 16 8 16.45 8 17S8.45 18 9 18C9.55 18 10 17.55 10 17S9.55 16 9 16M4 18C3.45 18 3 18.45 3 19S3.45 20 4 20C4.55 20 5 19.55 5 19S4.55 18 4 18M7 19C6.45 19 6 19.45 6 20S6.45 21 7 21C7.55 21 8 20.55 8 20S7.55 19 7 19Z'
    ),
  },
  {
    id: 'food-corn',
    name: 'Milho / Grãos',
    category: 'Cozinha',
    keywords: ['milho', 'espiga', 'cereal', 'graos', 'despensa'],
    source: 'Material',
    svg: mdiSvg(
      'M11,12H8.82C9.62,12.5 10.35,13.07 11,13.68V12M7,11C7.27,5.88 9.37,2 12,2C14.66,2 16.77,5.94 17,11.12C18.5,10.43 20.17,10 22,10C16.25,12.57 18.25,22 12,22C6,22 7.93,12.57 2,10C3.82,10 5.5,10.4 7,11M11,11V9H8.24L8.03,11H11M11,8V6H9.05C8.8,6.6 8.6,7.27 8.43,8H11M11,5V3.3C10.45,3.63 9.95,4.22 9.5,5H11M12,3V5H13V6H12V8H14V9H12V11H15V12H12V14H14V15H12.23C13.42,16.45 14.15,18 14.32,19.23C15.31,17.56 15.96,14.84 16,11.76C15.94,7 14.13,3 12,3Z'
    ),
  },
  {
    id: 'food-pot',
    name: 'Panela / Cozimento',
    category: 'Cozinha',
    keywords: ['panela', 'cozimento', 'sopa', 'fervura', 'caldo'],
    source: 'Material',
    svg: mdiSvg(
      'M19 19C19 20.11 18.11 21 17 21H7C5.9 21 5 20.11 5 19V12H3V10H21V12H19M8 1.5C6.15 1.5 4.65 3 4.65 4.85C4.65 6.7 6.15 8.2 8 8.2H9.53C9.92 8.2 10.29 8.3 10.61 8.5H12.63C12.05 7.45 10.86 6.75 9.53 6.75H8C7 6.75 6.15 5.77 6.15 4.75C6.15 3.73 7 3 8 3M12.85 2C12.85 3 12 3.85 11 3.85V5.35C12.92 5.35 14.5 6.7 14.89 8.5H16.42C16.12 6.67 14.96 5.15 13.35 4.38C13.97 3.77 14.35 2.93 14.35 2Z'
    ),
  },
  {
    id: 'food-microwave',
    name: 'Micro-ondas',
    category: 'Cozinha',
    keywords: ['microondas', 'aquecer', 'eletro', 'descongelar'],
    source: 'Material',
    svg: mdiSvg(
      'M4,5A2,2 0 0,0 2,7V17A2,2 0 0,0 4,19H20A2,2 0 0,0 22,17V7A2,2 0 0,0 20,5H4M4,7H16V17H4V7M19,7A1,1 0 0,1 20,8A1,1 0 0,1 19,9A1,1 0 0,1 18,8A1,1 0 0,1 19,7M13,9V15H15V9H13M19,11A1,1 0 0,1 20,12A1,1 0 0,1 19,13A1,1 0 0,1 18,12A1,1 0 0,1 19,11Z'
    ),
  },
  {
    id: 'food-blender',
    name: 'Liquidificador',
    category: 'Cozinha',
    keywords: ['liquidificador', 'suco', 'vitamina', 'eletro'],
    source: 'Material',
    svg: mdiSvg(
      'M16.13 15.13L18 3H14V2H10V3H5C3.9 3 3 3.9 3 5V9C3 10.1 3.9 11 5 11H7.23L7.87 15.13C6.74 16.05 6 17.43 6 19V20C6 21.1 6.9 22 8 22H16C17.1 22 18 21.1 18 20V19C18 17.43 17.26 16.05 16.13 15.13M5 9V5H6.31L6.93 9H5M12 19C11.45 19 11 18.55 11 18S11.45 17 12 17 13 17.45 13 18 12.55 19 12 19M14.29 14H9.72L8.33 5H15.67L14.29 14Z'
    ),
  },
  {
    id: 'food-kettle',
    name: 'Chaleira / Chá',
    category: 'Cozinha',
    keywords: ['chaleira', 'cha', 'agua', 'fervura', 'infusao'],
    source: 'Material',
    svg: mdiSvg(
      'M12.5,3C7.81,3 4,5.69 4,9V9C4,10.19 4.5,11.34 5.44,12.33C4.53,13.5 4,14.96 4,16.5C4,17.64 4,18.83 4,20C4,21.11 4.89,22 6,22H19C20.11,22 21,21.11 21,20C21,18.85 21,17.61 21,16.5C21,15.28 20.66,14.07 20,13L22,11L19,8L16.9,10.1C15.58,9.38 14.05,9 12.5,9C10.65,9 8.95,9.53 7.55,10.41C7.19,9.97 7,9.5 7,9C7,7.21 9.46,5.75 12.5,5.75V5.75C13.93,5.75 15.3,6.08 16.33,6.67L18.35,4.65C16.77,3.59 14.68,3 12.5,3M12.5,11C12.84,11 13.17,11.04 13.5,11.09C10.39,11.57 8,14.25 8,17.5V20H6V17.5A6.5,6.5 0 0,1 12.5,11Z'
    ),
  },
  {
    id: 'food-scale-kitchen',
    name: 'Balança / Peso',
    category: 'Cozinha',
    keywords: ['balanca', 'peso', 'gramas', 'dosagem', 'receita'],
    source: 'Material',
    svg: mdiSvg(
      'M5,2H19A2,2 0 0,1 21,4V20A2,2 0 0,1 19,22H5A2,2 0 0,1 3,20V4A2,2 0 0,1 5,2M12,4A4,4 0 0,0 8,8H11.26L10.85,5.23L12.9,8H16A4,4 0 0,0 12,4M5,10V20H19V10H5Z'
    ),
  },
  {
    id: 'food-ice-cream',
    name: 'Sorvete / Gelado',
    category: 'Cozinha',
    keywords: ['sorvete', 'gelado', 'sobremesa', 'picole'],
    source: 'Material',
    svg: mdiSvg(
      'M17.5 6.05C17.25 3.22 14.89 1 12 1S6.75 3.22 6.5 6.05C5.09 6.28 4 7.5 4 9C4 10.66 5.34 12 7 12L12 22L17 12C18.66 12 20 10.66 20 9C20 7.5 18.91 6.28 17.5 6.05M12 17.53L8.89 11.31C8.95 11.26 9 11.21 9.08 11.16C9.93 11.69 10.93 12 12 12S14.07 11.69 14.92 11.16C15 11.21 15.05 11.26 15.11 11.31L12 17.53Z'
    ),
  },
  {
    id: 'food-beer',
    name: 'Cerveja / Chopp',
    category: 'Cozinha',
    keywords: ['cerveja', 'chopp', 'artesanal', 'malte', 'bebida'],
    source: 'Material',
    svg: mdiSvg('M4,2H19L17,22H6L4,2M6.2,4L7.8,20H8.8L7.43,6.34C8.5,6 9.89,5.89 11,7C12.56,8.56 15.33,7.69 16.5,7.23L16.8,4H6.2Z'),
  },
  {
    id: 'food-cocktail',
    name: 'Drink / Coquetel',
    category: 'Cozinha',
    keywords: ['drink', 'coquetel', 'taca', 'festa', 'bar'],
    source: 'Material',
    svg: mdiSvg('M7.5,7L5.5,5H18.5L16.5,7M11,13V19H6V21H18V19H13V13L21,5V3H3V5L11,13Z'),
  },
  {
    id: 'food-bottle-oil',
    name: 'Garrafa / Azeite',
    category: 'Cozinha',
    keywords: ['azeite', 'oleo', 'vinagre', 'garrafa', 'tempero'],
    source: 'Material',
    svg: mdiSvg(
      'M10,22A1,1 0 0,1 9,21V11C9,9 10,7.25 11,7V2.5A0.5,0.5 0 0,1 11.5,2H12.5A0.5,0.5 0 0,1 13,2.5V7C14,7.25 15,9 15,11V21A1,1 0 0,1 14,22H10Z'
    ),
  },
  {
    id: 'food-rice',
    name: 'Arroz / Cereais',
    category: 'Cozinha',
    keywords: ['arroz', 'cereal', 'tigela', 'graos', 'refeicao'],
    source: 'Material',
    svg: mdiSvg(
      'M22,11H19.7C19.4,9.9 18.9,8.8 18.2,8L21.6,2.6L19.9,1.5L16.7,6.6C16.3,6.3 16,6.1 15.5,5.9L16.4,2.3L14.5,1.8L13.7,5.2C13.1,5.1 12.6,5 12,5C8.3,5 5.2,7.6 4.3,11H2C2,15.1 4.5,18.6 8,20.2V22H16V20.2C19.5,18.6 22,15.1 22,11M12,7C14.6,7 16.8,8.7 17.6,11H6.4C7.2,8.7 9.4,7 12,7Z'
    ),
  },
  {
    id: 'food-candy',
    name: 'Bala / Doce',
    category: 'Cozinha',
    keywords: ['bala', 'doce', 'guloseima', 'caramelo', 'acucar'],
    source: 'Material',
    svg: mdiSvg(
      'M15.54 8.46C17.5 10.42 17.5 13.58 15.54 15.54S10.42 17.5 8.47 15.54 6.5 10.42 8.47 8.46 13.58 6.5 15.54 8.46M19.47 4.55C19.47 4.55 18.5 4.67 17.43 5.36C17.28 4.32 16.78 3.27 15.93 2.42C14.68 3.66 14.53 5.22 14.83 6.34C16.22 6.7 17.3 7.78 17.66 9.17C18.78 9.47 20.34 9.32 21.58 8.07C20.74 7.23 19.71 6.74 18.68 6.58C19.07 6 19.38 5.33 19.47 4.55M4.53 19.45C4.53 19.45 5.5 19.33 6.57 18.64C6.72 19.68 7.22 20.73 8.07 21.58C9.32 20.34 9.47 18.78 9.17 17.66C7.78 17.3 6.7 16.22 6.34 14.83C5.22 14.53 3.66 14.68 2.42 15.93C3.26 16.77 4.29 17.27 5.32 17.42C4.93 18 4.62 18.68 4.53 19.45Z'
    ),
  },
  {
    id: 'food-tea',
    name: 'Chá / Infusão',
    category: 'Cozinha',
    keywords: ['cha', 'infusao', 'ervas', 'calmante', 'xicara'],
    source: 'Material',
    svg: mdiSvg(
      'M4,19H20V21H4V19M20,8V5H18V8H20M20,3C20.6,3 21,3.2 21.4,3.6C21.8,4 22,4.5 22,5V8C22,8.6 21.8,9 21.4,9.4C21,9.8 20.6,10 20,10H18V13C18,14.1 17.6,15 16.8,15.8C16,16.6 15.1,17 14,17H8C6.9,17 6,16.6 5.2,15.8C4.4,15 4,14.1 4,13V3H9V5.4L7.2,6.8C7.1,6.9 7,7.1 7,7.2V11.5C7,11.8 7.2,12 7.5,12H11.5C11.8,12 12,11.8 12,11.5V7.2C12,7 11.9,6.9 11.8,6.8L10,5.4V3H20Z'
    ),
  },
  {
    id: 'food-spoon',
    name: 'Colher / Dosador',
    category: 'Cozinha',
    keywords: ['colher', 'dosador', 'medida', 'acucar', 'sal'],
    source: 'Material',
    svg: mdiSvg(
      'M6 13H3V10H6V13M10 10H7V13H10V10M8 6H5V9H8V6M18 12C14.25 12 12.28 13.25 11 14H2C2 16.21 3.79 18 6 18H7C8 18 8.92 17.63 9.62 17C11.06 15.78 12.68 14.74 14.55 14.36C15.61 14.15 16.78 14 18 14H22V12H18Z'
    ),
  },
  {
    id: 'food-barley',
    name: 'Cevada / Grãos',
    category: 'Cozinha',
    keywords: ['cevada', 'trigo', 'graos', 'cereal', 'cerveja'],
    source: 'Material',
    svg: mdiSvg(
      'M7.33,18.33C6.5,17.17 6.5,15.83 6.5,14.5C8.17,15.5 9.83,16.5 10.67,17.67L11,18.23V15.95C9.5,15.05 8.08,14.13 7.33,13.08C6.5,11.92 6.5,10.58 6.5,9.25C8.17,10.25 9.83,11.25 10.67,12.42L11,13V10.7C9.5,9.8 8.08,8.88 7.33,7.83C6.5,6.67 6.5,5.33 6.5,4C8.17,5 9.83,6 10.67,7.17C10.77,7.31 10.86,7.46 10.94,7.62C10.77,7 10.66,6.42 10.65,5.82C10.64,4.31 11.3,2.76 11.96,1.21C12.65,2.69 13.34,4.18 13.35,5.69C13.36,6.32 13.25,6.96 13.07,7.59C13.15,7.45 13.23,7.31 13.33,7.17C14.17,6 15.83,5 17.5,4C17.5,5.33 17.5,6.67 16.67,7.83C15.92,8.88 14.5,9.8 13,10.7V13L13.33,12.42C14.17,11.25 15.83,10.25 17.5,9.25C17.5,10.58 17.5,11.92 16.67,13.08C15.92,14.13 14.5,15.05 13,15.95V18.23L13.33,17.67C14.17,16.5 15.83,15.5 17.5,14.5C17.5,15.83 17.5,17.17 16.67,18.33C15.92,19.38 14.5,20.3 13,21.2V23H11V21.2C9.5,20.3 8.08,19.38 7.33,18.33Z'
    ),
  },
  {
    id: 'food-steak',
    name: 'Carne / Açougue',
    category: 'Cozinha',
    keywords: ['carne', 'acougue', 'bife', 'proteina', 'congelados'],
    source: 'Material',
    svg: mdiSvg(
      'M11.9 2C8 2 4.9 5.4 5 9.3C5.1 11.9 6.6 14.1 8.7 15.2C10.1 15.9 11 17.3 11 18.8V19C11 20.7 12.3 22 14 22C18 22 19 17 19 9C19 9 19 2 11.9 2M14 20C13.4 20 13 19.6 13 19V18.8C13 16.6 11.7 14.5 9.7 13.4C8.1 12.6 7.1 11 7 9.2C7 7.9 7.5 6.5 8.4 5.5C9.3 4.5 10.6 4 11.8 4C16.7 4 17 8.2 17 9C17 18.9 15.3 20 14 20M15.8 7.6L8.3 10.3C8.1 10 8 9.6 8 9.1C8 8.4 8.2 7.8 8.5 7.1L13.7 5.2C14.9 5.8 15.5 6.7 15.8 7.6M12.9 15.1L15.7 14.1C15.6 15.6 15.3 16.7 15.1 17.4L13.8 17.9C13.8 16.9 13.5 16 12.9 15.1M16 9.2C16 10.4 16 11.5 15.9 12.4L11.9 13.9C11.4 13.4 10.8 12.9 10.1 12.6C9.7 12.4 9.3 12.1 9 11.8L16 9.2Z'
    ),
  },
  {
    id: 'org-bookshelf',
    name: 'Prateleira / Estante',
    category: 'Organização',
    keywords: ['estante', 'prateleira', 'livros', 'nicho', 'gaveteiro'],
    source: 'Material',
    svg: mdiSvg('M9 3V18H12V3H9M12 5L16 18L19 17L15 4L12 5M5 5V18H8V5H5M3 19V21H21V19H3Z'),
  },
  {
    id: 'org-basket',
    name: 'Cesto / Lavanderia',
    category: 'Organização',
    keywords: ['cesto', 'lavanderia', 'organizador', 'roupas'],
    source: 'Material',
    svg: mdiSvg(
      'M5.5,21C4.72,21 4.04,20.55 3.71,19.9V19.9L1.1,10.44L1,10A1,1 0 0,1 2,9H6.58L11.18,2.43C11.36,2.17 11.66,2 12,2C12.34,2 12.65,2.17 12.83,2.44L17.42,9H22A1,1 0 0,1 23,10L22.96,10.29L20.29,19.9C19.96,20.55 19.28,21 18.5,21H5.5M12,4.74L9,9H15L12,4.74M12,13A2,2 0 0,0 10,15A2,2 0 0,0 12,17A2,2 0 0,0 14,15A2,2 0 0,0 12,13Z'
    ),
  },
  {
    id: 'org-washing-machine',
    name: 'Máquina de Lavar',
    category: 'Organização',
    keywords: ['lavadora', 'roupas', 'lavanderia', 'sabao'],
    source: 'Material',
    svg: mdiSvg(
      'M14.83,11.17C16.39,12.73 16.39,15.27 14.83,16.83C13.27,18.39 10.73,18.39 9.17,16.83L14.83,11.17M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8Z'
    ),
  },
  {
    id: 'org-iron',
    name: 'Ferro de Passar',
    category: 'Organização',
    keywords: ['ferro', 'passar', 'vapor', 'roupas', 'cuidado'],
    source: 'Material',
    svg: mdiSvg(
      'M21 6C19.34 6 18 7.34 18 9V13C18 13.55 17.55 14 17 14V10C17 8.34 15.66 7 14 7H10C8.34 7 7 8.34 7 10H9C9 9.45 9.45 9 10 9H14C14.55 9 15 9.45 15 10V11H6C3.79 11 2 12.79 2 15V18H17V16C18.66 16 20 14.66 20 13V9C20 8.45 20.45 8 21 8H22V6H21Z'
    ),
  },
  {
    id: 'org-tshirt',
    name: 'Camiseta / Roupas',
    category: 'Organização',
    keywords: ['camiseta', 'camisa', 'roupa', 'closet', 'gaveta'],
    source: 'Material',
    svg: mdiSvg(
      'M16,21H8A1,1 0 0,1 7,20V12.07L5.7,13.07C5.31,13.46 4.68,13.46 4.29,13.07L1.46,10.29C1.07,9.9 1.07,9.27 1.46,8.88L7.34,3H9C9,4.1 10.34,5 12,5C13.66,5 15,4.1 15,3H16.66L22.54,8.88C22.93,9.27 22.93,9.9 22.54,10.29L19.71,13.12C19.32,13.5 18.69,13.5 18.3,13.12L17,12.12V20A1,1 0 0,1 16,21'
    ),
  },
  {
    id: 'org-shoe',
    name: 'Calçados / Sapateira',
    category: 'Organização',
    keywords: ['sapato', 'tenis', 'calcado', 'sapateira'],
    source: 'Material',
    svg: mdiSvg(
      'M2 15C2 15 2 12 4 12C4.68 12 5.46 11.95 6.28 11.82C7.2 12.54 8.5 13 10 13H10.25L8.56 11.29C8.91 11.18 9.25 11.05 9.59 10.91L11.5 12.82C11.89 12.74 12.25 12.63 12.58 12.5L10.55 10.45C10.85 10.28 11.14 10.11 11.43 9.91L13.5 12C13.8 11.79 14.04 11.56 14.25 11.32L12.22 9.29C12.46 9.07 12.7 8.83 12.92 8.58L14.79 10.45C14.91 10.14 15 9.83 15 9.5C15 8.65 14.55 7.89 13.84 7.28C13.89 7.19 13.95 7.1 14 7L15.53 6.23C16.38 7.17 18.14 7.84 20.25 7.97L20.3 8H21C21 8 22 9 22 12.5C22 13.07 22 13.57 21.96 14H19C17.9 14 16.58 14.26 15.3 14.5C14.12 14.76 12.9 15 12 15H2M21 17C21 17 21.58 17 21.86 15H19C17 15 14 16 12 16H2.28C2.62 16.6 3.26 17 4 17H21Z'
    ),
  },
  {
    id: 'org-key-chain',
    name: 'Chaveiro / Chaves',
    category: 'Organização',
    keywords: ['chaveiro', 'chaves', 'porta', 'acesso', 'casa'],
    source: 'Material',
    svg: mdiSvg(
      'M12.67 13.67C12.2 14.13 11.63 14.5 11 14.73V23H8V21H5V18H8V14.72C6.26 14.1 5 12.46 5 10.5C5 8 7 6 9.5 6C9.54 6 9.57 6 9.6 6C9.13 6.95 8.92 8 9.03 9.08C8.44 9.28 8 9.84 8 10.5C8 11.33 8.67 12 9.5 12C9.73 12 9.95 11.94 10.15 11.85C10.79 12.69 11.67 13.32 12.67 13.67M20.73 19.44L17.97 20.6L17.19 18.76L14.43 19.93L13.26 17.16L16.03 16L14.76 13C12.91 13.08 11.11 12.05 10.35 10.25C9.39 7.96 10.47 5.32 12.76 4.35C13 4.25 13.26 4.18 13.5 4.12C12.84 2.87 11.5 2 10 2C7.79 2 6 3.79 6 6C6 6.08 6 6.16 6 6.24C5.7 6.5 5.4 6.82 5.15 7.15C5.06 6.78 5 6.4 5 6C5 3.24 7.24 1 10 1S15 3.24 15 6C15 7.42 14.4 8.67 13.45 9.57C13.87 10 14.5 10.13 15.08 9.88C15.85 9.56 16.2 8.68 15.88 7.92C15.85 7.83 15.8 7.74 15.74 7.66C15.9 7.13 16 6.58 16 6C16 5.37 15.9 4.76 15.72 4.19C17 4.55 18.1 5.44 18.65 6.76C19.41 8.56 18.89 10.57 17.5 11.81L20.73 19.44M13 8.6C13.37 8.19 13.65 7.71 13.82 7.18C13.28 7.45 12.97 8 13 8.6Z'
    ),
  },
  {
    id: 'org-safe',
    name: 'Cofre / Segurança',
    category: 'Organização',
    keywords: ['cofre', 'seguranca', 'valores', 'tranca', 'segredo'],
    source: 'Material',
    svg: mdiSvg(
      'M4,4A2,2 0 0,0 2,6V17A2,2 0 0,0 4,19V20H6V19H17V20H19V19A2,2 0 0,0 21,17V16H22V14H21V9H22V7H21V6A2,2 0 0,0 19,4H4M4,6H19V17H4V6M13.5,7.5A4,4 0 0,0 9.5,11.5A4,4 0 0,0 13.5,15.5A4,4 0 0,0 17.5,11.5A4,4 0 0,0 13.5,7.5M5,9V14H7V9H5M13.5,9.5A2,2 0 0,1 15.5,11.5A2,2 0 0,1 13.5,13.5A2,2 0 0,1 11.5,11.5A2,2 0 0,1 13.5,9.5Z'
    ),
  },
  {
    id: 'org-vacuum',
    name: 'Aspirador / Limpeza',
    category: 'Organização',
    keywords: ['aspirador', 'faxina', 'limpeza', 'poeira'],
    source: 'Material',
    svg: mdiSvg(
      'M23 20V22H16L16 20H18.46L12 4.61C11.81 4.14 11.5 3.76 11.06 3.46S10.14 3 9.61 3C8.9 3 8.28 3.27 7.76 3.79S7 4.92 7 5.64L7 9H8C10.21 9 12 10.79 12 13V22H8C8.61 21.16 9 20.13 9 19C9 16.24 6.76 14 4 14C3.29 14 2.61 14.15 2 14.42V9H5V5.64C5 4.8 5.23 4 5.63 3.32C6.04 2.62 6.59 2.06 7.3 1.63C8 1.21 8.77 1 9.61 1C10.55 1 11.4 1.26 12.16 1.77S13.5 2.97 13.87 3.81L20.66 20H23M7 19C7 20.66 5.66 22 4 22S1 20.66 1 19 2.34 16 4 16 7 17.34 7 19M5 19C5 18.45 4.55 18 4 18S3 18.45 3 19 3.45 20 4 20 5 19.55 5 19Z'
    ),
  },
  {
    id: 'org-spray',
    name: 'Spray / Desinfetante',
    category: 'Organização',
    keywords: ['spray', 'borrifador', 'limpeza', 'desinfetante'],
    source: 'Material',
    svg: mdiSvg(
      'M10,4H12V6H10V4M7,3H9V5H7V3M7,6H9V8H7V6M6,8V10H4V8H6M6,5V7H4V5H6M6,2V4H4V2H6M13,22A2,2 0 0,1 11,20V10A2,2 0 0,1 13,8V7H14V4H17V7H18V8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H13M13,10V20H18V10H13Z'
    ),
  },
  {
    id: 'org-lamp',
    name: 'Abajur / Luminária',
    category: 'Organização',
    keywords: ['abajur', 'luminaria', 'luz', 'quarto', 'mesa'],
    source: 'Material',
    svg: mdiSvg('M8,2H16L20,14H4L8,2M11,15H13V20H18V22H6V20H11V15Z'),
  },
  {
    id: 'org-lightbulb',
    name: 'Lâmpada / Iluminação',
    category: 'Organização',
    keywords: ['lampada', 'iluminacao', '220v', '110v', 'led'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z'
    ),
  },
  {
    id: 'org-sofa',
    name: 'Sofá / Sala',
    category: 'Organização',
    keywords: ['sofa', 'sala', 'almofada', 'estar', 'moveis'],
    source: 'Material',
    svg: mdiSvg(
      'M12.5 7C12.5 5.89 13.39 5 14.5 5H18C19.1 5 20 5.9 20 7V9.16C18.84 9.57 18 10.67 18 11.97V14H12.5V7M6 11.96V14H11.5V7C11.5 5.89 10.61 5 9.5 5H6C4.9 5 4 5.9 4 7V9.15C5.16 9.56 6 10.67 6 11.96M20.66 10.03C19.68 10.19 19 11.12 19 12.12V15H5V12C5 10.9 4.11 10 3 10S1 10.9 1 12V17C1 18.1 1.9 19 3 19V21H5V19H19V21H21V19C22.1 19 23 18.1 23 17V12C23 10.79 21.91 9.82 20.66 10.03Z'
    ),
  },
  {
    id: 'org-door',
    name: 'Porta / Cômodo',
    category: 'Organização',
    keywords: ['porta', 'comodo', 'quarto', 'entrada', 'sala'],
    source: 'Material',
    svg: mdiSvg('M8,3C6.89,3 6,3.89 6,5V21H18V5C18,3.89 17.11,3 16,3H8M8,5H16V19H8V5M13,11V13H15V11H13Z'),
  },
  {
    id: 'org-mirror',
    name: 'Espelho / Penteadeira',
    category: 'Organização',
    keywords: ['espelho', 'vidro', 'closet', 'maquiagem', 'penteadeira'],
    source: 'Material',
    svg: mdiSvg(
      'M12 1C16.69 1 20.5 5.93 20.5 12C20.5 18.08 16.69 23 12 23C7.31 23 3.5 18.08 3.5 12C3.5 5.93 7.31 1 12 1M12 3C8.41 3 5.5 7.03 5.5 12C5.5 16.97 8.41 21 12 21C15.59 21 18.5 16.97 18.5 12C18.5 7.03 15.59 3 12 3M8.29 10.28L11.53 7.03L12.59 8.09L9.35 11.34L8.29 10.28M8.7 14.61L14.36 8.95L15.42 10L9.76 15.67L8.7 14.61Z'
    ),
  },
  {
    id: 'org-umbrella-home',
    name: 'Guarda-chuva / Hall',
    category: 'Organização',
    keywords: ['guardachuva', 'chuva', 'entrada', 'hall', 'suporte'],
    source: 'Material',
    svg: mdiSvg('M12,2A9,9 0 0,1 21,11H13V19A3,3 0 0,1 10,22A3,3 0 0,1 7,19V18H9V19A1,1 0 0,0 10,20A1,1 0 0,0 11,19V11H3A9,9 0 0,1 12,2Z'),
  },
  {
    id: 'org-baby',
    name: 'Bebê / Fraldas',
    category: 'Organização',
    keywords: ['bebe', 'fralda', 'carrinho', 'infantil', 'maternidade'],
    source: 'Material',
    svg: mdiSvg(
      'M13,2V10H21A8,8 0 0,0 13,2M19.32,15.89C20.37,14.54 21,12.84 21,11H6.44L5.5,9H2V11H4.22C4.22,11 6.11,15.07 6.34,15.42C5.24,16 4.5,17.17 4.5,18.5A3.5,3.5 0 0,0 8,22C9.76,22 11.22,20.7 11.46,19H13.54C13.78,20.7 15.24,22 17,22A3.5,3.5 0 0,0 20.5,18.5C20.5,17.46 20.04,16.53 19.32,15.89M8,20A1.5,1.5 0 0,1 6.5,18.5A1.5,1.5 0 0,1 8,17A1.5,1.5 0 0,1 9.5,18.5A1.5,1.5 0 0,1 8,20M17,20A1.5,1.5 0 0,1 15.5,18.5A1.5,1.5 0 0,1 17,17A1.5,1.5 0 0,1 18.5,18.5A1.5,1.5 0 0,1 17,20Z'
    ),
  },
  {
    id: 'org-toy',
    name: 'Brinquedos / Blocos',
    category: 'Organização',
    keywords: ['brinquedo', 'lego', 'blocos', 'infantil', 'crianca'],
    source: 'Material',
    svg: mdiSvg('M19 6V5A2 2 0 0 0 17 3H15A2 2 0 0 0 13 5V6H11V5A2 2 0 0 0 9 3H7A2 2 0 0 0 5 5V6H3V20H21V6Z'),
  },
  {
    id: 'org-paw',
    name: 'Pet / Animais',
    category: 'Organização',
    keywords: ['pet', 'pata', 'cachorro', 'gato', 'racao', 'animal'],
    source: 'Material',
    svg: mdiSvg(
      'M8.35,3C9.53,2.83 10.78,4.12 11.14,5.9C11.5,7.67 10.85,9.25 9.67,9.43C8.5,9.61 7.24,8.32 6.87,6.54C6.5,4.77 7.17,3.19 8.35,3M15.5,3C16.69,3.19 17.35,4.77 17,6.54C16.62,8.32 15.37,9.61 14.19,9.43C13,9.25 12.35,7.67 12.72,5.9C13.08,4.12 14.33,2.83 15.5,3M3,7.6C4.14,7.11 5.69,8 6.5,9.55C7.26,11.13 7,12.79 5.87,13.28C4.74,13.77 3.2,12.89 2.41,11.32C1.62,9.75 1.9,8.08 3,7.6M21,7.6C22.1,8.08 22.38,9.75 21.59,11.32C20.8,12.89 19.26,13.77 18.13,13.28C17,12.79 16.74,11.13 17.5,9.55C18.31,8 19.86,7.11 21,7.6M19.33,18.38C19.37,19.32 18.65,20.36 17.79,20.75C16,21.57 13.88,19.87 11.89,19.87C9.9,19.87 7.76,21.64 6,20.75C5,20.26 4.31,18.96 4.44,17.88C4.62,16.39 6.41,15.59 7.47,14.5C8.88,13.09 9.88,10.44 11.89,10.44C13.89,10.44 14.95,13.05 16.3,14.5C17.41,15.72 19.26,16.75 19.33,18.38Z'
    ),
  },
  {
    id: 'org-dog',
    name: 'Cachorro / Canino',
    category: 'Organização',
    keywords: ['cachorro', 'racao', 'pet', 'canino', 'filhote'],
    source: 'Material',
    svg: mdiSvg(
      'M18,4C16.29,4 15.25,4.33 14.65,4.61C13.88,4.23 13,4 12,4C11,4 10.12,4.23 9.35,4.61C8.75,4.33 7.71,4 6,4C3,4 1,12 1,14C1,14.83 2.32,15.59 4.14,15.9C4.78,18.14 7.8,19.85 11.5,20V15.72C10.91,15.35 10,14.68 10,14C10,13 12,13 12,13C12,13 14,13 14,14C14,14.68 13.09,15.35 12.5,15.72V20C16.2,19.85 19.22,18.14 19.86,15.9C21.68,15.59 23,14.83 23,14C23,12 21,4 18,4M4.15,13.87C3.65,13.75 3.26,13.61 3,13.5C3.25,10.73 5.2,6.4 6.05,6C6.59,6 7,6.06 7.37,6.11C5.27,8.42 4.44,12.04 4.15,13.87M9,12A1,1 0 0,1 8,11C8,10.46 8.45,10 9,10A1,1 0 0,1 10,11C10,11.56 9.55,12 9,12M15,12A1,1 0 0,1 14,11C14,10.46 14.45,10 15,10A1,1 0 0,1 16,11C16,11.56 15.55,12 15,12M19.85,13.87C19.56,12.04 18.73,8.42 16.63,6.11C17,6.06 17.41,6 17.95,6C18.8,6.4 20.75,10.73 21,13.5C20.75,13.61 20.36,13.75 19.85,13.87Z'
    ),
  },
  {
    id: 'org-cat',
    name: 'Gato / Felino',
    category: 'Organização',
    keywords: ['gato', 'racao', 'felino', 'pet', 'areia'],
    source: 'Material',
    svg: mdiSvg(
      'M12,8L10.67,8.09C9.81,7.07 7.4,4.5 5,4.5C5,4.5 3.03,7.46 4.96,11.41C4.41,12.24 4.07,12.67 4,13.66L2.07,13.95L2.28,14.93L4.04,14.67L4.18,15.38L2.61,16.32L3.08,17.21L4.53,16.32C5.68,18.76 8.59,20 12,20C15.41,20 18.32,18.76 19.47,16.32L20.92,17.21L21.39,16.32L19.82,15.38L19.96,14.67L21.72,14.93L21.93,13.95L20,13.66C19.93,12.67 19.59,12.24 19.04,11.41C20.97,7.46 19,4.5 19,4.5C16.6,4.5 14.19,7.07 13.33,8.09L12,8M9,11A1,1 0 0,1 10,12A1,1 0 0,1 9,13A1,1 0 0,1 8,12A1,1 0 0,1 9,11M15,11A1,1 0 0,1 16,12A1,1 0 0,1 15,13A1,1 0 0,1 14,12A1,1 0 0,1 15,11M11,14H13L12.3,15.39C12.5,16.03 13.06,16.5 13.75,16.5A1.5,1.5 0 0,0 15.25,15H15.75A2,2 0 0,1 13.75,17C13,17 12.35,16.59 12,16V16H12C11.65,16.59 11,17 10.25,17A2,2 0 0,1 8.25,15H8.75A1.5,1.5 0 0,0 10.25,16.5C10.94,16.5 11.5,16.03 11.7,15.39L11,14Z'
    ),
  },
  {
    id: 'org-trash-can',
    name: 'Lixeira / Resíduos',
    category: 'Organização',
    keywords: ['lixeira', 'descarte', 'cesto', 'lixo', 'reciclagem'],
    source: 'Material',
    svg: mdiSvg('M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M9,8H11V17H9V8M13,8H15V17H13V8Z'),
  },
  {
    id: 'org-hanger-pant',
    name: 'Cabide / Armário',
    category: 'Organização',
    keywords: ['cabide', 'armario', 'calcas', 'terno', 'vestido'],
    source: 'Material',
    svg: mdiSvg(
      'M12 4A3.5 3.5 0 0 0 8.5 7.5H10.5A1.5 1.5 0 0 1 12 6A1.5 1.5 0 0 1 13.5 7.5A1.5 1.5 0 0 1 12 9C11.45 9 11 9.45 11 10V11.75L2.4 18.2A1 1 0 0 0 3 20H21A1 1 0 0 0 21.6 18.2L13 11.75V10.85A3.5 3.5 0 0 0 15.5 7.5A3.5 3.5 0 0 0 12 4M12 13.5L18 18H6Z'
    ),
  },
  {
    id: 'org-watch-wrist',
    name: 'Relógio / Acessórios',
    category: 'Organização',
    keywords: ['relogio', 'pulso', 'joias', 'bijuteria', 'gaveta'],
    source: 'Material',
    svg: mdiSvg(
      'M6,12A6,6 0 0,1 12,6A6,6 0 0,1 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12M20,12C20,9.45 18.81,7.19 16.95,5.73L16,0H8L7.05,5.73C5.19,7.19 4,9.45 4,12C4,14.54 5.19,16.81 7.05,18.27L8,24H16L16.95,18.27C18.81,16.81 20,14.54 20,12Z'
    ),
  },
  {
    id: 'elec-tablet',
    name: 'Tablet / iPad',
    category: 'Eletrônicos',
    keywords: ['tablet', 'ipad', 'tela', 'touch', 'portatil'],
    source: 'Material',
    svg: mdiSvg('M19,18H5V6H19M21,4H3C1.89,4 1,4.89 1,6V18A2,2 0 0,0 3,20H21A2,2 0 0,0 23,18V6C23,4.89 22.1,4 21,4Z'),
  },
  {
    id: 'elec-webcam',
    name: 'Webcam / Vídeo PC',
    category: 'Eletrônicos',
    keywords: ['webcam', 'camera', 'video', 'chamada', 'streaming'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2A7,7 0 0,1 19,9A7,7 0 0,1 12,16A7,7 0 0,1 5,9A7,7 0 0,1 12,2M12,4A5,5 0 0,0 7,9A5,5 0 0,0 12,14A5,5 0 0,0 17,9A5,5 0 0,0 12,4M12,6A3,3 0 0,1 15,9A3,3 0 0,1 12,12A3,3 0 0,1 9,9A3,3 0 0,1 12,6M6,22A2,2 0 0,1 4,20C4,19.62 4.1,19.27 4.29,18.97L6.11,15.81C7.69,17.17 9.75,18 12,18C14.25,18 16.31,17.17 17.89,15.81L19.71,18.97C19.9,19.27 20,19.62 20,20A2,2 0 0,1 18,22H6Z'
    ),
  },
  {
    id: 'elec-projector',
    name: 'Projetor / Datashow',
    category: 'Eletrônicos',
    keywords: ['projetor', 'datashow', 'apresentacao', 'cinema', 'video'],
    source: 'Material',
    svg: mdiSvg(
      'M16,6C14.87,6 13.77,6.35 12.84,7H4C2.89,7 2,7.89 2,9V15C2,16.11 2.89,17 4,17H5V18A1,1 0 0,0 6,19H8A1,1 0 0,0 9,18V17H15V18A1,1 0 0,0 16,19H18A1,1 0 0,0 19,18V17H20C21.11,17 22,16.11 22,15V9C22,7.89 21.11,7 20,7H19.15C18.23,6.35 17.13,6 16,6M16,7.5A3.5,3.5 0 0,1 19.5,11A3.5,3.5 0 0,1 16,14.5A3.5,3.5 0 0,1 12.5,11A3.5,3.5 0 0,1 16,7.5M4,9H8V10H4V9M16,9A2,2 0 0,0 14,11A2,2 0 0,0 16,13A2,2 0 0,0 18,11A2,2 0 0,0 16,9M4,11H8V12H4V11M4,13H8V14H4V13Z'
    ),
  },
  {
    id: 'elec-server-desktop',
    name: 'Servidor Desktop / Torre',
    category: 'Eletrônicos',
    keywords: ['servidor', 'computador', 'desktop', 'gabinete', 'pc'],
    source: 'Material',
    svg: mdiSvg(
      'M4,1H20A1,1 0 0,1 21,2V6A1,1 0 0,1 20,7H4A1,1 0 0,1 3,6V2A1,1 0 0,1 4,1M4,9H20A1,1 0 0,1 21,10V14A1,1 0 0,1 20,15H4A1,1 0 0,1 3,14V10A1,1 0 0,1 4,9M4,17H20A1,1 0 0,1 21,18V22A1,1 0 0,1 20,23H4A1,1 0 0,1 3,22V18A1,1 0 0,1 4,17M9,5H10V3H9V5M9,13H10V11H9V13M9,21H10V19H9V21M5,3V5H7V3H5M5,11V13H7V11H5M5,19V21H7V19H5Z'
    ),
  },
  {
    id: 'elec-hdmi',
    name: 'Cabo HDMI / Vídeo',
    category: 'Eletrônicos',
    keywords: ['hdmi', 'cabo', 'video', 'tv', 'monitor'],
    source: 'Material',
    svg: mdiSvg('M18,7V4A2,2 0 0,0 16,2H8A2,2 0 0,0 6,4V7H5V13L8,19V22H16V19L19,13V7H18M8,4H16V7H14V5H13V7H11V5H10V7H8V4Z'),
  },
  {
    id: 'elec-cctv',
    name: 'Câmera CFTV / Segurança',
    category: 'Eletrônicos',
    keywords: ['camera', 'cftv', 'seguranca', 'dvr', 'vigilancia'],
    source: 'Material',
    svg: mdiSvg(
      'M6.03 12.03L8.03 15.5L5.5 18.68L2 12.62L6.03 12.03M17 18V15.29C17.88 14.9 18.5 14.03 18.5 13C18.5 12.43 18.3 11.9 17.97 11.5L19.94 10.35C20.95 9.76 21.3 8.47 20.71 7.46L19.33 5.06C18.74 4.05 17.45 3.7 16.44 4.28L8.31 9C7.36 9.53 7.03 10.75 7.58 11.71L9.08 14.31C9.63 15.26 10.86 15.59 11.81 15.04L13.69 13.96C13.94 14.55 14.41 15.03 15 15.29V18C15 19.1 15.9 20 17 20H22V18H17Z'
    ),
  },
  {
    id: 'elec-camera-photo',
    name: 'Câmera Fotográfica',
    category: 'Eletrônicos',
    keywords: ['camera', 'foto', 'lente', 'estudio', 'fotografia'],
    source: 'Material',
    svg: mdiSvg(
      'M4,4H7L9,2H15L17,4H20A2,2 0 0,1 22,6V18A2,2 0 0,1 20,20H4A2,2 0 0,1 2,18V6A2,2 0 0,1 4,4M12,7A5,5 0 0,0 7,12A5,5 0 0,0 12,17A5,5 0 0,0 17,12A5,5 0 0,0 12,7M12,9A3,3 0 0,1 15,12A3,3 0 0,1 12,15A3,3 0 0,1 9,12A3,3 0 0,1 12,9Z'
    ),
  },
  {
    id: 'elec-printer-desk',
    name: 'Impressora / Toner',
    category: 'Eletrônicos',
    keywords: ['impressora', 'toner', 'papel', 'multifuncional'],
    source: 'Material',
    svg: mdiSvg(
      'M18,3H6V7H18M19,12A1,1 0 0,1 18,11A1,1 0 0,1 19,10A1,1 0 0,1 20,11A1,1 0 0,1 19,12M16,19H8V14H16M19,8H5A3,3 0 0,0 2,11V17H6V21H18V17H22V11A3,3 0 0,0 19,8Z'
    ),
  },
  {
    id: 'elec-gamepad',
    name: 'Controle Gamer / Console',
    category: 'Eletrônicos',
    keywords: ['controle', 'joystick', 'gamer', 'console', 'videogame'],
    source: 'Material',
    svg: mdiSvg(
      'M7,6H17A6,6 0 0,1 23,12A6,6 0 0,1 17,18C15.22,18 13.63,17.23 12.53,16H11.47C10.37,17.23 8.78,18 7,18A6,6 0 0,1 1,12A6,6 0 0,1 7,6M6,9V11H4V13H6V15H8V13H10V11H8V9H6M15.5,12A1.5,1.5 0 0,0 14,13.5A1.5,1.5 0 0,0 15.5,15A1.5,1.5 0 0,0 17,13.5A1.5,1.5 0 0,0 15.5,12M18.5,9A1.5,1.5 0 0,0 17,10.5A1.5,1.5 0 0,0 18.5,12A1.5,1.5 0 0,0 20,10.5A1.5,1.5 0 0,0 18.5,9Z'
    ),
  },
  {
    id: 'elec-remote',
    name: 'Controle Remoto / Pilha',
    category: 'Eletrônicos',
    keywords: ['controle', 'remoto', 'pilha', 'tv', 'ar'],
    source: 'Material',
    svg: mdiSvg(
      'M12,0C8.96,0 6.21,1.23 4.22,3.22L5.63,4.63C7.26,3 9.5,2 12,2C14.5,2 16.74,3 18.36,4.64L19.77,3.23C17.79,1.23 15.04,0 12,0M7.05,6.05L8.46,7.46C9.37,6.56 10.62,6 12,6C13.38,6 14.63,6.56 15.54,7.46L16.95,6.05C15.68,4.78 13.93,4 12,4C10.07,4 8.32,4.78 7.05,6.05M12,15A2,2 0 0,1 10,13A2,2 0 0,1 12,11A2,2 0 0,1 14,13A2,2 0 0,1 12,15M15,9H9A1,1 0 0,0 8,10V22A1,1 0 0,0 9,23H15A1,1 0 0,0 16,22V10A1,1 0 0,0 15,9Z'
    ),
  },
  {
    id: 'elec-air-conditioner',
    name: 'Ar-Condicionado / Climatizador',
    category: 'Eletrônicos',
    keywords: ['arcondicionado', 'clima', '220v', 'btu', 'refrigeracao'],
    source: 'Material',
    svg: mdiSvg(
      'M6.59,0.66C8.93,-1.15 11.47,1.06 12.04,4.5C12.47,4.5 12.89,4.62 13.27,4.84C13.79,4.24 14.25,3.42 14.07,2.5C13.65,0.35 16.06,-1.39 18.35,1.58C20.16,3.92 17.95,6.46 14.5,7.03C14.5,7.46 14.39,7.89 14.16,8.27C14.76,8.78 15.58,9.24 16.5,9.06C18.63,8.64 20.38,11.04 17.41,13.34C15.07,15.15 12.53,12.94 11.96,9.5C11.53,9.5 11.11,9.37 10.74,9.15C10.22,9.75 9.75,10.58 9.93,11.5C10.35,13.64 7.94,15.39 5.65,12.42C3.83,10.07 6.05,7.53 9.5,6.97C9.5,6.54 9.63,6.12 9.85,5.74C9.25,5.23 8.43,4.76 7.5,4.94C5.37,5.36 3.62,2.96 6.59,0.66M5,16H7A2,2 0 0,1 9,18V24H7V22H5V24H3V18A2,2 0 0,1 5,16M5,18V20H7V18H5M12.93,16H15L12.07,24H10L12.93,16M18,16H21V18H18V22H21V24H18A2,2 0 0,1 16,22V18A2,2 0 0,1 18,16Z'
    ),
  },
  {
    id: 'elec-fan',
    name: 'Ventilador / Ventilação',
    category: 'Eletrônicos',
    keywords: ['ventilador', 'vento', 'calor', 'refrigeracao', 'cooler'],
    source: 'Material',
    svg: mdiSvg(
      'M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z'
    ),
  },
  {
    id: 'elec-radiator',
    name: 'Aquecedor / Estufa',
    category: 'Eletrônicos',
    keywords: ['aquecedor', 'estufa', 'quente', 'inverno', 'termostato'],
    source: 'Material',
    svg: mdiSvg(
      'M7.95,3L6.53,5.19L7.95,7.4H7.94L5.95,10.5L4.22,9.6L5.64,7.39L4.22,5.19L6.22,2.09L7.95,3M13.95,2.89L12.53,5.1L13.95,7.3L13.94,7.31L11.95,10.4L10.22,9.5L11.64,7.3L10.22,5.1L12.22,2L13.95,2.89M20,2.89L18.56,5.1L20,7.3V7.31L18,10.4L16.25,9.5L17.67,7.3L16.25,5.1L18.25,2L20,2.89M2,22V14A2,2 0 0,1 4,12H20A2,2 0 0,1 22,14V22H20V20H4V22H2M6,14A1,1 0 0,0 5,15V17A1,1 0 0,0 6,18A1,1 0 0,0 7,17V15A1,1 0 0,0 6,14M10,14A1,1 0 0,0 9,15V17A1,1 0 0,0 10,18A1,1 0 0,0 11,17V15A1,1 0 0,0 10,14M14,14A1,1 0 0,0 13,15V17A1,1 0 0,0 14,18A1,1 0 0,0 15,17V15A1,1 0 0,0 14,14M18,14A1,1 0 0,0 17,15V17A1,1 0 0,0 18,18A1,1 0 0,0 19,17V15A1,1 0 0,0 18,14Z'
    ),
  },
  {
    id: 'elec-harddisk',
    name: 'HD / Disco Rígido',
    category: 'Eletrônicos',
    keywords: ['hd', 'disco', 'sata', 'armazenamento', 'backup'],
    source: 'Material',
    svg: mdiSvg(
      'M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M12,4A6,6 0 0,0 6,10C6,13.31 8.69,16 12.1,16L11.22,13.77C10.95,13.29 11.11,12.68 11.59,12.4L12.45,11.9C12.93,11.63 13.54,11.79 13.82,12.27L15.74,14.69C17.12,13.59 18,11.9 18,10A6,6 0 0,0 12,4M12,9A1,1 0 0,1 13,10A1,1 0 0,1 12,11A1,1 0 0,1 11,10A1,1 0 0,1 12,9M7,18A1,1 0 0,0 6,19A1,1 0 0,0 7,20A1,1 0 0,0 8,19A1,1 0 0,0 7,18M12.09,13.27L14.58,19.58L17.17,18.08L12.95,12.77L12.09,13.27Z'
    ),
  },
  {
    id: 'elec-flashdrive',
    name: 'Pen Drive USB',
    category: 'Eletrônicos',
    keywords: ['pendrive', 'usb', 'memoria', 'dados', 'armazenamento'],
    source: 'Material',
    svg: mdiSvg(
      'M8 15C8.55 15 9 15.45 9 16C9 16.55 8.55 17 8 17C7.45 17 7 16.55 7 16C7 15.45 7.45 15 8 15M15.07 4.69L16.5 6.1L15.07 7.5L13.66 6.1L15.07 4.69M17.9 7.5L19.31 8.93L17.9 10.34L16.5 8.93L17.9 7.5M8 13C6.34 13 5 14.34 5 16C5 17.66 6.34 19 8 19C9.66 19 11 17.66 11 16C11 14.34 9.66 13 8 13M9.77 4.33L10.5 5.08L14.29 1.29C14.47 1.11 14.72 1 15 1C15.28 1 15.53 1.11 15.71 1.29L22.78 8.36L22.78 8.37C22.92 8.54 23 8.76 23 9C23 9.3 22.87 9.57 22.66 9.76L22.66 9.76L18.93 13.5L19.67 14.23L12.95 20.95C11.68 22.22 9.93 23 8 23C4.13 23 1 19.87 1 16C1 14.07 1.78 12.32 3.05 11.05L9.77 4.33M20.59 9L15 3.41L11.93 6.5L17.5 12.08L20.59 9Z'
    ),
  },
  {
    id: 'elec-sd-card',
    name: 'Cartão MicroSD / SD',
    category: 'Eletrônicos',
    keywords: ['sd', 'microsd', 'cartao', 'memoria', 'foto'],
    source: 'Material',
    svg: mdiSvg('M18,8H16V4H18M15,8H13V4H15M12,8H10V4H12M18,2H10L4,8V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V4A2,2 0 0,0 18,2Z'),
  },
  {
    id: 'elec-smartwatch',
    name: 'Smartwatch / Pulseira',
    category: 'Eletrônicos',
    keywords: ['smartwatch', 'pulseira', 'bluetooth', 'relogio'],
    source: 'Material',
    svg: mdiSvg(
      'M3,17V7H5V17H3M19,17V7H21V17H19M22,9H24V15H22V9M0,15V9H2V15H0M17.96,11.97C17.96,13.87 17.07,15.57 15.68,16.67L14.97,20.95H9L8.27,16.67C6.88,15.57 6,13.87 6,11.97C6,10.07 6.88,8.37 8.27,7.28L9,3H14.97L15.68,7.28C17.07,8.37 17.96,10.07 17.96,11.97M7.5,11.97C7.5,14.45 9.5,16.46 11.97,16.46A4.5,4.5 0 0,0 16.46,11.97C16.46,9.5 14.45,7.5 11.97,7.5A4.47,4.47 0 0,0 7.5,11.97Z'
    ),
  },
  {
    id: 'elec-drone',
    name: 'Drone / Voo',
    category: 'Eletrônicos',
    keywords: ['drone', 'helice', 'bateria', 'controle', 'camera'],
    source: 'Material',
    svg: mdiSvg(
      'M22,11H21L20,9H13.75L16,12.5H14L10.75,9H4C3.45,9 2,8.55 2,8C2,7.45 3.5,5.5 5.5,5.5C7.5,5.5 7.67,6.5 9,7H21A1,1 0 0,1 22,8V9L22,11M10.75,6.5L14,3H16L13.75,6.5H10.75M18,11V9.5H19.75L19,11H18M3,19A1,1 0 0,1 2,18A1,1 0 0,1 3,17A4,4 0 0,1 7,21A1,1 0 0,1 6,22A1,1 0 0,1 5,21A2,2 0 0,0 3,19M11,21A1,1 0 0,1 10,22A1,1 0 0,1 9,21A6,6 0 0,0 3,15A1,1 0 0,1 2,14A1,1 0 0,1 3,13A8,8 0 0,1 11,21Z'
    ),
  },
  {
    id: 'elec-radio-handheld',
    name: 'Rádio Comunicador',
    category: 'Eletrônicos',
    keywords: ['radio', 'walkietalkie', 'vhf', 'comunicacao'],
    source: 'Material',
    svg: mdiSvg(
      'M9,2A1,1 0 0,0 8,3C8,8.67 8,14.33 8,20C8,21.11 8.89,22 10,22H15C16.11,22 17,21.11 17,20V9C17,7.89 16.11,7 15,7H10V3A1,1 0 0,0 9,2M10,9H15V13H10V9Z'
    ),
  },
  {
    id: 'elec-microphone',
    name: 'Microfone / Gravação',
    category: 'Eletrônicos',
    keywords: ['microfone', 'audio', 'gravacao', 'som', 'estudio'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2A3,3 0 0,1 15,5V11A3,3 0 0,1 12,14A3,3 0 0,1 9,11V5A3,3 0 0,1 12,2M19,11C19,14.53 16.39,17.44 13,17.93V21H11V17.93C7.61,17.44 5,14.53 5,11H7A5,5 0 0,0 12,16A5,5 0 0,0 17,11H19Z'
    ),
  },
  {
    id: 'elec-solar',
    name: 'Energia Solar / Placa',
    category: 'Eletrônicos',
    keywords: ['solar', 'painel', 'fotovoltaica', 'inversor', 'verde'],
    source: 'Material',
    svg: mdiSvg(
      'M11.45,2V5.55L15,3.77L11.45,2M10.45,8L8,10.46L11.75,11.71L10.45,8M2,11.45L3.77,15L5.55,11.45H2M10,2H2V10C2.57,10.17 3.17,10.25 3.77,10.25C7.35,10.26 10.26,7.35 10.27,3.75C10.26,3.16 10.17,2.57 10,2M17,22V16H14L19,7V13H22L17,22Z'
    ),
  },
  {
    id: 'elec-power-pole',
    name: 'Alta Tensão / 220V',
    category: 'Eletrônicos',
    keywords: ['altatensao', 'energia', '220v', 'poste', 'transformador'],
    source: 'Material',
    svg: mdiSvg(
      'M8.28,5.45L6.5,4.55L7.76,2H16.23L17.5,4.55L15.72,5.44L15,4H9L8.28,5.45M18.62,8H14.09L13.3,5H10.7L9.91,8H5.38L4.1,10.55L5.89,11.44L6.62,10H17.38L18.1,11.45L19.89,10.56L18.62,8M17.77,22H15.7L15.46,21.1L12,15.9L8.53,21.1L8.3,22H6.23L9.12,11H11.19L10.83,12.35L12,14.1L13.16,12.35L12.81,11H14.88L17.77,22M11.4,15L10.5,13.65L9.32,18.13L11.4,15M14.68,18.12L13.5,13.64L12.6,15L14.68,18.12Z'
    ),
  },
  {
    id: 'elec-chip',
    name: 'Chip / Circuito Integrado',
    category: 'Eletrônicos',
    keywords: ['chip', 'circuito', 'pcb', 'arduino', 'componente'],
    source: 'Material',
    svg: mdiSvg(
      'M6,4H18V5H21V7H18V9H21V11H18V13H21V15H18V17H21V19H18V20H6V19H3V17H6V15H3V13H6V11H3V9H6V7H3V5H6V4M11,15V18H12V15H11M13,15V18H14V15H13M15,15V18H16V15H15Z'
    ),
  },
  {
    id: 'comm-cash',
    name: 'Cédula / Dinheiro',
    category: 'Comércio',
    keywords: ['dinheiro', 'cedula', 'moeda', 'caixa', 'troco'],
    source: 'Material',
    svg: mdiSvg(
      'M3,6H21V18H3V6M12,9A3,3 0 0,1 15,12A3,3 0 0,1 12,15A3,3 0 0,1 9,12A3,3 0 0,1 12,9M7,8A2,2 0 0,1 5,10V14A2,2 0 0,1 7,16H17A2,2 0 0,1 19,14V10A2,2 0 0,1 17,8H7Z'
    ),
  },
  {
    id: 'comm-coins',
    name: 'Moedas / Cofre',
    category: 'Comércio',
    keywords: ['moedas', 'centavos', 'troco', 'cofre', 'economia'],
    source: 'Material',
    svg: mdiSvg('M15 4A8 8 0 1 1 7 12A8 8 0 0 1 15 4M3 12A6 6 0 0 0 7 17.65V19.74A8 8 0 0 1 7 4.26V6.35A6 6 0 0 0 3 12Z'),
  },
  {
    id: 'comm-wallet',
    name: 'Carteira / Pagamento',
    category: 'Comércio',
    keywords: ['carteira', 'pagamento', 'cartao', 'documentos'],
    source: 'Material',
    svg: mdiSvg(
      'M21,18V19A2,2 0 0,1 19,21H5C3.89,21 3,20.1 3,19V5A2,2 0 0,1 5,3H19A2,2 0 0,1 21,5V6H12C10.89,6 10,6.9 10,8V16A2,2 0 0,0 12,18M12,16H22V8H12M16,13.5A1.5,1.5 0 0,1 14.5,12A1.5,1.5 0 0,1 16,10.5A1.5,1.5 0 0,1 17.5,12A1.5,1.5 0 0,1 16,13.5Z'
    ),
  },
  {
    id: 'comm-sale',
    name: 'Selo Promoção / Sale',
    category: 'Comércio',
    keywords: ['promocao', 'sale', 'liquidacao', 'desconto', 'oferta'],
    source: 'Material',
    svg: mdiSvg(
      'M18.65,2.85L19.26,6.71L22.77,8.5L21,12L22.78,15.5L19.24,17.29L18.63,21.15L14.74,20.54L11.97,23.3L9.19,20.5L5.33,21.14L4.71,17.25L1.22,15.47L3,11.97L1.23,8.5L4.74,6.69L5.35,2.86L9.22,3.5L12,0.69L14.77,3.46L18.65,2.85M9.5,7A1.5,1.5 0 0,0 8,8.5A1.5,1.5 0 0,0 9.5,10A1.5,1.5 0 0,0 11,8.5A1.5,1.5 0 0,0 9.5,7M14.5,14A1.5,1.5 0 0,0 13,15.5A1.5,1.5 0 0,0 14.5,17A1.5,1.5 0 0,0 16,15.5A1.5,1.5 0 0,0 14.5,14M8.41,17L17,8.41L15.59,7L7,15.59L8.41,17Z'
    ),
  },
  {
    id: 'comm-shopping-bag',
    name: 'Compras / Varejo',
    category: 'Comércio',
    keywords: ['compras', 'loja', 'sacola', 'varejo', 'comercio'],
    source: 'Material',
    svg: mdiSvg(
      'M12,13A5,5 0 0,1 7,8H9A3,3 0 0,0 12,11A3,3 0 0,0 15,8H17A5,5 0 0,1 12,13M12,3A3,3 0 0,1 15,6H9A3,3 0 0,1 12,3M19,6H17A5,5 0 0,0 12,1A5,5 0 0,0 7,6H5C3.89,6 3,6.89 3,8V20A2,2 0 0,0 5,22H19A2,2 0 0,0 21,20V8C21,6.89 20.1,6 19,6Z'
    ),
  },
  {
    id: 'comm-calculator-retail',
    name: 'Calculadora / Contas',
    category: 'Comércio',
    keywords: ['calculadora', 'contas', 'orcamento', 'soma', 'financeiro'],
    source: 'Material',
    svg: mdiSvg(
      'M7,2H17A2,2 0 0,1 19,4V20A2,2 0 0,1 17,22H7A2,2 0 0,1 5,20V4A2,2 0 0,1 7,2M7,4V8H17V4H7M7,10V12H9V10H7M11,10V12H13V10H11M15,10V12H17V10H15M7,14V16H9V14H7M11,14V16H13V14H11M15,14V16H17V14H15M7,18V20H9V18H7M11,18V20H13V18H11M15,18V20H17V18H15Z'
    ),
  },
  {
    id: 'comm-ticket-discount',
    name: 'Cupom / Vale Desconto',
    category: 'Comércio',
    keywords: ['cupom', 'vale', 'ingresso', 'desconto', 'voucher'],
    source: 'Material',
    svg: mdiSvg(
      'M4,4A2,2 0 0,0 2,6V10C3.11,10 4,10.9 4,12A2,2 0 0,1 2,14V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V14A2,2 0 0,1 20,12C20,10.89 20.9,10 22,10V6C22,4.89 21.1,4 20,4H4M15.5,7L17,8.5L8.5,17L7,15.5L15.5,7M8.81,7.04C9.79,7.04 10.58,7.83 10.58,8.81A1.77,1.77 0 0,1 8.81,10.58C7.83,10.58 7.04,9.79 7.04,8.81A1.77,1.77 0 0,1 8.81,7.04M15.19,13.42C16.17,13.42 16.96,14.21 16.96,15.19A1.77,1.77 0 0,1 15.19,16.96C14.21,16.96 13.42,16.17 13.42,15.19A1.77,1.77 0 0,1 15.19,13.42Z'
    ),
  },
  {
    id: 'comm-hanger-shop',
    name: 'Vestuário / Arara',
    category: 'Comércio',
    keywords: ['vestuario', 'boutique', 'roupa', 'tamanho', 'moda'],
    source: 'Material',
    svg: mdiSvg(
      'M12 4A3.5 3.5 0 0 0 8.5 7.5H10.5A1.5 1.5 0 0 1 12 6A1.5 1.5 0 0 1 13.5 7.5A1.5 1.5 0 0 1 12 9C11.45 9 11 9.45 11 10V11.75L2.4 18.2A1 1 0 0 0 3 20H21A1 1 0 0 0 21.6 18.2L13 11.75V10.85A3.5 3.5 0 0 0 15.5 7.5A3.5 3.5 0 0 0 12 4M12 13.5L18 18H6Z'
    ),
  },
  {
    id: 'comm-handshake',
    name: 'Acordo / Parceria',
    category: 'Comércio',
    keywords: ['parceria', 'acordo', 'negocio', 'contrato', 'venda'],
    source: 'Material',
    svg: mdiSvg(
      'M11 6H14L17.29 2.7A1 1 0 0 1 18.71 2.7L21.29 5.29A1 1 0 0 1 21.29 6.7L19 9H11V11A1 1 0 0 1 10 12A1 1 0 0 1 9 11V8A2 2 0 0 1 11 6M5 11V15L2.71 17.29A1 1 0 0 0 2.71 18.7L5.29 21.29A1 1 0 0 0 6.71 21.29L11 17H15A1 1 0 0 0 16 16V15H17A1 1 0 0 0 18 14V13H19A1 1 0 0 0 20 12V11H13V12A2 2 0 0 1 11 14H9A2 2 0 0 1 7 12V9Z'
    ),
  },
  {
    id: 'comm-certificate',
    name: 'Certificado / Garantia',
    category: 'Comércio',
    keywords: ['certificado', 'garantia', 'autenticidade', 'selo', 'diploma'],
    source: 'Material',
    svg: mdiSvg(
      'M4,3C2.89,3 2,3.89 2,5V15A2,2 0 0,0 4,17H12V22L15,19L18,22V17H20A2,2 0 0,0 22,15V8L22,6V5A2,2 0 0,0 20,3H16V3H4M12,5L15,7L18,5V8.5L21,10L18,11.5V15L15,13L12,15V11.5L9,10L12,8.5V5M4,5H9V7H4V5M4,9H7V11H4V9M4,13H9V15H4V13Z'
    ),
  },
  {
    id: 'comm-trophy',
    name: 'Troféu / Qualidade',
    category: 'Comércio',
    keywords: ['trofeu', 'premio', 'campeao', 'qualidade', 'ouro'],
    source: 'Material',
    svg: mdiSvg(
      'M18 2C17.1 2 16 3 16 4H8C8 3 6.9 2 6 2H2V11C2 12 3 13 4 13H6.2C6.6 15 7.9 16.7 11 17V19.08C8 19.54 8 22 8 22H16C16 22 16 19.54 13 19.08V17C16.1 16.7 17.4 15 17.8 13H20C21 13 22 12 22 11V2H18M6 11H4V4H6V11M20 11H18V4H20V11Z'
    ),
  },
  {
    id: 'comm-crown',
    name: 'Coroa / Linha Premium',
    category: 'Comércio',
    keywords: ['coroa', 'luxo', 'vip', 'premium', 'exclusivo'],
    source: 'Material',
    svg: mdiSvg('M5 16L3 5L8.5 10L12 4L15.5 10L21 5L19 16H5M19 19C19 19.6 18.6 20 18 20H6C5.4 20 5 19.6 5 19V18H19V19Z'),
  },
  {
    id: 'comm-diamond',
    name: 'Diamante / Joia',
    category: 'Comércio',
    keywords: ['diamante', 'joia', 'brilho', 'luxo', 'bijuteria'],
    source: 'Material',
    svg: mdiSvg('M16,9H19L14,16M10,9H14L12,17M5,9H8L10,16M15,4H17L19,7H16M11,4H13L14,7H10M7,4H9L8,7H5M6,2L2,8L12,22L22,8L18,2H6Z'),
  },
  {
    id: 'comm-pos',
    name: 'Máquina de Cartão',
    category: 'Comércio',
    keywords: ['maquininha', 'pos', 'cartao', 'credito', 'debito'],
    source: 'Material',
    svg: mdiSvg(
      'M18 6H6A2 2 0 0 0 4 8V16A2 2 0 0 0 6 18H18A2 2 0 0 0 20 16V8A2 2 0 0 0 18 6M18 12H6V9H18M2 4H6V2H2A2 2 0 0 0 0 4V8H2V4M22 2H18V4H22V8H24V4A2 2 0 0 0 22 2M2 16H0V20A2 2 0 0 0 2 22H6V20H2V16M22 20H18V22H22A2 2 0 0 0 24 20V16H22V20'
    ),
  },
  {
    id: 'comm-target',
    name: 'Alvo / Meta Comercial',
    category: 'Comércio',
    keywords: ['alvo', 'meta', 'objetivo', 'foco', 'resultado'],
    source: 'Material',
    svg: mdiSvg(
      'M11,2V4.07C7.38,4.53 4.53,7.38 4.07,11H2V13H4.07C4.53,16.62 7.38,19.47 11,19.93V22H13V19.93C16.62,19.47 19.47,16.62 19.93,13H22V11H19.93C19.47,7.38 16.62,4.53 13,4.07V2M11,6.08V8H13V6.09C15.5,6.5 17.5,8.5 17.92,11H16V13H17.91C17.5,15.5 15.5,17.5 13,17.92V16H11V17.91C8.5,17.5 6.5,15.5 6.08,13H8V11H6.09C6.5,8.5 8.5,6.5 11,6.08M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11Z'
    ),
  },
  {
    id: 'comm-shield-check',
    name: 'Garantia Aprovada',
    category: 'Comércio',
    keywords: ['garantia', 'aprovado', 'seguro', 'testado', 'original'],
    source: 'Material',
    svg: mdiSvg('M10,17L6,13L7.41,11.59L10,14.17L16.59,7.58L18,9M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1Z'),
  },
  {
    id: 'comm-bullhorn',
    name: 'Megafone / Anúncio',
    category: 'Comércio',
    keywords: ['megafone', 'anuncio', 'propaganda', 'oferta', 'aviso'],
    source: 'Material',
    svg: mdiSvg(
      'M12,8H4A2,2 0 0,0 2,10V14A2,2 0 0,0 4,16H5V20A1,1 0 0,0 6,21H8A1,1 0 0,0 9,20V16H12L17,20V4L12,8M21.5,12C21.5,13.71 20.54,15.26 19,16V8C20.53,8.75 21.5,10.3 21.5,12Z'
    ),
  },
  {
    id: 'comm-star-outline',
    name: 'Avaliação / Review',
    category: 'Comércio',
    keywords: ['estrela', 'avaliacao', 'review', 'nota', 'cliente'],
    source: 'Material',
    svg: mdiSvg(
      'M12,15.39L8.24,17.66L9.23,13.38L5.91,10.5L10.29,10.13L12,6.09L13.71,10.13L18.09,10.5L14.77,13.38L15.76,17.66M22,9.24L14.81,8.63L12,2L9.19,8.63L2,9.24L7.45,13.97L5.82,21L12,17.27L18.18,21L16.54,13.97L22,9.24Z'
    ),
  },
  {
    id: 'comm-clock-fast',
    name: 'Entrega Rápida / Express',
    category: 'Comércio',
    keywords: ['entrega', 'rapido', 'express', 'motoboy', 'imediato'],
    source: 'Material',
    svg: mdiSvg(
      'M15,4A8,8 0 0,1 23,12A8,8 0 0,1 15,20A8,8 0 0,1 7,12A8,8 0 0,1 15,4M15,6A6,6 0 0,0 9,12A6,6 0 0,0 15,18A6,6 0 0,0 21,12A6,6 0 0,0 15,6M14,8H15.5V11.78L17.83,14.11L16.77,15.17L14,12.4V8M2,18A1,1 0 0,1 1,17A1,1 0 0,1 2,16H5.83C6.14,16.71 6.54,17.38 7,18H2M3,13A1,1 0 0,1 2,12A1,1 0 0,1 3,11H5.05L5,12L5.05,13H3M4,8A1,1 0 0,1 3,7A1,1 0 0,1 4,6H7C6.54,6.62 6.14,7.29 5.83,8H4Z'
    ),
  },
  {
    id: 'comm-scale-balance',
    name: 'Balança Comercial',
    category: 'Comércio',
    keywords: ['balanca', 'peso', 'gramas', 'tara', 'comercio'],
    source: 'Material',
    svg: mdiSvg(
      'M12,3C10.73,3 9.6,3.8 9.18,5H3V7H4.95L2,14C1.53,16 3,17 5.5,17C8,17 9.56,16 9,14L6.05,7H9.17C9.5,7.85 10.15,8.5 11,8.83V20H2V22H22V20H13V8.82C13.85,8.5 14.5,7.85 14.82,7H17.95L15,14C14.53,16 16,17 18.5,17C21,17 22.56,16 22,14L19.05,7H21V5H14.83C14.4,3.8 13.27,3 12,3M12,5A1,1 0 0,1 13,6A1,1 0 0,1 12,7A1,1 0 0,1 11,6A1,1 0 0,1 12,5M5.5,10.25L7,14H4L5.5,10.25M18.5,10.25L20,14H17L18.5,10.25Z'
    ),
  },
  {
    id: 'comm-tag-multiple',
    name: 'Etiquetas em Lote',
    category: 'Comércio',
    keywords: ['etiquetas', 'lote', 'tags', 'produtos', 'atacado'],
    source: 'Material',
    svg: mdiSvg(
      'M5.5,9A1.5,1.5 0 0,0 7,7.5A1.5,1.5 0 0,0 5.5,6A1.5,1.5 0 0,0 4,7.5A1.5,1.5 0 0,0 5.5,9M17.41,11.58C17.77,11.94 18,12.44 18,13C18,13.55 17.78,14.05 17.41,14.41L12.41,19.41C12.05,19.77 11.55,20 11,20C10.45,20 9.95,19.78 9.58,19.41L2.59,12.42C2.22,12.05 2,11.55 2,11V6C2,4.89 2.89,4 4,4H9C9.55,4 10.05,4.22 10.41,4.58L17.41,11.58M13.54,5.71L14.54,4.71L21.41,11.58C21.78,11.94 22,12.45 22,13C22,13.55 21.78,14.05 21.42,14.41L16.04,19.79L15.04,18.79L20.75,13L13.54,5.71Z'
    ),
  },
  {
    id: 'comm-ribbon',
    name: 'Laço / Presente',
    category: 'Comércio',
    keywords: ['laco', 'presente', 'fita', 'brinde', 'embalagem'],
    source: 'Material',
    svg: mdiSvg(
      'M13.41,19.31L16.59,22.5L18,21.07L14.83,17.9M15.54,11.53H15.53L12,15.07L8.47,11.53H8.46V11.53C7.56,10.63 7,9.38 7,8A5,5 0 0,1 12,3A5,5 0 0,1 17,8C17,9.38 16.44,10.63 15.54,11.53M16.9,13C18.2,11.73 19,9.96 19,8A7,7 0 0,0 12,1A7,7 0 0,0 5,8C5,9.96 5.81,11.73 7.1,13V13L10.59,16.5L6,21.07L7.41,22.5L16.9,13Z'
    ),
  },
  {
    id: 'tool-wrench-check',
    name: 'Manutenção Aprovada',
    category: 'Oficina',
    keywords: ['manutencao', 'revisao', 'oficina', 'aprovado', 'check'],
    source: 'Material',
    svg: mdiSvg(
      'M9 2C10.8 2.6 12 4.3 12 6.2C12 8.2 10.8 9.9 9 10.5V21.5C9 21.8 8.8 22 8.5 22H6.5C6.2 22 6 21.8 6 21.4V10.4C4.2 9.8 3 8.1 3 6.2S4.2 2.6 6 2V5.7H9V2M20.6 13L22 14.41L15.47 21L12 17.5L13.4 16.09L15.47 18.17L20.6 13'
    ),
  },
  {
    id: 'tool-format-paint',
    name: 'Rolo de Pintura',
    category: 'Oficina',
    keywords: ['rolo', 'tinta', 'pintura', 'parede', 'reforma'],
    source: 'Material',
    svg: mdiSvg(
      'M18,4V3A1,1 0 0,0 17,2H5A1,1 0 0,0 4,3V7A1,1 0 0,0 5,8H17A1,1 0 0,0 18,7V6H19V10H9V21A1,1 0 0,0 10,22H12A1,1 0 0,0 13,21V12H21V4H18Z'
    ),
  },
  {
    id: 'tool-brush',
    name: 'Pincel / Verniz',
    category: 'Oficina',
    keywords: ['pincel', 'verniz', 'tinta', 'retoque', 'acabamento'],
    source: 'Material',
    svg: mdiSvg(
      'M20.71,4.63L19.37,3.29C19,2.9 18.35,2.9 17.96,3.29L9,12.25L11.75,15L20.71,6.04C21.1,5.65 21.1,5 20.71,4.63M7,14A3,3 0 0,0 4,17C4,18.31 2.84,19 2,19C2.92,20.22 4.5,21 6,21A4,4 0 0,0 10,17A3,3 0 0,0 7,14Z'
    ),
  },
  {
    id: 'tool-anvil',
    name: 'Bigorna / Serralheria',
    category: 'Oficina',
    keywords: ['bigorna', 'ferraria', 'serralheria', 'ferro', 'metal'],
    source: 'Material',
    svg: mdiSvg('M9,5V10C13.03,12.47 8.44,14.97 6,16V19H21V16C14.59,13.27 17.47,9 22,8V5H9M2,6C2.81,8.13 4.42,9.5 7,10V6H2Z'),
  },
  {
    id: 'tool-screw',
    name: 'Parafuso / Rosca',
    category: 'Oficina',
    keywords: ['parafuso', 'rosca', 'porca', 'fixacao', 'hardware'],
    source: 'Material',
    svg: mdiSvg(
      'M13.5,17V19L12,22L10.5,19L13.5,17M14.5,6.3L13.5,7V6H10.5V9L9.5,9.7V10.7L14.5,7.4V6.3M14.5,10.3L13.5,11V9L10.5,11V13L9.5,13.7V14.7L14.5,11.4V10.3M14.5,14.3L13.5,15V13L10.5,15V17L9.5,17.7V18.7L14.5,15.4V14.3M8,2C8,2 7,2 7,3L10,5H14L17,3C17,3 17,2 16,2C15,2 8,2 8,2Z'
    ),
  },
  {
    id: 'tool-wrench-clock',
    name: 'Manutenção Preventiva',
    category: 'Oficina',
    keywords: ['manutencao', 'preventiva', 'prazo', 'revisao', 'tempo'],
    source: 'Material',
    svg: mdiSvg(
      'M10 6.2C10 4.3 8.8 2.6 7 2V5.7H4V2C2.2 2.6 1 4.3 1 6.2C1 8.1 2.2 9.8 4 10.4V21.4C4 21.8 4.2 22 4.5 22H6.5C6.8 22 7 21.8 7 21.5V10.5C8.8 9.9 10 8.2 10 6.2M16 8C16 8 15.9 8 16 8C12.1 8.1 9 11.2 9 15C9 18.9 12.1 22 16 22S23 18.9 23 15 19.9 8 16 8M16 20C13.2 20 11 17.8 11 15S13.2 10 16 10 21 12.2 21 15 18.8 20 16 20M15 11V16L18.6 18.2L19.4 17L16.5 15.3V11H15Z'
    ),
  },
  {
    id: 'tool-axe',
    name: 'Machado / Marcenaria',
    category: 'Oficina',
    keywords: ['machado', 'madeira', 'corte', 'marcenaria', 'obra'],
    source: 'Material',
    svg: mdiSvg('M12,2L22,8C22,12 20,14 16,15L13,10L9,6L12,2M4.11,19.84L2.12,18.33L9.19,9L11,10.81L4.11,19.84Z'),
  },
  {
    id: 'tool-toolbox',
    name: 'Caixa de Ferramentas',
    category: 'Oficina',
    keywords: ['caixa', 'maleta', 'ferramentas', 'kit', 'oficina'],
    source: 'Material',
    svg: mdiSvg(
      'M18 16H16V15H8V16H6V15H2V20H22V15H18V16M20 8H17V6C17 4.9 16.1 4 15 4H9C7.9 4 7 4.9 7 6V8H4C2.9 8 2 8.9 2 10V14H6V12H8V14H16V12H18V14H22V10C22 8.9 21.1 8 20 8M15 8H9V6H15V8Z'
    ),
  },
  {
    id: 'tool-gas-cylinder',
    name: 'Cilindro de Gás / Solda',
    category: 'Oficina',
    keywords: ['cilindro', 'gas', 'solda', 'macarico', 'oxigenio'],
    source: 'Material',
    svg: mdiSvg(
      'M16,9V14L16,20A2,2 0 0,1 14,22H10A2,2 0 0,1 8,20V14L8,9C8,7.14 9.27,5.57 11,5.13V4H9V2H15V4H13V5.13C14.73,5.57 16,7.14 16,9Z'
    ),
  },
  {
    id: 'tool-safety-glasses',
    name: 'Óculos EPI / Proteção',
    category: 'Oficina',
    keywords: ['oculos', 'epi', 'protecao', 'seguranca', 'olhos'],
    source: 'Material',
    svg: mdiSvg(
      'M3,10C2.76,10 2.55,10.09 2.41,10.25C2.27,10.4 2.21,10.62 2.24,10.86L2.74,13.85C2.82,14.5 3.4,15 4,15H7C7.64,15 8.36,14.44 8.5,13.82L9.56,10.63C9.6,10.5 9.57,10.31 9.5,10.19C9.39,10.07 9.22,10 9,10H3M7,17H4C2.38,17 0.96,15.74 0.76,14.14L0.26,11.15C0.15,10.3 0.39,9.5 0.91,8.92C1.43,8.34 2.19,8 3,8H9C9.83,8 10.58,8.35 11.06,8.96C11.17,9.11 11.27,9.27 11.35,9.45C11.78,9.36 12.22,9.36 12.64,9.45C12.72,9.27 12.82,9.11 12.94,8.96C13.41,8.35 14.16,8 15,8H21C21.81,8 22.57,8.34 23.09,8.92C23.6,9.5 23.84,10.3 23.74,11.11L23.23,14.18C23.04,15.74 21.61,17 20,17H17C15.44,17 13.92,15.81 13.54,14.3L12.64,11.59C12.26,11.31 11.73,11.31 11.35,11.59L10.43,14.37C10.07,15.82 8.56,17 7,17M15,10C14.78,10 14.61,10.07 14.5,10.19C14.42,10.31 14.4,10.5 14.45,10.7L15.46,13.75C15.64,14.44 16.36,15 17,15H20C20.59,15 21.18,14.5 21.25,13.89L21.76,10.82C21.79,10.62 21.73,10.4 21.59,10.25C21.45,10.09 21.24,10 21,10H15Z'
    ),
  },
  {
    id: 'tool-hard-hat',
    name: 'Capacete de Obra',
    category: 'Oficina',
    keywords: ['capacete', 'obra', 'construcao', 'epi', 'seguranca'],
    source: 'Material',
    svg: mdiSvg(
      'M9.87,12.15L9,6.46C10.95,5.84 13.05,5.84 15,6.46L14.13,12.15C14.06,12.64 13.63,13 13.13,13H10.86C10.37,13 9.94,12.64 9.87,12.15M22,16V16C22,15.21 21.53,14.5 20.8,14.17C20.32,11.86 18.96,9.83 17,8.5L15.24,13.34C15.1,13.74 14.72,14 14.3,14H9.7C9.28,14 8.9,13.74 8.76,13.34L7,8.5C5.04,9.83 3.68,11.86 3.2,14.16C2.47,14.5 2,15.2 2,16L8.45,17.84C8.81,17.94 9.18,18 9.55,18H14.43C14.8,18 15.17,17.94 15.53,17.84L22,16Z'
    ),
  },
  {
    id: 'tool-gloves',
    name: 'Luvas de Proteção / EPI',
    category: 'Oficina',
    keywords: ['luvas', 'epi', 'protecao', 'trabalho', 'seguranca'],
    source: 'Material',
    svg: mdiSvg(
      'M21 7C21 5.62 19.88 4.5 18.5 4.5C18.33 4.5 18.16 4.5 18 4.55V4C18 2.62 16.88 1.5 15.5 1.5C15.27 1.5 15.04 1.53 14.83 1.59C14.46 .66 13.56 0 12.5 0C11.27 0 10.25 .89 10.04 2.06C9.87 2 9.69 2 9.5 2C8.12 2 7 3.12 7 4.5V10.39C6.66 10.08 6.24 9.85 5.78 9.73L5 9.5C4.18 9.29 3.31 9.61 2.82 10.35C2.44 10.92 2.42 11.66 2.67 12.3L5.23 18.73C6.5 21.91 9.57 24 13 24C17.42 24 21 20.42 21 16V7M19 16C19 19.31 16.31 22 13 22C10.39 22 8.05 20.41 7.09 18L4.5 11.45L5 11.59C5.5 11.71 5.85 12.05 6 12.5L7 15H9V4.5C9 4.22 9.22 4 9.5 4S10 4.22 10 4.5V12H12V2.5C12 2.22 12.22 2 12.5 2S13 2.22 13 2.5V12H15V4C15 3.72 15.22 3.5 15.5 3.5S16 3.72 16 4V12H18V7C18 6.72 18.22 6.5 18.5 6.5S19 6.72 19 7V16Z'
    ),
  },
  {
    id: 'tool-magnet',
    name: 'Ímã / Magnético',
    category: 'Oficina',
    keywords: ['ima', 'magnetico', 'atracao', 'polo', 'imantado'],
    source: 'Material',
    svg: mdiSvg('M3,7V13A9,9 0 0,0 12,22A9,9 0 0,0 21,13V7H17V13A5,5 0 0,1 12,18A5,5 0 0,1 7,13V7M17,5H21V2H17M3,5H7V2H3'),
  },
  {
    id: 'tool-cog',
    name: 'Engrenagem / Peça',
    category: 'Oficina',
    keywords: ['engrenagem', 'mecanica', 'motor', 'peca', 'maquina'],
    source: 'Material',
    svg: mdiSvg(
      'M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z'
    ),
  },
  {
    id: 'tool-cogs',
    name: 'Engrenagens / Mecanismo',
    category: 'Oficina',
    keywords: ['engrenagens', 'maquinario', 'sistema', 'transmissao'],
    source: 'Material',
    svg: mdiSvg(
      'M15.9,18.45C17.25,18.45 18.35,17.35 18.35,16C18.35,14.65 17.25,13.55 15.9,13.55C14.54,13.55 13.45,14.65 13.45,16C13.45,17.35 14.54,18.45 15.9,18.45M21.1,16.68L22.58,17.84C22.71,17.95 22.75,18.13 22.66,18.29L21.26,20.71C21.17,20.86 21,20.92 20.83,20.86L19.09,20.16C18.73,20.44 18.33,20.67 17.91,20.85L17.64,22.7C17.62,22.87 17.47,23 17.3,23H14.5C14.32,23 14.18,22.87 14.15,22.7L13.89,20.85C13.46,20.67 13.07,20.44 12.71,20.16L10.96,20.86C10.81,20.92 10.62,20.86 10.54,20.71L9.14,18.29C9.05,18.13 9.09,17.95 9.22,17.84L10.7,16.68L10.65,16L10.7,15.31L9.22,14.16C9.09,14.05 9.05,13.86 9.14,13.71L10.54,11.29C10.62,11.13 10.81,11.07 10.96,11.13L12.71,11.84C13.07,11.56 13.46,11.32 13.89,11.15L14.15,9.29C14.18,9.13 14.32,9 14.5,9H17.3C17.47,9 17.62,9.13 17.64,9.29L17.91,11.15C18.33,11.32 18.73,11.56 19.09,11.84L20.83,11.13C21,11.07 21.17,11.13 21.26,11.29L22.66,13.71C22.75,13.86 22.71,14.05 22.58,14.16L21.1,15.31L21.15,16L21.1,16.68M6.69,8.07C7.56,8.07 8.26,7.37 8.26,6.5C8.26,5.63 7.56,4.92 6.69,4.92A1.58,1.58 0 0,0 5.11,6.5C5.11,7.37 5.82,8.07 6.69,8.07M10.03,6.94L11,7.68C11.07,7.75 11.09,7.87 11.03,7.97L10.13,9.53C10.08,9.63 9.96,9.67 9.86,9.63L8.74,9.18L8,9.62L7.81,10.81C7.79,10.92 7.7,11 7.59,11H5.79C5.67,11 5.58,10.92 5.56,10.81L5.4,9.62L4.64,9.18L3.5,9.63C3.41,9.67 3.3,9.63 3.24,9.53L2.34,7.97C2.28,7.87 2.31,7.75 2.39,7.68L3.34,6.94L3.31,6.5L3.34,6.06L2.39,5.32C2.31,5.25 2.28,5.13 2.34,5.03L3.24,3.47C3.3,3.37 3.41,3.33 3.5,3.37L4.63,3.82L5.4,3.38L5.56,2.19C5.58,2.08 5.67,2 5.79,2H7.59C7.7,2 7.79,2.08 7.81,2.19L8,3.38L8.74,3.82L9.86,3.37C9.96,3.33 10.08,3.37 10.13,3.47L11.03,5.03C11.09,5.13 11.07,5.25 11,5.32L10.03,6.06L10.06,6.5L10.03,6.94Z'
    ),
  },
  {
    id: 'tool-car-wrench',
    name: 'Chave Automotiva',
    category: 'Oficina',
    keywords: ['chave', 'carro', 'automotivo', 'oficina', 'mecanica'],
    source: 'Material',
    svg: mdiSvg(
      'M20.96 16.45C20.97 16.3 21 16.15 21 16V16.5L20.96 16.45M11 16C11 16.71 11.15 17.39 11.42 18H6V19C6 19.55 5.55 20 5 20H4C3.45 20 3 19.55 3 19V11L5.08 5C5.28 4.42 5.84 4 6.5 4H17.5C18.16 4 18.72 4.42 18.92 5L21 11V16C21 13.24 18.76 11 16 11S11 13.24 11 16M8 13.5C8 12.67 7.33 12 6.5 12S5 12.67 5 13.5 5.67 15 6.5 15 8 14.33 8 13.5M19 10L17.5 5.5H6.5L5 10H19M22.87 21.19L18.76 17.08C19.17 16.04 18.94 14.82 18.08 13.97C17.18 13.06 15.83 12.88 14.74 13.38L16.68 15.32L15.33 16.68L13.34 14.73C12.8 15.82 13.05 17.17 13.93 18.08C14.79 18.94 16 19.16 17.05 18.76L21.16 22.86C21.34 23.05 21.61 23.05 21.79 22.86L22.83 21.83C23.05 21.65 23.05 21.33 22.87 21.19Z'
    ),
  },
  {
    id: 'tool-tire',
    name: 'Pneu / Borracharia',
    category: 'Oficina',
    keywords: ['pneu', 'roda', 'borracharia', 'calibragem', 'psi'],
    source: 'Material',
    svg: mdiSvg(
      'M19.66 9.64L19.3 8.7L21.16 8C20.24 5.88 18.6 4.18 16.54 3.14L15.74 4.92L14.82 4.5L15.62 2.7C14.5 2.26 13.28 2 12 2C10.94 2 9.92 2.22 8.96 2.5L9.64 4.34L8.7 4.7L8 2.84C5.88 3.76 4.18 5.4 3.14 7.46L4.92 8.26L4.5 9.18L2.7 8.38C2.26 9.5 2 10.72 2 12C2 13.06 2.22 14.08 2.5 15.04L4.34 14.36L4.7 15.3L2.84 16C3.76 18.12 5.4 19.82 7.46 20.86L8.26 19.08L9.18 19.5L8.38 21.3C9.5 21.74 10.72 22 12 22C13.06 22 14.08 21.78 15.04 21.5L14.36 19.66L15.3 19.3L16 21.16C18.12 20.24 19.82 18.6 20.86 16.54L19.08 15.74L19.5 14.82L21.3 15.62C21.74 14.5 22 13.28 22 12C22 10.94 21.78 9.92 21.5 8.96L19.66 9.64M14.3 17.54C11.24 18.8 7.72 17.36 6.46 14.3S6.64 7.72 9.7 6.46 16.28 6.64 17.54 9.7C18.82 12.76 17.36 16.28 14.3 17.54Z'
    ),
  },
  {
    id: 'tool-engine',
    name: 'Motor / Cilindrada',
    category: 'Oficina',
    keywords: ['motor', 'combustao', 'cilindrada', 'potencia', 'peca'],
    source: 'Material',
    svg: mdiSvg('M7,4V6H10V8H7L5,10V13H3V10H1V18H3V15H5V18H8L10,20H18V16H20V19H23V9H20V12H18V8H12V6H15V4H7Z'),
  },
  {
    id: 'tool-oil',
    name: 'Óleo Lubrificante',
    category: 'Oficina',
    keywords: ['oleo', 'lubrificante', 'sintetico', 'motor', 'fluido'],
    source: 'Material',
    svg: mdiSvg(
      'M22,12.5C22,12.5 24,14.67 24,16A2,2 0 0,1 22,18A2,2 0 0,1 20,16C20,14.67 22,12.5 22,12.5M6,6H10A1,1 0 0,1 11,7A1,1 0 0,1 10,8H9V10H11C11.74,10 12.39,10.4 12.73,11L19.24,7.24L22.5,9.13C23,9.4 23.14,10 22.87,10.5C22.59,10.97 22,11.14 21.5,10.86L19.4,9.65L15.75,15.97C15.41,16.58 14.75,17 14,17H5A2,2 0 0,1 3,15V12A2,2 0 0,1 5,10H7V8H6A1,1 0 0,1 5,7A1,1 0 0,1 6,6M5,12V15H14L16.06,11.43L12.6,13.43L11.69,12H5M0.38,9.21L2.09,7.5C2.5,7.11 3.11,7.11 3.5,7.5C3.89,7.89 3.89,8.5 3.5,8.91L1.79,10.62C1.4,11 0.77,11 0.38,10.62C0,10.23 0,9.6 0.38,9.21Z'
    ),
  },
  {
    id: 'tool-pipe',
    name: 'Tubulação / Encanador',
    category: 'Oficina',
    keywords: ['cano', 'tubo', 'pvc', 'agua', 'encanamento'],
    source: 'Material',
    svg: mdiSvg('M22,14H20V16H14V13H16V11H14V6A2,2 0 0,0 12,4H4V2H2V10H4V8H10V11H8V13H10V18A2,2 0 0,0 12,20H20V22H22'),
  },
  {
    id: 'tool-shovel',
    name: 'Pá / Canteiro',
    category: 'Oficina',
    keywords: ['pa', 'jardinagem', 'terra', 'obra', 'canteiro'],
    source: 'Material',
    svg: mdiSvg(
      'M15.1,1.81L12.27,4.64C11.5,5.42 11.5,6.69 12.27,7.47L13.68,8.88L9.13,13.43L6.31,10.6L4.89,12C-0.06,17 3.5,20.5 3.5,20.5C3.5,20.5 7,24 12,19.09L13.41,17.68L10.61,14.88L15.15,10.34L16.54,11.73C17.32,12.5 18.59,12.5 19.37,11.73L22.2,8.9L15.1,1.81M17.93,10.28L16.55,8.9L15.11,7.46L13.71,6.06L15.12,4.65L19.35,8.88L17.93,10.28Z'
    ),
  },
  {
    id: 'tool-bucket',
    name: 'Balde / Mistura',
    category: 'Oficina',
    keywords: ['balde', 'argamassa', 'tinta', 'mistura', 'limpeza'],
    source: 'Material',
    svg: mdiSvg('M3 4H21V7H20L17.5 21H6.5L4 7H3V4Z'),
  },
  {
    id: 'tool-ladder',
    name: 'Escada / Altura',
    category: 'Oficina',
    keywords: ['escada', 'altura', 'subida', 'pintura', 'obra'],
    source: 'Material',
    svg: mdiSvg('M14 1V3H10V1H8V22H10V20H14V22H16V1H14M14 5V8H10V5H14M14 10V13H10V10H14M10 18V15H14V18H10Z'),
  },
  {
    id: 'tool-compass-draw',
    name: 'Compasso / Desenho Técnico',
    category: 'Oficina',
    keywords: ['compasso', 'desenho', 'projeto', 'raio', 'marcenaria'],
    source: 'Material',
    svg: mdiSvg(
      'M7,17L10.2,10.2L17,7L13.8,13.8L7,17M12,11.1A0.9,0.9 0 0,0 11.1,12A0.9,0.9 0 0,0 12,12.9A0.9,0.9 0 0,0 12.9,12A0.9,0.9 0 0,0 12,11.1M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22A10,10 0 0,1 2,12A10,10 0 0,1 12,2M12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4Z'
    ),
  },
  {
    id: 'tool-meter',
    name: 'Multímetro / Medidor',
    category: 'Oficina',
    keywords: ['multimetro', 'voltagem', 'amperagem', 'eletrica', 'teste'],
    source: 'Material',
    svg: mdiSvg(
      'M12,16A3,3 0 0,1 9,13C9,11.88 9.61,10.9 10.5,10.39L20.21,4.77L14.68,14.35C14.18,15.33 13.17,16 12,16M12,3C13.81,3 15.5,3.5 16.97,4.32L14.87,5.53C14,5.19 13,5 12,5A8,8 0 0,0 4,13C4,15.21 4.89,17.21 6.34,18.65H6.35C6.74,19.04 6.74,19.67 6.35,20.06C5.96,20.45 5.32,20.45 4.93,20.07V20.07C3.12,18.26 2,15.76 2,13A10,10 0 0,1 12,3M22,13C22,15.76 20.88,18.26 19.07,20.07V20.07C18.68,20.45 18.05,20.45 17.66,20.06C17.27,19.67 17.27,19.04 17.66,18.65V18.65C19.11,17.2 20,15.21 20,13C20,12 19.81,11 19.46,10.1L20.67,8C21.5,9.5 22,11.18 22,13Z'
    ),
  },
  {
    id: 'net-ip',
    name: 'Endereço IP / Host',
    category: 'Rede',
    keywords: ['ip', 'ipv4', 'host', 'gateway', 'rede'],
    source: 'Material',
    svg: mdiSvg(
      'M16,11H14V9H16V11M3,5A2,2 0 0,1 5,3H19A2,2 0 0,1 21,5V19A2,2 0 0,1 19,21H5C3.89,21 3,20.1 3,19V5M10,7H8V17H10V7M12,17H14V13H16A2,2 0 0,0 18,11V9A2,2 0 0,0 16,7H12V17Z'
    ),
  },
  {
    id: 'net-switch',
    name: 'Switch de Rede',
    category: 'Rede',
    keywords: ['switch', 'rack', 'portas', 'vlan', 'rede'],
    source: 'Material',
    svg: mdiSvg(
      'M13,18H14A1,1 0 0,1 15,19H22V21H15A1,1 0 0,1 14,22H10A1,1 0 0,1 9,21H2V19H9A1,1 0 0,1 10,18H11V16H8A1,1 0 0,1 7,15V3A1,1 0 0,1 8,2H16A1,1 0 0,1 17,3V15A1,1 0 0,1 16,16H13V18M13,6H14V4H13V6M9,4V6H11V4H9M9,8V10H11V8H9M9,12V14H11V12H9Z'
    ),
  },
  {
    id: 'net-access-point',
    name: 'Access Point / Wi-Fi',
    category: 'Rede',
    keywords: ['ap', 'accesspoint', 'wifi', 'antena', 'semfio'],
    source: 'Material',
    svg: mdiSvg(
      'M4.93,4.93C3.12,6.74 2,9.24 2,12C2,14.76 3.12,17.26 4.93,19.07L6.34,17.66C4.89,16.22 4,14.22 4,12C4,9.79 4.89,7.78 6.34,6.34L4.93,4.93M19.07,4.93L17.66,6.34C19.11,7.78 20,9.79 20,12C20,14.22 19.11,16.22 17.66,17.66L19.07,19.07C20.88,17.26 22,14.76 22,12C22,9.24 20.88,6.74 19.07,4.93M7.76,7.76C6.67,8.85 6,10.35 6,12C6,13.65 6.67,15.15 7.76,16.24L9.17,14.83C8.45,14.11 8,13.11 8,12C8,10.89 8.45,9.89 9.17,9.17L7.76,7.76M16.24,7.76L14.83,9.17C15.55,9.89 16,10.89 16,12C16,13.11 15.55,14.11 14.83,14.83L16.24,16.24C17.33,15.15 18,13.65 18,12C18,10.35 17.33,8.85 16.24,7.76M12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10Z'
    ),
  },
  {
    id: 'net-lan-connect',
    name: 'Conexão LAN / Patch',
    category: 'Rede',
    keywords: ['lan', 'patch', 'rj45', 'cabo', 'rede'],
    source: 'Material',
    svg: mdiSvg(
      'M4,1C2.89,1 2,1.89 2,3V7C2,8.11 2.89,9 4,9H1V11H13V9H10C11.11,9 12,8.11 12,7V3C12,1.89 11.11,1 10,1H4M4,3H10V7H4V3M3,13V18L3,20H10V18H5V13H3M14,13C12.89,13 12,13.89 12,15V19C12,20.11 12.89,21 14,21H11V23H23V21H20C21.11,21 22,20.11 22,19V15C22,13.89 21.11,13 20,13H14M14,15H20V19H14V15Z'
    ),
  },
  {
    id: 'net-wall',
    name: 'Firewall / Proteção',
    category: 'Rede',
    keywords: ['firewall', 'parede', 'bloqueio', 'seguranca', 'borda'],
    source: 'Material',
    svg: mdiSvg('M3,16H12V21H3V16M2,10H8V15H2V10M9,10H15V15H9V10M16,10H22V15H16V10M13,16H21V21H13V16M3,4H11V9H3V4M12,4H21V9H12V4Z'),
  },
  {
    id: 'net-shield-lock',
    name: 'VPN / Criptografia',
    category: 'Rede',
    keywords: ['vpn', 'tunel', 'criptografia', 'seguro', 'remoto'],
    source: 'Material',
    svg: mdiSvg(
      'M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1M12,7C13.4,7 14.8,8.1 14.8,9.5V11C15.4,11 16,11.6 16,12.3V15.8C16,16.4 15.4,17 14.7,17H9.2C8.6,17 8,16.4 8,15.7V12.2C8,11.6 8.6,11 9.2,11V9.5C9.2,8.1 10.6,7 12,7M12,8.2C11.2,8.2 10.5,8.7 10.5,9.5V11H13.5V9.5C13.5,8.7 12.8,8.2 12,8.2Z'
    ),
  },
  {
    id: 'net-lan',
    name: 'Rede Local / Topologia',
    category: 'Rede',
    keywords: ['lan', 'local', 'topologia', 'nos', 'barramento'],
    source: 'Material',
    svg: mdiSvg(
      'M10,2C8.89,2 8,2.89 8,4V7C8,8.11 8.89,9 10,9H11V11H2V13H6V15H5C3.89,15 3,15.89 3,17V20C3,21.11 3.89,22 5,22H9C10.11,22 11,21.11 11,20V17C11,15.89 10.11,15 9,15H8V13H16V15H15C13.89,15 13,15.89 13,17V20C13,21.11 13.89,22 15,22H19C20.11,22 21,21.11 21,20V17C21,15.89 20.11,15 19,15H18V13H22V11H13V9H14C15.11,9 16,8.11 16,7V4C16,2.89 15.11,2 14,2H10M10,4H14V7H10V4M5,17H9V20H5V17M15,17H19V20H15V17Z'
    ),
  },
  {
    id: 'net-nas',
    name: 'Servidor NAS / Storage',
    category: 'Rede',
    keywords: ['nas', 'storage', 'raid', 'backup', 'arquivos'],
    source: 'Material',
    svg: mdiSvg(
      'M4,5C2.89,5 2,5.89 2,7V17C2,18.11 2.89,19 4,19H20C21.11,19 22,18.11 22,17V7C22,5.89 21.11,5 20,5H4M4.5,7A1,1 0 0,1 5.5,8A1,1 0 0,1 4.5,9A1,1 0 0,1 3.5,8A1,1 0 0,1 4.5,7M7,7H20V17H7V7M8,8V16H11V8H8M12,8V16H15V8H12M16,8V16H19V8H16M9,9H10V10H9V9M13,9H14V10H13V9M17,9H18V10H17V9Z'
    ),
  },
  {
    id: 'net-server-network',
    name: 'Rack Datacenter / Servidor',
    category: 'Rede',
    keywords: ['rack', 'datacenter', 'servidor', '42u', 'estrutura'],
    source: 'Material',
    svg: mdiSvg(
      'M13,19H14A1,1 0 0,1 15,20H22V22H15A1,1 0 0,1 14,23H10A1,1 0 0,1 9,22H2V20H9A1,1 0 0,1 10,19H11V17H4A1,1 0 0,1 3,16V12A1,1 0 0,1 4,11H20A1,1 0 0,1 21,12V16A1,1 0 0,1 20,17H13V19M4,3H20A1,1 0 0,1 21,4V8A1,1 0 0,1 20,9H4A1,1 0 0,1 3,8V4A1,1 0 0,1 4,3M9,7H10V5H9V7M9,15H10V13H9V15M5,5V7H7V5H5M5,13V15H7V13H5Z'
    ),
  },
  {
    id: 'net-usb-port',
    name: 'Porta USB / Conexão',
    category: 'Rede',
    keywords: ['usb', 'porta', 'conexao', 'interface', 'placa'],
    source: 'Material',
    svg: mdiSvg(
      'M15,7V11H16V13H13V5H15L12,1L9,5H11V13H8V10.93C8.7,10.56 9.2,9.85 9.2,9C9.2,7.78 8.21,6.8 7,6.8C5.78,6.8 4.8,7.78 4.8,9C4.8,9.85 5.3,10.56 6,10.93V13A2,2 0 0,0 8,15H11V18.05C10.29,18.41 9.8,19.15 9.8,20A2.2,2.2 0 0,0 12,22.2A2.2,2.2 0 0,0 14.2,20C14.2,19.15 13.71,18.41 13,18.05V15H16A2,2 0 0,0 18,13V11H19V7H15Z'
    ),
  },
  {
    id: 'net-bluetooth',
    name: 'Bluetooth / Pareamento',
    category: 'Rede',
    keywords: ['bluetooth', 'pareamento', 'semfio', 'ble'],
    source: 'Material',
    svg: mdiSvg(
      'M14.88,16.29L13,18.17V14.41M13,5.83L14.88,7.71L13,9.58M17.71,7.71L12,2H11V9.58L6.41,5L5,6.41L10.59,12L5,17.58L6.41,19L11,14.41V22H12L17.71,16.29L13.41,12L17.71,7.71Z'
    ),
  },
  {
    id: 'net-signal-cell',
    name: 'Sinal de Antena / 4G 5G',
    category: 'Rede',
    keywords: ['sinal', 'celular', '4g', '5g', 'antena', 'operadora'],
    source: 'Material',
    svg: mdiSvg('M21,4H16V20H21V4M14,9H9V20H14V9M7,14H2V20H7V14Z'),
  },
  {
    id: 'net-sim-card',
    name: 'Chip SIM / Operadora',
    category: 'Rede',
    keywords: ['sim', 'chip', 'celular', 'operadora', 'modem'],
    source: 'Material',
    svg: mdiSvg(
      'M20,4A2,2 0 0,0 18,2H10L4,8V20A2,2 0 0,0 6,22H18C19.11,22 20,21.1 20,20V4M9,19H7V17H9V19M17,19H15V17H17V19M9,15H7V11H9V15M13,19H11V15H13V19M13,13H11V11H13V13M17,15H15V11H17V15Z'
    ),
  },
  {
    id: 'net-dns',
    name: 'Servidor DNS / Domínio',
    category: 'Rede',
    keywords: ['dns', 'dominio', 'resolucao', 'ip', 'nomes'],
    source: 'Material',
    svg: mdiSvg(
      'M7,9A2,2 0 0,1 5,7A2,2 0 0,1 7,5A2,2 0 0,1 9,7A2,2 0 0,1 7,9M20,3H4A1,1 0 0,0 3,4V10A1,1 0 0,0 4,11H20A1,1 0 0,0 21,10V4A1,1 0 0,0 20,3M7,19A2,2 0 0,1 5,17A2,2 0 0,1 7,15A2,2 0 0,1 9,17A2,2 0 0,1 7,19M20,13H4A1,1 0 0,0 3,14V20A1,1 0 0,0 4,21H20A1,1 0 0,0 21,20V14A1,1 0 0,0 20,13Z'
    ),
  },
  {
    id: 'net-link-variant',
    name: 'Link / Conexão Web',
    category: 'Rede',
    keywords: ['link', 'url', 'ponte', 'conexao', 'web'],
    source: 'Material',
    svg: mdiSvg(
      'M10.59,13.41C11,13.8 11,14.44 10.59,14.83C10.2,15.22 9.56,15.22 9.17,14.83C7.22,12.88 7.22,9.71 9.17,7.76V7.76L12.71,4.22C14.66,2.27 17.83,2.27 19.78,4.22C21.73,6.17 21.73,9.34 19.78,11.29L18.29,12.78C18.3,11.96 18.17,11.14 17.89,10.36L18.36,9.88C19.54,8.71 19.54,6.81 18.36,5.64C17.19,4.46 15.29,4.46 14.12,5.64L10.59,9.17C9.41,10.34 9.41,12.24 10.59,13.41M13.41,9.17C13.8,8.78 14.44,8.78 14.83,9.17C16.78,11.12 16.78,14.29 14.83,16.24V16.24L11.29,19.78C9.34,21.73 6.17,21.73 4.22,19.78C2.27,17.83 2.27,14.66 4.22,12.71L5.71,11.22C5.7,12.04 5.83,12.86 6.11,13.65L5.64,14.12C4.46,15.29 4.46,17.19 5.64,18.36C6.81,19.54 8.71,19.54 9.88,18.36L13.41,14.83C14.59,13.66 14.59,11.76 13.41,10.59C13,10.2 13,9.56 13.41,9.17Z'
    ),
  },
  {
    id: 'net-console',
    name: 'Terminal / Linha de Comando',
    category: 'Rede',
    keywords: ['terminal', 'bash', 'ssh', 'console', 'prompt'],
    source: 'Material',
    svg: mdiSvg(
      'M20,19V7H4V19H20M20,3A2,2 0 0,1 22,5V19A2,2 0 0,1 20,21H4A2,2 0 0,1 2,19V5C2,3.89 2.9,3 4,3H20M13,17V15H18V17H13M9.58,13L5.57,9H8.4L11.7,12.3C12.09,12.69 12.09,13.33 11.7,13.72L8.42,17H5.59L9.58,13Z'
    ),
  },
  {
    id: 'net-code-tags',
    name: 'Código / Programação',
    category: 'Rede',
    keywords: ['codigo', 'tags', 'script', 'programacao', 'dev'],
    source: 'Material',
    svg: mdiSvg('M14.6,16.6L19.2,12L14.6,7.4L16,6L22,12L16,18L14.6,16.6M9.4,16.6L4.8,12L9.4,7.4L8,6L2,12L8,18L9.4,16.6Z'),
  },
  {
    id: 'net-bug-debug',
    name: 'Bug / Correção',
    category: 'Rede',
    keywords: ['bug', 'erro', 'firmware', 'patch', 'depuracao'],
    source: 'Material',
    svg: mdiSvg(
      'M14,12H10V10H14M14,16H10V14H14M20,8H17.19C16.74,7.22 16.12,6.55 15.37,6.04L17,4.41L15.59,3L13.42,5.17C12.96,5.06 12.5,5 12,5C11.5,5 11.04,5.06 10.59,5.17L8.41,3L7,4.41L8.62,6.04C7.88,6.55 7.26,7.22 6.81,8H4V10H6.09C6.04,10.33 6,10.66 6,11V12H4V14H6V15C6,15.34 6.04,15.67 6.09,16H4V18H6.81C7.85,19.79 9.78,21 12,21C14.22,21 16.15,19.79 17.19,18H20V16H17.91C17.96,15.67 18,15.34 18,15V14H20V12H18V11C18,10.66 17.96,10.33 17.91,10H20V8Z'
    ),
  },
  {
    id: 'net-cloud-upload',
    name: 'Upload / Backup Nuvem',
    category: 'Rede',
    keywords: ['upload', 'nuvem', 'backup', 'sincronizacao', 'drive'],
    source: 'Material',
    svg: mdiSvg(
      'M11 20H6.5Q4.22 20 2.61 18.43 1 16.85 1 14.58 1 12.63 2.17 11.1 3.35 9.57 5.25 9.15 5.88 6.85 7.75 5.43 9.63 4 12 4 14.93 4 16.96 6.04 19 8.07 19 11 20.73 11.2 21.86 12.5 23 13.78 23 15.5 23 17.38 21.69 18.69 20.38 20 18.5 20H13V12.85L14.6 14.4L16 13L12 9L8 13L9.4 14.4L11 12.85Z'
    ),
  },
  {
    id: 'net-download-network',
    name: 'Download / Atualização',
    category: 'Rede',
    keywords: ['download', 'pacote', 'atualizacao', 'firmware', 'rede'],
    source: 'Material',
    svg: mdiSvg(
      'M17,3A2,2 0 0,1 19,5V15A2,2 0 0,1 17,17H13V19H14A1,1 0 0,1 15,20H22V22H15A1,1 0 0,1 14,23H10A1,1 0 0,1 9,22H2V20H9A1,1 0 0,1 10,19H11V17H7C5.89,17 5,16.1 5,15V5A2,2 0 0,1 7,3H17M12,14.5L16.5,10H13V6H11V10H7.5L12,14.5Z'
    ),
  },
  {
    id: 'net-api',
    name: 'API / Integração Web',
    category: 'Rede',
    keywords: ['api', 'webservice', 'integracao', 'rest', 'json'],
    source: 'Material',
    svg: mdiSvg(
      'M7 7H5A2 2 0 0 0 3 9V17H5V13H7V17H9V9A2 2 0 0 0 7 7M7 11H5V9H7M14 7H10V17H12V13H14A2 2 0 0 0 16 11V9A2 2 0 0 0 14 7M14 11H12V9H14M20 9V15H21V17H17V15H18V9H17V7H21V9Z'
    ),
  },
  {
    id: 'net-key-ssh',
    name: 'Chave SSH / Token',
    category: 'Rede',
    keywords: ['ssh', 'chave', 'token', 'autenticacao', 'acesso'],
    source: 'Material',
    svg: mdiSvg(
      'M22,18V22H18V19H15V16H12L9.74,13.74C9.19,13.91 8.61,14 8,14A6,6 0 0,1 2,8A6,6 0 0,1 8,2A6,6 0 0,1 14,8C14,8.61 13.91,9.19 13.74,9.74L22,18M7,5A2,2 0 0,0 5,7A2,2 0 0,0 7,9A2,2 0 0,0 9,7A2,2 0 0,0 7,5Z'
    ),
  },
  {
    id: 'net-lock-open',
    name: 'Porta DMZ / Desbloqueado',
    category: 'Rede',
    keywords: ['dmz', 'porta', 'aberta', 'livre', 'desbloqueado'],
    source: 'Material',
    svg: mdiSvg(
      'M18 1C15.24 1 13 3.24 13 6V8H4C2.9 8 2 8.89 2 10V20C2 21.11 2.9 22 4 22H16C17.11 22 18 21.11 18 20V10C18 8.9 17.11 8 16 8H15V6C15 4.34 16.34 3 18 3C19.66 3 21 4.34 21 6V8H23V6C23 3.24 20.76 1 18 1M10 13C11.1 13 12 13.89 12 15C12 16.11 11.11 17 10 17C8.9 17 8 16.11 8 15C8 13.9 8.9 13 10 13Z'
    ),
  },
  {
    id: 'net-speedometer',
    name: 'Velocidade / Largura de Banda',
    category: 'Rede',
    keywords: ['velocidade', 'megas', 'banda', 'ping', 'megabits'],
    source: 'Material',
    svg: mdiSvg(
      'M12,16A3,3 0 0,1 9,13C9,11.88 9.61,10.9 10.5,10.39L20.21,4.77L14.68,14.35C14.18,15.33 13.17,16 12,16M12,3C13.81,3 15.5,3.5 16.97,4.32L14.87,5.53C14,5.19 13,5 12,5A8,8 0 0,0 4,13C4,15.21 4.89,17.21 6.34,18.65H6.35C6.74,19.04 6.74,19.67 6.35,20.06C5.96,20.45 5.32,20.45 4.93,20.07V20.07C3.12,18.26 2,15.76 2,13A10,10 0 0,1 12,3M22,13C22,15.76 20.88,18.26 19.07,20.07V20.07C18.68,20.45 18.05,20.45 17.66,20.06C17.27,19.67 17.27,19.04 17.66,18.65V18.65C19.11,17.2 20,15.21 20,13C20,12 19.81,11 19.46,10.1L20.67,8C21.5,9.5 22,11.18 22,13Z'
    ),
  },
  {
    id: 'net-pulse',
    name: 'Uptime / Monitoramento 24h',
    category: 'Rede',
    keywords: ['uptime', 'monitoramento', 'ping', 'saude', '24h'],
    source: 'Material',
    svg: mdiSvg('M3,13H5.79L10.1,4.79L11.28,13.75L14.5,9.66L17.83,13H21V15H17L14.67,12.67L9.92,18.73L8.94,11.31L7,15H3V13Z'),
  },
  {
    id: 'log-forklift',
    name: 'Empilhadeira / Carga',
    category: 'Logística',
    keywords: ['empilhadeira', 'carga', 'armazem', 'palete', 'deposito'],
    source: 'Material',
    svg: mdiSvg(
      'M6,4V11H4C2.89,11 2,11.89 2,13V17A3,3 0 0,0 5,20A3,3 0 0,0 8,17H10A3,3 0 0,0 13,20A3,3 0 0,0 16,17V13L12,4H6M17,5V19H22V17.5H18.5V5H17M7.5,5.5H11.2L14.5,13H7.5V5.5M5,15.5A1.5,1.5 0 0,1 6.5,17A1.5,1.5 0 0,1 5,18.5A1.5,1.5 0 0,1 3.5,17A1.5,1.5 0 0,1 5,15.5M13,15.5A1.5,1.5 0 0,1 14.5,17A1.5,1.5 0 0,1 13,18.5A1.5,1.5 0 0,1 11.5,17A1.5,1.5 0 0,1 13,15.5Z'
    ),
  },
  {
    id: 'log-cart',
    name: 'Carrinho de Carga / Movimentação',
    category: 'Logística',
    keywords: ['carrinho', 'carga', 'transporte', 'caixas', 'entrega'],
    source: 'Material',
    svg: mdiSvg(
      'M17,18A2,2 0 0,1 19,20A2,2 0 0,1 17,22C15.89,22 15,21.1 15,20C15,18.89 15.89,18 17,18M1,2H4.27L5.21,4H20A1,1 0 0,1 21,5C21,5.17 20.95,5.34 20.88,5.5L17.3,11.97C16.96,12.58 16.3,13 15.55,13H8.1L7.2,14.63L7.17,14.75A0.25,0.25 0 0,0 7.42,15H19V17H7C5.89,17 5,16.1 5,15C5,14.65 5.09,14.32 5.24,14.04L6.6,11.59L3,4H1V2M7,18A2,2 0 0,1 9,20A2,2 0 0,1 7,22C5.89,22 5,21.1 5,20C5,18.89 5.89,18 7,18M16,11L18.78,6H6.14L8.5,11H16Z'
    ),
  },
  {
    id: 'log-weight-kg',
    name: 'Peso Máximo / Carga (Kg)',
    category: 'Logística',
    keywords: ['peso', 'kg', 'quilograma', 'capacidade', 'limite'],
    source: 'Material',
    svg: mdiSvg(
      'M12,3A4,4 0 0,1 16,7C16,7.73 15.81,8.41 15.46,9H18C18.95,9 19.75,9.67 19.95,10.56C21.96,18.57 22,18.78 22,19A2,2 0 0,1 20,21H4A2,2 0 0,1 2,19C2,18.78 2.04,18.57 4.05,10.56C4.25,9.67 5.05,9 6,9H8.54C8.19,8.41 8,7.73 8,7A4,4 0 0,1 12,3M12,5A2,2 0 0,0 10,7A2,2 0 0,0 12,9A2,2 0 0,0 14,7A2,2 0 0,0 12,5M6,11V19H8V16.5L9,17.5V19H11V17L9,15L11,13V11H9V12.5L8,13.5V11H6M15,11C13.89,11 13,11.89 13,13V17C13,18.11 13.89,19 15,19H18V14H16V17H15V13H18V11H15Z'
    ),
  },
  {
    id: 'log-layers-off',
    name: 'Não Empilhar / Limite',
    category: 'Logística',
    keywords: ['naoempilhar', 'empilhamento', 'fragil', 'limite', 'caixa'],
    source: 'Material',
    svg: mdiSvg(
      'M3.27,1L2,2.27L6.22,6.5L3,9L4.63,10.27L12,16L14.1,14.37L15.53,15.8L12,18.54L4.63,12.81L3,14.07L12,21.07L16.95,17.22L20.73,21L22,19.73L3.27,1M19.36,10.27L21,9L12,2L9.09,4.27L16.96,12.15L19.36,10.27M19.81,15L21,14.07L19.57,12.64L18.38,13.56L19.81,15Z'
    ),
  },
  {
    id: 'log-thermometer',
    name: 'Temperatura Controlada',
    category: 'Logística',
    keywords: ['temperatura', 'termolabil', 'refrigerado', 'clima', 'graus'],
    source: 'Material',
    svg: mdiSvg('M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z'),
  },
  {
    id: 'log-snowflake',
    name: 'Carga Congelada / Manter Frio',
    category: 'Logística',
    keywords: ['congelado', 'gelo', 'freezer', 'resfriado', 'frio'],
    source: 'Material',
    svg: mdiSvg(
      'M20.79,13.95L18.46,14.57L16.46,13.44V10.56L18.46,9.43L20.79,10.05L21.31,8.12L19.54,7.65L20,5.88L18.07,5.36L17.45,7.69L15.45,8.82L13,7.38V5.12L14.71,3.41L13.29,2L12,3.29L10.71,2L9.29,3.41L11,5.12V7.38L8.5,8.82L6.5,7.69L5.92,5.36L4,5.88L4.47,7.65L2.7,8.12L3.22,10.05L5.55,9.43L7.55,10.56V13.45L5.55,14.58L3.22,13.96L2.7,15.89L4.47,16.36L4,18.12L5.93,18.64L6.55,16.31L8.55,15.18L11,16.62V18.88L9.29,20.59L10.71,22L12,20.71L13.29,22L14.7,20.59L13,18.88V16.62L15.5,15.17L17.5,16.3L18.12,18.63L20,18.12L19.53,16.35L21.3,15.88L20.79,13.95M9.5,10.56L12,9.11L14.5,10.56V13.44L12,14.89L9.5,13.44V10.56Z'
    ),
  },
  {
    id: 'log-sunny',
    name: 'Proteger da Luz Solar',
    category: 'Logística',
    keywords: ['sol', 'luz', 'calor', 'fotossensivel', 'proteger'],
    source: 'Material',
    svg: mdiSvg(
      'M3.55 19.09L4.96 20.5L6.76 18.71L5.34 17.29M12 6C8.69 6 6 8.69 6 12S8.69 18 12 18 18 15.31 18 12C18 8.68 15.31 6 12 6M20 13H23V11H20M17.24 18.71L19.04 20.5L20.45 19.09L18.66 17.29M20.45 5L19.04 3.6L17.24 5.39L18.66 6.81M13 1H11V4H13M6.76 5.39L4.96 3.6L3.55 5L5.34 6.81L6.76 5.39M1 13H4V11H1M13 20H11V23H13'
    ),
  },
  {
    id: 'log-magnet-hazard',
    name: 'Campo Magnético / Afastar',
    category: 'Logística',
    keywords: ['magnetico', 'imantado', 'afastar', 'campo', 'cuidado'],
    source: 'Material',
    svg: mdiSvg(
      'M3,7V13A9,9 0 0,0 12,22A9,9 0 0,0 21,13V7H17V13A5,5 0 0,1 12,18A5,5 0 0,1 7,13V7M17,5H21V2H17M3,5H7V2H3M13,1.5L9,9H11V14.5L15,7H13V1.5Z'
    ),
  },
  {
    id: 'log-corrosive',
    name: 'Material Corrosivo / Químico',
    category: 'Logística',
    keywords: ['corrosivo', 'acido', 'quimica', 'reagente', 'perigo'],
    source: 'Material',
    svg: mdiSvg(
      'M6,22A3,3 0 0,1 3,19C3,18.4 3.18,17.84 3.5,17.37L9,7.81V6A1,1 0 0,1 8,5V4A2,2 0 0,1 10,2H14A2,2 0 0,1 16,4V5A1,1 0 0,1 15,6V7.81L20.5,17.37C20.82,17.84 21,18.4 21,19A3,3 0 0,1 18,22H6Z'
    ),
  },
  {
    id: 'log-skull',
    name: 'Tóxico / Veneno',
    category: 'Logística',
    keywords: ['toxico', 'veneno', 'caveira', 'perigo', 'mortal'],
    source: 'Material',
    svg: mdiSvg(
      'M12,2A9,9 0 0,0 3,11C3,14.03 4.53,16.82 7,18.47V22H9V19H11V22H13V19H15V22H17V18.46C19.47,16.81 21,14 21,11A9,9 0 0,0 12,2M8,11A2,2 0 0,1 10,13A2,2 0 0,1 8,15A2,2 0 0,1 6,13A2,2 0 0,1 8,11M16,11A2,2 0 0,1 18,13A2,2 0 0,1 16,15A2,2 0 0,1 14,13A2,2 0 0,1 16,11M12,14L13.5,17H10.5L12,14Z'
    ),
  },
  {
    id: 'log-bomb',
    name: 'Explosivo / Risco de Explosão',
    category: 'Logística',
    keywords: ['explosivo', 'bomba', 'detonacao', 'perigo', 'gas'],
    source: 'Material',
    svg: mdiSvg(
      'M11.25,6A3.25,3.25 0 0,1 14.5,2.75A3.25,3.25 0 0,1 17.75,6C17.75,6.42 18.08,6.75 18.5,6.75C18.92,6.75 19.25,6.42 19.25,6V5.25H20.75V6A2.25,2.25 0 0,1 18.5,8.25A2.25,2.25 0 0,1 16.25,6A1.75,1.75 0 0,0 14.5,4.25A1.75,1.75 0 0,0 12.75,6H14V7.29C16.89,8.15 19,10.83 19,14A7,7 0 0,1 12,21A7,7 0 0,1 5,14C5,10.83 7.11,8.15 10,7.29V6H11.25M22,6H24V7H22V6M19,4V2H20V4H19M20.91,4.38L22.33,2.96L23.04,3.67L21.62,5.09L20.91,4.38Z'
    ),
  },
  {
    id: 'log-eye-off',
    name: 'Radiação Laser / Proteger Olhos',
    category: 'Logística',
    keywords: ['laser', 'radiacao', 'olhos', 'optico', 'classe'],
    source: 'Material',
    svg: mdiSvg(
      'M11.83,9L15,12.16C15,12.11 15,12.05 15,12A3,3 0 0,0 12,9C11.94,9 11.89,9 11.83,9M7.53,9.8L9.08,11.35C9.03,11.56 9,11.77 9,12A3,3 0 0,0 12,15C12.22,15 12.44,14.97 12.65,14.92L14.2,16.47C13.53,16.8 12.79,17 12,17A5,5 0 0,1 7,12C7,11.21 7.2,10.47 7.53,9.8M2,4.27L4.28,6.55L4.73,7C3.08,8.3 1.78,10 1,12C2.73,16.39 7,19.5 12,19.5C13.55,19.5 15.03,19.2 16.38,18.66L16.81,19.08L19.73,22L21,20.73L3.27,3M12,7A5,5 0 0,1 17,12C17,12.64 16.87,13.26 16.64,13.82L19.57,16.75C21.07,15.5 22.27,13.86 23,12C21.27,7.61 17,4.5 12,4.5C10.6,4.5 9.26,4.75 8,5.2L10.17,7.35C10.74,7.13 11.35,7 12,7Z'
    ),
  },
  {
    id: 'log-ear-protection',
    name: 'Uso Protetor Auricular',
    category: 'Logística',
    keywords: ['auricular', 'ouvido', 'ruido', 'decibeis', 'epi'],
    source: 'Material',
    svg: mdiSvg(
      'M1,4.27L2.28,3L20,20.72L18.73,22L12.91,16.18C12.19,16.74 11.67,17.19 11.37,18.1C10.77,19.92 10,20.94 8.64,21.65C8.13,21.88 7.57,22 7,22A4,4 0 0,1 3,18H5A2,2 0 0,0 7,20C7.29,20 7.56,19.94 7.76,19.85C8.47,19.5 8.97,18.97 9.47,17.47C9.91,16.12 10.69,15.39 11.5,14.76L5.04,8.31C5,8.54 5,8.77 5,9H3C3,8.17 3.14,7.39 3.39,6.66L1,4.27M14.18,11.94C14.71,11 15,9.93 15,9C15,6.2 12.8,4 10,4C8.81,4 7.74,4.39 6.89,5.06L5.46,3.63C6.67,2.61 8.25,2 10,2C13.93,2 17,5.07 17,9C17,10.26 16.62,11.65 15.93,12.9L15.47,13.65L14.03,12.2L14.18,11.94M16.36,2.64L17.78,1.22C19.77,3.21 21,5.96 21,9C21,11.83 19.93,14.41 18.18,16.36L16.77,14.94C18.15,13.36 19,11.28 19,9C19,6.5 18,4.26 16.36,2.64M12.5,9C12.5,9.5 12.36,9.93 12.13,10.31L8.69,6.87C9.07,6.64 9.5,6.5 10,6.5A2.5,2.5 0 0,1 12.5,9Z'
    ),
  },
  {
    id: 'log-face-mask',
    name: 'Uso Obrigatório de Máscara',
    category: 'Logística',
    keywords: ['mascara', 'pff2', 'vapores', 'poeira', 'epi'],
    source: 'Material',
    svg: mdiSvg(
      'M20.25 6C18.79 6 17.61 7.14 17.5 8.58L12.55 7.16C12.19 7.05 11.81 7.05 11.45 7.16L6.5 8.58C6.39 7.14 5.21 6 3.75 6C2.23 6 1 7.23 1 8.75V12.25C1 13.77 2.23 15 3.75 15H5.68C6.81 17.36 9.21 19 12 19S17.19 17.36 18.32 15H20.25C21.77 15 23 13.77 23 12.25V8.75C23 7.23 21.77 6 20.25 6M5 13.5H3.75C3.06 13.5 2.5 12.94 2.5 12.25V8.75C2.5 8.06 3.06 7.5 3.75 7.5S5 8.06 5 8.75V13.5M15 12L12.4 11.3C12.1 11.2 11.8 11.2 11.6 11.3L9 12V11L11.3 10.3C11.7 10.2 12.2 10.2 12.7 10.3L15 11V12M21.5 12.25C21.5 12.94 20.94 13.5 20.25 13.5H19V8.75C19 8.06 19.56 7.5 20.25 7.5S21.5 8.06 21.5 8.75V12.25Z'
    ),
  },
  {
    id: 'log-smoking-off',
    name: 'Proibido Fumar',
    category: 'Logística',
    keywords: ['proibidofumar', 'cigarro', 'fumo', 'inflamavel', 'perigo'],
    source: 'Material',
    svg: mdiSvg(
      'M2,6L9,13H2V16H12L19,23L20.25,21.75L3.25,4.75L2,6M20.5,13H22V16H20.5V13M18,13H19.5V16H18V13M18.85,4.88C19.47,4.27 19.85,3.43 19.85,2.5H18.35C18.35,3.5 17.5,4.35 16.5,4.35V5.85C18.74,5.85 20.5,7.68 20.5,9.92V12H22V9.92C22,7.69 20.72,5.77 18.85,4.88M14.5,8.7H16.03C17.08,8.7 18,9.44 18,10.75V12H19.5V10.41C19.5,8.61 17.9,7.25 16.03,7.25H14.5C13.5,7.25 12.65,6.27 12.65,5.25C12.65,4.23 13.5,3.5 14.5,3.5V2A3.35,3.35 0 0,0 11.15,5.35A3.35,3.35 0 0,0 14.5,8.7M17,15.93V13H14.07L17,15.93Z'
    ),
  },
  {
    id: 'log-cancel',
    name: 'Acesso Proibido / Restrito',
    category: 'Logística',
    keywords: ['proibido', 'restrito', 'bloqueado', 'cancelado', 'acesso'],
    source: 'Material',
    svg: mdiSvg(
      'M12 2C17.5 2 22 6.5 22 12S17.5 22 12 22 2 17.5 2 12 6.5 2 12 2M12 4C10.1 4 8.4 4.6 7.1 5.7L18.3 16.9C19.3 15.5 20 13.8 20 12C20 7.6 16.4 4 12 4M16.9 18.3L5.7 7.1C4.6 8.4 4 10.1 4 12C4 16.4 7.6 20 12 20C13.9 20 15.6 19.4 16.9 18.3Z'
    ),
  },
  {
    id: 'log-hand-pinch',
    name: 'Perigo de Esmagamento',
    category: 'Logística',
    keywords: ['esmagamento', 'prensa', 'maos', 'roletes', 'cuidado'],
    source: 'Material',
    svg: mdiSvg(
      'M18.5 8C18.33 8 18.16 8 18 8.05V4.5C18 3.12 16.88 2 15.5 2C15.31 2 15.13 2 14.96 2.06C14.75 .89 13.73 0 12.5 0C11.44 0 10.54 .66 10.17 1.59C9.96 1.53 9.73 1.5 9.5 1.5C8.12 1.5 7 2.62 7 4V4.55C6.84 4.5 6.67 4.5 6.5 4.5C5.12 4.5 4 5.62 4 7V15.5C4 20.19 7.81 24 12.5 24S21 20.19 21 15.5V10.5C21 9.12 19.88 8 18.5 8M19 15.5C19 19.09 16.09 22 12.5 22S6 19.09 6 15.5V7C6 6.72 6.22 6.5 6.5 6.5S7 6.72 7 7V12H9V4C9 3.72 9.22 3.5 9.5 3.5S10 3.72 10 4V11H12V2.5C12 2.22 12.22 2 12.5 2S13 2.22 13 2.5V11H15V4.5C15 4.22 15.22 4 15.5 4S16 4.22 16 4.5V13.42C14.23 14.19 13 15.95 13 18H15C15 16.34 16.34 15 18 15V10.5C18 10.22 18.22 10 18.5 10S19 10.22 19 10.5V15.5Z'
    ),
  },
  {
    id: 'log-water-alert',
    name: 'Manter Seco / Umidade',
    category: 'Logística',
    keywords: ['agua', 'umidade', 'manterseco', 'dessecante', 'chuva'],
    source: 'Material',
    svg: mdiSvg(
      'M10 3.25C10 3.25 16 10 16 14C16 17.31 13.31 20 10 20S4 17.31 4 14C4 10 10 3.25 10 3.25M20 7V13H18V7H20M18 17H20V15H18V17Z'
    ),
  },
  {
    id: 'log-package-closed',
    name: 'Caixa Fechada / Lacrada',
    category: 'Logística',
    keywords: ['caixa', 'pacote', 'fechado', 'lacre', 'fita'],
    source: 'Material',
    svg: mdiSvg(
      'M21,16.5C21,16.88 20.79,17.21 20.47,17.38L12.57,21.82C12.41,21.94 12.21,22 12,22C11.79,22 11.59,21.94 11.43,21.82L3.53,17.38C3.21,17.21 3,16.88 3,16.5V7.5C3,7.12 3.21,6.79 3.53,6.62L11.43,2.18C11.59,2.06 11.79,2 12,2C12.21,2 12.41,2.06 12.57,2.18L20.47,6.62C20.79,6.79 21,7.12 21,7.5V16.5M12,4.15L10.11,5.22L16,8.61L17.96,7.5L12,4.15M6.04,7.5L12,10.85L13.96,9.75L8.08,6.35L6.04,7.5M5,15.91L11,19.29V12.58L5,9.21V15.91M19,15.91V9.21L13,12.58V19.29L19,15.91Z'
    ),
  },
  {
    id: 'log-barcode-scan',
    name: 'Conferência / Bipar Estoque',
    category: 'Logística',
    keywords: ['conferencia', 'bipar', 'codigo', 'scanner', 'picking'],
    source: 'Material',
    svg: mdiSvg(
      'M4,6H6V18H4V6M7,6H8V18H7V6M9,6H12V18H9V6M13,6H14V18H13V6M16,6H18V18H16V6M19,6H20V18H19V6M2,4V8H0V4A2,2 0 0,1 2,2H6V4H2M22,2A2,2 0 0,1 24,4V8H22V4H18V2H22M2,16V20H6V22H2A2,2 0 0,1 0,20V16H2M22,20V16H24V20A2,2 0 0,1 22,22H18V20H22Z'
    ),
  },
  {
    id: 'log-airplane',
    name: 'Carga Aérea / Envio Rápido',
    category: 'Logística',
    keywords: ['aviao', 'aereo', 'frete', 'sedex', 'internacional'],
    source: 'Material',
    svg: mdiSvg(
      'M20.56 3.91C21.15 4.5 21.15 5.45 20.56 6.03L16.67 9.92L18.79 19.11L17.38 20.53L13.5 13.1L9.6 17L9.96 19.47L8.89 20.53L7.13 17.35L3.94 15.58L5 14.5L7.5 14.87L11.37 11L3.94 7.09L5.36 5.68L14.55 7.8L18.44 3.91C19 3.33 20 3.33 20.56 3.91Z'
    ),
  },
  {
    id: 'log-ferry',
    name: 'Carga Marítima / Porto',
    category: 'Logística',
    keywords: ['navio', 'porto', 'conteiner', 'maritimo', 'importacao'],
    source: 'Material',
    svg: mdiSvg(
      'M6,6H18V9.96L12,8L6,9.96M3.94,19H4C5.6,19 7,18.12 8,17C9,18.12 10.4,19 12,19C13.6,19 15,18.12 16,17C17,18.12 18.4,19 20,19H20.05L21.95,12.31C22.03,12.06 22,11.78 21.89,11.54C21.76,11.3 21.55,11.12 21.29,11.04L20,10.62V6C20,4.89 19.1,4 18,4H15V1H9V4H6A2,2 0 0,0 4,6V10.62L2.71,11.04C2.45,11.12 2.24,11.3 2.11,11.54C2,11.78 1.97,12.06 2.05,12.31M20,21C18.61,21 17.22,20.53 16,19.67C13.56,21.38 10.44,21.38 8,19.67C6.78,20.53 5.39,21 4,21H2V23H4C5.37,23 6.74,22.65 8,22C10.5,23.3 13.5,23.3 16,22C17.26,22.65 18.62,23 20,23H22V21H20Z'
    ),
  },
  {
    id: 'log-map-marker',
    name: 'Destino / Endereço',
    category: 'Logística',
    keywords: ['destino', 'endereco', 'cep', 'localizacao', 'entrega'],
    source: 'Material',
    svg: mdiSvg(
      'M12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5M12,2A7,7 0 0,0 5,9C5,14.25 12,22 12,22C12,22 19,14.25 19,9A7,7 0 0,0 12,2Z'
    ),
  },
  {
    id: 'log-seal',
    name: 'Lacre de Segurança / Inviolável',
    category: 'Logística',
    keywords: ['lacre', 'seguranca', 'inviolavel', 'autenticado', 'selo'],
    source: 'Material',
    svg: mdiSvg(
      'M20.39,19.37L16.38,18L15,22L11.92,16L9,22L7.62,18L3.61,19.37L6.53,13.37C5.57,12.17 5,10.65 5,9A7,7 0 0,1 12,2A7,7 0 0,1 19,9C19,10.65 18.43,12.17 17.47,13.37L20.39,19.37M7,9L9.69,10.34L9.5,13.34L12,11.68L14.5,13.33L14.33,10.34L17,9L14.32,7.65L14.5,4.67L12,6.31L9.5,4.65L9.67,7.66L7,9Z'
    ),
  },
  {
    id: 'health-pill-capsule',
    name: 'Cápsula / Farmácia',
    category: 'Saúde',
    keywords: ['capsula', 'farmacia', 'medicamento', 'dosagem', 'mg'],
    source: 'Material',
    svg: mdiSvg(
      'M4.22,11.29L11.29,4.22C13.64,1.88 17.43,1.88 19.78,4.22C22.12,6.56 22.12,10.36 19.78,12.71L12.71,19.78C10.36,22.12 6.56,22.12 4.22,19.78C1.88,17.43 1.88,13.64 4.22,11.29M5.64,12.71C4.59,13.75 4.24,15.24 4.6,16.57L10.59,10.59L14.83,14.83L18.36,11.29C19.93,9.73 19.93,7.2 18.36,5.64C16.8,4.07 14.27,4.07 12.71,5.64L5.64,12.71Z'
    ),
  },
  {
    id: 'health-pipette',
    name: 'Conta-gotas / Solução',
    category: 'Saúde',
    keywords: ['pipeta', 'gotas', 'gotas', 'solucao', 'oleo', 'floral'],
    source: 'Material',
    svg: mdiSvg(
      'M19.35,11.72L17.22,13.85L15.81,12.43L8.1,20.14L3.5,22L2,20.5L3.86,15.9L11.57,8.19L10.15,6.78L12.28,4.65L19.35,11.72M16.76,3C17.93,1.83 19.83,1.83 21,3C22.17,4.17 22.17,6.07 21,7.24L19.08,9.16L14.84,4.92L16.76,3M5.56,17.03L4.5,19.5L6.97,18.44L14.4,11L13,9.6L5.56,17.03Z'
    ),
  },
  {
    id: 'health-tube',
    name: 'Pomada / Loção Dermatológica',
    category: 'Saúde',
    keywords: ['pomada', 'creme', 'gel', 'dermatologia', 'locao'],
    source: 'Material',
    svg: mdiSvg(
      'M15.5 6.5C15.5 5.66 17 4 17 4S18.5 5.66 18.5 6.5C18.5 7.33 17.83 8 17 8S15.5 7.33 15.5 6.5M19.5 15C20.88 15 22 13.88 22 12.5C22 10.83 19.5 8 19.5 8S17 10.83 17 12.5C17 13.88 18.12 15 19.5 15M16 12V22H4V12C4 9.03 6.16 6.57 9 6.09V4H7V2H13C14.13 2 15.15 2.39 16 3L14.56 4.44C14.1 4.17 13.57 4 13 4H11V6.09C13.84 6.57 16 9.03 16 12Z'
    ),
  },
  {
    id: 'health-shower',
    name: 'Ducha / Higienização',
    category: 'Saúde',
    keywords: ['ducha', 'banho', 'higiene', 'limpeza', 'lavagem'],
    source: 'Material',
    svg: mdiSvg(
      'M20,20A1,1 0 0,1 21,21A1,1 0 0,1 20,22A1,1 0 0,1 19,21A1,1 0 0,1 20,20M16,20A1,1 0 0,1 17,21A1,1 0 0,1 16,22A1,1 0 0,1 15,21A1,1 0 0,1 16,20M12,20A1,1 0 0,1 13,21A1,1 0 0,1 12,22A1,1 0 0,1 11,21A1,1 0 0,1 12,20M8,20A1,1 0 0,1 9,21A1,1 0 0,1 8,22A1,1 0 0,1 7,21A1,1 0 0,1 8,20M4,20A1,1 0 0,1 5,21A1,1 0 0,1 4,22A1,1 0 0,1 3,21A1,1 0 0,1 4,20M6,17A1,1 0 0,1 7,18A1,1 0 0,1 6,19H6A1,1 0 0,1 5,18A1,1 0 0,1 6,17H6M10,17A1,1 0 0,1 11,18A1,1 0 0,1 10,19A1,1 0 0,1 9,18A1,1 0 0,1 10,17M14,17A1,1 0 0,1 15,18A1,1 0 0,1 14,19A1,1 0 0,1 13,18A1,1 0 0,1 14,17M18,17A1,1 0 0,1 19,18A1,1 0 0,1 18,19A1,1 0 0,1 17,18A1,1 0 0,1 18,17M8,14A1,1 0 0,1 9,15A1,1 0 0,1 8,16A1,1 0 0,1 7,15A1,1 0 0,1 8,14M12,14A1,1 0 0,1 13,15A1,1 0 0,1 12,16A1,1 0 0,1 11,15A1,1 0 0,1 12,14M16,14A1,1 0 0,1 17,15A1,1 0 0,1 16,16A1,1 0 0,1 15,15A1,1 0 0,1 16,14M19,12H5V10H19V12M17.92,9H6.08C6.5,6.5 8.5,4.5 11,4.08V2H13V4.08C15.5,4.5 17.5,6.5 17.92,9Z'
    ),
  },
  {
    id: 'health-prescription',
    name: 'Receita Médica / Dosagem',
    category: 'Saúde',
    keywords: ['receita', 'prescricao', 'medico', 'dosagem', 'remedio'],
    source: 'Material',
    svg: mdiSvg(
      'M4,4V10L4,14H6V10H8L13.41,15.41L9.83,19L11.24,20.41L14.83,16.83L18.41,20.41L19.82,19L16.24,15.41L19.82,11.83L18.41,10.41L14.83,14L10.83,10H11A3,3 0 0,0 14,7A3,3 0 0,0 11,4H4M6,6H11A1,1 0 0,1 12,7A1,1 0 0,1 11,8H6V6Z'
    ),
  },
  {
    id: 'health-ear',
    name: 'Audição / Otorrino',
    category: 'Saúde',
    keywords: ['ouvido', 'audicao', 'otorrino', 'gotas', 'otite'],
    source: 'Material',
    svg: mdiSvg(
      'M17,20C16.71,20 16.44,19.94 16.24,19.85C15.53,19.5 15.03,18.97 14.53,17.47C14,15.91 13.06,15.18 12.14,14.47C11.35,13.86 10.53,13.23 9.82,11.94C9.29,11 9,9.93 9,9C9,6.2 11.2,4 14,4C16.8,4 19,6.2 19,9H21C21,5.07 17.93,2 14,2C10.07,2 7,5.07 7,9C7,10.26 7.38,11.65 8.07,12.9C9,14.55 10.05,15.38 10.92,16.05C11.73,16.67 12.31,17.12 12.63,18.1C13.23,19.92 14,20.94 15.36,21.65C15.87,21.88 16.43,22 17,22A4,4 0 0,0 21,18H19A2,2 0 0,1 17,20M7.64,2.64L6.22,1.22C4.23,3.21 3,5.96 3,9C3,12.04 4.23,14.79 6.22,16.78L7.63,15.37C6,13.74 5,11.5 5,9C5,6.5 6,4.26 7.64,2.64M11.5,9A2.5,2.5 0 0,0 14,11.5A2.5,2.5 0 0,0 16.5,9A2.5,2.5 0 0,0 14,6.5A2.5,2.5 0 0,0 11.5,9Z'
    ),
  },
  {
    id: 'health-lungs',
    name: 'Pulmões / Respiração',
    category: 'Saúde',
    keywords: ['pulmao', 'respiracao', 'inalacao', 'aerosol', 'oxigenio'],
    source: 'Material',
    svg: mdiSvg(
      'M15.47 3.11C15 2.85 14.37 3.05 14.11 3.54C14.04 3.68 14 3.84 14 4V6.59L13.29 5.88C13.1 5.69 13 5.44 13 5.18V1H11V5.17C11 5.44 10.9 5.69 10.71 5.88L10 6.59V4C10 3.44 9.54 3 9 3C8.83 3 8.67 3.04 8.53 3.11C4.72 5 2 9.97 2 15.77C2 17.67 2.33 19.55 3 21.32C3.19 21.85 3.76 22.13 4.29 21.94C4.34 21.92 4.39 21.9 4.44 21.87L9.5 19.07C9.81 18.9 10 18.56 10 18.19V9.41L11.3 8.12C11.69 7.73 12.32 7.73 12.71 8.12L14 9.42V18.2C14 18.56 14.21 18.9 14.5 19.08L19.58 21.88C20.07 22.14 20.68 21.96 20.94 21.46C20.96 21.42 21 21.37 21 21.32C21.67 19.55 22 17.67 22 15.77C22 9.97 19.29 5 15.47 3.11Z'
    ),
  },
  {
    id: 'health-water-drop',
    name: 'Tipo Sanguíneo / Exame',
    category: 'Saúde',
    keywords: ['sangue', 'gota', 'glicemia', 'hemograma', 'laboratorio'],
    source: 'Material',
    svg: mdiSvg('M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z'),
  },
  {
    id: 'health-dna',
    name: 'DNA / Genética',
    category: 'Saúde',
    keywords: ['dna', 'genetica', 'biologia', 'laboratorio', 'exame'],
    source: 'Material',
    svg: mdiSvg(
      'M4,2H6V4C6,5.44 6.68,6.61 7.88,7.78C8.74,8.61 9.89,9.41 11.09,10.2L9.26,11.39C8.27,10.72 7.31,10 6.5,9.21C5.07,7.82 4,6.1 4,4V2M18,2H20V4C20,6.1 18.93,7.82 17.5,9.21C16.09,10.59 14.29,11.73 12.54,12.84C10.79,13.96 9.09,15.05 7.88,16.22C6.68,17.39 6,18.56 6,20V22H4V20C4,17.9 5.07,16.18 6.5,14.79C7.91,13.41 9.71,12.27 11.46,11.16C13.21,10.04 14.91,8.95 16.12,7.78C17.32,6.61 18,5.44 18,4V2M14.74,12.61C15.73,13.28 16.69,14 17.5,14.79C18.93,16.18 20,17.9 20,20V22H18V20C18,18.56 17.32,17.39 16.12,16.22C15.26,15.39 14.11,14.59 12.91,13.8L14.74,12.61M7,3H17V4L16.94,4.5H7.06L7,4V3M7.68,6H16.32C16.08,6.34 15.8,6.69 15.42,7.06L14.91,7.5H9.07L8.58,7.06C8.2,6.69 7.92,6.34 7.68,6M9.09,16.5H14.93L15.42,16.94C15.8,17.31 16.08,17.66 16.32,18H7.68C7.92,17.66 8.2,17.31 8.58,16.94L9.09,16.5M7.06,19.5H16.94L17,20V21H7V20L7.06,19.5Z'
    ),
  },
  {
    id: 'health-microscope',
    name: 'Microscópio / Laboratório',
    category: 'Saúde',
    keywords: ['microscopio', 'laboratorio', 'analise', 'lamina', 'cultura'],
    source: 'Material',
    svg: mdiSvg(
      'M9.46,6.28L11.05,9C8.47,9.26 6.5,11.41 6.5,14A5,5 0 0,0 11.5,19C13.55,19 15.31,17.77 16.08,16H13.5V14H21.5V16H19.25C18.84,17.57 17.97,18.96 16.79,20H19.5V22H3.5V20H6.21C4.55,18.53 3.5,16.39 3.5,14C3.5,10.37 5.96,7.2 9.46,6.28M12.74,2.07L13.5,3.37L14.36,2.87L17.86,8.93L14.39,10.93L10.89,4.87L11.76,4.37L11,3.07L12.74,2.07Z'
    ),
  },
  {
    id: 'health-test-tube',
    name: 'Tubo de Coleta / Sangue',
    category: 'Saúde',
    keywords: ['tubo', 'ensaio', 'coleta', 'sangue', 'amostra'],
    source: 'Material',
    svg: mdiSvg(
      'M7,2V4H8V18A4,4 0 0,0 12,22A4,4 0 0,0 16,18V4H17V2H7M11,16C10.4,16 10,15.6 10,15C10,14.4 10.4,14 11,14C11.6,14 12,14.4 12,15C12,15.6 11.6,16 11,16M13,12C12.4,12 12,11.6 12,11C12,10.4 12.4,10 13,10C13.6,10 14,10.4 14,11C14,11.6 13.6,12 13,12M14,7H10V4H14V7Z'
    ),
  },
  {
    id: 'health-flask',
    name: 'Frasco Químico / Erlenmeyer',
    category: 'Saúde',
    keywords: ['frasco', 'quimica', 'manipulacao', 'reagente', 'dosagem'],
    source: 'Material',
    svg: mdiSvg(
      'M6,22A3,3 0 0,1 3,19C3,18.4 3.18,17.84 3.5,17.37L9,7.81V6A1,1 0 0,1 8,5V4A2,2 0 0,1 10,2H14A2,2 0 0,1 16,4V5A1,1 0 0,1 15,6V7.81L20.5,17.37C20.82,17.84 21,18.4 21,19A3,3 0 0,1 18,22H6M5,19A1,1 0 0,0 6,20H18A1,1 0 0,0 19,19C19,18.79 18.93,18.59 18.82,18.43L16.53,14.47L14,17L8.93,11.93L5.18,18.43C5.07,18.59 5,18.79 5,19M13,10A1,1 0 0,0 12,11A1,1 0 0,0 13,12A1,1 0 0,0 14,11A1,1 0 0,0 13,10Z'
    ),
  },
  {
    id: 'health-virus',
    name: 'Vírus / Imunidade',
    category: 'Saúde',
    keywords: ['virus', 'bacteria', 'patogeno', 'vacina', 'imunidade'],
    source: 'Material',
    svg: mdiSvg(
      'M19.82 14C20.13 14.45 20.66 14.75 21.25 14.75C22.22 14.75 23 13.97 23 13S22.22 11.25 21.25 11.25C20.66 11.25 20.13 11.55 19.82 12H19C19 10.43 18.5 9 17.6 7.81L18.94 6.47C19.5 6.57 20.07 6.41 20.5 6C21.17 5.31 21.17 4.2 20.5 3.5C19.81 2.83 18.7 2.83 18 3.5C17.59 3.93 17.43 4.5 17.53 5.06L16.19 6.4C15.27 5.71 14.19 5.25 13 5.08V3.68C13.45 3.37 13.75 2.84 13.75 2.25C13.75 1.28 12.97 .5 12 .5S10.25 1.28 10.25 2.25C10.25 2.84 10.55 3.37 11 3.68V5.08C10.1 5.21 9.26 5.5 8.5 5.94L7.39 4.35C7.58 3.83 7.53 3.23 7.19 2.75C6.63 1.96 5.54 1.76 4.75 2.32C3.96 2.87 3.76 3.96 4.32 4.75C4.66 5.24 5.2 5.5 5.75 5.5L6.93 7.18C6.5 7.61 6.16 8.09 5.87 8.62C5.25 8.38 4.5 8.5 4 9C3.33 9.7 3.33 10.8 4 11.5C4.29 11.77 4.64 11.93 5 12L5 12C5 12.54 5.07 13.06 5.18 13.56L3.87 13.91C3.45 13.56 2.87 13.41 2.29 13.56C1.36 13.81 .808 14.77 1.06 15.71C1.31 16.64 2.28 17.19 3.21 16.94C3.78 16.78 4.21 16.36 4.39 15.84L5.9 15.43C6.35 16.22 6.95 16.92 7.65 17.5L6.55 19.5C6 19.58 5.5 19.89 5.21 20.42C4.75 21.27 5.07 22.33 5.92 22.79C6.77 23.25 7.83 22.93 8.29 22.08C8.57 21.56 8.56 20.96 8.31 20.47L9.38 18.5C10.19 18.82 11.07 19 12 19C12.06 19 12.12 19 12.18 19C12.05 19.26 12 19.56 12 19.88C12.08 20.85 12.92 21.57 13.88 21.5S15.57 20.58 15.5 19.62C15.46 19.12 15.21 18.68 14.85 18.39C15.32 18.18 15.77 17.91 16.19 17.6L18.53 19.94C18.43 20.5 18.59 21.07 19 21.5C19.7 22.17 20.8 22.17 21.5 21.5S22.17 19.7 21.5 19C21.07 18.59 20.5 18.43 19.94 18.53L17.6 16.19C18.09 15.54 18.47 14.8 18.71 14H19.82M10.5 12C9.67 12 9 11.33 9 10.5S9.67 9 10.5 9 12 9.67 12 10.5 11.33 12 10.5 12M14 15C13.45 15 13 14.55 13 14C13 13.45 13.45 13 14 13S15 13.45 15 14C15 14.55 14.55 15 14 15Z'
    ),
  },
  {
    id: 'health-ambulance',
    name: 'Ambulância / Resgate',
    category: 'Saúde',
    keywords: ['ambulancia', 'resgate', 'socorro', 'samu', 'urgencia'],
    source: 'Material',
    svg: mdiSvg(
      'M18,18.5A1.5,1.5 0 0,0 19.5,17A1.5,1.5 0 0,0 18,15.5A1.5,1.5 0 0,0 16.5,17A1.5,1.5 0 0,0 18,18.5M19.5,9.5H17V12H21.46L19.5,9.5M6,18.5A1.5,1.5 0 0,0 7.5,17A1.5,1.5 0 0,0 6,15.5A1.5,1.5 0 0,0 4.5,17A1.5,1.5 0 0,0 6,18.5M20,8L23,12V17H21A3,3 0 0,1 18,20A3,3 0 0,1 15,17H9A3,3 0 0,1 6,20A3,3 0 0,1 3,17H1V6C1,4.89 1.89,4 3,4H17V8H20M8,6V9H5V11H8V14H10V11H13V9H10V6H8Z'
    ),
  },
  {
    id: 'health-hospital-bldg',
    name: 'Hospital / Clínica',
    category: 'Saúde',
    keywords: ['hospital', 'clinica', 'prontosocorro', 'consulta', 'medico'],
    source: 'Material',
    svg: mdiSvg(
      'M2,22V7A1,1 0 0,1 3,6H7V2H17V6H21A1,1 0 0,1 22,7V22H14V17H10V22H2M9,4V10H11V8H13V10H15V4H13V6H11V4H9M4,20H8V17H4V20M4,15H8V12H4V15M16,20H20V17H16V20M16,15H20V12H16V15M10,15H14V12H10V15Z'
    ),
  },
  {
    id: 'health-wheelchair',
    name: 'Acessibilidade / PCD',
    category: 'Saúde',
    keywords: ['cadeirante', 'pcd', 'acessibilidade', 'rampa', 'prioridade'],
    source: 'Material',
    svg: mdiSvg(
      'M14 16L15.32 17.76C14.32 19.68 12.31 21 10 21C6.69 21 4 18.31 4 15C4 12.57 5.46 10.5 7.55 9.55L7.76 11.72C6.71 12.44 6 13.63 6 15C6 17.21 7.79 19 10 19C11.86 19 13.41 17.72 13.86 16H14M19.55 16.11L18.3 16.73L15.5 13H10.91L10.71 11H14V9H10.5L10.2 6C11.21 5.88 12 5.04 12 4C12 2.9 11.11 2 10 2S8 2.9 8 4C8 4.03 8 4.07 8 4.1H8L9.1 15H14.5L17.7 19.27L20.45 17.9L19.55 16.11Z'
    ),
  },
  {
    id: 'health-pregnant',
    name: 'Gestante / Pré-natal',
    category: 'Saúde',
    keywords: ['gestante', 'gravida', 'maternidade', 'prenatal', 'obstetricia'],
    source: 'Material',
    svg: mdiSvg(
      'M9,4C9,2.89 9.89,2 11,2C12.11,2 13,2.89 13,4C13,5.11 12.11,6 11,6C9.89,6 9,5.11 9,4M16,13C16,11.66 15.17,10.5 14,10A3,3 0 0,0 11,7A3,3 0 0,0 8,10V17H10V22H13V17H16V13Z'
    ),
  },
  {
    id: 'health-cane',
    name: 'Idoso / Geriatria',
    category: 'Saúde',
    keywords: ['idoso', 'bengala', 'geriatria', 'terceiraidade', 'cuidado'],
    source: 'Material',
    svg: mdiSvg(
      'M18 12.24V22H17.06V12.24C17.06 12.09 17 12 16.93 11.89C16.84 11.8 16.74 11.76 16.62 11.76C16.47 11.76 16.36 11.8 16.27 11.89C16.18 12 16.14 12.1 16.14 12.24V13.16H15.23V12.5C14.53 12.33 13.9 12.04 13.35 11.63C12.8 11.22 12.34 10.74 11.96 10.19L11.61 11.39C11.5 11.81 11.5 12.24 11.5 12.68L11.5 13L11.5 13.33L13.35 15.94V22H11.5V17.34L9.82 15L9.65 18.25L6.86 22L5.38 20.87L7.77 17.64V12.68C7.77 12.15 7.82 11.63 7.91 11.11L8.25 9.54L6.86 10.32V13.63H5V9.23L10 6.4C10.29 6.26 10.59 6.18 10.91 6.18C11.23 6.18 11.54 6.27 11.83 6.44C12.15 6.62 12.39 6.88 12.57 7.23L13.31 8.8C13.6 9.38 14.04 9.87 14.64 10.26C15.23 10.65 15.89 10.85 16.62 10.85C17 10.85 17.32 11 17.6 11.24C17.88 11.5 18 11.83 18 12.24M12 2C13.11 2 14 2.9 14 4C14 5.11 13.11 6 12 6C10.9 6 10 5.11 10 4C10 2.9 10.9 2 12 2Z'
    ),
  },
  {
    id: 'health-scale-body',
    name: 'Balança Corporal / Peso',
    category: 'Saúde',
    keywords: ['balanca', 'peso', 'corporal', 'dieta', 'nutricao'],
    source: 'Material',
    svg: mdiSvg(
      'M5,2H19A2,2 0 0,1 21,4V20A2,2 0 0,1 19,22H5A2,2 0 0,1 3,20V4A2,2 0 0,1 5,2M12,4A4,4 0 0,0 8,8H11.26L10.85,5.23L12.9,8H16A4,4 0 0,0 12,4M5,10V20H19V10H5Z'
    ),
  },
  {
    id: 'health-sun-protection',
    name: 'Protetor Solar / FPS',
    category: 'Saúde',
    keywords: ['protetorsolar', 'fps', 'pele', 'dermatologia', 'sol'],
    source: 'Material',
    svg: mdiSvg(
      'M3.55 19.09L4.96 20.5L6.76 18.71L5.34 17.29M12 6C8.69 6 6 8.69 6 12S8.69 18 12 18 18 15.31 18 12C18 8.68 15.31 6 12 6M20 13H23V11H20M17.24 18.71L19.04 20.5L20.45 19.09L18.66 17.29M20.45 5L19.04 3.6L17.24 5.39L18.66 6.81M13 1H11V4H13M6.76 5.39L4.96 3.6L3.55 5L5.34 6.81L6.76 5.39M1 13H4V11H1M13 20H11V23H13'
    ),
  },
  {
    id: 'health-sprout',
    name: 'Fitoterápico / Natural',
    category: 'Saúde',
    keywords: ['fitoterapico', 'broto', 'plantas', 'ervas', 'natural'],
    source: 'Material',
    svg: mdiSvg(
      'M2,22V20C2,20 7,18 12,18C17,18 22,20 22,20V22H2M11.3,9.1C10.1,5.2 4,6.1 4,6.1C4,6.1 4.2,13.9 9.9,12.7C9.5,9.8 8,9 8,9C10.8,9 11,12.4 11,12.4V17C11.3,17 11.7,17 12,17C12.3,17 12.7,17 13,17V12.8C13,12.8 13,8.9 16,7.9C16,7.9 14,10.9 14,12.9C21,13.6 21,4 21,4C21,4 12.1,3 11.3,9.1Z'
    ),
  },
  {
    id: 'health-bottle-tonic',
    name: 'Frasco Cosmético / Loção',
    category: 'Saúde',
    keywords: ['cosmetico', 'frasco', 'locao', 'tonico', 'essencia'],
    source: 'Material',
    svg: mdiSvg(
      'M13 4H11L10 2H14L13 4M19 13V22H5V13C5 10.24 7.24 8 10 8V6H9V5H15V6H14V8C16.76 8 19 10.24 19 13M17 13C17 11.35 15.65 10 14 10H10C8.35 10 7 11.35 7 13V20H17V13Z'
    ),
  },
  {
    id: 'health-hand-care',
    name: 'Cuidados com as Mãos / Pele',
    category: 'Saúde',
    keywords: ['maos', 'hidratante', 'pele', 'manicure', 'cuidado'],
    source: 'Material',
    svg: mdiSvg(
      'M18.5 8C18.33 8 18.16 8 18 8.05V4.5C18 3.12 16.88 2 15.5 2C15.31 2 15.13 2 14.96 2.06C14.75 .89 13.73 0 12.5 0C11.44 0 10.54 .66 10.17 1.59C9.96 1.53 9.73 1.5 9.5 1.5C8.12 1.5 7 2.62 7 4V4.55C6.84 4.5 6.67 4.5 6.5 4.5C5.12 4.5 4 5.62 4 7V15.5C4 20.19 7.81 24 12.5 24S21 20.19 21 15.5V10.5C21 9.12 19.88 8 18.5 8M19 15.5C19 19.09 16.09 22 12.5 22S6 19.09 6 15.5V7C6 6.72 6.22 6.5 6.5 6.5S7 6.72 7 7V12H9V4C9 3.72 9.22 3.5 9.5 3.5S10 3.72 10 4V11H12V2.5C12 2.22 12.22 2 12.5 2S13 2.22 13 2.5V11H15V4.5C15 4.22 15.22 4 15.5 4S16 4.22 16 4.5V13.42C14.23 14.19 13 15.95 13 18H15C15 16.34 16.34 15 18 15V10.5C18 10.22 18.22 10 18.5 10S19 10.22 19 10.5V15.5Z'
    ),
  },
  {
    id: 'health-hair-dryer',
    name: 'Secador / Cabelos',
    category: 'Saúde',
    keywords: ['secador', 'cabelo', 'fios', 'cabeleireiro', 'barbearia'],
    source: 'Material',
    svg: mdiSvg(
      'M22 9A4.32 4.32 0 0 1 19.78 8.45A3.4 3.4 0 0 0 18 8V7A4.32 4.32 0 0 1 20.22 7.55A3.4 3.4 0 0 0 22 8M22 6A3.4 3.4 0 0 1 20.22 5.55A4.32 4.32 0 0 0 18 5V6A3.4 3.4 0 0 1 19.78 6.45A4.32 4.32 0 0 0 22 7M22 10A3.4 3.4 0 0 1 20.22 9.55A4.32 4.32 0 0 0 18 9V10A3.4 3.4 0 0 1 19.78 10.45A4.32 4.32 0 0 0 22 11M10 12.73A70.39 70.39 0 0 0 17 11V4S10.5 2 7.5 2A5.5 5.5 0 0 0 6.12 12.82L7 19H8A3 3 0 0 0 9.46 21.33A3.15 3.15 0 0 1 11 24H12A4.12 4.12 0 0 0 10.09 20.55C9.39 20 9 19.63 9 19H10M7.5 10A2.5 2.5 0 1 1 10 7.5A2.5 2.5 0 0 1 7.5 10Z'
    ),
  },
  {
    id: 'off-notebook',
    name: 'Caderno / Anotações',
    category: 'Escritório',
    keywords: ['caderno', 'bloco', 'anotacoes', 'espiral', 'atas'],
    source: 'Material',
    svg: mdiSvg(
      'M3,7V5H5V4C5,2.89 5.9,2 7,2H13V9L15.5,7.5L18,9V2H19C20.05,2 21,2.95 21,4V20C21,21.05 20.05,22 19,22H7C5.95,22 5,21.05 5,20V19H3V17H5V13H3V11H5V7H3M7,11H5V13H7V11M7,7V5H5V7H7M7,19V17H5V19H7Z'
    ),
  },
  {
    id: 'off-note',
    name: 'Lembrete / Post-it',
    category: 'Escritório',
    keywords: ['postit', 'recado', 'lembrete', 'aviso', 'nota'],
    source: 'Material',
    svg: mdiSvg('M14,10V4.5L19.5,10M5,3C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V9L15,3H5Z'),
  },
  {
    id: 'off-calendar-check',
    name: 'Prazo Confirmado / Agenda',
    category: 'Escritório',
    keywords: ['agenda', 'calendario', 'prazo', 'agendado', 'visto'],
    source: 'Material',
    svg: mdiSvg(
      'M19,19H5V8H19M19,3H18V1H16V3H8V1H6V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3M16.53,11.06L15.47,10L10.59,14.88L8.47,12.76L7.41,13.82L10.59,17L16.53,11.06Z'
    ),
  },
  {
    id: 'off-clock-alert',
    name: 'Prazo Urgente / Vencimento',
    category: 'Escritório',
    keywords: ['urgente', 'prazo', 'vencimento', 'horario', 'alerta'],
    source: 'Material',
    svg: mdiSvg(
      'M11 7V13L16.2 16.1L17 14.9L12.5 12.2V7H11M20 12V18H22V12H20M20 20V22H22V20H20M18 20C16.3 21.3 14.3 22 12 22C6.5 22 2 17.5 2 12S6.5 2 12 2C16.8 2 20.9 5.4 21.8 10H19.7C18.8 6.6 15.7 4 12 4C7.6 4 4 7.6 4 12S7.6 20 12 20C14.4 20 16.5 18.9 18 17.3V20Z'
    ),
  },
  {
    id: 'off-email',
    name: 'Correspondência / Carta',
    category: 'Escritório',
    keywords: ['email', 'envelope', 'carta', 'correio', 'remessa'],
    source: 'Material',
    svg: mdiSvg('M20,8L12,13L4,8V6L12,11L20,6M20,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6C22,4.89 21.1,4 20,4Z'),
  },
  {
    id: 'off-inbox',
    name: 'Caixa de Entrada / Recebidos',
    category: 'Escritório',
    keywords: ['inbox', 'recebidos', 'documentos', 'protocolo', 'entrada'],
    source: 'Material',
    svg: mdiSvg(
      'M19,15H15A3,3 0 0,1 12,18A3,3 0 0,1 9,15H5V5H19M19,3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3Z'
    ),
  },
  {
    id: 'off-tray-full',
    name: 'Bandeja de Documentos',
    category: 'Escritório',
    keywords: ['bandeja', 'processos', 'saida', 'pastas', 'mesa'],
    source: 'Material',
    svg: mdiSvg('M18 5H6V7H18M6 9H18V11H6M2 12H4V17H20V12H22V17A2 2 0 0 1 20 19H4A2 2 0 0 1 2 17M18 13H6V15H18Z'),
  },
  {
    id: 'off-file-remove',
    name: 'Descarte Sigiloso / Fragmentar',
    category: 'Escritório',
    keywords: ['fragmentar', 'sigiloso', 'descarte', 'lixo', 'destruir'],
    source: 'Material',
    svg: mdiSvg(
      'M22.54 21.12L20.41 19L22.54 16.88L21.12 15.46L19 17.59L16.88 15.46L15.46 16.88L17.59 19L15.46 21.12L16.88 22.54L19 20.41L21.12 22.54M6 2C4.89 2 4 2.9 4 4V20C4 21.11 4.89 22 6 22H13.81C13.45 21.38 13.2 20.7 13.08 20H6V4H13V9H18V13.08C18.33 13.03 18.67 13 19 13C19.34 13 19.67 13.03 20 13.08V8L14 2M8 12V14H16V12M8 16V18H13V16Z'
    ),
  },
  {
    id: 'off-draw',
    name: 'Assinatura / Rubrica',
    category: 'Escritório',
    keywords: ['assinatura', 'rubrica', 'contrato', 'firma', 'termo'],
    source: 'Material',
    svg: mdiSvg(
      'M9.75 20.85C11.53 20.15 11.14 18.22 10.24 17C9.35 15.75 8.12 14.89 6.88 14.06C6 13.5 5.19 12.8 4.54 12C4.26 11.67 3.69 11.06 4.27 10.94C4.86 10.82 5.88 11.4 6.4 11.62C7.31 12 8.21 12.44 9.05 12.96L10.06 11.26C8.5 10.23 6.5 9.32 4.64 9.05C3.58 8.89 2.46 9.11 2.1 10.26C1.78 11.25 2.29 12.25 2.87 13.03C4.24 14.86 6.37 15.74 7.96 17.32C8.3 17.65 8.71 18.04 8.91 18.5C9.12 18.94 9.07 18.97 8.6 18.97C7.36 18.97 5.81 18 4.8 17.36L3.79 19.06C5.32 20 7.88 21.47 9.75 20.85M20.84 5.25C21.06 5.03 21.06 4.67 20.84 4.46L19.54 3.16C19.33 2.95 18.97 2.95 18.76 3.16L17.74 4.18L19.82 6.26M11 10.92V13H13.08L19.23 6.85L17.15 4.77L11 10.92Z'
    ),
  },
  {
    id: 'off-pen-fancy',
    name: 'Lapiseira / Ponta Fina',
    category: 'Escritório',
    keywords: ['lapiseira', 'grafite', 'esboco', 'rascunho', 'edicao'],
    source: 'Material',
    svg: mdiSvg(
      'M16.84,2.73C16.45,2.73 16.07,2.88 15.77,3.17L13.65,5.29L18.95,10.6L21.07,8.5C21.67,7.89 21.67,6.94 21.07,6.36L17.9,3.17C17.6,2.88 17.22,2.73 16.84,2.73M12.94,6L4.84,14.11L7.4,14.39L7.58,16.68L9.86,16.85L10.15,19.41L18.25,11.3M4.25,15.04L2.5,21.73L9.2,19.94L8.96,17.78L6.65,17.61L6.47,15.29'
    ),
  },
  {
    id: 'off-marker',
    name: 'Marca-texto / Destaque',
    category: 'Escritório',
    keywords: ['marcatexto', 'caneta', 'destaque', 'amarelo', 'grifador'],
    source: 'Material',
    svg: mdiSvg(
      'M18.5,1.15C17.97,1.15 17.46,1.34 17.07,1.73L11.26,7.55L16.91,13.2L22.73,7.39C23.5,6.61 23.5,5.35 22.73,4.56L19.89,1.73C19.5,1.34 19,1.15 18.5,1.15M10.3,8.5L4.34,14.46C3.56,15.24 3.56,16.5 4.36,17.31C3.14,18.54 1.9,19.77 0.67,21H6.33L7.19,20.14C7.97,20.9 9.22,20.89 10,20.12L15.95,14.16'
    ),
  },
  {
    id: 'off-eraser',
    name: 'Borracha / Correção',
    category: 'Escritório',
    keywords: ['borracha', 'apagar', 'correcao', 'desenho', 'papelaria'],
    source: 'Material',
    svg: mdiSvg(
      'M16.24,3.56L21.19,8.5C21.97,9.29 21.97,10.55 21.19,11.34L12,20.53C10.44,22.09 7.91,22.09 6.34,20.53L2.81,17C2.03,16.21 2.03,14.95 2.81,14.16L13.41,3.56C14.2,2.78 15.46,2.78 16.24,3.56M4.22,15.58L7.76,19.11C8.54,19.9 9.8,19.9 10.59,19.11L14.12,15.58L9.17,10.63L4.22,15.58Z'
    ),
  },
  {
    id: 'off-pin',
    name: 'Alfinete / Mural',
    category: 'Escritório',
    keywords: ['alfinete', 'mural', 'cortica', 'fixado', 'aviso'],
    source: 'Material',
    svg: mdiSvg('M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12Z'),
  },
  {
    id: 'off-card-account',
    name: 'Crachá / Matrícula',
    category: 'Escritório',
    keywords: ['cracha', 'identificacao', 'matricula', 'funcionario', 'rfid'],
    source: 'Material',
    svg: mdiSvg(
      'M2,3H22C23.05,3 24,3.95 24,5V19C24,20.05 23.05,21 22,21H2C0.95,21 0,20.05 0,19V5C0,3.95 0.95,3 2,3M14,6V7H22V6H14M14,8V9H21.5L22,9V8H14M14,10V11H21V10H14M8,13.91C6,13.91 2,15 2,17V18H14V17C14,15 10,13.91 8,13.91M8,6A3,3 0 0,0 5,9A3,3 0 0,0 8,12A3,3 0 0,0 11,9A3,3 0 0,0 8,6Z'
    ),
  },
  {
    id: 'off-badge-account',
    name: 'Distintivo / Setor',
    category: 'Escritório',
    keywords: ['setor', 'departamento', 'distintivo', 'cargo', 'cracha'],
    source: 'Material',
    svg: mdiSvg(
      'M22,4H14V7H10V4H2A2,2 0 0,0 0,6V20A2,2 0 0,0 2,22H22A2,2 0 0,0 24,20V6A2,2 0 0,0 22,4M8,9A2,2 0 0,1 10,11A2,2 0 0,1 8,13A2,2 0 0,1 6,11A2,2 0 0,1 8,9M12,17H4V16C4,14.67 6.67,14 8,14C9.33,14 12,14.67 12,16V17M20,18H14V16H20V18M20,14H14V12H20V14M20,10H14V8H20V10M13,6H11V2H13V6Z'
    ),
  },
  {
    id: 'off-archive',
    name: 'Arquivo Morto / Caixa',
    category: 'Escritório',
    keywords: ['arquivo', 'caixa', 'fiscal', 'contabil', 'armazenamento'],
    source: 'Material',
    svg: mdiSvg('M3,3H21V7H3V3M4,8H20V21H4V8M9.5,11A0.5,0.5 0 0,0 9,11.5V13H15V11.5A0.5,0.5 0 0,0 14.5,11H9.5Z'),
  },
  {
    id: 'off-attachment',
    name: 'Anexo / Grampos',
    category: 'Escritório',
    keywords: ['anexo', 'grampo', 'papelaria', 'relatorio', 'folhas'],
    source: 'Material',
    svg: mdiSvg(
      'M7.5,18A5.5,5.5 0 0,1 2,12.5A5.5,5.5 0 0,1 7.5,7H18A4,4 0 0,1 22,11A4,4 0 0,1 18,15H9.5A2.5,2.5 0 0,1 7,12.5A2.5,2.5 0 0,1 9.5,10H17V11.5H9.5A1,1 0 0,0 8.5,12.5A1,1 0 0,0 9.5,13.5H18A2.5,2.5 0 0,0 20.5,11A2.5,2.5 0 0,0 18,8.5H7.5A4,4 0 0,0 3.5,12.5A4,4 0 0,0 7.5,16.5H17V18H7.5Z'
    ),
  },
  {
    id: 'off-clipboard-check',
    name: 'Prancheta / Checklist',
    category: 'Escritório',
    keywords: ['prancheta', 'checklist', 'vistoria', 'conferido', 'aprovado'],
    source: 'Material',
    svg: mdiSvg(
      'M10,17L6,13L7.41,11.59L10,14.17L16.59,7.58L18,9M12,3A1,1 0 0,1 13,4A1,1 0 0,1 12,5A1,1 0 0,1 11,4A1,1 0 0,1 12,3M19,3H14.82C14.4,1.84 13.3,1 12,1C10.7,1 9.6,1.84 9.18,3H5A2,2 0 0,0 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3Z'
    ),
  },
  {
    id: 'off-chart-bar',
    name: 'Gráfico de Barras / Vendas',
    category: 'Escritório',
    keywords: ['grafico', 'barras', 'relatorio', 'vendas', 'metricas'],
    source: 'Material',
    svg: mdiSvg('M22,21H2V3H4V19H6V10H10V19H12V6H16V19H18V14H22V21Z'),
  },
  {
    id: 'off-chart-pie',
    name: 'Gráfico de Pizza / Divisão',
    category: 'Escritório',
    keywords: ['grafico', 'pizza', 'porcentagem', 'divisao', 'financeiro'],
    source: 'Material',
    svg: mdiSvg(
      'M11,2V22C5.9,21.5 2,17.2 2,12C2,6.8 5.9,2.5 11,2M13,2V11H22C21.5,6.2 17.8,2.5 13,2M13,13V22C17.7,21.5 21.5,17.8 22,13H13Z'
    ),
  },
  {
    id: 'off-table',
    name: 'Tabela / Planilha',
    category: 'Escritório',
    keywords: ['tabela', 'planilha', 'linhas', 'colunas', 'dados'],
    source: 'Material',
    svg: mdiSvg(
      'M5,4H19A2,2 0 0,1 21,6V18A2,2 0 0,1 19,20H5A2,2 0 0,1 3,18V6A2,2 0 0,1 5,4M5,8V12H11V8H5M13,8V12H19V8H13M5,14V18H11V14H5M13,14V18H19V14H13Z'
    ),
  },
  {
    id: 'off-presentation',
    name: 'Apresentação / Reunião',
    category: 'Escritório',
    keywords: ['apresentacao', 'palestra', 'reuniao', 'quadro', 'treinamento'],
    source: 'Material',
    svg: mdiSvg('M2,3H10A2,2 0 0,1 12,1A2,2 0 0,1 14,3H22V5H21V16H15.25L17,22H15L13.25,16H10.75L9,22H7L8.75,16H3V5H2V3M5,5V14H19V5H5Z'),
  },
  {
    id: 'off-phone',
    name: 'Telefone Fixo / Ramal',
    category: 'Escritório',
    keywords: ['telefone', 'ramal', 'ligacao', 'contato', 'pabx'],
    source: 'Material',
    svg: mdiSvg(
      'M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z'
    ),
  },
  ...EXTRA_CURATED_ICONS,
])
