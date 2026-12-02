# R3 — `label-printer`

Base conferida antes da edição: `db294f1fd5feb0acdc92a553899df7d46a3ea335`, branch `rust/r3-label-printer`. Impressão física, enumeração de hardware e conexão real: **NOT_RUN**.

## O que entrou

Crate `rust/crates/label-printer`, único membro novo em `rust/Cargo.toml`, com `Cargo.lock` atualizado. `frontend/`, `backend/`, `launcher/`, `CLAUDE.md` e `rust/crates/label-core` não mudam.

`PrintJob::prepare` só valida e gera pacotes. `PrintJob::confirm(self)` consome o job e devolve o `Confirmation` que o possui; `Session::send(self, Confirmation, ..)` consome o token. Reimprimir exige `PrintJob::prepare` novo: confirmar ou enviar o mesmo job duas vezes não compila (doc-test `compile_fail,E0382`). Não existe mais envio sem confirmação nem com confirmação de outro job (`Error::ConfirmationRequired` foi removido). Falha ou drop encerra a sessão. Não há retry de job nem impressão ao reconectar: a reconexão é um `connect`/`open` novo e outra confirmação.

Bitmap de revisão: row-major, um byte por pixel, `0` preto e `255` branco (o mesmo 1 bit do oráculo e do R0, não empacotado). Largura de cabeça após a direção no máximo 384 e múltipla de 8. Densidade 1–5. Quantidade 1..=32767. Altura e largura lógicas não nulas.

Protocolo B1 no fluxo do `B1PrintTask`: connect, status se o connect devolve 3, modelo `PrinterInfoType` 8 (só `0x1000`), densidade, tipo de papel, `printStart7b`, página, linhas vazias / indexadas (até 6 pretos) / bitmap com contagem em três blocos de 16 bytes, `pageEnd`, poll de status a cada 300 ms, `printEnd`. Timeouts do oráculo: comando 1 s, página 10 s, status 5 s. Serial: `serialport` 4.10.1, 115200 baud, timeout de leitura de 1 s. BLE: `btleplug` 0.13.5, scan sem conectar, `connect` explícito, característica notify+write-without-response, fragmentos de 20 bytes, unsubscribe/disconnect no `close` e no drop. Lista serial não abre porta; no Windows o nome amigável vem do SetupAPI quando termina em `(COMn)`. `Transport` é async: as notificações BLE são um stream e o `serialport` bloqueia, então a leitura serial vai para `spawn_blocking`.

## Provas

Oráculo `@mmote/niimbluelib@0.0.1-alpha.39` (MIT, MultiMote, https://github.com/MultiMote/niimbluelib). Seis goldens de `rust-spike/golden/b1_packets_golden.json` e seis novos em `tests/b1-extra.json` (8×1 branco, 384×601 preto, 257×128 left esparso quantidade 7, 136×17 densidade 4 quantidade 256, 384×8 left branco densidade 5, 1×384 left). Os PNGs dos seis originais continuam em `rust-spike/golden/`; o JSON não tem caminho de máquina.

`tests/session.rs`: sequência com leitura fragmentada, timeout, quadro inválido, resposta inesperada, modelo recusado, erro da impressora antes da imagem, desconexão no meio da página sem reenvio, timeout/erro/recusa no poll com resultado incerto, cancelamento antes do primeiro write e no meio da página.

Comandos, nesta worktree, com `--offline` e `--manifest-path rust/Cargo.toml`:

| Comando | Resultado |
|---|---|
| `cargo test --workspace` | 21 ok, 0 falha. `label-core`: 2 paridade + 9 unitários. `label-printer`: 2 goldens + 8 sessão. Doc-tests: 0. |
| `cargo clippy --workspace --all-targets -- -D warnings` | ok, sem warning |
| `$env:RUSTDOCFLAGS='-D warnings'; cargo doc --workspace --no-deps` | ok. `--no-deps` para não herdar warning de crate de terceiros. |
| `cargo fmt -p label-printer -- --check` | ok |

`cargo fmt --all` também reformataria `label-core`, que esta fase não pode alterar. Essa formatação foi revertida antes do commit.

## Licenças diretas

Avisos e textos MIT de `niimbluelib` e do app de Albin Winkelmann: `crates/label-printer/NOTICES.md` e `licenses/`. `serialport` é MPL-2.0, sem modificação; o NOTICES indica onde está o código-fonte.

| Crate | Versão | Licença |
|---|---|---|
| `label-printer` | 0.1.0 | MIT (código derivado do app MIT de Albin Winkelmann e do spike R0) |
| `serialport` | 4.10.1 | MPL-2.0 |
| `btleplug` | 0.13.5 | MIT OR Apache-2.0 OR BSD-3-Clause |
| `tokio` | 1.54.1 | MIT |
| `async-trait` | 0.1.92 | MIT OR Apache-2.0 |
| `futures-util` | 0.3.34 | MIT OR Apache-2.0 |
| `thiserror` | 2.0.21 | MIT OR Apache-2.0 |
| `uuid` | 1.29.3 | Apache-2.0 OR MIT |
| `windows-sys` | 0.52.0 | MIT OR Apache-2.0 (só Windows) |
| `hex` | 0.4.3 | MIT OR Apache-2.0 (dev) |
| `image` | 0.25.10 | MIT OR Apache-2.0 (dev) |
| `serde` / `serde_json` | 1.0.229 / 1.0.154 | MIT OR Apache-2.0 (dev) |

`unicode-ident` (Unicode-3.0 AND MIT OR Apache-2.0) entra via `syn`. Árvore completa: `cargo tree -p label-printer -e normal -f "{p} | {l}"`.

## Limites

Não há foto de papel. O poll de status manda o pedido uma vez por intervalo; o oráculo usa `getPrintStatus(2)` dentro de cada tick. Não busca serial, MAC, bateria nem RFID, e não envia `checkLine` (o `B1PrintTask` também não liga `enableCheckLine`). Modelo diferente de `0x1000` é recusado, inclusive B1 SE/PRO. Nome amigável sem sufixo `(COMn)` fica com o nome da porta. MTU BLE negociada não é usada.

## Publicação

SHA do crate: `38fb0247f4a7de61729ac71b103057953c9b5b76` em `rust/r3-label-printer`. Push sem force, sem PR, tag ou release.
