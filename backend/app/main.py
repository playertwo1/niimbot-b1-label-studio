import asyncio
import base64
import binascii
import contextlib
import io
import json
import logging
from typing import Annotated, Any

from fastapi import (
    FastAPI,
    HTTPException,
    Query,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, model_validator

logger = logging.getLogger(__name__)

MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024
IMAGE_READ_CHUNK_SIZE = 64 * 1024
MIN_IMAGE_DIMENSION = 1
MAX_IMAGE_DIMENSION = 4096
MAX_SOURCE_PIXELS = 25_000_000
MAX_CONCURRENT_IMAGE_JOBS = 2
MIN_PRINT_DENSITY = 1
MAX_PRINT_DENSITY = 5

_image_decode_semaphore = asyncio.Semaphore(MAX_CONCURRENT_IMAGE_JOBS)


class InvalidImageDimensionsError(ValueError):
    """Raised when requested or computed target dimensions are out of bounds."""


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
    width: int = Field(ge=MIN_IMAGE_DIMENSION, le=MAX_IMAGE_DIMENSION)
    height: int = Field(ge=MIN_IMAGE_DIMENSION, le=MAX_IMAGE_DIMENSION)
    density: int = Field(default=3, ge=MIN_PRINT_DENSITY, le=MAX_PRINT_DENSITY)

    @model_validator(mode="after")
    def validate_bitmap_payload(self) -> "BitmapPrintRequest":
        expected_bytes = self.width * self.height
        if expected_bytes > MAX_SOURCE_PIXELS:
            raise ValueError(
                f"Bitmap size ({expected_bytes} pixels) exceeds limit of "
                f"{MAX_SOURCE_PIXELS} pixels"
            )

        max_encoded_length = ((expected_bytes + 2) // 3) * 4
        if len(self.bitmap_b64) > max_encoded_length:
            raise ValueError(
                f"bitmap_b64 length ({len(self.bitmap_b64)}) exceeds maximum "
                f"expected length ({max_encoded_length}) for "
                f"{self.width}x{self.height} bitmap"
            )

        try:
            raw_ascii = self.bitmap_b64.encode("ascii")
            decoded = base64.b64decode(raw_ascii, validate=True)
        except (binascii.Error, UnicodeEncodeError, ValueError) as exc:
            raise ValueError("bitmap_b64 must be valid base64") from exc

        if len(decoded) != expected_bytes:
            raise ValueError(
                f"Decoded bitmap length ({len(decoded)} bytes) does not match "
                f"{self.width}x{self.height} ({expected_bytes} bytes)"
            )

        return self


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


def _validate_dimension(name: str, value: int | None) -> None:
    if value is not None and not (MIN_IMAGE_DIMENSION <= value <= MAX_IMAGE_DIMENSION):
        raise HTTPException(
            status_code=422,
            detail=(
                f"{name} must be between {MIN_IMAGE_DIMENSION} and "
                f"{MAX_IMAGE_DIMENSION} pixels"
            ),
        )


def _validate_density(value: int) -> None:
    if not (MIN_PRINT_DENSITY <= value <= MAX_PRINT_DENSITY):
        raise HTTPException(
            status_code=422,
            detail=(
                f"density must be between {MIN_PRINT_DENSITY} and "
                f"{MAX_PRINT_DENSITY}"
            ),
        )


async def _read_upload_bytes(file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        remaining = max_bytes - total
        chunk = await file.read(min(IMAGE_READ_CHUNK_SIZE, remaining + 1))
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Image upload exceeds maximum size of {max_bytes} bytes",
            )
        chunks.append(chunk)
    if total == 0:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty")
    return b"".join(chunks)


def _decode_and_encode_bitmap(
    data: bytes,
    width: int | None,
    height: int | None,
    *,
    max_source_pixels: int = MAX_SOURCE_PIXELS,
) -> tuple[str, int, int]:
    with Image.open(io.BytesIO(data)) as opened:
        src_w, src_h = opened.size
        if src_w <= 0 or src_h <= 0:
            raise ValueError("Image has invalid dimensions")
        if src_w * src_h > max_source_pixels:
            raise Image.DecompressionBombError(
                f"Image size ({src_w * src_h} pixels) exceeds limit of "
                f"{max_source_pixels} pixels"
            )

        target_size: tuple[int, int] | None = None
        if width is not None or height is not None:
            if width is not None and height is not None:
                target_w, target_h = width, height
            elif width is not None:
                target_w = width
                target_h = int(src_h * (width / src_w))
            else:
                assert height is not None
                target_w = int(src_w * (height / src_h))
                target_h = height

            if not (MIN_IMAGE_DIMENSION <= target_w <= MAX_IMAGE_DIMENSION) or not (
                MIN_IMAGE_DIMENSION <= target_h <= MAX_IMAGE_DIMENSION
            ):
                raise InvalidImageDimensionsError(
                    f"Computed dimensions {target_w}x{target_h} must be between "
                    f"{MIN_IMAGE_DIMENSION} and {MAX_IMAGE_DIMENSION} pixels"
                )
            target_size = (target_w, target_h)

        img = opened.convert("L")

    if target_size is not None:
        img = img.resize(target_size, Image.Resampling.LANCZOS)

    img1 = img.convert("1")
    w, h = img1.width, img1.height
    # Convert 1-bit image back to 8-bit grayscale to emit 1 byte per pixel,
    # row-major: 0 = black, 255 = white (frontend requires width*height bytes).
    bitmap_bytes = img1.convert("L").tobytes()
    bitmap_b64 = base64.b64encode(bitmap_bytes).decode("ascii")
    return bitmap_b64, w, h


@app.post("/api/print/image", status_code=202)
async def queue_print_image(
    file: UploadFile,
    width: Annotated[
        int | None, Query(ge=MIN_IMAGE_DIMENSION, le=MAX_IMAGE_DIMENSION)
    ] = None,
    height: Annotated[
        int | None, Query(ge=MIN_IMAGE_DIMENSION, le=MAX_IMAGE_DIMENSION)
    ] = None,
    density: Annotated[
        int, Query(ge=MIN_PRINT_DENSITY, le=MAX_PRINT_DENSITY)
    ] = 3,
) -> dict[str, int]:
    _validate_dimension("width", width)
    _validate_dimension("height", height)
    _validate_density(density)
    data = await _read_upload_bytes(file, MAX_IMAGE_UPLOAD_BYTES)

    try:
        async with _image_decode_semaphore:
            bitmap_b64, w, h = await asyncio.to_thread(
                _decode_and_encode_bitmap,
                data,
                width,
                height,
                max_source_pixels=MAX_SOURCE_PIXELS,
            )
    except InvalidImageDimensionsError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Image.DecompressionBombError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid or corrupt image: {exc}",
        ) from exc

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
