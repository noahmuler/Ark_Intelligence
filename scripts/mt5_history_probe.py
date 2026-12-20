import argparse
import getpass
import json
import struct
import sys
from collections import Counter

from mt5direct import MT5Client
from mt5direct.constants.commands import CMD_HISTORY
from mt5direct.exceptions import MT5Error
from mt5direct.protocol.layouts import DEAL_RECORD_SIZE, ORDER_RECORD_SIZE
from websocket import WebSocketException


UNKNOWN_FIELD_RANGES = ((224, 248), (332, 356))


class MT5HistoryError(RuntimeError):
    pass


def inspect_history_payload(payload: bytes) -> dict[str, object]:
    if len(payload) < 4:
        raise ValueError("MT5 history response is missing its deal count")

    deal_count = struct.unpack_from("<I", payload, 0)[0]
    deal_records_end = 4 + deal_count * DEAL_RECORD_SIZE
    order_count_offset = deal_records_end
    if order_count_offset + 4 > len(payload):
        raise ValueError("MT5 history response contains truncated deal records")

    order_count = struct.unpack_from("<I", payload, order_count_offset)[0]
    order_records_end = order_count_offset + 4 + order_count * ORDER_RECORD_SIZE
    if order_records_end > len(payload):
        raise ValueError("MT5 history response contains truncated order records")

    action_counts: Counter[int] = Counter()
    entry_counts: Counter[int] = Counter()
    unknown_nonzero_offsets: set[int] = set()
    for index in range(deal_count):
        offset = 4 + index * DEAL_RECORD_SIZE
        record = payload[offset : offset + DEAL_RECORD_SIZE]
        action_counts[struct.unpack_from("<I", record, 152)[0]] += 1
        entry_counts[struct.unpack_from("<I", record, 156)[0]] += 1
        for start, end in UNKNOWN_FIELD_RANGES:
            for field_offset in range(start, end, 8):
                if any(record[field_offset : field_offset + 8]):
                    unknown_nonzero_offsets.add(field_offset)

    return {
        "dealCount": deal_count,
        "historyOrderCount": order_count,
        "actionCodeCounts": dict(sorted(action_counts.items())),
        "entryCodeCounts": dict(sorted(entry_counts.items())),
        "unknownFieldOffsetsWithData": sorted(unknown_nonzero_offsets),
        "trailingByteCount": len(payload) - order_records_end,
    }


def probe_history(server: str, login: int, password: str) -> dict[str, object]:
    client = MT5Client.from_server(server)
    try:
        client.connect()
        client.login(login, password)
        frame = client.account.request(
            CMD_HISTORY,
            struct.pack("<II", 0, 0),
            timeout=30,
        )
        if frame is None:
            raise TimeoutError("MT5 history request timed out or the connection closed")
        if frame.status != 0:
            raise MT5HistoryError(f"MT5 history request failed with status {frame.status}")
        return inspect_history_payload(frame.payload)
    finally:
        try:
            client.close()
        finally:
            client.state.password = None
            client.state.login_token = None
            client.state.login_id = None
            client.session.cookie = None
            password = ""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read and summarize raw MT5 demo-account history without saving credentials."
    )
    parser.parse_args(argv)

    server = input("MT5 server (for example Exness-MT5Trial6): ").strip()
    login_text = input("MT5 account number: ").strip()
    if not server or not login_text.isdigit():
        print("Enter a server name and a numeric MT5 account number.", file=sys.stderr)
        return 2

    password = getpass.getpass("MT5 investor password: ")
    if not password:
        print("Investor password is required.", file=sys.stderr)
        return 2

    try:
        result = probe_history(server, int(login_text), password)
    except (MT5Error, MT5HistoryError, OSError, TimeoutError, ValueError, WebSocketException) as error:
        print(f"MT5 history probe failed: {error}", file=sys.stderr)
        return 1
    finally:
        password = ""

    print(json.dumps(result, indent=2))
    print(
        "This probe does not save credentials or upload history. "
        "Nonzero unknown field offsets and nonstandard action codes need "
        "interpretation against demo-account records before app integration."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
