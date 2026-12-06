#!/usr/bin/env python3
"""Fieldwatch sidecar relay.

Bridges a companion scanner (Android logcat, ESP32 serial port, or any
JSON-lines feed) to the fieldwatch-web browser app over a WebSocket.

The app's "Sidecar bridge" source connects to ws://<host>:8189 and reads one
sighting object per message. This relay listens on that socket and forwards
each valid JSON-lines sighting (see src/engine/sidecar.js wire format) to every
connected app. Browsers cannot see Wi-Fi APs, so this is what turns the app's
passive scan on.

Usage:
  # stream from stdin (piped from adb logcat or an ESP32 serial port)
  adb logcat -s SIDECAR | python relay.py

  # replay a captured JSON-lines log, looping forever so the app keeps feeding
  python relay.py --file sightings.jsonl

  # relay on the LAN so a phone can push to a laptop running the app
  python relay.py --host 0.0.0.0 --port 8189

Dependencies:
  pip install websockets
"""
import argparse
import asyncio
import json
import sys

try:
    import websockets
except ImportError:
    sys.exit("Missing dependency: pip install websockets")

CLIENTS = set()


def valid_line(line):
    line = line.strip()
    if not line or line.startswith('#'):
        return None
    try:
        obj = json.loads(line)
    except json.JSONDecodeError:
        return None
    if str(obj.get('kind', '')).upper() not in ('WIFI', 'BLE') or not obj.get('mac'):
        return None
    return line


async def stdin_lines():
    loop = asyncio.get_running_loop()
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if line == '':
            await asyncio.sleep(0.2)
            continue
        yield line


async def file_lines(path):
    while True:
        with open(path, encoding='utf-8') as fh:
            for raw in fh:
                line = valid_line(raw)
                if line is not None:
                    yield line
                await asyncio.sleep(1.0)
        await asyncio.sleep(1.0)


async def broadcast(source):
    async for line in source:
        line = valid_line(line)
        if line is None:
            continue
        if not CLIENTS:
            continue
        dead = []
        for ws in list(CLIENTS):
            try:
                await ws.send(line)
            except Exception:
                dead.append(ws)
        for ws in dead:
            CLIENTS.discard(ws)


async def handler(ws):
    CLIENTS.add(ws)
    try:
        async for _ in ws:  # app may send pings/commands; ignore
            pass
    finally:
        CLIENTS.discard(ws)


async def main():
    ap = argparse.ArgumentParser(description='Fieldwatch sidecar relay')
    ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--port', type=int, default=8189)
    ap.add_argument('--file', default=None, help='replay JSON-lines file instead of stdin')
    args = ap.parse_args()

    src = file_lines(args.file) if args.file else stdin_lines()
    server = await websockets.serve(handler, args.host, args.port)
    print(f'[relay] listening on ws://{args.host}:{args.port} '
          f'({"replaying " + args.file if args.file else "reading stdin"})', flush=True)
    await asyncio.gather(server.wait_closed(), broadcast(src))


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
