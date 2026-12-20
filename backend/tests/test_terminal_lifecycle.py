import asyncio
import json
import unittest
from typing import Any, cast

from fastapi import HTTPException, WebSocket, WebSocketDisconnect

from app.main import (
    BitmapPrintRequest,
    TerminalManager,
    queue_print_batch,
    queue_print_bitmap,
    status,
    terminal,
    terminal_endpoint,
)


class FakeWebSocket:
    def __init__(self) -> None:
        self.accepted = False
        self.closed = False
        self.sent_messages: list[str] = []
        self._disconnect_event = asyncio.Event()

    async def accept(self) -> None:
        self.accepted = True

    async def receive_text(self) -> str:
        await self._disconnect_event.wait()
        raise WebSocketDisconnect(code=1000)

    async def send_text(self, data: str) -> None:
        if self.closed:
            raise RuntimeError("socket closed")
        self.sent_messages.append(data)

    async def close(self) -> None:
        self.closed = True
        self._disconnect_event.set()


class TerminalLifecycleTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        terminal.ws = None

    def tearDown(self) -> None:
        terminal.ws = None

    async def test_reconnect_does_not_drop_new_socket_when_old_socket_disconnects(
        self,
    ) -> None:
        manager = TerminalManager()
        ws1 = FakeWebSocket()
        ws2 = FakeWebSocket()

        await manager.connect(cast(WebSocket, ws1))
        self.assertTrue(manager.connected)
        self.assertIs(manager.ws, ws1)

        await manager.connect(cast(WebSocket, ws2))
        self.assertTrue(ws1.closed)
        self.assertTrue(manager.connected)
        self.assertIs(manager.ws, ws2)

        # Late disconnect from displaced socket must not clear active ws2
        manager.disconnect(cast(WebSocket, ws1))
        self.assertTrue(manager.connected)
        self.assertIs(manager.ws, ws2)

        # Disconnecting active socket clears connection
        manager.disconnect(cast(WebSocket, ws2))
        self.assertFalse(manager.connected)
        self.assertIsNone(manager.ws)

    async def test_endpoint_reconnect_keeps_print_endpoints_returning_202(
        self,
    ) -> None:
        ws1 = FakeWebSocket()
        ws2 = FakeWebSocket()

        task1 = asyncio.create_task(terminal_endpoint(cast(WebSocket, ws1)))
        await asyncio.sleep(0)
        self.assertTrue(ws1.accepted)
        self.assertTrue(terminal.connected)

        task2 = asyncio.create_task(terminal_endpoint(cast(WebSocket, ws2)))
        await asyncio.sleep(0)
        await task1  # ws1 closed and ran its WebSocketDisconnect cleanup

        self.assertTrue(ws1.closed)
        self.assertTrue(ws2.accepted)
        self.assertTrue(terminal.connected)
        self.assertIs(terminal.ws, ws2)
        self.assertEqual(await status(), {"terminal_connected": True})

        batch_result = await queue_print_batch(
            template_id="tpl-1",
            rows=[{"name": "Item A"}, {"name": "Item B"}],
        )
        self.assertEqual(batch_result, {"queued": 2})

        bitmap_result = await queue_print_bitmap(
            BitmapPrintRequest(
                bitmap_b64="AAAAAA==",
                width=2,
                height=2,
                density=3,
            )
        )
        self.assertEqual(bitmap_result, {"queued": 1})

        self.assertEqual(len(ws1.sent_messages), 0)
        self.assertEqual(len(ws2.sent_messages), 2)
        first_payload: dict[str, Any] = json.loads(ws2.sent_messages[0])
        second_payload: dict[str, Any] = json.loads(ws2.sent_messages[1])
        self.assertEqual(first_payload["type"], "queue:variables")
        self.assertEqual(first_payload["template_id"], "tpl-1")
        self.assertEqual(second_payload["type"], "queue:bitmap")
        self.assertEqual(second_payload["width"], 2)

        await ws2.close()
        await task2
        self.assertFalse(terminal.connected)

        with self.assertRaises(HTTPException) as raised:
            await queue_print_bitmap(
                BitmapPrintRequest(bitmap_b64="AAAAAA==", width=2, height=2, density=3)
            )
        self.assertEqual(raised.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
