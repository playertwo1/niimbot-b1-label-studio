<div align="center">

<img src="docs/img/banner.svg" alt="Niimbot B1 Label Studio" width="100%">

**Editor de etiquetas para a impressora térmica Niimbot B1, com prévia exata do bitmap e impressão direto do navegador. Também roda como app portátil de Windows.**

[![Licença MIT](https://img.shields.io/github/license/playertwo1/niimbot-b1-label-studio)](LICENSE)
[![Release](https://img.shields.io/github/v/release/playertwo1/niimbot-b1-label-studio)](https://github.com/playertwo1/niimbot-b1-label-studio/releases/latest)

[Baixar para Windows](https://github.com/playertwo1/niimbot-b1-label-studio/releases/latest) ·
[Início rápido](#início-rápido) ·
[Funcionalidades](#funcionalidades) ·
[Desenvolvimento](#desenvolvimento)

</div>

---

![Editor com o modelo "Congelados & Marmitas": canvas, prévia do bitmap e camadas](docs/img/editor.png)

*O editor: canvas à esquerda, **prévia do bitmap** (exatamente o que vai para a impressora) e camadas à direita, variáveis CSV embaixo.*

## Novidades da v1.5.0

- Impressão em lote com seleção de linhas e prévia corrigidas, progresso durante o trabalho e opção de cancelar.
- Cesta de impressão com contagens por status e ações explícitas de recuperação.
- Mais formatos de código de barras, controle de legenda e mensagens de validação mais claras.
- Predefinições de etiquetas com confirmação de exclusão, feedback de salvamento e validação acessível das dimensões.
- Restauração com confirmação, configuração do relay recarregada após substituir dados e tratamento mais cuidadoso de bitmaps remotos.
- Busca de posições no CSV otimizada e verificação do daemon portátil separada em um componente dedicado.

## Por que existe

A B1 imprime em 1 bit, 203 DPI, com janela de 384 pontos. O que parece bom na tela pode sair borrado no papel. Este projeto mostra **o bitmap final antes de imprimir**, evita dithering em ícones, letras e códigos, e exige que uma pessoa confirme cada impressão.

Tudo roda localmente: modelos, rascunhos, ícones e histórico ficam no IndexedDB do seu navegador. Sem conta, sem nuvem.

## Funcionalidades

- **Editor de canvas:** texto, QR Code, código de barras, imagens, formas, molduras e ícones vetoriais. Snap, alinhar, distribuir e desfazer/refazer (50 passos).
- **Modo HTML** com prévia do bitmap ao vivo.
- **Variáveis e lote:** edite um CSV (`{{nome}}`), escolha as linhas e imprima em lote com carrossel de prévia. Gerador de sequências e datas, e QR guiado.
- **Biblioteca pronta:** 60 modelos iniciais ([catálogo](docs/CATALOGO_TEMPLATES_E_RECURSOS.md)), 514 ícones vetoriais com busca em português, 32 molduras, 20 fundos e 26 fontes. Molduras e fundos entram atrás do conteúdo e se ajustam aos três perfis de etiqueta.
- **Ícones pessoais:** importe imagem ou SVG local e ajuste para 1 bit.
- **Impressão segura:** Bluetooth (Web Bluetooth) ou USB/Serial (Web Serial). Nada é enviado sem confirmação humana, e a cesta de impressão agrupa as etiquetas antes do envio.
- **Backup e versões:** exporte e restaure tudo em JSON (`niimbot-b1-backup` v1), com modos "adicionar como cópias" e "substituir tudo". Cada salvamento cria uma versão restaurável.
- **Interface em português** e PWA instalável, com uso offline.
- **Relay opcional (FastAPI):** outras máquinas ou scripts enfileiram impressões por HTTP; o navegador com a impressora conectada recebe e pede confirmação.

### Perfis de etiqueta

| Perfil | Tamanho físico | Uso |
|---|---|---|
| 50×30 mm | 50 × 30 mm | Etiquetas gerais |
| 2× 30×15 mm | 2 × 30 × 15 mm | Etiquetas pequenas pareadas |
| Cabo 40×30 mm | 40 × 30 mm (dobra) | Identificação de cabos |

![Galeria com 60 modelos prontos, filtros por categoria e busca](docs/img/galeria.png)

## Início rápido

### Windows: app portátil (mais fácil)

1. Baixe `NiimbotLabelStudio-portable-win-x64.zip` na [última release](https://github.com/playertwo1/niimbot-b1-label-studio/releases/latest).
2. Extraia a **pasta inteira**.
3. Dê dois cliques em `NiimbotLabelStudio.exe`.

O launcher serve o app em `http://localhost:5173`, inicia o daemon de impressão em `127.0.0.1:8000`, abre o navegador e fica na bandeja do sistema (abrir, copiar link, reiniciar, sair). O app conecta ao daemon sozinho, a menos que você tenha configurado outra URL de backend. Fechar o launcher, mesmo à força, encerra o daemon.

- Não precisa instalar Node.js, Python nem .NET.
- Se algo já usa a porta `8000` (por exemplo o backend do Docker), o launcher reaproveita. Para mudar onde o daemon escuta: `NIIMBOT_DAEMON_HOST` e `NIIMBOT_DAEMON_PORT`.
- Libere a porta `5173` antes de abrir.
- Seus dados ficam no perfil do navegador para `http://localhost:5173`; use o mesmo perfil para manter o que já criou.
- Bluetooth e Serial usam APIs do navegador (Chrome ou Edge).
- O build não é assinado: o Windows SmartScreen pode avisar.

### Só o navegador

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173 e conecte a impressora por **BLE** ou **USB** na barra superior.

> Web Bluetooth e Web Serial só funcionam em contexto seguro: `localhost` ou HTTPS.

### Com o relay (opcional)

```bash
cd backend
uv run uvicorn app.main:app --reload
# ou
docker compose up --build
```

Informe a URL do backend nas configurações. Com o navegador aberto e a impressora conectada, outro computador pode enfileirar impressões, por exemplo:

```bash
curl "http://192.168.1.50:8000/api/meu-modelo/print?nome=Maria&local=Cozinha"
```

O app abre a revisão do trabalho e só imprime quando uma pessoa aperta **Imprimir**. Abrir `/print`, receber um trabalho remoto ou reconectar a impressora nunca imprime sozinho.

| Rota | Função |
|---|---|
| `GET /api/status` | Informa se há um navegador conectado |
| `GET`/`POST /api/{id}/print` | Enfileira um modelo com variáveis (query ou lista de linhas) |
| `POST /api/print/image` | Enfileira uma imagem enviada |
| `POST /api/print` | Enfileira um bitmap em base64 |
| `WS /ws/terminal` | Canal do navegador com a impressora |

## Como funciona

```mermaid
flowchart LR
    subgraph PC["Seu computador"]
        L["NiimbotLabelStudio.exe<br/>(launcher na bandeja)"]
        L -->|serve :5173| W["App web<br/>React + Konva"]
        L -->|inicia :8000| D["Daemon FastAPI"]
        W <-->|WebSocket| D
    end
    W -->|Web Bluetooth / Serial| P(("Niimbot B1"))
    S["Scripts e outros PCs"] -->|HTTP| D
```

## Desenvolvimento

```bash
cd frontend && npm run dev          # servidor de desenvolvimento
cd frontend && npx tsc --noEmit     # checagem de tipos
cd frontend && npm test             # testes do frontend
cd frontend && node --import ./tests/helpers/ts-loader-register.mjs --test tests/<arquivo>.test.mjs  # teste individual
cd frontend && npm run build        # build de produção
cd backend  && uv run uvicorn app.main:app --reload
```

### Gerar o pacote portátil do Windows

Requer Node.js 24, SDK do .NET 10 e [uv](https://docs.astral.sh/uv/):

```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/package-portable.ps1
```

Gera `artifacts/NiimbotLabelStudio-portable/` e o ZIP correspondente: constrói o frontend, congela o backend em `daemon/niimbot-daemon.exe` com PyInstaller e publica o launcher. Enviar uma tag `v*` roda esse processo no GitHub Actions e anexa o ZIP à release.

### Imagens Docker

Frontend e backend são publicados no GitHub Container Registry a cada push em `main` e em tags `v*`. Use `compose.ghcr.yml` com `docker compose -f compose.ghcr.yml pull && docker compose -f compose.ghcr.yml up -d`. Para deploys reproduzíveis, fixe `sha-<curto>` ou uma tag semântica.

### Estrutura

| Pasta | Conteúdo |
|---|---|
| `frontend/` | App React 18 + TypeScript (Vite, Tailwind, Konva, Monaco) |
| `backend/` | Relay FastAPI (`app/main.py`) e entrada do daemon (`daemon.py`) |
| `launcher/` | Launcher Windows (.NET 10, bandeja, Kestrel) |
| `scripts/` | Empacotamento portátil |
| `docs/` | Roadmaps, evidências e catálogo de modelos |

A especificação do projeto está em [NIIMBOT_B1_PADRAO_IA.md](NIIMBOT_B1_PADRAO_IA.md) e o plano em [ROADMAP.md](ROADMAP.md).

## Tecnologias

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Konva, Monaco Editor, [@mmote/niimbluelib](https://github.com/MultiMote/niimbluelib), IndexedDB
**Backend:** FastAPI, Uvicorn, Python 3.12, Pillow, uv
**Launcher:** .NET 10, WinForms, ASP.NET Core (Kestrel)

## Créditos

Derivado de [albznw/niimbot-label-designer](https://github.com/albznw/niimbot-label-designer) (MIT). O protocolo Bluetooth/Serial vem da [niimbluelib](https://github.com/MultiMote/niimbluelib), de MultiMote.

## Licença

MIT. Veja [LICENSE](LICENSE).
