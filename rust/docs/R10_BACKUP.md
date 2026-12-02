# R10 — Checklist seguro: backup v1 real (IndexedDB → Rust)

**Estado:** procedimento escrito; **nenhum backup real do dono foi importado ou validado nesta frente.**  
O que já existe: 3 fixtures **sintéticas** geradas pelo TypeScript (`rust/crates/label-store/tests/fixtures/ts_backup_0{1,2,3}_*.json`) com round-trip R4 = PASS. Isso **não** substitui o IndexedDB do dono.

**Limite duro:** o JSON real **não entra no git**, em issue, em item, em log de CI nem em screenshot com dados pessoais.

---

## Formato esperado

| Campo | Valor |
| --- | --- |
| `format` | `niimbot-b1-backup` |
| `version` | `1` |
| `app` | `niimbot-b1-label-studio` |
| Teto | `32 MiB` (`MAX_BACKUP_JSON_BYTES`) |
| Nome típico | `niimbot-backup-YYYYMMDD-HHMMSS.json` (`getBackupFilename`) |

Conteúdo: `templates`, `drafts`, `personalIcons`, `templateVersions`, `settings` (`favoriteStarterKeys`, `lastTemplateId`, opcional `backendUrl`), opcional `printHistory`, opcional `materialConfigs`.

**Não vai no backup:** token do relay (`relayToken`). Não exportar URL do relay a menos que o dono marque a opção (`includeRelayUrl`).

Modos de restauração (TS e Rust):

- **Adicionar cópias (`AddCopies`):** IDs novos; nomes colidentes ganham sufixo `(Cópia N)`. Banco atual permanece.
- **Substituir (`Replace`):** apaga o estado atual **depois** de gravar snapshot de recuperação (`recovery_backup_snapshot`). Só depois do `AddCopies` em banco vazio ter passado.

Na importação, material `tested_ok` **rebaixa** para `untested` (E15) — aceite: o Rust faz o mesmo que o TS.

---

## Quem faz o quê

| Passo | Quem |
| --- | --- |
| Exportar no navegador (IndexedDB) | **[DONO]** |
| Copiar o arquivo para pasta **fora** do repo | **[DONO]** |
| Rodar `import-check` (offline, memória) | Operador na máquina do dono |
| Contar modelos/ícones/HTML vs UI TS | Operador + **[DONO]** para conferir números |
| Decidir `AddCopies` vs `Replace` | **[DONO]** |
| Commitar o JSON | **Ninguém** |

---

## 0. Isolamento (antes de tocar no arquivo)

1. Pasta de trabalho, exemplo: `%USERPROFILE%\Documents\niimbot-uat\` — **fora** de `projetos/niimbot-b1-label-studio`.
2. Confirmar `.gitignore` / `git status`: o JSON não aparece como untracked do repo.
3. App Rust apontando para um SQLite **cópia** (`TempDir` ou `--db` em arquivo novo). Nunca o banco padrão do Windows na primeira importação: `%APPDATA%\niimbot\niimbot-b1-label-studio\data\label-store.db` (`ProjectDirs::from("com", "niimbot", "niimbot-b1-label-studio").data_dir()` + `label-store.db` em `label-store/src/paths.rs`).

---

## 1. Exportar o IndexedDB — [DONO]

No app **TypeScript** que o dono já usa:

1. Abrir Configurações → Backup / Exportar.
2. Anotar opções: incluir histórico de impressão? incluir URL do relay?
3. Recomendação desta frente: **exportar com histórico**, **sem** URL de relay (o token já não vai).
4. Salvar o JSON na pasta do passo 0.
5. Anotar: data/hora, tamanho em bytes, contagens da UI (modelos, ícones pessoais, rascunhos, versões).

Aceite deste passo: arquivo existe, extensão `.json`, tamanho > 0 e **≤ 32 MiB**.

---

## 2. Validação morta (sem gravar no SQLite de produção)

Na worktree Rust (`rust/`):

```text
cargo run --manifest-path rust/Cargo.toml -p label-store --bin import-check -- CAMINHO\niimbot-backup-….json --json
```

| Critério | Passa se |
| --- | --- |
| Exit code | `0` |
| `format` / `version` | `niimbot-b1-backup` / `1` |
| `round_trip_equivalent` | `true` |
| `add_copies_verified` | `true` |
| `exported_bytes` | ≤ 32 MiB |
| Contagens | `templates` / `personalIcons` / `drafts` / `templateVersions` iguais às anotadas no TS (± 0) |

**FAIL imediato (não importar na UI):** JSON inválido, `version` ≠ 1, arquivo > 32 MiB, `round_trip_equivalent=false`, SVG com script/URL, PNG pessoal fora dos tetos B1.

**Ainda não é aceite de migração:** só prova que o pacote é v1 e round-tripa em memória. Fixtures sintéticas já faziam isso.

---

## 3. Inventário (medir o que o R0 deixou em aberto)

No JSON (leitura local; não colar trechos com dados do dono no git):

| Pergunta | Como | Para quê |
| --- | --- | --- |
| Quantos templates `mode=html`? | contar | Aviso de perfil CSS |
| Quantos HTML contêm `<table>`? | busca case-insensitive | Decisão R0 (table arbitrária fora do Blitz) — **medir**, não “adivinhar” |
| Ícones pessoais PNG vs SVG | contar | Conferir sanitização SVG |
| `materialConfigs` ausente? | chave opcional | Legado: seed de defaults no Rust, como o TS |
| Histórico | `printHistory.length` | Só se o dono pediu incluir |

Anotar os números na tabela **Preenchimento** deste arquivo e no relatório da sessão **sem** nomes de modelos pessoais.

---

## 4. Importar no Rust — banco vazio, `AddCopies`

1. Abrir `label-app` com DB novo.
2. Backup → importar o JSON → modo **Adicionar cópias**.
3. Aceite:
   - Contagem de templates = N do pacote (starters da galeria **não** entram nessa conta se o app os lista à parte).
   - Abrir **5** modelos escolhidos pelo dono (2 canvas, 1 HTML se houver, 1 com ícone pessoal, 1 com versões): prévia gera sem crash.
   - Rascunho ativo, se havia, reabre.
   - Materiais importados aparecem como **não testados**.
   - Relay continua **desligado**; URL de relay só se o dono exportou.

Se este passo FAIL: **não** seguir para Replace. Guardar a mensagem de erro (sem o JSON).

---

## 5. `Replace` — só com recuperação

1. [DONO] confirma por escrito (item / chat) que aceita apagar o SQLite de teste.
2. O app deve ter gravado `recovery_backup_snapshot` **antes** do DELETE (R4).
3. Aceite (três checagens **separadas**; `import-check` **não** compara dois arquivos):
   - As mesmas 5 prévias do passo 4 abrem sem crash.
   - Re-exportar o SQLite para um JSON novo (fora do repo). Rodar `import-check CAMINHO\reexport.json --json`: isso só prova que **esse** pacote round-tripa em memória (`round_trip_equivalent=true` do próprio re-export). `verify_backup_import_round_trip` importa um único JSON e compara com o que ele mesmo reexporta.
   - Comparação original vs re-export: **manual e executável** — conferir no `--json` do re-export os campos `templatesCount` / `draftsCount` / `personalIconsCount` / `templateVersionsCount` / `printHistoryCount` (se o dono incluiu histórico) contra as contagens anotadas na etapa 1. Não exigir `packages_equivalent` entre os dois arquivos (IDs, `exportedAt` e materiais rebaixados a `untested` divergem de propósito).
4. Simular crash não é pedido ao dono; já coberto por teste R4 (`RestoreStage::AfterTemplates`).

---

## 6. O que este checklist **não** prova

- Que as etiquetas no papel batem (isso é `R10_UAT.md` casos C*).
- Que 1483 PNGs de catálogo têm licença.
- Que HTML com `<table>` renderiza igual ao Chromium.
- Que o IndexedDB original permanece intacto (o export é cópia; não apagar o TS até o plano de corte).

---

## Preenchimento (deixar NÃO RODADO até o dono exportar)

| Etapa | Resultado | Notas (sem dados pessoais) |
| --- | --- | --- |
| 1 Export IndexedDB | NÃO RODADO | |
| 2 `import-check` | NÃO RODADO | |
| 3 Inventário HTML/`<table>` | NÃO RODADO | |
| 4 AddCopies em DB vazio | NÃO RODADO | |
| 5 Replace + re-export | NÃO RODADO | |
