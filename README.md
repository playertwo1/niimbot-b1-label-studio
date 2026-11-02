# Niimbot Label Designer

A browser-based label designer and print queue for Niimbot printers. No driver install, no desktop app. Design labels on a canvas or in HTML, connect over Bluetooth or Serial, and print directly from the browser. Supports batch printing with variable substitution via a CSV variable editor.

![Niimbot Label Designer](docs/Niimbot%20Label%20Designer.jpeg)

Note: A vibe coded project but it get's the job done!

## Features

- Drag-and-drop canvas editor (text, QR codes, barcodes, images, shapes, frames, and vector icons)
- HTML mode with live bitmap preview
- Variable substitution via CSV editor - batch print rows with different values
- Batch print with per-row selection and bitmap carousel preview
- Tested with the B1 Niimbot printer (203 DPI, 384 dots width limit)
- Bluetooth and Serial printer connection (via Web Bluetooth / Web Serial)
- Three label profiles: 50×30mm, 2× 30×15mm, Cable 40×30mm
- **307 Curated Thermal Vector Icons:** High-contrast 1-bit vector icons categorized across Kitchen, Organization, Electronics, Retail, Workshop, Network/IT, Logistics, Health, and Office with instant Portuguese keyword search.
- **26 Curated Typography Fonts:** Hand-picked Google Fonts optimized for thermal contrast (Clean Sans, Elegant Serif, Monospace, Vintage Typewriter, and Handmade Script).
- **10 Thermal Frames & Borders:** Instant borders and double frames calibrated for safe margins.
- **24 Ready-to-Print Starter Templates:** Including Apothecary luxury pantry, artisan candle, vintage ticket coupons, and dual-flag cable markers accessible in 1 click from the header.
- **Native Windows Desktop Launcher:** Single-click `NiimbotLabelStudio.exe` with System Tray minimization and auto-browser opening.
- Optional FastAPI backend relay for remote print queue over WebSocket
- PWA - works offline, installable

## Label Profiles

| Profile | Physical size | Use case |
|---------|---------------|----------|
| 50×30mm | 50 × 30 mm | General purpose labels |
| 2× 30×15mm | 2 × 30 × 15 mm (dual) | Small paired labels |
| Cable 40×30mm | 40 × 30 mm (wrap) | Cable and wire labels |

## Backup & Data Protection (G7)

All templates, drafts, personal icons, and version history are stored locally in your browser (IndexedDB). No cloud account or external database required.

- **Full Local Backup (JSON v1):** Export all canvas/HTML templates, active drafts, personal icons with custom B1 adjustments, immutable version snapshots, and preferences (`niimbot-b1-backup` schema v1). Print history and relay connection URL are optional selections.
- **Preview & Conflict Resolution:** Inspect incoming file contents, version counts, and name collisions before committing any change to the database.
- **Safe Restore Modes:**
  - *Add as new copies (default):* Generates fresh IDs and automatically disambiguates names with `(Cópia N)` suffixes, preserving existing work. Remaps draft, version, and print history references consistently.
  - *Replace all:* Replaces current data inside an all-or-nothing atomic transaction, automatically saving an immediate recovery snapshot in local settings.
- **Template Versioning:** Every explicit Save creates an immutable snapshot with content deduplication. Restore previous versions with a single click, or delete older versions to manage storage.

## Getting Started

### Windows Desktop Launcher (EXE)

Double-click `NiimbotLabelStudio.exe` in the root folder (or use the desktop shortcut). It automatically ensures the local server is running, opens your browser to http://localhost:5173, and minimizes to the Windows System Tray with options to reopen or exit.

### Browser only

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, connect your printer via Bluetooth or Serial from the toolbar.

### With backend relay

The backend is optional - use it to forward print jobs over WebSocket from a remote machine.

```bash
cd backend
uv run uvicorn app.main:app --reload
```

Or with Docker:

```bash
docker compose up --build
```

Enter the backend URL in Settings to connect.

The backend relay acts as a shared print queue. Your browser (with the printer connected) stays open and listens for incoming jobs via WebSocket. Other devices or scripts on your network can submit print jobs to the backend over HTTP. The frontend opens the print review; a person must review the job and press the print button before anything is sent. Opening `/print`, receiving a remote job, or connecting/reconnecting the printer only prepares the review and never prints by itself.

**Example:** the label designer is open on your desktop with the printer connected. From a script on another machine, POST a print job to `http://192.168.1.50:8000/queue`. The frontend displays it for review; the operator checks the details and explicitly presses Print to send it.

## Container images

Both services are published to GitHub Container Registry on every push to `main`:

| Image | Tags |
|-------|------|
| `ghcr.io/albznw/niimbot-label-designer/frontend` | `latest`, `sha-<short>`, `v*` semver |
| `ghcr.io/albznw/niimbot-label-designer/backend` | `latest`, `sha-<short>`, `v*` semver |

`latest` tracks `main`. Pushing a `v*` git tag additionally publishes `{{version}}`, `{{major}}.{{minor}}`, and `{{major}}` (the bare major is skipped for `v0.x`, where minor bumps may break). For reproducible deploys, pin to `sha-<short>` or a semver tag rather than `latest`.

```bash
docker compose -f compose.ghcr.yml pull
docker compose -f compose.ghcr.yml up -d
```

**Serve the frontend over HTTPS.** Web Bluetooth and Web Serial are only exposed in a secure context, so on plain HTTP over a LAN hostname the browser cannot reach the printer at all. Put it behind a reverse proxy with TLS, or use `localhost`.

## Development

```bash
# Frontend dev server
cd frontend && npm run dev

# Backend dev server
cd backend && uv run uvicorn app.main:app --reload

# Type check
cd frontend && npx tsc --noEmit

# Production build
cd frontend && npm run build
```

## Tech Stack

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Konva / react-konva, Monaco Editor, @mmote/niimbluelib, IndexedDB

**Backend:** FastAPI, Uvicorn, Python 3.12, Pillow, uv


## Acknowledgements

[niimbluelib](https://github.com/MultiMote/niimbluelib) by [MultiMote](https://github.com/MultiMote) - the Bluetooth/Serial protocol library that makes talking to Niimbot printers possible. This project would not exist without it.

## License

MIT - see [LICENSE](LICENSE)
