// Sidecar link: browsers cannot see Wi-Fi APs and most cannot scan BLE, so a
// companion (Android service, ESP32 + relay, or any bridge) streams passive
// sightings to this page as JSON-lines over a WebSocket. This module holds the
// wire format and the client; the reference companions live under /companion.
//
// Wire format (one JSON object per line, or one per WebSocket message):
//   { "kind":"WIFI"|"BLE", "mac":"AA:BB:..", "name":"...", "rssi":-58,
//     "channel":6, "freq":2437, "security":"WPA2-PSK", "hidden":false,
//     "mfg":[{"companyId":76,"dataHex":"..."}],
//     "uuids":["FEED"], "svcData":[{"uuid":"FEED","dataHex":"..."}],
//     "vendorIe":["FA:0B:BC"], "lat":24.7, "lon":46.6 }
// Lines starting with '#' are ignored.

function num(v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export function parseSidecarSighting(o) {
  if (!o || typeof o !== 'object') return null
  const kind = String(o.kind || '').toUpperCase()
  if (kind !== 'WIFI' && kind !== 'BLE') return null
  const mac = String(o.mac || '').trim()
  if (!mac) return null
  const norm = (arr) => (Array.isArray(arr) ? arr : [])
  return {
    kind,
    mac,
    name: String(o.name || ''),
    hidden: !!o.hidden,
    rssi: num(o.rssi, -100),
    channel: num(o.channel),
    freq: num(o.freq),
    security: String(o.security || ''),
    mfg: norm(o.mfg).map((m) => ({ companyId: num(m.companyId ?? m.company), dataHex: String(m.dataHex ?? m.data ?? '') })),
    uuids: norm(o.uuids).map(String),
    svcData: norm(o.svcData).map((s) => ({ uuid: String(s.uuid || ''), dataHex: String(s.dataHex ?? s.data ?? '') })),
    vendorIe: norm(o.vendorIe).map(String),
    lat: o.lat != null ? num(o.lat) : null,
    lon: o.lon != null ? num(o.lon) : null,
  }
}

export function parseSidecarLine(line) {
  const s = String(line || '').trim()
  if (!s || s.startsWith('#')) return null
  try { return parseSidecarSighting(JSON.parse(s)) } catch { return null }
}

/** WebSocket client with bounded exponential-backoff reconnect. */
export class SidecarLink {
  constructor(url, onSighting, onStatus) {
    this.url = url
    this.onSighting = onSighting
    this.onStatus = onStatus
    this.ws = null
    this.closed = false
    this.retry = 0
  }
  connect() {
    if (this.closed) return
    if (typeof WebSocket === 'undefined') { this.onStatus?.('unsupported'); return }
    this.onStatus?.('connecting')
    try { this.ws = new WebSocket(this.url) } catch { this.onStatus?.('error'); return }
    this.ws.onopen = () => { this.retry = 0; this.onStatus?.('open') }
    this.ws.onmessage = (ev) => {
      const s = parseSidecarLine(ev.data)
      if (s) this.onSighting(s)
    }
    this.ws.onclose = () => { this.onStatus?.('closed'); this.reconnect() }
    this.ws.onerror = () => { this.onStatus?.('error') }
  }
  reconnect() {
    if (this.closed || this.retry >= 10) return
    this.retry++
    setTimeout(() => this.connect(), Math.min(1000 * 2 ** (this.retry - 1), 15000))
  }
  close() {
    this.closed = true
    try { this.ws?.close() } catch { /* ignore */ }
  }
}
