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

`/api/print/image`: grayscale → LANCZOS se `width`/`height` → dither Floyd–Steinberg (nível, como PIL `convert("1")`).

---

## 3. Segurança

| Regra | Comportamento |
| --- | --- |
| Desligado por padrão | `RelayConfig.enabled = false`; `start()` → `RelayError::Disabled` |
| Loopback | bind padrão `127.0.0.1:8000` |
| LAN | `allow_lan` + token obrigatórios; bind não-loopback sem isso recusa **antes** de escutar |
| Token | `X-Relay-Token`, `Authorization: Bearer`, ou `?token=` |
| Corpo | `max_body_bytes` (2 MiB); 413 |
| Largura | `≤ 384`; 400 |
| Fila | `max_queue` (64); 429 se cheia; descarte oldest-first no `shutdown` |
| Rate limit | N pedidos/IP/minuto; 429 |
| CORS | allow-list localhost (5173/4173/8000), nunca `*` |
| Execução | sem eval, sem shell, sem impressora |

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
| unitários (`src/`) | 8 passed |
| `tests/print_image.rs` (casos do Python) | 2 passed |
| `tests/routes.rs` | 6 passed |
| `tests/security.rs` | 7 passed |
| `tests/contract.rs` (FastAPI real em `127.0.0.1` + fixture) | 2 passed |
| doc-tests | 0 (crate documentada, `cargo doc` gerou `target/doc/label_relay/`) |
| **Total** | **25 passed**, 0 failed |
| clippy `-D warnings` | ok |
| `cargo doc --no-deps` | ok |

Contrato FastAPI: `python -m uvicorn app.main:app --host 127.0.0.1` temporário; payloads HTTP e WS de `/api/print/image` e `/api/{template}/print` iguais. Fixture gravada em `crates/label-relay/tests/fixtures/fastapi_print_image.json`.

---

## 5. Não validado

- Impressão no papel B1 (o crate não imprime).
- Bind em rede local (`0.0.0.0`) — recusado nos testes de propósito.
- Paridade de dither em imagens cinza contínuo vs Pillow (o golden 3×2 0/255 e o contrato FastAPI passam; foto contínua não foi corpus).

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
