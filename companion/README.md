# Fieldwatch companion (sidecar)

Browsers cannot see Wi-Fi access points, and Bluetooth LE scanning is
permission-gated and unreliable in a tab. The app's **Sidecar bridge** source
therefore reads passive sightings from a local WebSocket
(`ws://127.0.0.1:8189` by default) and a companion on real hardware does the
actual receiving. Every scan is passive receive-only — no transmission, no
probing, no joining.

```
  ESP32  ──serial──▶  relay.py  ──ws──▶  fieldwatch-web (browser)
  Android ──ws/logcat──▶  relay.py  ──ws──▶  fieldwatch-web (browser)
```

## Files

| Path | What it is |
|------|------------|
| `relay.py` | WebSocket server + JSON-lines bridge (Python, `pip install websockets`) |
| `esp32/esp32_relay.ino` | ESP32 passive Wi-Fi scanner → JSON-lines over serial |
| `android/README.md` | Contract + minimum steps for an Android companion |

## Quick start

```bash
pip install websockets

# 1) start the relay (replay a captured log for a quick smoke test)
python companion/relay.py --file sample.jsonl

# 2) in the app: Settings → Source → "Sidecar bridge", then Start
```

## Wire format

One JSON object per line, identical to `src/engine/sidecar.js`:

```json
{"kind":"WIFI","mac":"AA:BB:CC:DD:EE:FF","name":"MyNet","rssi":-58,
 "channel":6,"freq":2437,"security":"WPA2-PSK","hidden":false,
 "mfg":[{"companyId":76,"dataHex":"..."}],
 "uuids":[],"svcData":[],"vendorIe":[],
 "lat":24.7136,"lon":46.6753}
```

Lines starting with `#` are ignored. `lat`/`lon` are the scanner's own position
when it heard the radio — the app uses them for bearing/co-travel/triangulation,
never to claim where the target device physically is.
