/**
 * Dicionário centralizado de textos e mensagens em Português do Brasil (pt-BR)
 * Requisito E16 - G9.1
 */

export const ptBR = {
  common: {
    save: 'Salvar',
    saving: 'Salvando…',
    saved: 'Salvo',
    cancel: 'Cancelar',
    delete: 'Excluir',
    close: 'Fechar',
    confirm: 'Confirmar',
    loading: 'Carregando…',
    error: 'Erro',
    revert: 'Reverter',
    clearSearch: 'Limpar busca',
  },
  header: {
    title: 'Niimbot Label Designer',
    labelSettings: 'Ajustes da Etiqueta',
    history: 'Histórico',
    backup: 'Backup',
    basket: 'Cesta',
    basketTitle: 'Cesta de impressão com múltiplos modelos',
    addToBasketTitle: 'Adicionar snapshot deste modelo à cesta de impressão',
    print: 'Imprimir',
    emptyWorkspace: 'Selecione um modelo no menu superior para abrir o editor',
    saveFile: 'Salvar arquivo',
    saveFileTitle: 'Salvar o modelo atual como arquivo JSON',
    exportPng: 'Exportar PNG',
    exportPngTitle: 'Exportar a etiqueta atual como imagem PNG (203 DPI)',
    versions: 'Versões',
    versionsTitle: 'Histórico de versões deste modelo',
    mode: 'Modo:',
    composeGpt: 'Compor etiqueta com ChatGPT',
    composeGptShort: 'IA',
    composeGptMobileLabel: 'IA: Compor etiqueta com ChatGPT',
    galleryButton: 'Galeria de Modelos',
    galleryButtonTitle: (savedCount: number, starterCount: number) =>
      `Abrir Galeria (${savedCount} salvos · ${starterCount} exemplos prontos)`,
    galleryMenuItem: (count: number) => `📂 Galeria de Modelos (${count})`,
    connectPrinterBle: 'Conectar impressora (BLE)',
    connectPrinterUsb: 'Conectar impressora (USB)',
    disconnectPrinter: 'Desconectar impressora',
    revertChanges: 'Reverter alterações',
    more: 'Mais',
    moreTitle: 'Mais opções',
    materials: 'Materiais',
    materialsTitle: 'Configurações de Materiais e Calibração',
    mobilePanelTitle: 'Ajustes e Propriedades',
    mobilePanelOpen: 'Painel',
    mobilePanelToggleTitle: 'Alternar painel lateral de propriedades e camadas',
    mobilePanelToggleLabel: 'Alternar painel lateral de propriedades e camadas',
  },
  tools: {
    select: { label: 'Selecionar', title: 'Selecionar (V)' },
    text: { label: 'Texto', title: 'Texto (T)' },
    rect: { label: 'Retângulo', title: 'Retângulo (R)' },
    circle: { label: 'Círculo', title: 'Círculo (C)' },
    line: { label: 'Linha', title: 'Linha (L)' },
    qr: { label: 'QR', title: 'QR Code (Q)' },
    barcode: { label: 'Cód. Barras', title: 'Código de Barras (B)' },
    image: { label: 'Imagem', title: 'Inserir Imagem (I)' },
    pdf: { label: 'PDF', title: 'Importar PDF' },
    icon: { label: 'Ícones', title: 'Biblioteca de Ícones' },
    delete: { label: 'Excluir', title: 'Excluir selecionado (Del)' },
  },
  canvasControls: {
    toolbarLabel: 'Controles do canvas',
    canvasRegionLabel: 'Área de trabalho da etiqueta',
    canvasKeyboardHint:
      'Use Enter ou Espaço para inserir a ferramenta ativa no centro. Use as setas para mover elementos selecionados ou deslocar a visualização quando o modo mão estiver ativo ou nada estiver selecionado. Segure Shift para passos maiores.',
    inlineTextEditLabel: 'Editar texto da etiqueta',
    undo: 'Desfazer',
    undoTitle: 'Desfazer (Ctrl+Z)',
    redo: 'Refazer',
    redoTitle: 'Refazer (Ctrl+Shift+Z)',
    panMode: 'Modo mão',
    panModeTitle: 'Mover visualização (Espaço + arrastar)',
    panLeft: 'Mover visualização para a esquerda',
    panRight: 'Mover visualização para a direita',
    panUp: 'Mover visualização para cima',
    panDown: 'Mover visualização para baixo',
    fitToView: 'Ajustar à tela',
    fitToViewTitle: 'Ajustar etiqueta à tela',
    zoomOut: 'Diminuir zoom',
    zoomOutTitle: 'Diminuir zoom',
    resetZoomLabel: (percent: number) => `${percent}% - Redefinir zoom para 100%`,
    resetZoomTitle: 'Redefinir zoom para 100%',
    zoomIn: 'Aumentar zoom',
    zoomInTitle: 'Aumentar zoom',
    insertAtCenter: {
      text: 'Inserir texto no centro',
      rect: 'Inserir retângulo no centro',
      circle: 'Inserir círculo no centro',
      line: 'Inserir linha no centro',
      qr: 'Inserir QR Code no centro',
      barcode: 'Inserir código de barras no centro',
    },
  },
  codePlacement: {
    qrTitle: 'Inserir QR Code',
    barcodeTitle: 'Inserir Código de Barras',
    contentLabel: 'Conteúdo',
    qrPlaceholder: '{{url}} ou texto do QR Code',
    barcodePlaceholder: '{{barcode}} ou código',
    insert: 'Inserir',
  },
  properties: {
    title: 'Propriedades',
    emptySelection: 'Selecione um elemento para editar as propriedades',
    multiSelectionTitle: (count: number) => `Propriedades (${count})`,
    multiSelectionHint: (count: number) =>
      `${count} elementos selecionados. Use o painel de alinhamento acima para alinhá-los.`,
    text: {
      title: 'Texto',
      content: 'Conteúdo',
      fontSize: 'Tamanho da fonte',
      fontFamily: 'Família da fonte',
      bold: 'Negrito',
      italic: 'Itálico',
      alignLeft: 'Esquerda',
      alignCenter: 'Centro',
      alignRight: 'Direita',
      heightMode: 'Altura',
      heightAuto: 'Auto',
      heightManual: 'Manual',
      valignTop: 'Topo',
      valignMiddle: 'Meio',
      valignBottom: 'Base',
      autoFitToggle: 'Ajustar fonte automaticamente',
      autoFitDescription: 'Reduz o tamanho da fonte quando valores longos do lote não cabem na caixa.',
      autoFitMinFontSize: 'Tamanho mínimo (px)',
      autoFitVariableHint: 'Este texto contém variáveis. Ative "Ajustar fonte automaticamente" acima para ajustar cada linha do lote.',
      insertDateToken: '+ Data / Hora',
      insertDateTokenAriaLabel: '+ Data / Hora - Inserir token dinâmico de data ou hora',
    },
    qrBarcode: {
      qrTitle: 'QR Code',
      barcodeTitle: 'Código de Barras',
      content: 'Conteúdo',
      errorCorrection: 'Correção de erro',
      wizardBtn: '📱 Assistente QR (URL, Wi-Fi, Contato)',
      barcodeFormat: 'Formato',
      showCaption: 'Exibir legenda legível',
      captionFontSize: 'Tamanho da fonte da legenda',
      barcodeEmptyError: 'Informe um conteúdo para o código de barras.',
      barcodeInvalidFormatError: (format: string) =>
        `Conteúdo inválido para o formato ${format}. O último código válido foi mantido.`,
    },
    transform: {
      title: 'Posição e Dimensões',
      rotation: 'Rotação °',
    },
    style: {
      title: 'Estilo e Cores',
      fill: 'Preenchimento',
      stroke: 'Contorno / Borda',
      strokeWidth: 'Espessura do traço',
    },
    line: {
      title: 'Linha',
      length: 'Comprimento',
      angle: 'Ângulo °',
      color: 'Cor',
      thickness: 'Espessura',
    },
    image: {
      ditherTitle: 'Meio-tom (Dithering)',
      algorithm: 'Algoritmo',
      threshold: 'Limiar de corte',
    },
  },
  variables: {
    title: 'Variáveis',
    btnImportCsv: 'Importar CSV',
    btnImportCsvShort: 'CSV',
    btnImportCsvTitle: 'Importar arquivo .csv ou .tsv (UTF-8 / Windows-1252)',
    csvPlaceholder: 'nome,codigo\nProduto A,001',
    delimiterConvertedTsv: 'Colagem tabulada (TSV) convertida para CSV.',
    delimiterConvertedSemicolon: 'Separador ";" convertido para CSV.',
    importSuccess: (rows: number, delimiterLabel?: string) =>
      delimiterLabel
        ? `CSV importado (${rows === 1 ? '1 linha' : `${rows} linhas`}, ${delimiterLabel}).`
        : `CSV importado (${rows === 1 ? '1 linha' : `${rows} linhas`}).`,
    importFailed: 'Não foi possível ler o arquivo CSV/TSV.',
    validationInvalidTimes: (rows: readonly number[]) =>
      rows.length === 1
        ? `$times inválido na linha ${rows[0]}`
        : `$times inválido nas linhas ${rows.join(', ')}`,
    validationColumnMismatch: (rows: readonly number[]) =>
      rows.length === 1
        ? `Colunas divergentes na linha ${rows[0]}`
        : `Colunas divergentes nas linhas ${rows.join(', ')}`,
    validationMissingPlaceholders: (names: readonly string[]) =>
      names.length === 1
        ? `Variável sem coluna: {{${names[0]}}}`
        : `Variáveis sem coluna: ${names.map((n) => `{{${n}}}`).join(', ')}`,
    addMissingColumns: '+ Adicionar colunas',
    countSummary: (varCount: number, rowCount: number) => {
      if (varCount === 0 && rowCount === 0) return '0'
      const parts: string[] = []
      if (varCount > 0) parts.push(varCount === 1 ? '1 var' : `${varCount} vars`)
      if (rowCount > 0) parts.push(rowCount === 1 ? '1 linha' : `${rowCount} linhas`)
      return parts.join(' · ')
    },
  },
  printer: {
    title: 'Impressora NIIMBOT B1',
    connected: 'Conectada',
    disconnected: 'Desconectada',
    connecting: 'Conectando…',
    reconnect: 'Reconectar',
    disconnect: 'Desconectar',
    disconnectedTitle: 'Impressora desconectada',
    connectedPrefix: 'Conectada:',
    connectInlineHint: 'Conecte para liberar o envio (não imprime automaticamente).',
    connectBleTitle: 'Conectar via Bluetooth Low Energy (BLE)',
    connectUsbTitle: 'Conectar via USB (Web Serial)',
    bleUnavailableInsecure: 'Bluetooth indisponível fora de HTTPS ou localhost. Abra em Chrome ou Edge com HTTPS/localhost.',
    usbUnavailableInsecure: 'USB/Serial indisponível fora de HTTPS ou localhost. Abra em Chrome ou Edge com HTTPS/localhost.',
    bleUnavailableBrowser: 'Bluetooth (Web Bluetooth) não é suportado neste navegador. Use Google Chrome ou Microsoft Edge.',
    usbUnavailableBrowser: 'USB/Serial (Web Serial) não é suportado neste navegador. Use Google Chrome ou Microsoft Edge no desktop.',
    noTransportInsecureNotice: 'Conexão direta com a impressora requer HTTPS ou localhost em Google Chrome ou Microsoft Edge.',
    noTransportBrowserNotice: 'Este navegador não suporta Web Bluetooth nem Web Serial. Use Google Chrome ou Microsoft Edge para conectar a NIIMBOT B1.',
    bleConnectionFailed: 'Falha na conexão Bluetooth (BLE).',
    serialConnectionFailed: 'Falha na conexão USB / Serial.',
    unknownDevice: 'Impressora desconhecida',
    detailsButtonAccessibleName: (deviceName: string, batteryPercent: number | null) =>
      batteryPercent !== null
        ? `${deviceName} ${batteryPercent}% - Detalhes da impressora e telemetria`
        : `${deviceName} - Detalhes da impressora e telemetria`,
    detailsTitle: 'Status da Impressora',
    healthOk: 'Sinal estável',
    heartbeatWarning: 'Sem resposta do heartbeat',
    heartbeatWarningDetail: (attempts: number) =>
      attempts > 1
        ? `A impressora não respondeu às últimas ${attempts} verificações. Reconecte antes de imprimir.`
        : 'A impressora não respondeu à verificação de status. Reconecte se o envio falhar.',
    batteryLabel: 'Bateria',
    batteryValue: (percent: number) => `${percent}%`,
    batteryUnknown: 'Indisponível',
    firmwareLabel: 'Firmware',
    hardwareLabel: 'Hardware',
    rfidSectionTitle: 'Rolo / Etiqueta RFID',
    rfidRefresh: 'Atualizar RFID',
    rfidRefreshing: 'Atualizando…',
    rfidRemaining: (remaining: number, total: number) => `${remaining} de ${total} restantes`,
    rfidUsed: (used: number) => `${used} usadas`,
    rfidConsumablesLabel: 'Tipo de mídia',
    rfidDetectedSizeLabel: 'Tamanho detectado',
    rfidApplySize: (widthMm: number, heightMm: number) => `Aplicar ${widthMm}×${heightMm} mm`,
    rfidNoTag: 'Nenhuma etiqueta RFID detectada. Dimensões manuais e impressão continuam disponíveis.',
    rfidReadFailed: 'Não foi possível ler os dados RFID agora. Você ainda pode ajustar manualmente e imprimir.',
    rfidAppliedToast: (name: string) => `Tamanho do rolo aplicado: ${name}.`,
    rfidAppliedGuardrailToast: (widthMm: number, heightMm: number) =>
      `Rolo ${widthMm}×${heightMm} mm aplicado. Revise o limite de 48 mm da cabeça B1 nos ajustes.`,
    consumablesTypes: {
      withGaps: 'Com espaço (Gap)',
      black: 'Marca preta',
      continuous: 'Contínuo',
      perforated: 'Perfurado',
      transparent: 'Transparente',
      pvcTag: 'Etiqueta PVC',
      blackMarkGap: 'Marca preta + espaço',
      heatShrinkTube: 'Tubo termoencolhível',
      unknown: 'Não identificado',
      other: (code: number) => `Tipo ${code}`,
    },
  },
  orientation: {
    landscape: 'Paisagem',
    portrait: 'Retrato',
  },
  mediaType: {
    label: 'Tipo de mídia / papel',
    shortLabel: 'Tipo de mídia',
    options: {
      1: 'Com espaço (Gap)',
      2: 'Marca preta (Black Mark)',
      5: 'Transparente',
    },
  },
  qrWizard: {
    title: 'Assistente de QR Code Guiado',
    readabilityAnalysisHeading: 'Análise de Leitura:',
  },
  materials: {
    title: 'Configurações de Materiais',
    subtitle: 'Densidade, alinhamento calibrado e histórico de testes por papel/material',
  },
  htmlEditor: {
    rendering: 'Renderizando…',
    editorLabel: 'Editor de código HTML da etiqueta',
  },
  iconModal: {
    curatedSearchLabel: 'Buscar ícones selecionados',
    librarySearchLabel: 'Buscar ícones da biblioteca',
  },
  frameModal: {
    framesSearchLabel: 'Buscar molduras',
    backgroundsSearchLabel: 'Buscar fundos',
  },
  printBasket: {
    title: 'Cesta com Vários Modelos',
    subtitle: 'Agrupe e imprima diferentes etiquetas no mesmo rolo com aprovação explícita.',
    profileLabel: 'Perfil',
    modelsLabel: 'Modelos',
    totalLabelsLabel: 'Total de etiquetas',
    remainingLabel: 'Restantes',
    completedLabel: 'Impressos',
    failedLabel: 'Falharam',
    batchCompletedLabel: 'Lote concluído',
    formatModelCount: (count: number) => (count === 1 ? '1 modelo' : `${count} modelos`),
    formatLabelCount: (count: number) => (count === 1 ? '1 etiqueta' : `${count} etiquetas`),
    clearAll: 'Limpar Cesta',
    clearCompleted: 'Limpar Impressos',
    reprintAll: 'Reimprimir Tudo',
    reprintItem: 'Reimprimir',
    reprintItemAriaLabel: (templateName: string) => `Reimprimir ${templateName}`,
    reprintItemTitle: 'Voltar para pendente para ajustar e reimprimir',
    close: 'Fechar',
    printing: 'Imprimindo cesta…',
    allPrintedButton: 'Tudo Impresso',
    printButton: (labels: number) =>
      `Imprimir Cesta (${labels === 1 ? '1 etiqueta' : `${labels} etiquetas`})`,
    resumeButton: (labels: number) =>
      `Retomar (${labels === 1 ? '1 etiqueta' : `${labels} etiquetas`})`,
    confirmPrintTitle: '⚠️ Confirmar Impressão da Cesta',
    confirmPrintAction: 'Confirmar e Imprimir',
    confirmResumeTitle: '⚠️ Retomar Impressão da Cesta',
    confirmResumeAction: 'Confirmar e Retomar',
    confirmSkippedCompletedNotice: (completedItems: number, completedLabels: number) => {
      const labelsText = completedLabels === 1 ? '1 etiqueta' : `${completedLabels} etiquetas`
      return completedItems === 1
        ? `1 modelo já impresso (${labelsText}) será ignorado e não será reimpresso.`
        : `${completedItems} modelos já impressos (${labelsText}) serão ignorados e não serão reimpressos.`
    },
    confirmClearTitle: 'Limpar Cesta de Impressão',
    confirmClearMessage: 'Deseja limpar todos os modelos da cesta de impressão?',
    interruptedError: (templateName: string, reason: string) =>
      `Envio interrompido na etiqueta "${templateName}": ${reason}. As etiquetas seguintes não foram enviadas.`,
    progressBarAriaLabel: 'Progresso da impressão da cesta',
    itemProgress: (current: number, total: number, templateName: string) =>
      `Modelo ${current} de ${total} · ${templateName}`,
    printCancelledNotice: (completedItems: number, totalItems: number) =>
      completedItems > 0
        ? `Impressão da cesta cancelada após ${completedItems} de ${totalItems} ${totalItems === 1 ? 'modelo' : 'modelos'}. Os itens restantes podem ser retomados.`
        : 'Impressão da cesta cancelada pelo usuário. Os itens pendentes podem ser retomados.',
  },
  printDialog: {
    previewNotReady: 'Aguarde a prévia exata da etiqueta antes de confirmar o envio',
    printFailed: 'Falha na impressão',
    previewRenderFailed: 'Não foi possível renderizar esta prévia.',
    rowRenderFailed: 'Não foi possível renderizar esta linha.',
    batchPreviewRequired: 'As linhas selecionadas precisam de uma prévia renderizada antes da impressão.',
    batchRowRenderFailed: (row: number) => `Não foi possível renderizar a linha ${row}.`,
    batchPrintUnavailable: 'A impressão em lote não está disponível para esta revisão.',
    batchRowMissingBitmap: (row: number) =>
      `A linha ${row} não possui prévia revisada; nenhuma etiqueta foi enviada.`,
    batchRowInvalidBitmap: (row: number) =>
      `A prévia da linha ${row} é inválida; nenhuma etiqueta foi enviada.`,
    cancelling: 'Cancelando…',
    cancellingStatus: 'Cancelando impressão…',
    sendingData: 'Enviando dados…',
    printingLabel: 'Imprimindo…',
    printingCopy: (page: number, total: number) => `Imprimindo cópia ${page} de ${total}…`,
    batchRowProgress: (row: number, total: number) => `Linha ${row} de ${total}`,
    copiesPerRow: 'Cópias por linha',
    timesFromCsvHint: '× $times do CSV',
    skipCopyBadge: '0× · ignorar',
    batchSummary: (selectedRows: number, totalRows: number, totalLabels: number) => {
      const rowsLabel = totalRows === 1 ? 'linha selecionada' : 'linhas selecionadas'
      const labelsLabel = totalLabels === 1 ? '1 etiqueta no total' : `${totalLabels} etiquetas no total`
      return `${selectedRows} de ${totalRows} ${rowsLabel} · ${labelsLabel}`
    },
    printBatchButton: (totalLabels: number) =>
      totalLabels === 1 ? 'Imprimir 1 etiqueta' : `Imprimir ${totalLabels} etiquetas`,
    invalidTimesWarning: (rows: readonly number[]) =>
      rows.length === 1
        ? `Valor inválido na coluna $times na linha ${rows[0]}; usando 1 cópia por padrão.`
        : `Valor inválido na coluna $times nas linhas ${rows.join(', ')}; usando 1 cópia por padrão.`,
    printCancelled: 'Impressão cancelada pelo usuário.',
    batchPrintCancelled: (completed: number, total: number) =>
      completed > 0
        ? `Impressão em lote cancelada após ${completed} de ${total} etiqueta(s).`
        : 'Impressão em lote cancelada pelo usuário.',
    labelTypeRfidBadge: 'RFID',
    rfidSizeMismatchWarning: (
      templateWidthMm: number,
      templateHeightMm: number,
      rfidWidthMm: number,
      rfidHeightMm: number,
      isNonSimpleProfile: boolean,
    ) =>
      isNonSimpleProfile
        ? `O rolo RFID detectado mede ${rfidWidthMm}×${rfidHeightMm} mm, mas este modelo usa um perfil composto de ${templateWidthMm}×${templateHeightMm} mm. Confira o rolo antes de imprimir.`
        : `O rolo RFID detectado mede ${rfidWidthMm}×${rfidHeightMm} mm, mas o perfil do modelo é ${templateWidthMm}×${templateHeightMm} mm.`,
    rfidInsufficientSupplyWarning: (requestedLabels: number, remainingLabels: number) =>
      remainingLabels === 0
        ? `O rolo RFID indica 0 etiquetas restantes, mas o trabalho solicita ${requestedLabels} ${requestedLabels === 1 ? 'etiqueta' : 'etiquetas'}.`
        : `O trabalho solicita ${requestedLabels} ${requestedLabels === 1 ? 'etiqueta' : 'etiquetas'}, mas o rolo RFID indica apenas ${remainingLabels} ${remainingLabels === 1 ? 'restante' : 'restantes'}.`,
    rfidApplyInlineAction: (widthMm: number, heightMm: number) =>
      `Aplicar tamanho do rolo (${widthMm}×${heightMm} mm)`,
  },
  history: {
    title: 'Histórico de Impressão',
    reprint: 'Reimprimir',
    reprintSavedImage: 'Reimprimir imagem salva',
    reprintUnavailable: 'Reimpressão indisponível',
    deletedTemplate: 'Modelo excluído',
    unnamedTemplate: 'Modelo sem nome',
    retry: 'Tentar novamente',
    reprintSource: 'Histórico de impressão',
    moreFields: (count: number) => (count === 1 ? '+1 campo' : `+${count} campos`),
    loadMore: (remaining: number) => `Carregar mais (${remaining} restantes)`,
    noJobs: 'Nenhuma impressão registrada ainda.',
    noImg: 'sem imagem',
  },
  layerPanel: {
    title: 'Camadas',
    empty: 'Nenhum objeto na etiqueta.',
    moveToFront: 'Trazer para frente',
    moveUp: 'Mover para cima',
    moveDown: 'Mover para baixo',
    moveToBack: 'Enviar para trás',
    toggleSelection: (label: string) => `Selecionar camada ${label}`,
  },
  labelSettings: {
    title: 'Configurações da Etiqueta',
    profile: 'Perfil do Papel',
    customPresetsGroup: 'Predefinições personalizadas',
    customSizeOption: 'Tamanho personalizado (mm)…',
    customWidthMm: 'Largura (mm)',
    customHeightMm: 'Altura (mm)',
    printDirection: 'Direção de impressão',
    printDirectionTop: 'Topo',
    printDirectionLeft: 'Esquerda',
    presetNamePlaceholder: 'Ex.: 40×20 mm Envio',
    saveAsPreset: 'Salvar predefinição',
    deletePreset: 'Excluir predefinição',
    customDimensionsRangeError: (minMm: number, maxMm: number) =>
      `Informe dimensões entre ${minMm} mm e ${maxMm} mm.`,
    presetSavedNotice: (name: string) => `Predefinição "${name}" salva.`,
    presetDeletedNotice: (name: string) => `Predefinição "${name}" excluída.`,
    presetDirectionUpdatedNotice: (name: string, directionLabel: string) =>
      `Direção da predefinição "${name}" alterada para ${directionLabel}.`,
    rfidDetectedTitle: 'Rolo detectado via RFID',
    rfidDetectedDimensions: (widthMm: number, heightMm: number) => `${widthMm}×${heightMm} mm`,
    rfidApplyButton: (widthMm: number, heightMm: number) => `Aplicar ${widthMm}×${heightMm} mm`,
    rfidAppliedMatchedNotice: (name: string) => `Perfil "${name}" selecionado a partir do rolo RFID.`,
    rfidAppliedCustomNotice: (widthMm: number, heightMm: number) =>
      `Tamanho personalizado ${widthMm}×${heightMm} mm aplicado a partir do rolo RFID.`,
    rfidNoTagNotice: 'Rolo sem etiqueta RFID detectada. Selecione o perfil ou digite as dimensões manualmente.',
    orientation: 'Orientação de exibição',
    cornerStyle: 'Estilo dos cantos',
    cornerRounded: 'Arredondado',
    cornerRect: 'Retangular',
    defaultDensity: 'Densidade padrão (1-5)',
  },
  align: {
    alignSelection: 'Alinhar seleção',
    distributeSelection: 'Distribuir seleção',
    alignToDoc: 'Alinhar ao Documento',
    left: 'Alinhar à esquerda',
    centerH: 'Centralizar horizontalmente',
    right: 'Alinhar à direita',
    top: 'Alinhar ao topo',
    middleV: 'Centralizar verticalmente',
    bottom: 'Alinhar à base',
    distributeH: 'Distribuir horizontalmente',
    distributeV: 'Distribuir verticalmente',
  },
  templateDropdown: {
    loading: 'Carregando…',
    selectTemplate: 'Selecionar modelo',
    clickToCopy: 'Clique para copiar o ID',
    copied: 'copiado!',
    templateIdLabel: 'ID do modelo',
    copyTemplateId: 'Copiar ID do modelo',
    openGallery: 'Galeria de Modelos',
    galleryCount: (count: number) => `${count} modelos`,
    searchPlaceholder: 'Filtrar modelos por nome ou categoria…',
    noSearchResults: 'Nenhum modelo encontrado para esta busca.',
    noTemplates: 'Nenhum modelo salvo.',
    export: 'Exportar modelo',
    rename: 'Renomear modelo',
    delete: 'Excluir modelo',
    newTemplate: '+ Novo Modelo',
    importTemplate: '↑ Importar Modelo',
    modalNewTitle: 'Novo Modelo',
    modalDeleteTitle: 'Excluir Modelo',
    modalRenameTitle: 'Renomear Modelo',
    nameLabel: 'Nome do modelo',
    profileLabel: 'Perfil da etiqueta',
    modeLabel: 'Modo',
    deleting: 'Excluindo…',
    createFailed: 'Não foi possível criar o modelo.',
    deleteFailed: 'Não foi possível excluir o modelo.',
    importInvalidFile: 'Arquivo de modelo inválido: campos obrigatórios ausentes.',
    importFailed: 'Falha ao importar o modelo. Verifique se o arquivo JSON é válido.',
  },
  bitmapPreview: {
    title: 'Prévia do Bitmap',
    exportPng: 'Exportar PNG',
    exportPngTitle: 'Baixar a prévia 1-bit da etiqueta em resolução nativa (203 DPI)',
    exportPngLabel: 'Exportar etiqueta como imagem PNG',
  },
  templateGallery: {
    sourceFilterLabel: 'Origem dos modelos',
    sourceAll: 'Todos',
    sourceSaved: 'Meus modelos',
    sourceStarters: 'Exemplos prontos',
    newModelsSummary: (count: number) => `✨ ${count} Novos Modelos`,
    deleteConfirmMessage: (name: string) =>
      `Deseja excluir permanentemente o modelo "${name}"? Esta ação não pode ser desfeita.`,
  },
  emptyWorkspace: {
    loading: 'Carregando modelos…',
    title: 'Comece sua primeira etiqueta',
    subtitle: 'Escolha um modelo pronto, crie uma etiqueta rápida ou inicie um modelo em branco para a Niimbot B1.',
    savedTitle: 'Nenhum modelo aberto',
    savedSubtitle: 'Abra um modelo salvo abaixo ou comece uma nova etiqueta para a Niimbot B1.',
    savedListTitle: 'Modelos salvos',
    exploreGallery: (count: number) => `Explorar Modelos Prontos (${count})`,
    quickLabel: 'Criar etiqueta rápida',
    blankTemplate: 'Novo modelo em branco (50×30 mm)',
    blankTemplateDefaultName: 'Nova Etiqueta 50×30',
    creatingBlank: 'Criando modelo…',
    backupPrompt: 'Já possui modelos salvos?',
    restoreBackup: 'Restaurar backup',
  },
  messages: {
    printSuccess: (qty: number, device: string) => `Impressão concluída: ${qty} etiqueta(s) em ${device}.`,
    batchPrintSuccess: (total: number, device: string) => `Lote concluído: ${total} etiqueta(s) impressa(s) em ${device}.`,
    printCancelled: 'Impressão cancelada.',
    batchPrintCancelled: (completed: number, total: number) =>
      completed > 0
        ? `Lote cancelado após ${completed} de ${total} etiqueta(s).`
        : 'Impressão em lote cancelada.',
    incompatibleMaterial: (currentProfile: string, newProfile: string) =>
      `Material incompatível: a cesta contém itens para perfil "${currentProfile}", mas o modelo usa "${newProfile}".`,
    incompatibleOrientation: (currentOrientation: string, newOrientation: string) =>
      `Orientação incompatível: a cesta contém modelos com orientação "${currentOrientation}", mas o modelo selecionado usa "${newOrientation}".`,
    incompatibleMediaType: (currentMediaType: string, newMediaType: string) =>
      `Tipo de mídia incompatível: a cesta contém modelos para "${currentMediaType}", mas o modelo selecionado usa "${newMediaType}".`,
    incompatibleBasketFallback: 'Material incompatível com a cesta atual.',
    modeSwitchToHtml: 'Alternar para o modo HTML não transfere os elementos do Canvas.',
    modeSwitchToCanvas: 'Alternar para o modo Canvas não transfere o conteúdo HTML.',
    saveFailed: 'Não foi possível salvar o modelo.',
    loadFailed: 'Não foi possível carregar os modelos.',
    renameFailed: 'Não foi possível renomear o modelo.',
    jsonFileDescription: 'Arquivo JSON',
    templateFileSaved: 'Arquivo do modelo salvo.',
    templateFileDownloadStarted:
      'Download iniciado. A pasta de destino é controlada pelas configurações do navegador.',
    saveTemplateFileFailed: 'Não foi possível salvar o arquivo do modelo.',
    pngFileDescription: 'Imagem PNG',
    labelPngSaved: 'Imagem PNG da etiqueta salva.',
    labelPngDownloadStarted:
      'Download da imagem PNG iniciado. A pasta de destino é controlada pelas configurações do navegador.',
    exportLabelPngFailed: 'Não foi possível exportar a imagem PNG da etiqueta.',
    noReviewedContent: 'Nenhum conteúdo de etiqueta revisado está disponível.',
    invalidReviewedBitmap: 'O bitmap revisado não corresponde às suas dimensões.',
    reviewedTemplateUnavailable: 'O modelo revisado não está mais disponível.',
    selectAtLeastOneRow: 'Selecione pelo menos uma linha revisada.',
    invalidBatchBitmap: 'Um bitmap revisado do lote é inválido; nenhuma etiqueta foi enviada.',
    canvasNotReadyForPreview: 'O editor da etiqueta ainda não está pronto para gerar a prévia de impressão.',
    remotePrintEmptyRows: 'A solicitação remota de impressão não contém linhas para revisão.',
    remotePrintUnknownTemplate: (id: string) =>
      `A solicitação remota de impressão referencia um modelo desconhecido (${id}).`,
    remotePrintTemplateSwitched:
      'Modelo alternado por solicitação remota de impressão; revise antes de imprimir.',
    remotePrintPrepareFailed: 'Não foi possível preparar a revisão da impressão remota.',
    remoteBitmapInvalidBase64: 'O bitmap remoto recebido possui base64 inválido.',
    remoteBitmapSizeMismatch: (actual: number, expected: number) =>
      `O bitmap remoto tem ${actual} bytes, mas eram esperados ${expected} (1 byte por pixel).`,
    remoteBitmapSelectTemplate: 'Selecione um modelo antes de revisar um bitmap remoto.',
  },
  errors: {
    unexpected: 'Ocorreu um erro inesperado. Tente novamente.',
    networkFailed: 'Falha de comunicação. Verifique a conexão e tente novamente.',
    printer: {
      bluetoothConnectionSuperseded:
        'A conexão Bluetooth foi substituída por uma nova tentativa de conexão.',
      serialConnectionSuperseded:
        'A conexão USB/Serial foi substituída por uma nova tentativa de conexão.',
      notConnected:
        'Impressora desconectada. Conecte a NIIMBOT B1 via Bluetooth ou USB/Serial antes de imprimir.',
      printWidthExceeded: (widthDots: number, maxWidthDots: number) =>
        `A largura da etiqueta (${widthDots} pontos) excede o limite de ${maxWidthDots} pontos da NIIMBOT B1.`,
      printWidthExceededGeneric:
        'A largura da etiqueta excede o limite suportado pela NIIMBOT B1.',
      deviceSelectionCancelled: 'Seleção de dispositivo cancelada.',
      connectionLost: 'Conexão com a impressora perdida. Reconecte e tente novamente.',
      printCancelled: 'Impressão cancelada pelo usuário.',
      insecureContext:
        'A conexão com a impressora exige um endereço seguro (HTTPS ou localhost). Abra o app no Google Chrome ou Microsoft Edge via HTTPS ou localhost.',
      bluetoothUnsupported:
        'Web Bluetooth não é suportado neste navegador. Use Google Chrome ou Microsoft Edge em HTTPS ou localhost.',
      serialUnsupported:
        'Web Serial (USB) não é suportado neste navegador. Use Google Chrome ou Microsoft Edge no desktop em HTTPS ou localhost.',
      securityError:
        'Acesso bloqueado por segurança do navegador. Verifique se o site está em HTTPS ou localhost no Google Chrome ou Microsoft Edge e tente novamente.',
      permissionDenied:
        'Permissão de acesso à impressora negada ou cancelada pelo navegador. Autorize o dispositivo e tente novamente.',
      deviceNotFound:
        'Nenhuma impressora NIIMBOT B1 foi selecionada ou encontrada. Ligue a impressora, aproxime-a e tente novamente.',
      transportNetworkError:
        'Falha de comunicação com a impressora. Verifique se a NIIMBOT B1 está ligada, próxima ou com o cabo USB conectado e tente reconectar.',
    },
  },
  lazyModal: {
    errorTitle: 'Erro ao carregar recurso',
    errorMessage: 'Não foi possível carregar esta janela. Verifique sua conexão e tente novamente.',
    retry: 'Tentar novamente',
  },
  pdfImport: {
    title: 'Importar PDF',
    loadingModal: 'Carregando importador de PDF…',
    loadingDocument: 'Carregando PDF…',
    renderingPage: 'Renderizando página…',
    selectFile: 'Selecionar arquivo PDF',
    changeFile: 'Trocar arquivo',
    dropHint: 'Arraste um arquivo .pdf aqui ou clique para selecionar',
    dropSubHint: 'Processamento local no navegador · Nenhum arquivo é enviado ao servidor',
    previousPage: 'Anterior',
    nextPage: 'Próxima',
    pageOf: (current: number, total: number) => `Página ${current} de ${total}`,
    fitLabel: 'Ajuste',
    fitOptions: {
      fit: 'Ajustar à etiqueta',
      fill: 'Preencher',
      freeCrop: 'Recorte livre',
    },
    orientationLabel: 'Orientação',
    rotate90: 'Girar 90°',
    contrastLabel: 'Contraste térmico',
    contrastOptions: {
      textBarcode: 'Texto e código de barras',
      photoHalftone: 'Foto / meio-tom',
    },
    cropReset: 'Redefinir recorte',
    cropHint: 'Arraste a moldura azul para escolher a área de recorte',
    cropRegionLabel: 'Área de recorte do PDF',
    outputSummary: (w: number, h: number) => `Saída: ${w}×${h}px · 203 DPI`,
    insertButton: 'Inserir na etiqueta',
    insertingButton: 'Inserindo…',
    previewLabel: (page: number) => `Prévia da página ${page} do PDF`,
    errors: {
      notPdf: 'Selecione um arquivo PDF válido (.pdf).',
      fileTooLarge: (maxMb: number) =>
        `O arquivo PDF excede o limite de ${maxMb} MB. Reduza o tamanho do arquivo ou divida em páginas menores.`,
      emptyFile: 'O arquivo PDF está vazio. Selecione outro arquivo.',
      passwordProtected:
        'Este PDF está protegido por senha. Remova a proteção do arquivo e tente importar novamente.',
      invalidPdf:
        'Não foi possível abrir o PDF. O arquivo pode estar corrompido ou em um formato inválido.',
      noPages: 'O documento PDF não possui páginas válidas para importação.',
      renderFailed:
        'Não foi possível renderizar esta página do PDF. Tente outra página ou outro arquivo.',
      unknown:
        'Não foi possível importar o arquivo PDF. Verifique o arquivo e tente novamente.',
    },
  },
  confirmDialogs: {
    revertTemplate: {
      title: 'Reverter alterações',
      message: 'Deseja descartar as alterações não salvas e voltar para a última versão salva?',
      confirm: 'Reverter',
    },
    restoreVersion: {
      title: 'Restaurar versão',
      message: (versionNumber: number) =>
        `Deseja restaurar a versão ${versionNumber}? O estado atual será salvo como uma nova versão de histórico antes da troca.`,
      confirm: 'Restaurar',
    },
    deleteVersion: {
      title: 'Excluir versão',
      message: (versionNumber: number) =>
        `Excluir permanentemente o registro da versão ${versionNumber}? Esta ação não pode ser desfeita.`,
      confirm: 'Excluir',
    },
    deleteMaterial: {
      title: 'Excluir material',
      message: (name: string) => `Deseja excluir a configuração de material "${name}"?`,
      confirm: 'Excluir',
    },
    deletePersonalIcon: {
      title: 'Excluir ícone pessoal',
      message: (name: string) =>
        `Excluir “${name}” da biblioteca pessoal? Etiquetas que já usam o ícone mantêm sua própria imagem.`,
      confirm: 'Excluir',
    },
    deleteCustomPreset: {
      title: 'Excluir predefinição',
      message: (name: string) =>
        `Excluir permanentemente a predefinição "${name}"? Esta ação não pode ser desfeita e modelos que usam esta predefinição voltarão para 50×30 mm.`,
      confirm: 'Excluir',
    },
  },
  documentTitle: {
    home: 'Editor de Etiquetas Niimbot',
    editor: (templateName: string) => `${templateName} — Editor de Etiquetas Niimbot`,
    preview: (templateName?: string) =>
      templateName
        ? `Prévia: ${templateName} — Editor de Etiquetas Niimbot`
        : 'Prévia — Editor de Etiquetas Niimbot',
    print: (templateName?: string) =>
      templateName
        ? `Imprimir: ${templateName} — Editor de Etiquetas Niimbot`
        : 'Imprimir — Editor de Etiquetas Niimbot',
  },
} as const
