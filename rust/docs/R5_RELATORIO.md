# Relatório da Fase R5 — crate `label-assets`

- **Branch:** `rust/r5-label-assets` (base `rust/r2-label-core` / `e3a22fc`), worktree próprio.
- **Escopo:** conteúdo do app como dados Rust, 100% offline e determinístico. Só entra no workspace como membro novo (`rust/Cargo.toml`, +1 linha; `Cargo.lock` ganha o pacote `label-assets`). `label-core`, `frontend/`, `backend/`, `launcher/` e `CLAUDE.md` não foram tocados.

## 1. O que a crate entrega

| Módulo | Conteúdo | Origem (oráculo TS) |
| --- | --- | --- |
| `icons` | 307 ícones curados (93 Lucide + 214 Material), 9 categorias, busca por palavra-chave, `icon_data_url`; índice (só nomes) dos 1483 PNGs | `curated-icons.ts`, `icon-list.ts`, `IconModal.tsx` |
| `frames` | 9 molduras, nós pré-expandidos para os canvases 400×240, 240×240, 640×240 e giros retrato | `frame-templates.ts` |
| `starters` | 24 modelos iniciais → `label_core::Template` (backup v1) | `starter-templates.ts` |
| `fonts` | catálogo de 26 fontes; resolve contra as fontes embutidas do `label-core` (não duplica arquivo) | `font-families.ts` |
| `i18n` | 197 textos pt-BR por chave pontuada + 9 mensagens com parâmetros | `pt-BR.ts` |
| `icon_prompt` | prompt manual de ícone B1, idêntico byte a byte | `icon-prompt.ts` |
| `svg_import` | importação SVG estrita → bitmap 400×240 0/255 | `svg-icon.ts`, `icon-b1.ts` |

Os JSON em `data/` são **gerados do TS** por `scripts/gen-data.mjs` (Node ≥ 22.6, sem `npm install`). `node rust/crates/label-assets/scripts/gen-data.mjs --check` falha se o dado commitado divergir do TS.

### Divergências da especificação (com evidência)
1. **São 9 molduras, não 10.** `FRAME_TEMPLATES.length === 9` (`frame-templates.ts`, 383 linhas; ids no teste `frames_match_ts…`). Nada foi inventado para chegar a 10.
2. **Fontes:** o catálogo tem 26 entradas = 24 embutidas + `Arial` e `Courier New` (fontes do Windows, não redistribuídas). As 25 famílias embutidas do `label-core` incluem `Courier Prime`, que não está em `font-families.ts`.
3. **Busca:** o app TS **não tem ranking**: filtra (`toLowerCase().includes`) em nome, categoria e palavras-chave, mantendo a ordem do catálogo, e não ignora acento. `search_curated` mantém essa semântica e **acrescenta** dobra de acento/caixa (superset; “café” = “cafe”). `search_curated_legacy` é o filtro TS exato, usado para provar paridade.
4. **Ícones PNG (`icon-list.ts`, 2,2 MB em `public/icons`):** só o índice foi embutido. Não há arquivo de licença para esses PNGs (ver §4); embutir os bytes fica para decisão do dono.
5. **SVG → B1:** o TS rasteriza em ≤384×240 (sem ampliar) e depois reamostra para 352×208, o que borra/serrilha um ícone 24×24. Aqui o SVG é rasterizado **direto no tamanho final** (caixa segura 352×208, margens 24/16, centralizado, proporção preservada), depois limiar sem dither. As propriedades testadas em `svg-icon.test.mjs`/`icon-b1.test.mjs` valem; o pixel não é idêntico ao do TS (o TS é o que fica pior).

## 2. Importação SVG estrita (`svg_import::import_svg_icon`)

Pipeline: tamanho/aninhamento → `sanitize_svg_icon` (porte do `svg-icon.ts` já no `label-core`: sem `<script>`, eventos, `<image>`, `<text>`, `<style>`, `<foreignObject>`, animação, URLs `http(s)`/`//`/`javascript:`/`data:` não-SVG, máx. 2 MiB) → endurecimento extra → `usvg` com `Options::default()` (sem banco de fontes, sem `resources_dir`: nada é lido do disco nem da rede) → `resvg` no tamanho final → `process_icon_for_b1` (limiar 0–255, engrossamento 0/1/2 pontos, diagnóstico de vazios) → centraliza em 400×240.

Endurecimentos acrescentados (não existiam no sanitizador): `DOCTYPE`/`ENTITY` proibidos; todo `href` precisa ser `#id` local; no máximo 32 `<use>`; aninhamento ≤ 64 (**o teste achou estouro de pilha com 50 000 `<g>` aninhados**, antes do guarda).
Avisos em pt-BR: arte sem tinta, vazios fechados pelo engrossamento, traços finos (mais da metade das corridas de tinta com menos de 3 pontos; meta 3–4 pontos do `NIIMBOT_B1_PADRAO_IA.md`).

## 3. Validação (rodado em Windows, offline)

| Comando | Resultado |
| --- | --- |
| `cargo test --offline --workspace` | **PASS**: label-assets 17 (catalog 8, starters 3, svg_import 6) + label-core 16 (4 + 12) |
| `cargo clippy --offline -p label-assets --all-targets -- -D warnings` | PASS, 0 avisos |
| `cargo fmt -p label-assets --check` | PASS |
| `RUSTDOCFLAGS="-D warnings" cargo doc --offline -p label-assets --no-deps` | PASS |
| `node rust/crates/label-assets/scripts/gen-data.mjs --check` | in sync: 307 / 1483 / 26 / 24 / 9 / 197 / 9 |

Cobertura por item do escopo:
- **Contagens e igualdade com o TS:** 307 ícones (93/214), 9 categorias com ≥30 cada, ids únicos, primeiro/último id, nome e palavras-chave pt-BR; 1483 PNGs; 9 molduras com ids/categorias; 24 starters com id, nome e categoria; 26 fontes; 197 textos + 9 mensagens iguais aos valores TS; 27 prompts idênticos ao TS.
- **Busca:** 20 consultas do oráculo (inclui `café`, `CAFE`, ` `, `ç`, filtro de categoria) = filtro TS; a versão com acento é superset e mantém a ordem.
- **Starters:** os 24 viram `Template`, passam por `validate_backup_package` → `serialize_backup` → `parse_backup` sem perda; `canvas_json` é **idêntico byte a byte** ao input do golden (`golden/inputs/b_starter_*.json`) e renderiza com `TolerancePolicy::b1_canvas_derived()` (a mesma do R2, sem afrouxar): **24/24 PASS**, usando os goldens de `label-core/tests/golden`.
- **SVG:** os 307 ícones curados importam com tinta dentro das margens (colunas 24..375, linhas 16..223); disco 1:1 centralizado; retângulo 2:1 = 352×176; só 0/255; limiar 127→preto/129→branco; engrossamento cresce a tinta; 18 casos negativos (script, `onload`, `<image>` remoto/local/data, `<use>` remoto/`file://`/relativo, `xlink:href`, `@import`, `@font-face`, `<text>`, `foreignObject`, animação, DOCTYPE/ENTITY, vazio, sem dimensões); bomba de `<use>`; arquivo > 2 MiB; dimensão declarada de 1 000 000 px (memória limitada ao tamanho final); aninhamento extremo.

Sem rede em runtime e testes: a crate só depende de `label-core`, `resvg`, `serde`, `serde_json`.

## 4. Licenças

### Ícones curados (307)
| Conjunto | Qtd | Licença | Texto |
| --- | --- | --- | --- |
| Lucide (traços, `svg(...)` em `curated-icons.ts`) | 93 | ISC (partes MIT do Feather) | `licenses/lucide-LICENSE.txt` |
| “Material” (`mdiSvg(...)`, caminhos `M…` 24×24) | 214 | Apache-2.0 / Pictogrammers Free License (Material Design Icons, `@mdi/js` 7.4.47) | `licenses/mdi-LICENSE.txt` (cópia do pacote); Apache-2.0 integral em `label-core/assets/fonts/licenses/APACHE-2.0.txt` |

Ressalvas: (a) o texto da Lucide foi reproduzido **de memória** (sem rede) e marcado no próprio arquivo; conferir com o upstream antes de qualquer release. (b) O cabeçalho de `curated-icons.ts` cita também Tabler (MIT) e Material Symbols (Apache-2.0), mas nenhum ícone usa `source: "Tabler"`; a origem exata dos caminhos “Material” (MDI vs. Material Symbols do Google) não é verificável offline, e ambas são Apache-2.0. Aviso de copyright e atribuição ainda precisam entrar no “Sobre” do app (R6+).
**PNGs de `public/icons` (1483):** nenhum arquivo de licença no repositório e origem desconhecida; **não embutidos**, só o índice de nomes. Pendência do dono antes de qualquer redistribuição.

### Fontes
As 25 famílias (OFL-1.1; Special Elite Apache-2.0) e seus textos já estão no R2 (`label-core/assets/fonts/licenses`); `label-assets` não copia nada.

### Crates (110 no grafo de `label-assets`, `cargo metadata`)
MIT/Apache-2.0 e combinações (~95), BSD-2/3 (5), Zlib (8 com combinações), Unlicense/MIT (3), 0BSD OR MIT OR Apache-2.0 (1), Unicode-3.0 (5: `yoke`, `yoke-derive`, `zerofrom`, `zerofrom-derive`, `unicode-ident`). **`self_cell 1.3.0`: `Apache-2.0 OR GPL-2.0-only`** (escolher Apache-2.0; já vinha do `label-core` via `cosmic-text`). Sem GPL/LGPL/MPL obrigatórios. Nenhuma crate nova no `Cargo.lock` além de `label-assets` (só `resvg`, já usada pelo `label-core`).

## 5. Tamanho
- `data/`: 555 KB (JSON; `curated_icons` 199 KB, `png_icon_index` 196 KB, `starters` 56 KB, `frames` 30 KB).
- `liblabel_assets.rlib` release: 2,26 MB (inclui os dados embutidos). Binário final: a crate é biblioteca; o executável só existirá no R6/R10. Os dados somam ~0,5 MB ao `.exe`; as fontes (6,6 MB) continuam sendo do `label-core`.
- Repositório: +23 arquivos versionados em `rust/crates/label-assets` (+ este relatório).

## 6. Limites conhecidos
- Molduras só para os 5 tamanhos de canvas dos perfis; outro tamanho retorna erro (os builders TS são funções de `w,h`).
- Ids de molduras são estáveis (o TS acrescenta timestamp/aleatório): quem inserir no canvas deve gerar sufixo único.
- `fold` cobre Latin-1/Latin Extended-A (suficiente para pt-BR), sem a crate `unicode-normalization`.
- Starters com `Arial`/`Courier New` dependem das fontes do Windows (igual ao R2: 31/40 goldens são `sys-font`).
- Não validado: impressão no papel (do dono); aparência dos ícones SVG importados no B1 físico.

## 7. Sugestões (não feitas)
- Decidir a licença dos PNGs ou trocá-los pelos 307 vetores; embutir só então.
- Inserir geração de id único (`frame_nodes_with_suffix`) quando o editor (R6) usar molduras.
- Usar `import_svg_icon` também na importação de ícones pessoais (R7/R4) e mostrar `warnings` na UI.
- Pedir ao `label-core` re-exportar `BACKUP_APP_ID` na raiz (hoje só em `label_core::model`).
