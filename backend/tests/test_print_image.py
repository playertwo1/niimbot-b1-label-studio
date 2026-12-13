import base64
import io
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException, UploadFile
from PIL import Image

from app.main import queue_print_image


def make_png_upload() -> UploadFile:
    image = Image.new("L", (3, 2))
    image.putdata((0, 255, 0, 255, 255, 0))

    encoded = io.BytesIO()
    image.save(encoded, format="PNG")
    encoded.seek(0)
    return UploadFile(filename="pixels.png", file=encoded)


class QueuePrintImageTests(unittest.IsolatedAsyncioTestCase):
    async def test_sends_one_byte_per_pixel_in_row_major_order(self) -> None:
        upload = make_png_upload()
        self.addAsyncCleanup(upload.close)

        with patch(
            "app.main.terminal.send",
            new_callable=AsyncMock,
            return_value=True,
        ) as send:
            result = await queue_print_image(
                file=upload,
                width=None,
                height=None,
                density=3,
            )

        self.assertEqual(result, {"queued": 1})
        send.assert_awaited_once()
        assert send.await_args is not None
        message = send.await_args.args[0]
        self.assertEqual(message["width"], 3)
        self.assertEqual(message["height"], 2)

        payload = base64.b64decode(message["bitmap_b64"], validate=True)
        self.assertEqual(len(payload), message["width"] * message["height"])
        self.assertEqual(payload, bytes((0, 255, 0, 255, 255, 0)))
        self.assertTrue(set(payload).issubset({0, 255}))

    async def test_returns_503_when_terminal_is_disconnected(self) -> None:
        upload = make_png_upload()
        self.addAsyncCleanup(upload.close)

        with (
            patch(
                "app.main.terminal.send",
                new_callable=AsyncMock,
                return_value=False,
            ) as send,
            self.assertRaises(HTTPException) as raised,
        ):
            await queue_print_image(
                file=upload,
                width=None,
                height=None,
                density=3,
            )

        send.assert_awaited_once()
        self.assertEqual(raised.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
