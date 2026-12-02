# R10 — Plano de corte (documento apenas)

**Este arquivo não autoriza corte.** Não apagar `frontend/`, `backend/`, `launcher/`, compose, workflows. Não alterar `main`. Não publicar release. Não correr `git rm` em massa.

Corte real = pedido **explícito do dono** + Tartaruga (git/release). Até lá o app TS continua a fonte de verdade do IndexedDB do dono.

---

## Objetivo do corte (quando for a hora)

Passar a operação diária (editar + imprimir B1) para o binário Rust, com o backup v1 do dono já importado, e **só então** decidir o destino da árvore TypeScript.

---

## Pré-condições (todas obrigatórias)

| # | Condição | Quem sinaliza | Hoje |
| --- | --- | --- | --- |
| P1 | R7-M2 (E1/E2/E3) PASS no Golfinho | Golfinho | PASS em `0dc3f74` |
| P2 | UAT `R10_UAT.md`: aceite do conjunto (A + B mínimos + C1) | Dono | **Não executado** |
| P3 | Backup real: etapas 1–4 de `R10_BACKUP.md` PASS | Dono + `import-check` | **Não executado** |
| P4 | Empacotamento Windows instalável (frente Baleia, branch isolada) | Baleia / Golfinho | Paralelo; não bloqueia **escrever** este plano |
| P5 | CI Rust no GitHub Actions (frente Tubarão) verde na branch de integração | Tubarão / CI | Paralelo |
| P6 | Dono confirma por escrito: “passo a usar o Rust no dia a dia” | Dono | Pendente |

Enquanto P2 ou P3 estiverem NÃO RODADO, **não há corte**.

---

## Fases (ordem)

### Fase 0 — Dual-run (atual)

- TS e Rust convivem.
- Backup: só export TS → import Rust em DB de teste.
- Impressão de produção continua no app que o dono já confia, até C1 PASS nos dois.

### Fase 1 — Rust como primário, TS de reserva

**Ainda não apaga nada.**

1. [DONO] Export fresco do IndexedDB.
2. Import `AddCopies` no SQLite de uso (não só TempDir).
3. Semanas de dual-run: qualquer modelo novo nasce no Rust **ou** re-exporta do TS no mesmo dia.
4. Relay: ligar só na sessão, loopback.
5. Manter `launcher` TS instalado.

**Rollback:** abrir o TS; IndexedDB original intocado se ninguém rodou restore *no navegador*. SQLite Rust pode ser apagado; o JSON de export é o fallback.

### Fase 2 — Congelar o TS (ainda no git)

- README aponta o binário Rust como caminho suportado.
- Issues novas não pedem feature no `frontend/` sem decisão do dono.
- Árvore TS permanece no repositório (`frontend/`, `backend/`, `launcher/`).

### Fase 3 — Remoção / archive (só com pedido novo)

Fora deste R10. Quando o dono pedir:

- Tartaruga: branch de remoção, PR, **não** force-push.
- Lista a apagar **somente após** aprovação: `frontend/`, `backend/`, `launcher/`, e o que o dono nomear em compose/workflows **TS**.
- Não misturar com o empacotamento Rust.
- `main` só muda nesse PR, com o dono mandando merge.

### Fase 4 — Release

Tartaruga, com autorização do dono: tag, notas, instalador da frente P4. Este documento **não** publica.

---

## O que este plano proíbe agora

- `git rm -r frontend backend launcher`
- Editar workflows de compose/CI do TS “para sumir o Node”
- Push em `main`
- GitHub Release / `gh release create`
- Apagar o IndexedDB do dono
- Ligar relay em `0.0.0.0`

---

## Rollback em uma página

| Sintoma | Ação |
| --- | --- |
| Import Rust FAIL | Continuar no TS; guardar o JSON; abrir issue com a **mensagem** do `import-check`, sem o arquivo |
| Etiqueta Rust ilegível, TS ok | Voltar a imprimir no TS; UAT C* = FAIL; não avançar Fase 1 |
| SQLite Rust corrompido | Abrir o JSON de export; `Replace` só em DB novo; snapshot `recovery_backup_snapshot` se o Replace começou |
| Relay aberto sem querer | Fechar o app (E1: próxima abertura off) |

---

## Dependências de outras frentes R10

| Frente | Branch típica | Relação com o corte |
| --- | --- | --- |
| UAT + backup + este plano | `rust/r10-uat-migration` (esta) | Documento; não empacota |
| Empacotamento Windows | `rust/r10-packaging` (Baleia) | P4 |
| CI Actions | `rust/r10-windows-ci` (Tubarão) | P5 |

Não rebasear esta branch em cima das outras sem o Orca pedir: três escritores, três branches.
