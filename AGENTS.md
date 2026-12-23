# Agentes

A especificação única deste projeto é [NIIMBOT_B1_PADRAO_IA.md](NIIMBOT_B1_PADRAO_IA.md).

Não sobrescreva `CLAUDE.md`. Se houver conflito entre este ponteiro, o `CLAUDE.md` e a especificação, pare e peça decisão.

Código de origem: https://github.com/albznw/niimbot-label-designer (MIT, copyright Albin Winkelmann). Ordem de execução e estado: [ROADMAP.md](ROADMAP.md). Para executar a evolução G5–G10, ler o documento de checklists da fase indicado no roadmap; executar somente a subfase solicitada. Use a aba “Criar ícone com ChatGPT” para copiar o prompt; a geração ocorre manualmente no ChatGPT e o PNG é importado pelo usuário. Sem API/OAuth no editor. Não imprimir sem ação explícita. Pedido “faz um gato”: gerar prompt para um ícone original, sem personagem protegido; o usuário gera no ChatGPT e importa o PNG. Sem texto desenhado no ícone.

## Verificação local (CI)

Antes de enviar alterações, execute os mesmos comandos do workflow `.github/workflows/ci.yml`:

```bash
# Frontend
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build

# Backend
cd backend
uv sync --frozen
uv run ruff check .
uv run ruff format --check .
uv run mypy app tests daemon.py
uv run python -m unittest discover -s tests -v

# Launcher (.NET)
dotnet test launcher.Tests/NiimbotLabelStudio.Tests.csproj --configuration Release
dotnet build launcher/NiimbotLabelStudio.csproj --configuration Release
```
