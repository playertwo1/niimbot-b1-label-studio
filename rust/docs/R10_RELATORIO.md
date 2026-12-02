# Relatório R10 — UAT, backup real e plano de corte (documental)

- **Branch:** `rust/r10-uat-migration` (base `origin/rust/r7-parity` / `0dc3f74`)
- **Escopo:** só `rust/docs/R10_*.md`. Zero alteração em `frontend/`, `backend/`, `launcher/`, compose, workflows, `main`, crates.
- **Não feito:** UAT físico, importação de backup IndexedDB real, corte, release.

---

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| [R10_UAT.md](R10_UAT.md) | Roteiro paralelo TS/Rust; papéis [DONO]/[B1]/[OFFLINE]; aceite por caso |
| [R10_BACKUP.md](R10_BACKUP.md) | Export IndexedDB → `import-check` → AddCopies → Replace; JSON real fora do git |
| [R10_CUTOVER.md](R10_CUTOVER.md) | Dual-run → Rust primário → congelar TS → remoção só com pedido novo |
| [R10_RELATORIO.md](R10_RELATORIO.md) | Este resumo |

---

## Delta Golfinho (PASS com correção de texto)

Sobre `3461bc7`:

- **D1:** caminho Windows do SQLite padrão = `%APPDATA%\niimbot\niimbot-b1-label-studio\data\label-store.db` (`paths.rs`).
- **D2:** `import-check` só round-tripa **um** JSON; Replace compara re-export `--json` (contagens camelCase) com a etapa 1 + 5 prévias.
- **P1:** R7-M2 `0dc3f74` = PASS no Golfinho.
- Inventário: números na tabela Preenchimento, sem ID de item Orca.

---

## Critérios de aceite (desta entrega documental)

A frente documental está completa se:

1. Cada caso de UAT tem critério **objetivo** (contagem, 0 pacotes, 1 revisão = 1 envio, densidade 3, perfil incompatível recusado).
2. Passos que precisam do dono ou da B1 estão marcados **[DONO]** / **[B1]**.
3. Backup real tem teto 32 MiB, schema `niimbot-b1-backup` v1, `import-check` com `round_trip_equivalent` e proibição de commit do JSON.
4. Plano de corte **não** executa remoção nem release.
5. Este relatório **não** afirma que UAT ou backup real passaram.

**Aceite do produto Rust** (UAT + migração) **não** está concedido aqui. Ver checklists: todos os resultados = `NÃO RODADO`.

---

## O que já estava validado (e o que não)

| Tema | Evidência | Vale como UAT/backup real? |
| --- | --- | --- |
| Round-trip backup **sintético** | R4: 3 fixtures TS, `import-check` 3/3 | **Não** |
| Impressão segura em mock | R6/R7 testes (0 pacotes sem confirm, cancel lote) | **Não** (sem B1) |
| Relay default off + bomba de decode | E1/E2 em `0dc3f74` (Golfinho PASS) | **Não** (não é UAT físico) |
| IndexedDB do dono | — | **Nunca lido nesta frente** |
| Etiqueta no papel TS vs Rust | — | **Nunca** |

---

## Bloqueios

1. **Dono + NIIMBOT B1** para os casos C* do UAT e para exportar o IndexedDB.
2. **Backup real** ainda não entregue (decisão antiga: medir `<table>` nos HTMLs do dono quando houver export).
3. **R7-M2** PASS no Golfinho em `0dc3f74`; integração em `rust/integration` é frente do Leão Marinho, não desta branch.
4. **Empacotamento** (Baleia) e **CI** (Tubarão) em branches **outras**; o corte Fase 1 pede instalador, mas o dual-run pode usar `cargo run --release`.
5. Pendências de produto **não** bloqueiam o roteiro, bloqueiam “TS pode sumir”: licença dos 1483 PNGs; ícones Lucide adaptados (R5).
6. HTML com `<table>`: perfil Blitz não cobre tabela arbitrária (0/10 no R0-D). UAT B5 é aviso, não paridade.

---

## Validado nesta entrega

- Arquivos acima existem na branch isolada.
- Nenhum arquivo de produto TS/Rust de runtime foi editado.
- `git status` deve mostrar só `rust/docs/R10_*.md`.

Comando de conferência (worktree `niimbot-r10-uat`):

```text
git status -sb
git diff --stat
```
