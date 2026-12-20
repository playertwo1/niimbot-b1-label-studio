import base64
import json
import unittest
from collections.abc import MutableMapping
from typing import Any
from unittest.mock import AsyncMock, patch

from pydantic import ValidationError

from app.main import (
    MAX_IMAGE_DIMENSION,
    MAX_PRINT_DENSITY,
    MIN_PRINT_DENSITY,
    BitmapPrintRequest,
    app,
)


async def post_json(path: str, payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    body = json.dumps(payload).encode()
    sent_messages: list[MutableMapping[str, Any]] = []
    body_sent = False

    async def receive() -> dict[str, Any]:
        nonlocal body_sent
        if not body_sent:
            body_sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: MutableMapping[str, Any]) -> None:
        sent_messages.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": [
            (b"content-type", b"application/json"),
            (b"content-length", str(len(body)).encode("ascii")),
        ],
        "client": ("127.0.0.1", 12345),
        "server": ("127.0.0.1", 8000),
    }

    await app(scope, receive, send)
    status_code = next(
        int(msg["status"])
        for msg in sent_messages
        if msg["type"] == "http.response.start"
    )
    raw_body = b"".join(
        bytes(msg.get("body", b""))
        for msg in sent_messages
        if msg["type"] == "http.response.body"
    )
    return status_code, json.loads(raw_body.decode("utf-8"))


class BitmapPrintValidationTests(unittest.IsolatedAsyncioTestCase):
    async def test_valid_bitmap_returns_202_and_forwards_density(self) -> None:
        raw = bytes([0, 255, 255, 0])
        b64 = base64.b64encode(raw).decode("ascii")

        with patch(
            "app.main.terminal.send",
            new_callable=AsyncMock,
            return_value=True,
        ) as ws_send:
            status_code, response = await post_json(
                "/api/print",
                {
                    "bitmap_b64": b64,
                    "width": 2,
                    "height": 2,
                    "density": 5,
                },
            )

        self.assertEqual(status_code, 202)
        self.assertEqual(response, {"queued": 1})
        ws_send.assert_awaited_once_with(
            {
                "type": "queue:bitmap",
                "bitmap_b64": b64,
                "width": 2,
                "height": 2,
                "density": 5,
            }
        )

    async def test_rejects_invalid_base64_with_422_before_websocket_send(self) -> None:
        invalid_payloads = [
            "!!!!",
            "AAA=",
            "AAAAAA",  # missing padding
            "AAA\nAA==",  # whitespace rejected by validate=True
            "éééé",  # non-ASCII
        ]
        for bad_b64 in invalid_payloads:
            with self.subTest(bitmap_b64=bad_b64):
                with patch(
                    "app.main.terminal.send",
                    new_callable=AsyncMock,
                    return_value=True,
                ) as ws_send:
                    status_code, _ = await post_json(
                        "/api/print",
                        {
                            "bitmap_b64": bad_b64,
                            "width": 2,
                            "height": 2,
                            "density": 3,
                        },
                    )
                self.assertEqual(status_code, 422)
                ws_send.assert_not_awaited()

    async def test_rejects_mismatched_decoded_length_with_422(self) -> None:
        # "AAAA" decodes to 3 bytes, while 2x2 requires 4 bytes
        with patch(
            "app.main.terminal.send",
            new_callable=AsyncMock,
            return_value=True,
        ) as ws_send:
            status_code, _ = await post_json(
                "/api/print",
                {
                    "bitmap_b64": "AAAA",
                    "width": 2,
                    "height": 2,
                    "density": 3,
                },
            )

        self.assertEqual(status_code, 422)
        ws_send.assert_not_awaited()

    async def test_rejects_out_of_range_dimensions_with_422(self) -> None:
        invalid_dims = [
            (0, 2),
            (-1, 2),
            (MAX_IMAGE_DIMENSION + 1, 2),
            (2, 0),
            (2, -3),
            (2, MAX_IMAGE_DIMENSION + 1),
        ]
        for width, height in invalid_dims:
            with self.subTest(width=width, height=height):
                with patch(
                    "app.main.terminal.send",
                    new_callable=AsyncMock,
                    return_value=True,
                ) as ws_send:
                    status_code, _ = await post_json(
                        "/api/print",
                        {
                            "bitmap_b64": "AAAAAA==",
                            "width": width,
                            "height": height,
                            "density": 3,
                        },
                    )
                self.assertEqual(status_code, 422)
                ws_send.assert_not_awaited()

    async def test_rejects_total_pixels_exceeding_max_source_pixels(self) -> None:
        b64 = base64.b64encode(bytes(6)).decode("ascii")
        with (
            patch("app.main.MAX_SOURCE_PIXELS", 4),
            patch(
                "app.main.terminal.send",
                new_callable=AsyncMock,
                return_value=True,
            ) as ws_send,
        ):
            status_code, _ = await post_json(
                "/api/print",
                {
                    "bitmap_b64": b64,
                    "width": 3,
                    "height": 2,
                    "density": 3,
                },
            )

        self.assertEqual(status_code, 422)
        ws_send.assert_not_awaited()

    def test_rejects_excessive_encoded_length_before_base64_decode(self) -> None:
        huge_b64 = "A" * 1024
        with (
            patch("app.main.base64.b64decode") as mock_decode,
            self.assertRaises(ValidationError),
        ):
            BitmapPrintRequest(
                bitmap_b64=huge_b64,
                width=2,
                height=2,
                density=3,
            )
        mock_decode.assert_not_called()

    async def test_rejects_out_of_range_density_with_422(self) -> None:
        for density in (MIN_PRINT_DENSITY - 1, -2, MAX_PRINT_DENSITY + 1, 99):
            with self.subTest(density=density):
                with patch(
                    "app.main.terminal.send",
                    new_callable=AsyncMock,
                    return_value=True,
                ) as ws_send:
                    status_code, _ = await post_json(
                        "/api/print",
                        {
                            "bitmap_b64": "AAAAAA==",
                            "width": 2,
                            "height": 2,
                            "density": density,
                        },
                    )
                self.assertEqual(status_code, 422)
                ws_send.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
