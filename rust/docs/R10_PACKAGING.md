# R10 — Empacotamento Windows (build reproduzível + instalador)

Base: `rust/integration` @ `5b95cbd`. Branch: `rust/r10-packaging`.

## Dependência obrigatória antes de distribuir
**Incorporar o R7 (`0dc3f74`, `rust/r7-parity`) à base.** A base `5b95cbd` NÃO o contém (`git merge-base --is-ancestor 0dc3f74 HEAD` falha). Sem isso o `.exe` empacotado não tem paridade R7 (relay default-off E1, decode limitado E2, sequências/QR/cesta etc.). Depois do merge, rebuilde, regenere `THIRD_PARTY_NOTICES.md` e refaça os hashes.

## O que vira o executável
`crates/label-app` → bin `label-app` (egui/eframe). `crates/label-store` tem só o bin utilitário `import-check` (não empacotado). `label-relay` é lib. Os scripts são parametrizados (`-Package`, `-Bin`) caso o nome mude.

## Comandos (rodar em `rust/`)
```pwsh
pwsh packaging/build-release.ps1                 # cargo build --release --locked -p label-app --bin label-app
pwsh packaging/build-release.ps1 -Offline        # se o cache do cargo já estiver completo
# instalador (requer Inno Setup 6, não instalado por este trabalho):
ISCC.exe /DAppVersion=0.1.0 packaging\installer.iss
```
Artefatos em `dist/` (ignorado pelo git): `stage/label-app.exe`, `stage/THIRD_PARTY_NOTICES.md`, `stage/LICENSE.txt`, `stage/licenses/<crate>-<ver>/…` (textos reais dos pacotes crates.io via `cargo metadata`; `MISSING.txt` lista crates sem arquivo de licença no pacote), `stage/licenses/workspace/…` (ícones, fontes, MIT do protocolo), `manifest.json` (hashes de todos os arquivos, commit, rustc, hash do Cargo.lock; sem timestamp), `label-app.exe.sha256`, e `NiimbotB1LabelStudio-Setup-<ver>.exe` (se o ISCC rodar).

## Reprodutibilidade
`Cargo.lock` versionado + `--locked`; `rust-toolchain.toml` fixa 1.99.1 (target `x86_64-pc-windows-msvc`); `[profile.release]` no `Cargo.toml`: lto=fat, codegen-units=1, strip=symbols, panic=unwind (o app usa threads de impressão/scan; `abort` não foi escolhido); `RUSTFLAGS` no script: `--remap-path-prefix` do workspace/CARGO_HOME/sysroot e `/Brepro` (timestamp do PE determinístico). Reprodutível para a mesma máquina/toolchain/MSVC; outra versão do MSVC/Windows SDK pode mudar o hash.

## Instalador
`packaging/installer.iss`: instalação por usuário (`PrivilegesRequired=lowest`, `{autopf}` → `%LOCALAPPDATA%\Programs`), atalho no Menu Iniciar (desktop opcional), desinstalação remove só `{app}`. Dados (`%APPDATA%\niimbot\niimbot-b1-label-studio\`: banco `label-store.db`, backups) não são tocados.

## Fora de escopo / limites
- **Sem assinatura de código** (sem certificado): SmartScreen vai avisar "editor desconhecido".
- Sem CI/GitHub Actions, sem release/tag/versão, legado (`frontend/`, `backend/`, `launcher/`) intacto.
- Versão do instalador vem de `/DAppVersion` (workspace está em 0.1.0; não foi definida versão de release).

## Lacunas conhecidas
- `main.rs` não tem `#![windows_subsystem = "windows"]`: o `.exe` abre uma janela de console junto da GUI. É código do app (fora do escopo); sugestão ao dono.
- `THIRD_PARTY_NOTICES.md` não embute os textos das licenças de crates ("ship in their crates.io source package"); por isso `collect-licenses.ps1` os copia dos pacotes. Ele lista a tabela de 429 crates gerada na base; deve ser regenerada após o merge do R7 (podem entrar crates novas). Textos de OFL/Ubuntu-font de `epaint_default_fonts` e BSL-1.0 de `clipboard-win` dependem de os pacotes trazerem os arquivos (ver `MISSING.txt`).
- Aviso MPL-2.0 (§3.2): o NOTICES aponta o código-fonte upstream; está ok enquanto as crates MPL forem distribuídas sem modificação.

## Evidências (base 5b95cbd, Windows 11, rustc 1.99.1 MSVC)
- `pwsh packaging/build-release.ps1 -Offline` → `label-app.exe` 43 343 360 bytes, SHA-256 `29dc56fd6b65306abbaa2c1d06ad155c5674fc907e79259e173913d48a5960fa`.
- Rebuild após `cargo clean --release -p <crates do workspace>` (recompila as 7 crates próprias, ~8 min): hash **idêntico**. Dependências de terceiros não foram recompiladas nessa checagem (cache de `target/`); uma limpeza total não foi feita (>30 min).
- Nenhuma ocorrência do nome do usuário ou do caminho do worktree no `.exe`.
- `collect-licenses.ps1`: 425 crates externas varridas, 44 sem arquivo de licença no pacote (lista em `licenses/MISSING.txt` no stage; inclui egui/eframe/blitz/stylo/epaint_default_fonts/clipboard-win, onde o texto está só no repositório upstream). O NOTICES já cita licença e origem; textos completos dessas 44 ficam como lacuna a resolver pelo dono (não foram inventados).
- Não validado: compilação do `.iss` (Inno Setup/ISCC não instalado) e execução do instalador; PSScriptAnalyzer ausente (só parse do PowerShell: 0 erros).
