# Relatório da Fase R9 — Crate `label-relay` (NIIMBOT B1 Label Studio)

- **Branch:** `rust/r9-label-relay` (base: `rust/r2-label-core` / `e3a22fc`)
- **Workspace Cargo:** `rust/` (`crates/label-core`, `crates/label-relay`)
- **Oráculo HTTP:** `backend/app/main.py` (FastAPI) + `backend/tests/test_print_image.py`
- **Execução:** loopback (`127.0.0.1`) apenas; zero bind em `0.0.0.0` nos testes; sem dados do dono; sem impressão física.

---

## 1. O que é

`label-relay` é uma **biblioteca axum/tokio** para o app desktop embutir. Substitui o FastAPI como fila de **revisão**. A API pública **não imprime**: um job entra no canal da UI (`ReviewJob`) e/ou no WebSocket `/ws/terminal`. Quem aperta Imprimir continua sendo uma pessoa.

Não depende de `label-core` (o bitmap do relay é o contrato FastAPI: 1 byte/pixel 0/255, não o `Bitmap1Bit` packed).

---

## 2. Rotas (iguais ao FastAPI)

| Método | Caminho | Sucesso | WebSocket |
| --- | --- | --- | --- |
| GET | `/api/status` | 200 `{"terminal_connected": bool}` | — |
| POST | `/api/{template_id}/print` | 202 `{"queued": n}` | `queue:variables` (`template_id`, `rows`) |
| GET | `/api/{template_id}/print` | 202 `{"queued": 1}` | idem, `rows` = query string |
| POST | `/api/print/image` | 202 `{"queued": 1}` | `queue:bitmap` (1 byte/pixel row-major, 0 preto / 255 branco) |
| POST | `/api/print` | 202 `{"queued": 1}` | `queue:bitmap` (`bitmap_b64`, `width`, `height`, `density`) |
| GET | `/ws/terminal` | WS | reconecta substituindo o cliente anterior |

503 `{"detail":"No terminal connected"}` se não há consumidor (WS ou `RelayHandle::subscribe`).

`/api/print/image`: cabeçalho (dimensões) → teto 4096×4096 + `image::Limits` → grayscale → LANCZOS se `width`/`height` → dither Floyd–Steinberg (`tobilevel` do Pillow). **Idêntico** ao Pillow sem `width`/`height`. Com resize o tom bate e o padrão de dither diverge: o `Lanczos3` do crate `image` não é o `Image.LANCZOS` do Pillow.

---

## 3. Segurança

| Regra | Comportamento |
| --- | --- |
| Desligado por padrão | `RelayConfig.enabled = false`; `start()` → `RelayError::Disabled` |
| Loopback | bind padrão `127.0.0.1:8000` |
| LAN | `allow_lan` + token obrigatórios; bind não-loopback sem isso recusa **antes** de escutar |
| Token | Só `X-Relay-Token` e `Authorization: Bearer`. `?token=` **desligado** (`allow_token_query = false`): vaza no histórico do navegador e em logs de proxy. Ligar só com opção explícita. |
| Corpo | `max_body_bytes` (2 MiB); 413 |
| Origem raster | IHDR/`into_dimensions` **antes** do decode; teto 4096×4096; `Limits { max_image_width/height, max_alloc }`; 400 |
| Decode paralelo | semáforo `max_decode_in_flight` (2); `spawn_blocking` |
| Largura saída | `≤ 384`; 400 |
| Fila | `max_queue` (64); 429 se cheia; descarte oldest-first no `shutdown` |
| Rate limit | N pedidos/IP/minuto; 429 |
| CORS | allow-list localhost (5173/4173/8000), nunca `*` |
| Execução | sem eval, sem shell, sem impressora |

### Códigos HTTP deliberadamente diferentes do FastAPI (D4)

O FastAPI de `backend/app/main.py` só trata 202/503 e, em JSON inválido, o 422 padrão do Pydantic (`detail` como **lista** de objetos). O relay acrescenta limites e uniformiza o corpo de erro como `{"detail": "<texto>"}`.

| Situação | Relay | FastAPI | Por quê |
| --- | --- | --- | --- |
| Largura de saída > 384 | **400** `detail` texto (`width N excede o máximo 384…`) | sem teto (aceita) | cabeça B1; recusa cedo |
| Fila de revisão cheia | **429** `detail`: `Fila de revisão cheia` | sem fila | o relay guarda jobs; FastAPI só encaminha WS |
| Rate limit / IP | **429** `detail`: `Rate limit` | inexistente | proteção LAN |
| JSON inválido / schema | **422** `{"detail":"JSON inválido"}` (string) | 422 `detail` **array** Pydantic | mesmo código, corpo mais simples para o app nativo |
| Multipart / imagem inválida / bomba / teto de origem | **400** `detail` texto | Pillow pode estourar memória | D1 |
| Corpo > `max_body_bytes` | **413** | sem limite de corpo no oráculo | DefaultBodyLimit |
| Sem consumidor | **503** `No terminal connected` | 503 igual | contrato |
| Token ausente/errado | **401** `Token obrigatório` | sem token | LAN |

Quem consome a API deve tratar 400/413/422/429/503 com `detail` string, não o array do FastAPI.

### Dither (D2)

Implementado o scan `tobilevel` do Pillow 13 (`Convert.c`: CLIP8, `l > 128`, taps 7/3/5/1 via `l`/`l0`/`l1`/`d2`). Sem redimensionamento: 0 px de diferença em 4 fixtures do Golfinho (P&B e cinza contínuo). Com `width`/`height` o resultado difere (mesmo tom, padrão de dither diferente) porque o reamostrador `Lanczos3` do crate `image` não é o `Image.LANCZOS` do Pillow.

Números do Golfinho (PASS em `714c2a7`):

| Fixture | Resize | Pixels diferentes |
| --- | --- | --- |
| ruído | `height=50` | 818 de 3950 |
| radial | `width=384` | 40073 de 97536 |

Portar o resample do Pillow só se a paridade de bytes com resize for requisito.

`#![forbid(unsafe_code)]` + `clippy::unwrap_used` / `expect_used` / `panic` em `src/`.

---

## 4. Validado

Comandos em `rust/` (worktree `niimbot-r9-label-relay`):

```
cargo test -p label-relay
cargo clippy -p label-relay --all-targets -- -D warnings
cargo doc -p label-relay --no-deps
cargo fmt -p label-relay
```

| Suíte | Resultado |
| --- | --- |
| unitários (`src/`) | 10 passed (incl. Pillow 16×16 e bomba 20000×20000) |
| `tests/print_image.rs` (casos do Python) | 2 passed |
| `tests/routes.rs` | 6 passed |
| `tests/security.rs` | 10 passed (incl. bomba HTTP, 10 paralelos, `?token=` off) |
| `tests/contract.rs` (FastAPI real em `127.0.0.1` + fixture) | 2 passed |
| doc-tests | 0 (crate documentada, `cargo doc` gerou `target/doc/label_relay/`) |
| **Total** | **30 passed**, 0 failed |
| clippy `-D warnings` | ok |
| `cargo doc --no-deps` | ok |

Contrato FastAPI: `python -m uvicorn app.main:app --host 127.0.0.1` temporário; payloads HTTP e WS de `/api/print/image` e `/api/{template}/print` iguais. Fixture gravada em `crates/label-relay/tests/fixtures/fastapi_print_image.json`.

---

## 5. Não validado

- Impressão no papel B1 (o crate não imprime).
- Bind em rede local (`0.0.0.0`) — recusado nos testes de propósito.
- Paridade de bytes **com** resize vs Pillow (Lanczos diverge; ver D2). Sem resize o dither já é idêntico.

---

## 6. API para o app desktop

```rust
let mut cfg = label_relay::RelayConfig::loopback(0);
cfg.enabled = true;
let handle = label_relay::start(cfg).await?;
let mut jobs = handle.subscribe(); // conta como terminal conectado
// jobs.recv() -> ReviewJob::Variables | ReviewJob::Bitmap
// UI abre a revisão. Nada aqui chama a impressora.
handle.shutdown().await;
```

---

## 7. Licenças das crates (produção)

Crate: MIT (workspace). Dependências diretas:

| Crate | Versão | Licença |
| --- | --- | --- |
| axum / axum-core | 0.8.9 / 0.5.6 | MIT |
| tokio | 1.54 | MIT |
| tower / tower-http | 0.5.3 / 0.6.11 | MIT |
| tower-layer / tower-service | 0.3.3 | MIT |
| hyper / hyper-util | 1.13 / 0.1.21 | MIT |
| tracing | 0.1.44 | MIT |
| bytes | 1.12 | MIT |
| http / http-body | 1.5 / 1.1 | MIT OR Apache-2.0 / MIT |
| serde / serde_json | 1 | MIT OR Apache-2.0 |
| thiserror | 2 | MIT OR Apache-2.0 |
| base64 | 0.22 | MIT OR Apache-2.0 |
| futures-util | 0.3 | MIT OR Apache-2.0 |
| image | 0.25.10 | MIT OR Apache-2.0 |
| tokio-tungstenite (via axum ws) | 0.29 | MIT |

Transitivas relevantes:

| Crate | Licença |
| --- | --- |
| matchit | MIT AND BSD-3-Clause |
| encoding_rs | (Apache-2.0 OR MIT) AND BSD-3-Clause |
| rustls / rustls-webpki | MIT OR Apache-2.0 / ISC-family via ring |
| ring | ISC AND OpenSSL |
| zerocopy | BSD-2-Clause OR Apache-2.0 OR MIT |
| moxcms / pxfm (image) | BSD-3-Clause OR Apache-2.0 |
| bytemuck | Zlib OR Apache-2.0 OR MIT |
| memchr | Unlicense OR MIT |
| sync_wrapper | Apache-2.0 |
| unicode-ident | (MIT OR Apache-2.0) AND Unicode-3.0 |
| ryu | Apache-2.0 OR BSL-1.0 |

Sem MPL-2.0 neste crate. Sem `unsafe`. Origem MIT do projeto: `albznw/niimbot-label-designer`.

---

## 8. Arquivos

- `rust/crates/label-relay/` — crate nova
- `rust/Cargo.toml` — um membro a mais (`crates/label-relay`)
- `rust/Cargo.lock` — lock das deps do relay
- `rust/docs/R9_RELATORIO.md` — este arquivo

Não alterados: `frontend/`, `backend/`, `launcher/`, `CLAUDE.md`, `main`.
