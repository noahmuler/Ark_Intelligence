import struct
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from mt5direct.protocol.layouts import DEAL_RECORD_SIZE, ORDER_RECORD_SIZE

from scripts.mt5_history_probe import inspect_history_payload, probe_history


class InspectHistoryPayloadTests(unittest.TestCase):
    def test_summarizes_deals_orders_and_unknown_fields_without_values(self):
        deal = bytearray(DEAL_RECORD_SIZE)
        struct.pack_into("<I", deal, 152, 2)
        struct.pack_into("<I", deal, 156, 1)
        struct.pack_into("<d", deal, 224, 1.25)
        order = bytes(ORDER_RECORD_SIZE)
        payload = (
            struct.pack("<I", 1)
            + deal
            + struct.pack("<I", 1)
            + order
            + b"\x00\x00"
        )

        result = inspect_history_payload(payload)

        self.assertEqual(result["dealCount"], 1)
        self.assertEqual(result["historyOrderCount"], 1)
        self.assertEqual(result["actionCodeCounts"], {2: 1})
        self.assertEqual(result["entryCodeCounts"], {1: 1})
        self.assertEqual(result["unknownFieldOffsetsWithData"], [224])
        self.assertEqual(result["trailingByteCount"], 2)

    def test_rejects_truncated_deal_and_order_sections(self):
        with self.assertRaisesRegex(ValueError, "missing its deal count"):
            inspect_history_payload(b"")

        with self.assertRaisesRegex(ValueError, "truncated deal records"):
            inspect_history_payload(struct.pack("<I", 1))

        payload = struct.pack("<I", 0) + struct.pack("<I", 1)
        self.assertLess(len(payload), 4 + 4 + ORDER_RECORD_SIZE)
        with self.assertRaisesRegex(ValueError, "truncated order records"):
            inspect_history_payload(payload)


class ProbeHistoryTests(unittest.TestCase):
    def test_clears_credentials_and_session_tokens_after_failed_request(self):
        class FakeClient:
            def __init__(self):
                self.state = SimpleNamespace(
                    password=None,
                    login_token=b"session-token",
                    login_id=123,
                )
                self.session = SimpleNamespace(cookie="session-cookie")
                self.account = SimpleNamespace(request=lambda *args, **kwargs: None)
                self.closed = False

            def connect(self):
                pass

            def login(self, login, password):
                self.state.password = password

            def close(self):
                self.closed = True

        client = FakeClient()
        with patch("scripts.mt5_history_probe.MT5Client.from_server", return_value=client):
            with self.assertRaisesRegex(TimeoutError, "timed out"):
                probe_history("demo-server", 123, "investor-password")

        self.assertTrue(client.closed)
        self.assertIsNone(client.state.password)
        self.assertIsNone(client.state.login_token)
        self.assertIsNone(client.state.login_id)
        self.assertIsNone(client.session.cookie)


if __name__ == "__main__":
    unittest.main()
