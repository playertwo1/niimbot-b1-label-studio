# Agentes

A especificação única deste projeto é [NIIMBOT_B1_PADRAO_IA.md](NIIMBOT_B1_PADRAO_IA.md).

Não sobrescreva `CLAUDE.md`. Se houver conflito entre este ponteiro, o `CLAUDE.md` e a especificação, pare e peça decisão.

Código de origem: https://github.com/albznw/niimbot-label-designer (MIT, copyright Albin Winkelmann). Ordem de execução e estado: [ROADMAP.md](ROADMAP.md). Para executar a evolução G5–G10, ler o documento de checklists da fase indicado no roadmap; executar somente a subfase solicitada. Use a aba “Criar ícone com ChatGPT” para copiar o prompt; a geração ocorre manualmente no ChatGPT e o PNG é importado pelo usuário. Sem API/OAuth no editor. Não imprimir sem ação explícita. Pedido “faz um gato”: gerar prompt para um ícone original, sem personagem protegido; o usuário gera no ChatGPT e importa o PNG. Sem texto desenhado no ícone.

## Verificação local (CI)

Antes de enviar alterações, execute os mesmos comandos do workflow `.github/workflows/ci.yml`. Os workflows de release (`.github/workflows/build-and-push.yml` e `.github/workflows/windows-portable-release.yml`) reutilizam `.github/workflows/ci.yml` como gate obrigatório e executam essas mesmas verificações antes de publicar artefatos:

```bash
# Frontend
cd frontend
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
# (Para formatar automaticamente: npm run format)

# Backend
cd backend
uv sync --frozen
uv run ruff check .
uv run ruff format --check .
uv run mypy app tests daemon.py
uv run python -m unittest discover -s tests -v

# Launcher (.NET)
dotnet restore launcher.Tests/NiimbotLabelStudio.Tests.csproj
dotnet restore launcher/NiimbotLabelStudio.csproj
dotnet format launcher/NiimbotLabelStudio.csproj --verify-no-changes --no-restore
dotnet format launcher.Tests/NiimbotLabelStudio.Tests.csproj --verify-no-changes --no-restore
dotnet test launcher.Tests/NiimbotLabelStudio.Tests.csproj --configuration Release --no-restore
dotnet build launcher/NiimbotLabelStudio.csproj --configuration Release --no-restore
```

### Hooks locais (pre-commit)

O repositório inclui `.pre-commit-config.yaml` com verificações de higiene de texto, `ruff`, `mypy`, `ESLint`, `Prettier` e `dotnet format`:

```bash
pip install pre-commit
pre-commit install
pre-commit run --all-files
```

## Empacotamento portátil (Windows) e verificação SHA-256

Para gerar localmente o pacote portátil do Windows (`artifacts/NiimbotLabelStudio-portable-win-x64.zip`) e verificar o checksum SHA-256 como no workflow `.github/workflows/windows-portable-release.yml`:

```powershell
# Gerar pacote portátil e artifacts/SHA256SUMS.txt (PowerShell no Windows)
./scripts/package-portable.ps1
Get-Content -LiteralPath 'artifacts/SHA256SUMS.txt'

# Conferir o hash localmente no PowerShell
(Get-FileHash -LiteralPath 'artifacts/NiimbotLabelStudio-portable-win-x64.zip' -Algorithm SHA256).Hash.ToLowerInvariant()
```

```bash
# Verificar SHA256SUMS.txt em Linux/macOS/Git Bash
(cd artifacts && sha256sum -c SHA256SUMS.txt)
```
