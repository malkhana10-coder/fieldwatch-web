import { describe, it, expect } from 'vitest'
import { centroid, bearingDeg, compassDir } from '../src/engine/geo.js'
import { telegramUrl, webhookUrl, postAlert } from '../src/engine/notify.js'
import { parseSidecarSighting, parseSidecarLine } from '../src/engine/sidecar.js'

describe('geo helpers', () => {
  it('centroid averages points and returns null when empty', () => {
    expect(centroid([])).toBeNull()
    const c = centroid([{ lat: 0, lon: 0 }, { lat: 10, lon: 10 }])
    expect(c.lat).toBeCloseTo(5)
    expect(c.lon).toBeCloseTo(5)
  })
  it('bearing is 0=N, 90=E, 180=S, 270=W', () => {
    const a = { lat: 0, lon: 0 }
    expect(bearingDeg(a, { lat: 1, lon: 0 })).toBeCloseTo(0, 0)
    expect(bearingDeg(a, { lat: 0, lon: 1 })).toBeCloseTo(90, 0)
    expect(bearingDeg(a, { lat: -1, lon: 0 })).toBeCloseTo(180, 0)
    expect(bearingDeg(a, { lat: 0, lon: -1 })).toBeCloseTo(270, 0)
  })
  it('compassDir maps to 8-point labels', () => {
    expect(compassDir(0)).toBe('N')
    expect(compassDir(45)).toBe('NE')
    expect(compassDir(90)).toBe('E')
    expect(compassDir(180)).toBe('S')
    expect(compassDir(270)).toBe('W')
    expect(compassDir(359)).toBe('N')
  })
})

describe('outbound alert builders', () => {
  it('telegramUrl encodes text and requires bot+chat', () => {
    const u = telegramUrl('B0T', '123', 'hi there')
    expect(u).toContain('https://api.telegram.org/botB0T/sendMessage')
    expect(u).toContain('chat_id=123')
    expect(u).toContain('text=hi%20there')
    expect(u).toContain('parse_mode=HTML')
    expect(telegramUrl('', '123', 'x')).toBeNull()
    expect(telegramUrl('B', '', 'x')).toBeNull()
  })
  it('webhookUrl substitutes {text} and rejects a template without it', () => {
    expect(webhookUrl('https://x/{text}/ok', 'a b')).toBe('https://x/a%20b/ok')
    expect(webhookUrl('https://x/nothing', 'a')).toBeNull()
    expect(webhookUrl('', 'a')).toBeNull()
  })
  it('postAlert with no channels returns empty and fires nothing', () => {
    expect(postAlert({ telegramBot: '', telegramChat: '', webhookUrl: '' }, 'x')).toEqual([])
  })
})

describe('sidecar wire parser', () => {
  it('normalizes a WIFI sighting', () => {
    const s = parseSidecarSighting({ kind: 'WiFi', mac: ' aa:bb:cc:dd:ee:ff ', name: 'x', rssi: -40, channel: 6, hidden: true })
    expect(s.kind).toBe('WIFI')
    expect(s.mac).toBe('aa:bb:cc:dd:ee:ff')
    expect(s.rssi).toBe(-40)
    expect(s.hidden).toBe(true)
  })
  it('accepts BLE mfg company id under both key names', () => {
    const s = parseSidecarSighting({ kind: 'BLE', mac: 'C2:00:00:00:00:01', mfg: [{ company: 0x4c, data: '0102' }], svcData: [{ uuid: 'FEED' }] })
    expect(s.mfg[0].companyId).toBe(0x4c)
    expect(s.mfg[0].dataHex).toBe('0102')
    expect(s.svcData[0].uuid).toBe('FEED')
  })
  it('rejects non-radio kinds and missing MACs', () => {
    expect(parseSidecarSighting({ kind: 'GPS', mac: 'x' })).toBeNull()
    expect(parseSidecarSighting({ kind: 'WIFI' })).toBeNull()
  })
  it('parses JSON-lines and ignores comments/junk', () => {
    expect(parseSidecarLine('# ignore me')).toBeNull()
    expect(parseSidecarLine('not json')).toBeNull()
    const p = parseSidecarLine('{"kind":"WIFI","mac":"aa:bb:cc:dd:ee:ff","name":"x","rssi":-40}')
    expect(p.mac).toBe('aa:bb:cc:dd:ee:ff')
    expect(p.rssi).toBe(-40)
  })
})
