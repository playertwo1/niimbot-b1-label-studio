# R10 — Roteiro de UAT paralelo TS / Rust (NIIMBOT B1)

**Estado:** roteiro escrito; **UAT físico ainda não executado**. Nenhum passo abaixo está marcado como passado.

**Base do app Rust:** `rust/r7-parity` @ `0dc3f74` (E1/E2/E3). Empacotamento Windows e CI são frentes paralelas (`rust/r10-packaging`, `rust/r10-windows-ci`); este roteiro não as substitui.

**Oráculos:** app TypeScript (`frontend/` + `backend/` + `launcher`) e binário `label-app` (egui). Impressão só com ação explícita do dono no diálogo de revisão.

---

## Quem faz o quê

| Papel | Faz | Não faz |
| --- | --- | --- |
| **Dono + B1** | Liga a impressora, escolhe papel, confirma cada envio, compara etiqueta impressa, exporta backup IndexedDB | Commitar JSON real, apagar o app TS |
| **Operador de UAT** (dono ou builder na máquina do dono) | Preenche a coluna Resultado; tira foto da etiqueta se o dono autorizar (fora do git) | Enviar pacotes sem o clique de confirmar |
| **Raia / builder** | Mantém este roteiro; não imprime sozinha | Inventar PASS de hardware |
| **Golfinho** | Audita se o roteiro é objetivo e se o relatório não mente sobre evidência | Executar o UAT no lugar do dono |

Passos com **[DONO]** exigem o dono. Passos com **[B1]** exigem a impressora física ligada. Passos **[OFFLINE]** não falam com a B1.

---

## Pré-condições (não são aceite)

1. [DONO] B1 com papel conhecido (gaps / black mark / transparente — anotar qual).
2. [DONO] Cabo USB **ou** BLE já pareado no Windows; anotar o transporte usado.
3. App TS rodando em loopback (`127.0.0.1`) a partir do `launcher` habitual do dono.
4. App Rust: `cargo run -p label-app --release --manifest-path rust/Cargo.toml` **ou** o instalador da frente de empacotamento, quando existir. Banco Rust em diretório temporário (`--db` se disponível) para não misturar com dados reais até o checklist de backup.
5. Relay **desligado** nos dois lados no início da sessão (Rust: E1 — sempre inicia off).
6. Nenhuma etiqueta de produção do dono neste primeiro passe — usar starters + um modelo de teste.

---

## Como registrar

Para cada caso: `PASS` / `FAIL` / `BLOQUEADO` / `NÃO RODADO`.  
`PASS` exige o critério da coluna **Aceite** e, nos casos [B1], foto ou nota do dono (“etiqueta legível, mesmo conteúdo que o TS”).  
Dois apps no mesmo papel, mesma densidade, mesmas cópias.

Densidade padrão de comparação: **3**. Cópias: **1**, salvo o caso de lote.

---

## A. Segurança de impressão — [OFFLINE] primeiro

Estes casos **não** precisam da B1. Se falharem, não seguir para hardware.

| ID | Caso | TS | Rust | Aceite objetivo | Resultado |
| --- | --- | --- | --- | --- | --- |
| A1 | Abrir revisão e **fechar sem confirmar** | [OFFLINE] | [OFFLINE] | 0 etiquetas saem; log/mock de transporte = 0 pacotes | NÃO RODADO |
| A2 | Duplo clique em confirmar | [OFFLINE] / [B1] | [OFFLINE] / [B1] | Uma revisão = um envio (Rust: job consumido; TS: um job) | NÃO RODADO |
| A3 | Cancelar lote após 1 de 3 | [OFFLINE] | [OFFLINE] | Itens restantes `Pending`; UI não congela | NÃO RODADO |
| A4 | Relay ao abrir o app | [OFFLINE] | [OFFLINE] | Porta **não** escuta; Rust ignora `relayEnabled` legado | NÃO RODADO |
| A5 | Listar portas / escanear BLE | [DONO] | [DONO] | Enumeração **só** depois do botão; modo QA não enumera | NÃO RODADO |

---

## B. Prévia 1-bit (mesmo bitmap, sem papel)

Comparar a prévia B1 (384 pontos de cabeça, 1 byte/pixel 0/255 no contrato interno). Não exige impressão.

| ID | Caso | Aceite objetivo | Resultado |
| --- | --- | --- | --- |
| B1 | Starter canvas `simple-50x30` | Prévia Rust e TS com a mesma silhueta; texto não some; quiet zone do QR se houver | NÃO RODADO |
| B2 | Starter cabo `cable-40x30` orientação Left | Layout alongado cabe após rotação; **não** recusar 640×240 antes de rotacionar (largura de cabeça continua 384) | NÃO RODADO |
| B3 | Starter `double-30x15` | Duas faces / perfil correto na prévia | NÃO RODADO |
| B4 | Modelo HTML **sem** `<table>` | Prévia gera; avisos de perfil CSS visíveis se houver `filter`/`sticky`/`:has`/URL remota; render **não** bloqueia | NÃO RODADO |
| B5 | Modelo HTML **com** `<table>` (se o backup do dono tiver) | Aviso de perfil; **não** exigir paridade visual com o Chromium (R0: table arbitrária fora do perfil) | NÃO RODADO |
| B6 | QR assistente Wi-Fi / MECARD / vCard | Payload igual caractere a caractere (exceto sanitização Rust de `\n`/controle, desvio documentado no R7) | NÃO RODADO |
| B7 | Sequência `{seq}` 1..3, `min_digits=3` | Linhas `001,002,003` nas duas UIs | NÃO RODADO |
| B8 | Data `hoje` + offset | Mesmo `dd/MM/yyyy` (calendário, sem UTC) | NÃO RODADO |
| B9 | Etiqueta rápida 50×30 | Três layouts (ícone esq. / acima / só texto) geram modelo novo sem apagar o rascunho aberto | NÃO RODADO |
| B10 | Preparar ícone B1 | Recorte/limiar/engrossamento 0–2; original `src` intacto | NÃO RODADO |

---

## C. Impressão física — [DONO] [B1]

Mesma densidade, mesmo tipo de papel, mesma cópia. O dono julga **legibilidade a 30 cm** e se o conteúdo (texto, QR, ícone) é o mesmo que a prévia.

| ID | Caso | Aceite objetivo | Resultado |
| --- | --- | --- | --- |
| C1 | 1× canvas 50×30, densidade 3, gaps | Etiqueta sai; conteúdo = prévia; TS e Rust reconhecíveis como o mesmo job | NÃO RODADO |
| C2 | 1× cabo 40×30 Left | Texto do cabo legível no sentido esperado | NÃO RODADO |
| C3 | 1× HTML sem tabela | Idem C1 | NÃO RODADO |
| C4 | Lote CSV 3 linhas, cancelar depois da 1ª | 1 etiqueta no papel; as outras não saem | NÃO RODADO |
| C5 | Cesta 2 modelos **mesmo** perfil | 2 revisões em sequência; 2 etiquetas; cancelar no 1º impede o 2º | NÃO RODADO |
| C6 | Cesta 2 modelos **perfil diferente** | Recusa de compatibilidade **antes** de enviar | NÃO RODADO |
| C7 | BLE (se o dono usar BLE) | Scan só no botão; envio após confirmar; cancelar no meio não deixa a B1 imprimindo o resto do lote | NÃO RODADO |
| C8 | Serial/USB | Porta listada no botão; mesmo critério de C1 | NÃO RODADO |

**Folha de calibração B1:** a lógica existe em `label-core::calibration`; o R7 **não** expôs botão na UI. Fora deste UAT até haver gatilho. Não marcar FAIL por ausência do botão.

---

## D. Relay local — [DONO] opcional, loopback

| ID | Caso | Aceite objetivo | Resultado |
| --- | --- | --- | --- |
| D1 | Ligar relay na sessão | Escuta só `127.0.0.1:<porta>`; token mascarado | NÃO RODADO |
| D2 | POST `/api/print` com terminal/UI inscrita | Job entra em **revisão**; 0 pacotes na B1 até confirmar | NÃO RODADO |
| D3 | Fechar o app | Próxima abertura: relay **off** (E1) | NÃO RODADO |
| D4 | `?token=` na query | 401 por padrão (`allow_token_query = false`) | NÃO RODADO |

---

## Aceite do UAT (conjunto)

O UAT **só** pode ser chamado de passado quando:

1. A1–A4 = PASS.
2. B1–B3 e B6–B7 = PASS.
3. [DONO] C1 = PASS no TS **e** no Rust (mesmo papel).
4. C4 ou C5 = PASS (cancelamento no mundo real).
5. Nenhum envio ocorreu fora do diálogo de revisão.

Enquanto C1 não rodou, o relatório do R10 deve dizer **UAT não executado**, não “quase”.

---

## Fora de escopo deste roteiro

- Apagar `frontend/`, `backend/`, `launcher/`, compose, workflows.
- Merge em `main`, tag, GitHub Release.
- Paridade de dither **com** resize vs Pillow (documentado no R9: diverge no Lanczos).
- Histórico de impressão na UI Rust, atalhos TS extras, recorte arredondado na prévia (lista “fora do R7”).
- Licença dos 1483 PNGs de `public/icons` e decisão final dos ícones Lucide adaptados (pendências do dono, R5).
