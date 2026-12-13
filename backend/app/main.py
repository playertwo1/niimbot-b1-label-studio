import base64
import contextlib
import io
import json
import logging
from typing import Any

import numpy as np
from fastapi import (
    FastAPI,
    HTTPException,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel

logger = logging.getLogger(__name__)


class TerminalManager:
    def __init__(self) -> None:
        self.ws: WebSocket | None = None

    async def connect(self, ws: WebSocket) -> None:
        previous = self.ws
        self.ws = ws
        if previous is not None and previous is not ws:
            with contextlib.suppress(Exception):
                await previous.close()

    def disconnect(self, ws: WebSocket) -> None:
        if self.ws is ws:
            self.ws = None

    async def send(self, data: dict[str, Any]) -> bool:
        ws = self.ws  # capture reference before await
        if ws is None:
            return False
        try:
            await ws.send_text(json.dumps(data))
            return True
        except Exception as e:
            logger.error("WS send error: %s", e)
            if self.ws is ws:  # only clear if no new client connected in the meantime
                self.ws = None
            return False

    @property
    def connected(self) -> bool:
        return self.ws is not None


terminal = TerminalManager()

app = FastAPI(title="Niimbot Print Relay")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.websocket("/ws/terminal")
async def terminal_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    await terminal.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        terminal.disconnect(ws)
    except Exception as e:
        logger.error("WS connection error: %s", e)
        terminal.disconnect(ws)


@app.get("/api/status")
async def status() -> dict[str, bool]:
    return {"terminal_connected": terminal.connected}


class BitmapPrintRequest(BaseModel):
    bitmap_b64: str
    width: int
    height: int
    density: int = 3


@app.post("/api/{template_id}/print", status_code=202)
async def queue_print_batch(
    template_id: str,
    rows: list[dict[str, str]],
) -> dict[str, int]:
    sent = await terminal.send(
        {
            "type": "queue:variables",
            "template_id": template_id,
            "rows": rows,
        }
    )
    if not sent:
        raise HTTPException(status_code=503, detail="No terminal connected")
    return {"queued": len(rows)}


@app.get("/api/{template_id}/print", status_code=202)
async def queue_print_single(
    template_id: str,
    request: Request,
) -> dict[str, int]:
    variables = dict(request.query_params)
    sent = await terminal.send(
        {
            "type": "queue:variables",
            "template_id": template_id,
            "rows": [variables],
        }
    )
    if not sent:
        raise HTTPException(status_code=503, detail="No terminal connected")
    return {"queued": 1}


@app.post("/api/print/image", status_code=202)
async def queue_print_image(
    file: UploadFile,
    width: int | None = None,
    height: int | None = None,
    density: int = 3,
) -> dict[str, int]:
    data = await file.read()
    img = Image.open(io.BytesIO(data)).convert("L")
    if width or height:
        w = width or int(img.width * (height / img.height))  # type: ignore[operator]
        h = height or int(img.height * (width / img.width))  # type: ignore[operator]
        img = img.resize((w, h), Image.Resampling.LANCZOS)
    img1 = img.convert("1")
    w, h = img1.width, img1.height
    # np.array on mode "1" is bool (True = white). Emit 1 byte per pixel,
    # row-major: 0 = black, 255 = white (frontend requires width*height bytes).
    arr = np.where(np.array(img1) != 0, 255, 0).astype(np.uint8)
    bitmap_b64 = base64.b64encode(arr.tobytes()).decode()
    sent = await terminal.send(
        {
            "type": "queue:bitmap",
            "bitmap_b64": bitmap_b64,
            "width": w,
            "height": h,
            "density": density,
        }
    )
    if not sent:
        raise HTTPException(status_code=503, detail="No terminal connected")
    return {"queued": 1}


@app.post("/api/print", status_code=202)
async def queue_print_bitmap(body: BitmapPrintRequest) -> dict[str, int]:
    sent = await terminal.send(
        {
            "type": "queue:bitmap",
            "bitmap_b64": body.bitmap_b64,
            "width": body.width,
            "height": body.height,
            "density": body.density,
        }
    )
    if not sent:
        raise HTTPException(status_code=503, detail="No terminal connected")
    return {"queued": 1}
