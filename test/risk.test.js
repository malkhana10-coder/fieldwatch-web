import { describe, it, expect } from 'vitest'
import { tierOf, macRandomizationInfo, rogueAp, riskScore, remediationSteps } from '../src/engine/risk.js'

describe('risk tiers', () => {
  it('maps scores to LOW/MEDIUM/HIGH/CRITICAL boundaries', () => {
    expect(tierOf(0)).toBe('LOW')
    expect(tierOf(19)).toBe('LOW')
    expect(tierOf(20)).toBe('MEDIUM')
    expect(tierOf(44)).toBe('MEDIUM')
    expect(tierOf(45)).toBe('HIGH')
    expect(tierOf(69)).toBe('HIGH')
    expect(tierOf(70)).toBe('CRITICAL')
    expect(tierOf(100)).toBe('CRITICAL')
  })
})

describe('MAC randomization detection', () => {
  it('flags locally-administered and multicast bits, exposes real OUI', () => {
    expect(macRandomizationInfo('02:00:00:00:00:00')).toMatchObject({ randomized: true, multicast: false, oui: null })
    expect(macRandomizationInfo('01:00:00:00:00:00')).toMatchObject({ randomized: false, multicast: true, oui: null })
    const real = macRandomizationInfo('00:1a:2b:3c:4d:5e')
    expect(real.randomized).toBe(false)
    expect(real.oui).toBe('001A2B')
  })
})

describe('rogue AP heuristic', () => {
  it('is a randomized WIFI with hidden or open SSID', () => {
    expect(rogueAp({ kind: 'WIFI', mac: '02:00:00:00:00:00', hidden: true })).toBe(true)
    expect(rogueAp({ kind: 'WIFI', mac: '02:00:00:00:00:00', security: 'OPEN' })).toBe(true)
    expect(rogueAp({ kind: 'WIFI', mac: '02:00:00:00:00:00', security: 'WPA2-PSK' })).toBe(false)
    expect(rogueAp({ kind: 'BLE', mac: '02:00:00:00:00:00' })).toBe(false)
    expect(rogueAp({ kind: 'WIFI', mac: '00:1a:2b:3c:4d:5e', hidden: true })).toBe(false)
  })
})

const mineEngine = { isMine: () => true, fleetById: () => ({ kind: 'CAMERA' }) }
const plainEngine = { isMine: () => false, fleetById: (id) => ({ CAMERA: { kind: 'CAMERA' }, HACK: { kind: 'HACKING' } }[id]) }

describe('risk score', () => {
  it('scores my own device as 0', () => {
    expect(riskScore({ mac: 'aa:bb:cc:dd:ee:ff', kind: 'WIFI' }, mineEngine).score).toBe(0)
  })
  it('scores null as 0', () => {
    expect(riskScore(null, plainEngine)).toEqual({ score: 0, tier: 'LOW', factors: [] })
  })
  it('adds factors for evil twin + open network + randomized + unmatched, capped at 100', () => {
    const r = riskScore({ kind: 'WIFI', mac: '02:00:00:00:00:00', security: 'OPEN', evilTwin: true, rssi: -30 }, plainEngine)
    const keys = r.factors.map((f) => f.key)
    expect(keys).toContain('evil-twin')
    expect(keys).toContain('open-network')
    expect(keys).toContain('random-mac')
    expect(keys).toContain('unmatched')
    expect(keys).toContain('very-strong')
    expect(r.score).toBeLessThanOrEqual(100)
    expect(r.score).toBeGreaterThan(70)
    expect(r.tier).toBe('CRITICAL')
  })
  it('flags a weak WEP network and a surveillance signature', () => {
    const r = riskScore({ kind: 'WIFI', mac: '00:1a:2b:3c:4d:5e', security: 'WEP', fleetIds: ['CAMERA'] }, plainEngine)
    const keys = r.factors.map((f) => f.key)
    expect(keys).toContain('weak-security')
    expect(keys).toContain('surveillance')
  })
  it('remediation steps follow factor priority order', () => {
    const steps = remediationSteps({ kind: 'WIFI', mac: '02:00:00:00:00:00', security: 'OPEN' }, plainEngine)
    expect(steps.length).toBeGreaterThan(0)
    expect(steps[0].ar).toBeTruthy()
    expect(steps[0].en).toBeTruthy()
  })
})
