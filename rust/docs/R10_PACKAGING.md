# R10 — Empacotamento Windows (build reproduzível + instalador)

Base: `rust/integration` @ `5b95cbd`. Branch: `rust/r10-packaging`.

## Base
Branch atualizada por merge (sem force push) sobre `origin/rust/integration` @ `1a1d750`, que inclui R7 (`0dc3f74`) e text_fit (`1a1d750`).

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

## Licenças de terceiros (atualizado)
- `collect-licenses.ps1`: 483 nós varridos; as 44 crates sem arquivo no pacote crates.io agora usam os textos de `packaging/third-party-licenses/<crate>-<ver>/` (buscados do repositório upstream no commit/tag de `.cargo_vcs_info.json`; `PROVENANCE.txt` traz URL e SHA-256). egui/eframe: tag `0.37.0` (o commit 7c0b404 do vcs_info não existe no GitHub). Crates MPL-2.0 do Servo (stylo*, selectors, to_shmem*, app_units): upstream não publica LICENSE nem copyright por crate; vai o texto canônico MPL-2.0 (idêntico ao `cssparser` 0.37.0) e isso é dito no PROVENANCE.
- **Aceito pelo dono com aviso UNVERIFIED (decisão registrada):** `void` 1.0.2 (MIT no Cargo.toml) não tem arquivo de licença no pacote nem na tag upstream 1.0.2; só um commit posterior (`a6e0612`, "Relicense to dual MIT/Apache-2.0") tem `LICENSE-MIT`. Vai como `LICENSE-MIT.master-NOT-1.0.2`, listado como UNVERIFIED em `licenses/MISSING.txt`. O dono aceitou explicitamente a dependência com este aviso: o texto vem de commit posterior, NÃO está verificado e não prova a licença da versão 1.0.2 (nenhum copyright/origem além do registrado no PROVENANCE). `void` não foi removida nem substituída; trocar/remover continua possível.
- `build-release.ps1` só aceita `-OutDir` relativo, começando com `dist`, sem `..`, dentro de `rust/`, sem symlink/junction; recusa antes de qualquer `Remove-Item`.

## Evidências (HEAD pós-merge, Windows 11, rustc 1.99.1 MSVC)
- `label-app.exe` 45 807 616 bytes, SHA-256 `2c14e67417950f6f21f42ba99a44f89c4e1fac7e0dcbca333e27ed452a4697d5`; rebuild após `cargo clean --release` das 7 crates do workspace: hash idêntico. `manifest.json` com `dirty=false`. Zero ocorrências de usuário/caminho no `.exe`.
- Não validado: compilação do `.iss` (ISCC ausente) e execução do instalador; sem assinatura de código; sem limpeza total de dependências de terceiros.
