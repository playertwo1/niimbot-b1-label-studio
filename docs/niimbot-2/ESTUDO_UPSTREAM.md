# Estudo técnico — NIIMBOT B1 Studio 2.0
Data: 2026-12-14. Estado: análise estática, sem execução nem teste físico. Documento complementar à especificação mestre, não a substitui.

## Fontes primárias
- [vkolarik/niimbot-b1](https://github.com/vkolarik/niimbot-b1), MIT (2026 Niimbot B1 contributors): [README](https://github.com/vkolarik/niimbot-b1/blob/HEAD/README.md), [protocolo](https://github.com/vkolarik/niimbot-b1/blob/HEAD/docs/protocol.md), [cliente](https://github.com/vkolarik/niimbot-b1/blob/HEAD/niimbot_b1/printer.py), [transportes](https://github.com/vkolarik/niimbot-b1/blob/HEAD/niimbot_b1/transports.py), [RFID](https://github.com/vkolarik/niimbot-b1/blob/HEAD/docs/third-party-labels.md).
- [MultiMote/niimblue](https://github.com/MultiMote/niimblue), MIT (2024 MultiMote): [dependências](https://github.com/MultiMote/niimblue/blob/HEAD/package.json), [conector](https://github.com/MultiMote/niimblue/blob/HEAD/src/components/PrinterConnector.svelte), [preview](https://github.com/MultiMote/niimblue/blob/HEAD/src/components/dialogs/PrintPreview.svelte), [efeitos](https://github.com/MultiMote/niimblue/blob/HEAD/src/utils/post_process.ts), [Capacitor](https://github.com/MultiMote/niimblue/tree/HEAD/standalone-apps/capacitor).
- [NiimBlueLib](https://github.com/MultiMote/niimbluelib), MIT (2024 MultiMote), protocolo já usado pelo nosso app. [Wiki](https://printers.niim.blue).
- Fixar SHA de cada fonte consultada antes de implementar; HEAD é referência móvel. Preservar licença e copyright em cópias substanciais; registrar proveniência, dependências e licença de recursos/firmware separadamente.

## Diagnóstico do nosso projeto
React 18/TypeScript/Konva, IndexedDB/PWA, FastAPI relay opcional, launcher .NET portátil. Já possui edição HTML/canvas, CSV/lote, cesta, histórico, versões, backup, ícones, perfis de material e prévia de bitmap. O manifesto declara niimbluelib ^0.0.1-alpha.39; NiimBlue declara 0.49.1. Confirmar lockfile e API instalada; diferença não prova bug. printer-client.ts usa newPrintTask('B1'), printInit, printPage, waitForPageFinished, waitForFinished, printEnd; status contém conexão, nome e transporte. Não substituir sequência sem teste. label-renderer.ts já oferece threshold, Floyd–Steinberg, Atkinson e ordered por região e offsets; manter isso.

## Matriz de decisões
| Ideia | Fonte | Por que trazer | Por que não / limite | Decisão |
|---|---|---|---|---|
| Atualizar biblioteca | NiimBlue | evolução upstream, telemetria, protocolo | API incompatível e regressão | P0, spike primeiro |
| Telemetria/RFID somente leitura | Ambos | bateria, tampa, papel, diagnóstico e identificação | sensores/campos dependem do modelo; desconhecido não é zero | P0 |
| Progresso e lote | Ambos | diferencia envio de impressão, reduz falhas | relato de cópias consecutivas no firmware 6.19 exige validação | P0 |
| Cliente Python | vkolarik | transporte independente de navegador | dois motores, disputa de porta, segurança | P1, piloto opcional |
| Capacitor/BLE | NiimBlue | Android reaproveita React | permissões, ciclo de vida, isolamento de dados | P1 |
| PDF local, ZPL | NiimBlue | importar etiquetas existentes | rasterização, conversão externa, custo e privacidade | P2, PDF local primeiro |
| Ajustes de imagens | NiimBlue | contraste/brilho, JJN/Stucki opcionais | já temos 4 algoritmos, risco de danificar QR/textos | P2, somente região de imagem |
| Tipografia e snap inteiro | NiimBlue | nitidez térmica | regressão de layouts | P2, testar fixtures |
| Perfis por RFID | Ambos | reduz erro de material | dimensões/capacidade podem estar ausentes; não sobrescrever perfis | P0 |
| Firmware e rolo sem chip | vkolarik | hipótese de economia, direito a reparo | risco de brick, garantia, alvo único 6.01/6.19, restrição da spec | pesquisa somente, bloqueado |
| Fabric/Svelte/Tauri | NiimBlue | referência UX | reescrita e perda de compatibilidade | não trazer |
| ArUco, outras impressoras, duas cores | NiimBlue | casos específicos | escopo B1, hardware incompatível ou demanda desconhecida | adiar |

## Evidência e limites
O autor do vkolarik relata ~2 s/etiqueta e comportamento de papel sem RFID em hardware 6.01/firmware 6.19; não é benchmark nosso. A sequência B1PrintTask vem da NiimBlueLib; evitar duplicação. O NiimBlue demonstra estados de heartbeat, eventos send/print e leitura RFID em código, sem comprovar disponibilidade em nossa unidade. Nenhuma atualização, impressão ou firmware foi executado. A especificação mestre proíbe mudança de firmware e contorno de restrições RFID. Não modificar essa regra, não executar nem distribuir patch. Qualquer proposta posterior precisa de autorização explícita separada e revisão formal da spec.
