import { useState, Fragment } from 'react'
import { useEngine, Sheet, Icon, Glyph, Sparkline, Switch, Setting, ago, copyText } from '../ui.jsx'
import { explainMatch, suggestFleet, hex4 } from '../engine/catalog.js'
import { serviceName } from '../engine/lookup.js'
import { maskMac } from '../engine/geo.js'
import { radioText } from '../engine/reports.js'
import { rogueAp } from '../engine/risk.js'
import { radioColor } from './Live.jsx'

const TIER_TAG = { LOW: 'ok', MEDIUM: 'info', HIGH: 'warn', CRITICAL: 'attn' }
const TIER_KEY = { LOW: 'riskLow', MEDIUM: 'riskMedium', HIGH: 'riskHigh', CRITICAL: 'riskCritical' }
import { SignatureEditor } from './Signatures.jsx'

export function Detail({ radioKey, onClose, onHunt }) {
  const e = useEngine()
  const t = e.t
  const r = e.radios.get(radioKey)
  const [newSig, setNewSig] = useState(null)
  if (!r) return null
  const privacy = e.settings.privacy
  const named = e.named[r.key] || {}
  const fleets = r.fleetIds.map((id) => e.fleetById(id)).filter(Boolean)
  const now = Date.now()
  const bearing = e.bearingTo(r)
  return (
    <Sheet title={<div className="row"><Glyph r={r} color={radioColor(e, r)} /><div style={{ minWidth: 0 }}><div className="ellipsis">{e.displayName(r) || (r.hidden ? t('hidden') : t('unknown'))}</div><div className="small muted mono">{maskMac(r.mac, privacy)}</div></div></div>} onClose={onClose}>
      <div className="stack">
        <div className="row wrap">
          <button className="btn primary" onClick={() => onHunt(r.key)}><Icon name="target" size={16} />{t('hunt')}</button>
          <button className="btn" onClick={async () => { await copyText(radioText(r, e, t)); e.toast(t('copied')) }}><Icon name="copy" size={16} />{t('share')}</button>
          <button className="btn" onClick={() => setNewSig(suggestFleet(r))}><Icon name="plus" size={16} />{t('createSignature')}</button>
          {r.newDevice && <span className="tag info"><Icon name="bell" size={11} />{t('newDevice')}</span>}
        </div>

        {fleets.filter((f) => f.attentionNote).map((f) => (
          <div key={f.id} className="note" style={{ background: 'var(--danger-soft)' }}>
            <div className="row" style={{ marginBottom: 4 }}><Icon name="alert" size={16} style={{ color: 'var(--danger)' }} /><b>{t('attention')} · {f.name}</b></div>
            <div dir="ltr" style={{ textAlign: 'start' }}>{f.attentionNote}</div>
          </div>
        ))}

        {r.evilTwin && (
          <div className="note" style={{ background: 'var(--danger-soft)' }}>
            <div className="row" style={{ marginBottom: 4 }}><Icon name="alert" size={16} style={{ color: 'var(--danger)' }} /><b>{t('evilTwin')}</b> <span className="tag attn">×{r.evilTwin.peers}</span></div>
            <div>{t('evilTwinHint', { n: r.evilTwin.peers })}</div>
          </div>
        )}

        {r.risk && r.risk.score > 0 && (
          <div className="card card-pad">
            <div className="row" style={{ alignItems: 'center', gap: 12 }}>
              <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }} className={'ltr ' + TIER_TAG[r.risk.tier]}>{r.risk.score}<span className="small muted"> /100</span></div>
              <div>
                <div className="small muted">{t('risk')}</div>
                <span className={'tag ' + TIER_TAG[r.risk.tier]}>{t(TIER_KEY[r.risk.tier])}</span>
              </div>
            </div>
            <div className="tiny faint" style={{ marginTop: 4 }}>{t('riskHint')}</div>
            <div className="stack" style={{ marginTop: 8 }}>
              {r.risk.factors.map((f) => (
                <div key={f.key} className="row" style={{ alignItems: 'center', gap: 8 }}>
                  <span className="tag mono ltr">+{f.weight}</span>
                  <span className="small">{t.lang === 'ar' ? f.label.ar : f.label.en}</span>
                </div>
              ))}
            </div>
            {rogueAp(r) && <div className="note" style={{ marginTop: 8, background: 'var(--danger-soft)' }}><Icon name="alert" size={14} style={{ color: 'var(--danger)' }} /> {t('rogueApHint')}</div>}
          </div>
        )}

        {r.risk && r.risk.factors.length > 0 && (
          <div className="card card-pad">
            <h3>{t('whatToDo')}</h3>
            <ol style={{ margin: 0, paddingInlineStart: 20 }}>
              {r.risk.factors.map((f, i) => <li key={i} className="small" style={{ marginBottom: 6 }}>{t.lang === 'ar' ? f.fix.ar : f.fix.en}</li>)}
            </ol>
          </div>
        )}

        <div className="card card-pad">
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div>
              <div className="small muted">{t('rssi')}</div>
              <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }} className="ltr">{r.rssi}<span className="small muted"> dBm</span></div>
              <div className="small muted">{t('avg')} <span className="ltr">{Math.round(e.avgRssi(r))}</span> · {ago(t, r.lastSeen, now)}</div>
            </div>
            <div className="grow" style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Sparkline data={r.history} width={220} height={56} color={radioColor(e, r) || 'var(--accent)'} />
            </div>
          </div>
        </div>

        <div className="card card-pad">
          <dl className="kv">
            <dt>Radio</dt><dd>{r.kind === 'WIFI' ? 'Wi-Fi AP' : 'Bluetooth LE'}</dd>
            <dt>MAC</dt><dd><span className="mono">{maskMac(r.mac, privacy)}</span> <span className="tag">{r.randomized ? t('randomized') : t('factory')}</span></dd>
            {r.vendor && <><dt>{t('vendor')}</dt><dd>{r.vendor}</dd></>}
            {r.company && <><dt>{t('company')}</dt><dd>{r.company} <span className="mono faint">0x{hex4(r.mfg[0].companyId)}</span></dd></>}
            {r.kind === 'WIFI' && <><dt>{t('channel')}</dt><dd className="ltr">{r.channel} · {r.freq} MHz</dd></>}
            {r.security && <><dt>{t('security')}</dt><dd>{r.security}</dd></>}
            {r.uuids?.length > 0 && <><dt>{t('services')}</dt><dd>{r.uuids.map((u) => <div key={u} className="mono">{u.toUpperCase()}{serviceName(u) ? <span className="faint"> · {serviceName(u)}</span> : ''}</div>)}</dd></>}
            {r.mfg?.length > 0 && <><dt>{t('mfgData')}</dt><dd className="mono" style={{ fontSize: 12 }}>{r.mfg.map((m) => `0x${hex4(m.companyId)} ${m.dataHex}`).join(' · ')}</dd></>}
            {r.svcData?.length > 0 && <><dt>Service data</dt><dd className="mono" style={{ fontSize: 12 }}>{r.svcData.map((s) => `${s.uuid.toUpperCase()}: ${s.dataHex}`).join(' · ')}</dd></>}
            <dt>{t('firstSeen')}</dt><dd>{t.time(r.firstSeen)}</dd>
            <dt>{t('count')}</dt><dd>{r.count}</dd>
            {r.positions.length > 0 && <><dt>GPS</dt><dd>{r.positions.length} {t('points')}{e.coTravel(r) && <span className="tag warn" style={{ marginInlineStart: 6 }}>{t('movingWithYou')}</span>}</dd></>}
          </dl>
        </div>

        {bearing && (
          <div className="card card-pad">
            <h3>{t('bearing')}</h3>
            <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }} className="ltr">{bearing.bearing}°</span>
              <span className="tag">{t('toward')}</span>
              <span className="small muted">~{bearing.meters} m · {bearing.rssi} dBm</span>
            </div>
            <div className="tiny faint" style={{ marginTop: 4 }}>{t('bearingHint')}</div>
          </div>
        )}

        {r.decoded?.length > 0 && (
          <div className="card card-pad">
            <h3>{t('decoded')}</h3>
            <dl className="kv">{r.decoded.map((d, i) => <Fragment key={i}><dt>{d.label}</dt><dd className="mono">{d.value}</dd></Fragment>)}</dl>
          </div>
        )}

        <div className="card card-pad">
          <h3>{t('why')}</h3>
          {!fleets.length && <div className="small muted">{t('noSignature')}</div>}
          {fleets.map((f) => (
            <div key={f.id} style={{ marginBottom: 10 }}>
              <div className="row"><b>{f.name}</b><span className="tag">{t.cls(f.kind)}</span>{e.watch.has(f.id) && <span className="tag info"><Icon name="bell" size={11} />{t('bookmarked')}</span>}</div>
              <div className="row wrap" style={{ marginTop: 4 }}>{explainMatch(r, f).map((s, i) => <span key={i} className="tag mono">{s}</span>)}</div>
              {f.notes && <div className="small muted" dir="ltr" style={{ marginTop: 4, textAlign: 'start' }}>{f.notes}</div>}
            </div>
          ))}
        </div>

        <div className="card">
          <div className="setting" style={{ display: 'block' }}>
            <label className="field"><span>{t('customName')}</span>
              <input className="input" value={named.name || ''} onChange={(ev) => e.setNamed(r.key, { name: ev.target.value })} />
            </label>
          </div>
          <Setting title={t('markMine')} hint={t.lang === 'ar' ? 'لا يُصدر تنبيهات ويُستبعد من المرافقة.' : 'No alerts; left out of co-travel callouts.'}><Switch checked={named.mine} onChange={(v) => e.setNamed(r.key, { mine: v })} /></Setting>
          <Setting title={t('alertOn')}><Switch checked={named.alert} onChange={(v) => e.setNamed(r.key, { alert: v })} /></Setting>
          <div className="setting" style={{ display: 'block' }}>
            <label className="field"><span>{t('notes')}</span>
              <textarea className="input" value={named.notes || ''} onChange={(ev) => e.setNamed(r.key, { notes: ev.target.value })} />
            </label>
          </div>
        </div>
      </div>
      {newSig && <SignatureEditor fleet={newSig} isNew onClose={() => setNewSig(null)} />}
    </Sheet>
  )
}
