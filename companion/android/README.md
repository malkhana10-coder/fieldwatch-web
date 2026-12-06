# Android companion (reference)

Browsers on a phone cannot scan Wi-Fi in the background and Bluetooth LE scans
are gated by permission prompts, so fieldwatch-web ships with a sidecar
contract instead: an Android app streams passive sightings as JSON-lines and a
relay forwards them to the browser over a WebSocket.

## Contract (one JSON object per line — see `src/engine/sidecar.js`)

```json
{"kind":"WIFI","mac":"AA:BB:CC:DD:EE:FF","name":"MyNet","rssi":-58,
 "channel":6,"freq":2437,"security":"WPA2-PSK","hidden":false,
 "mfg":[],"uuids":[],"svcData":[],"vendorIe":[],
 "lat":24.7136,"lon":46.6753}
```

- `kind` is `WIFI` or `BLE` (anything else is dropped).
- `mac` is required.
- `mfg` entries: `{"companyId":76,"dataHex":"..."}` — the OUI/company prefix is
  what lets fieldwatch fingerprint vendors (Raspberry Pi, ESP32, Xiaomi, …).
- `lat`/`lon` are **where the phone was when it heard the radio** (the app
  triangulates RSSI from these, it does not claim the radio's location).

## Minimum implementation

1. **Permissions:** `ACCESS_FINE_LOCATION`, `CHANGE_WIFI_STATE`,
   `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `ACCESS_BACKGROUND_LOCATION`.
2. **Wi-Fi:** `WifiManager.startScan()` on a loop (~every 15 s), read
   `ScanResult` list (BSSID, SSID, level, frequency → channel, capabilities →
   security). Passive only — never connect.
3. **BLE:** `BluetoothLeScanner.startScan` with a `ScanCallback`; capture
   `ScanResult.getDevice()`, RSSI, `ScanRecord` service UUIDs, service data and
   manufacturer data (`companyId` + bytes).
4. **Emit:** log each sighting as the JSON line above (e.g. `Log.i("SIDECAR",
   json)`) or write directly to a WebSocket relay. Adb users can pipe
   `adb logcat -s SIDECAR` straight into `companion/relay.py`.
5. **Location:** attach the current `FusedLocationProvider` fix to each sighting
   so the browser can compute bearings and co-travel.

## Relay

The phone can push straight to the WebSocket relay:

```bash
# on the laptop running fieldwatch-web
python companion/relay.py --host 0.0.0.0 --port 8189
```

or the app can open a WebSocket to `ws://<laptop-ip>:8189` and send the same
JSON-lines. Either way the browser app just connects to `ws://127.0.0.1:8189`
via the "Sidecar bridge" source.
