import asyncio
import base64
import io
import threading
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException, UploadFile
from PIL import Image

from app.main import (
    MAX_CONCURRENT_IMAGE_JOBS,
    MAX_IMAGE_DIMENSION,
    _decode_and_encode_bitmap,
    queue_print_image,
    status,
)


def make_png_upload(
    size: tuple[int, int] = (3, 2),
    pixels: tuple[int, ...] = (0, 255, 0, 255, 255, 0),
    filename: str = "pixels.png",
) -> UploadFile:
    image = Image.new("L", size)
    image.putdata(pixels)

    encoded = io.BytesIO()
    image.save(encoded, format="PNG")
    encoded.seek(0)
    return UploadFile(filename=filename, file=encoded)


def make_raw_upload(payload: bytes, filename: str = "upload.bin") -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(payload))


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

    async def test_resizes_preserving_aspect_ratio_and_emits_binary_bytes(self) -> None:
        upload = make_png_upload(size=(4, 2), pixels=(0, 255, 0, 255, 255, 0, 255, 0))
        self.addAsyncCleanup(upload.close)

        with patch(
            "app.main.terminal.send",
            new_callable=AsyncMock,
            return_value=True,
        ) as send:
            result = await queue_print_image(
                file=upload,
                width=8,
                height=None,
                density=4,
            )

        self.assertEqual(result, {"queued": 1})
        assert send.await_args is not None
        message = send.await_args.args[0]
        self.assertEqual(message["width"], 8)
        self.assertEqual(message["height"], 4)
        self.assertEqual(message["density"], 4)
        payload = base64.b64decode(message["bitmap_b64"], validate=True)
        self.assertEqual(len(payload), 8 * 4)
        self.assertTrue(set(payload).issubset({0, 255}))

    async def test_returns_400_on_empty_upload(self) -> None:
        upload = make_raw_upload(b"", filename="empty.png")
        self.addAsyncCleanup(upload.close)

        with self.assertRaises(HTTPException) as raised:
            await queue_print_image(file=upload)

        self.assertEqual(raised.exception.status_code, 400)

    async def test_returns_400_on_corrupt_image_upload(self) -> None:
        upload = make_raw_upload(b"not a valid image payload", filename="corrupt.png")
        self.addAsyncCleanup(upload.close)

        with self.assertRaises(HTTPException) as raised:
            await queue_print_image(file=upload)

        self.assertEqual(raised.exception.status_code, 400)

    async def test_returns_413_on_oversized_upload(self) -> None:
        upload = make_raw_upload(b"x" * 128, filename="large.png")
        self.addAsyncCleanup(upload.close)

        with (
            patch("app.main.MAX_IMAGE_UPLOAD_BYTES", 64),
            self.assertRaises(HTTPException) as raised,
        ):
            await queue_print_image(file=upload)

        self.assertEqual(raised.exception.status_code, 413)

    async def test_returns_413_when_source_pixel_count_exceeds_limit(self) -> None:
        upload = make_png_upload(size=(3, 2))
        self.addAsyncCleanup(upload.close)

        with (
            patch("app.main.MAX_SOURCE_PIXELS", 4),
            self.assertRaises(HTTPException) as raised,
        ):
            await queue_print_image(file=upload)

        self.assertEqual(raised.exception.status_code, 413)

    async def test_returns_422_on_invalid_dimensions(self) -> None:
        invalid_cases: list[tuple[int | None, int | None]] = [
            (0, None),
            (-10, None),
            (MAX_IMAGE_DIMENSION + 1, None),
            (None, 0),
            (None, -5),
            (None, MAX_IMAGE_DIMENSION + 1),
        ]
        for width, height in invalid_cases:
            with self.subTest(width=width, height=height):
                upload = make_png_upload()
                self.addAsyncCleanup(upload.close)
                with self.assertRaises(HTTPException) as raised:
                    await queue_print_image(file=upload, width=width, height=height)
                self.assertEqual(raised.exception.status_code, 422)

    async def test_returns_422_when_aspect_ratio_computed_dimension_out_of_bounds(
        self,
    ) -> None:
        # 100x1 resized to height=100 computes width=10000 (> MAX_IMAGE_DIMENSION)
        wide_upload = make_png_upload(size=(100, 1), pixels=(0,) * 100)
        self.addAsyncCleanup(wide_upload.close)
        with self.assertRaises(HTTPException) as raised_high:
            await queue_print_image(file=wide_upload, width=None, height=100)
        self.assertEqual(raised_high.exception.status_code, 422)

        # 1x100 resized to height=1 computes width=int(1 * 1/100) == 0 (< 1)
        tall_upload = make_png_upload(size=(1, 100), pixels=(0,) * 100)
        self.addAsyncCleanup(tall_upload.close)
        with self.assertRaises(HTTPException) as raised_zero:
            await queue_print_image(file=tall_upload, width=None, height=1)
        self.assertEqual(raised_zero.exception.status_code, 422)

    async def test_decodes_off_event_loop_so_status_stays_responsive(self) -> None:
        upload = make_png_upload()
        self.addAsyncCleanup(upload.close)

        main_thread_id = threading.get_ident()
        worker_thread_ids: list[int] = []
        started = threading.Event()
        release = threading.Event()

        def slow_decode(
            data: bytes,
            width: int | None,
            height: int | None,
            *,
            max_source_pixels: int,
        ) -> tuple[str, int, int]:
            worker_thread_ids.append(threading.get_ident())
            started.set()
            release.wait(timeout=5.0)
            return _decode_and_encode_bitmap(
                data,
                width,
                height,
                max_source_pixels=max_source_pixels,
            )

        with (
            patch("app.main._decode_and_encode_bitmap", side_effect=slow_decode),
            patch(
                "app.main.terminal.send",
                new_callable=AsyncMock,
                return_value=True,
            ),
        ):
            decode_task = asyncio.create_task(queue_print_image(file=upload))
            try:
                entered = await asyncio.to_thread(started.wait, 2.0)
                self.assertTrue(entered, "worker thread did not start decoding")
                self.assertFalse(decode_task.done())

                # Event loop must stay responsive for /api/status while decoding runs
                status_payload = await asyncio.wait_for(status(), timeout=1.0)
                self.assertIn("terminal_connected", status_payload)
                self.assertFalse(decode_task.done())
            finally:
                release.set()

            result = await decode_task

        self.assertEqual(result, {"queued": 1})
        self.assertEqual(len(worker_thread_ids), 1)
        self.assertNotEqual(worker_thread_ids[0], main_thread_id)

    async def test_semaphore_bounds_concurrent_decode_jobs(self) -> None:
        total_jobs = MAX_CONCURRENT_IMAGE_JOBS + 1
        uploads = [make_png_upload() for _ in range(total_jobs)]
        for upload in uploads:
            self.addAsyncCleanup(upload.close)

        lock = threading.Lock()
        active = 0
        max_active = 0
        two_active = threading.Event()
        release = threading.Event()

        def tracked_decode(
            data: bytes,
            width: int | None,
            height: int | None,
            *,
            max_source_pixels: int,
        ) -> tuple[str, int, int]:
            nonlocal active, max_active
            with lock:
                active += 1
                max_active = max(max_active, active)
                if active == MAX_CONCURRENT_IMAGE_JOBS:
                    two_active.set()
            try:
                release.wait(timeout=5.0)
                return _decode_and_encode_bitmap(
                    data,
                    width,
                    height,
                    max_source_pixels=max_source_pixels,
                )
            finally:
                with lock:
                    active -= 1

        with (
            patch("app.main._decode_and_encode_bitmap", side_effect=tracked_decode),
            patch(
                "app.main.terminal.send",
                new_callable=AsyncMock,
                return_value=True,
            ),
        ):
            tasks = [
                asyncio.create_task(queue_print_image(file=upload))
                for upload in uploads
            ]
            try:
                saturated = await asyncio.to_thread(two_active.wait, 2.0)
                self.assertTrue(saturated)
                await asyncio.sleep(0.05)
                self.assertEqual(max_active, MAX_CONCURRENT_IMAGE_JOBS)
            finally:
                release.set()

            results = await asyncio.gather(*tasks)

        self.assertEqual(results, [{"queued": 1}] * total_jobs)
        self.assertEqual(max_active, MAX_CONCURRENT_IMAGE_JOBS)


if __name__ == "__main__":
    unittest.main()
