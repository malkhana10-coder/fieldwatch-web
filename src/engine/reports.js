// Debrief / compare / exports for sits and the log.
import { csvCell, xmlEsc, distM, spreadM, maskMac } from './geo.js'
import { LOG_HEADER, APP_VERSION } from './engine.js'
import { isLocationField } from './decode.js'
import { maskMacText } from './catalog.js'

export function sitRadios(sit) {
  return Object.values(sit.radios).filter((r) => !r.flood)
}

export function debrief(sit, engine) {
  const radios = sitRadios(sit)
  const fleetName = (id) => engine.fleetById(id)?.name || id
  const byClass = {}
  const bySig = {}
  const byChannel = {}
  let wifi = 0
  let ble = 0
  const attention = []
  const coTravel = []
  const mine = []
  for (const r of radios) {
    r.kind === 'WIFI' ? wifi++ : ble++
    const fleets = r.fleetIds.map((id) => engine.fleetById(id)).filter(Boolean)
    const cls = fleets[0]?.kind || (r.fleetIds.length ? 'OTHER' : null)
    if (cls) byClass[cls] = (byClass[cls] || 0) + 1
    for (const f of fleets) bySig[f.name] = (bySig[f.name] || 0) + 1
    if (r.kind === 'WIFI' && r.channel) byChannel[r.channel] = (byChannel[r.channel] || 0) + 1
    if (fleets.some((f) => f.attentionNote)) attention.push({ r, fleets })
    if (r.mine) mine.push(r)
    else if (r.pts.length >= 3 && spreadM(r.pts) > 200 && r.last - r.first > 3 * 60 * 1000) coTravel.push({ r, spread: spreadM(r.pts) })
  }
  const pathLen = sit.path.reduce((acc, p, i) => (i ? acc + distM(sit.path[i - 1], p) : 0), 0)
  return {
    total: radios.length, wifi, ble, matched: radios.filter((r) => r.fleetIds.length).length,
    floods: sit.floods, floodHidden: Object.values(sit.radios).filter((r) => r.flood).length,
    byClass: Object.entries(byClass).sort((a, b) => b[1] - a[1]),
    bySig: Object.entries(bySig).sort((a, b) => b[1] - a[1]).slice(0, 15),
    byChannel: Object.entries(byChannel).sort((a, b) => Number(a[0]) - Number(b[0])),
    attention, coTravel: coTravel.sort((a, b) => b.spread - a.spread), mine,
    duration: (sit.end || Date.now()) - sit.start, pathLen, fleetName,
    // Devices heard after the sit was full and not recorded (trackers and other priority devices always are).
    dropped: sit.dropped || 0,
  }
}

export function compareSits(a, b) {
  const ka = new Set(Object.keys(a.radios))
  const kb = new Set(Object.keys(b.radios))
  return {
    both: [...ka].filter((k) => kb.has(k)).map((k) => b.radios[k]),
    onlyA: [...ka].filter((k) => !kb.has(k)).map((k) => a.radios[k]),
    onlyB: [...kb].filter((k) => !ka.has(k)).map((k) => b.radios[k]),
  }
}

const iso = (ms) => new Date(ms).toISOString()

export function sitCsv(sit, engine, privacy) {
  const head = ['kind', 'mac', 'name', 'vendor', 'signatures', 'first_seen', 'last_seen', 'max_rssi', 'min_rssi', 'avg_rssi', 'count', 'channel', 'lat', 'lon']
  const rows = Object.values(sit.radios).map((r) => {
    const p = r.pts[0]
    return [r.kind, maskMac(r.mac, privacy), r.name, r.vendor || '', r.fleetIds.map((id) => engine.fleetById(id)?.name).join('+'), iso(r.first), iso(r.last), r.maxRssi, r.minRssi, Math.round(r.sum / Math.max(1, r.count)), r.count, r.channel || '', privacy || !p ? '' : p.lat.toFixed(6), privacy || !p ? '' : p.lon.toFixed(6)].map(csvCell).join(',')
  })
  return [head.join(','), ...rows].join('\n') + '\n'
}

export function sitGpx(sit, engine) {
  const wpts = Object.values(sit.radios).filter((r) => r.pts.length).map((r) => {
    const best = r.pts.reduce((a, b) => (b.rssi > a.rssi ? b : a), r.pts[0])
    const sig = r.fleetIds.map((id) => engine.fleetById(id)?.name).join(', ')
    return `  <wpt lat="${best.lat.toFixed(6)}" lon="${best.lon.toFixed(6)}"><time>${iso(best.t)}</time><name>${xmlEsc(r.name || r.mac)}</name><desc>${xmlEsc(`${r.kind} ${r.mac} ${best.rssi} dBm${sig ? ' · ' + sig : ''} — where this device was, not the radio`)}</desc></wpt>`
  })
  const trk = sit.path.map((p) => `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${iso(p.t)}</time></trkpt>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Fieldwatch Web" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>${xmlEsc(sit.name)}</name><time>${iso(sit.start)}</time></metadata>\n${wpts.join('\n')}\n  <trk><name>${xmlEsc(sit.name)}</name><trkseg>\n${trk.join('\n')}\n    </trkseg></trk>\n</gpx>\n`
}

export function sitKml(sit, engine) {
  const pms = Object.values(sit.radios).filter((r) => r.pts.length).map((r) => {
    const best = r.pts.reduce((a, b) => (b.rssi > a.rssi ? b : a), r.pts[0])
    const sig = r.fleetIds.map((id) => engine.fleetById(id)?.name).join(', ')
    return `    <Placemark><name>${xmlEsc(r.name || r.mac)}</name><description>${xmlEsc(`${r.kind} ${r.mac} ${best.rssi} dBm ${sig}`)}</description><Point><coordinates>${best.lon.toFixed(6)},${best.lat.toFixed(6)},0</coordinates></Point></Placemark>`
  })
  const line = sit.path.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},0`).join(' ')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(sit.name)}</name>\n${pms.join('\n')}\n    <Placemark><name>Path</name><LineString><tessellate>1</tessellate><coordinates>${line}</coordinates></LineString></Placemark>\n</Document></kml>\n`
}

export function sitWigle(sit) {
  const head = `WigleWifi-1.4,appRelease=fieldwatch-web-${APP_VERSION},model=browser,release=web,device=browser,display=web,board=web,brand=fieldwatch`
  const cols = 'MAC,SSID,AuthMode,FirstSeen,Channel,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,Type'
  const rows = Object.values(sit.radios).filter((r) => r.pts.length).map((r) => {
    const p = r.pts[0]
    const auth = r.kind === 'WIFI' ? `[${(r.security || 'ESS').replace(/\//g, '][')}]` : 'Misc [LE]'
    const d = new Date(r.first)
    const ts = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`
    return [r.mac.toLowerCase(), r.name, auth, ts, r.kind === 'WIFI' ? r.channel : 0, r.maxRssi, p.lat.toFixed(6), p.lon.toFixed(6), 0, 10, r.kind === 'WIFI' ? 'WIFI' : 'BLE'].map(csvCell).join(',')
  })
  return [head, cols, ...rows].join('\n') + '\n'
}

export function logCsv(log) {
  const rows = log.map((r) => [r.ts, iso(r.ts), r.kind, r.mac, r.name, r.rssi, r.channel, r.freq, r.oui, r.vendor, r.fleets, r.mfg, r.uuids, `${r.rand ? 'RAND ' : ''}${r.hidden ? 'HIDDEN' : ''}`.trim(), r.raw, r.lat?.toFixed?.(6) ?? '', r.lon?.toFixed?.(6) ?? '', r.vendor_ie].map(csvCell).join(','))
  return [LOG_HEADER.join(','), ...rows].join('\n') + '\n'
}

export function aiPrompt(sit, engine, privacy) {
  const d = debrief(sit, engine)
  const lines = []
  lines.push('You are helping me review a passive radio survey from Fieldwatch (Wi-Fi APs and Bluetooth LE advertisements heard by my device).')
  lines.push('Treat every signature match as a hypothesis, not identity. Locations are where MY device was when it heard the radio, not where the radio is.')
  lines.push('')
  lines.push(`Sit: ${sit.name}`)
  lines.push(`Window: ${iso(sit.start)} → ${sit.end ? iso(sit.end) : 'running'} (${Math.round(d.duration / 60000)} min), path ≈ ${Math.round(d.pathLen)} m`)
  lines.push(`Radios: ${d.total} (Wi-Fi ${d.wifi}, BLE ${d.ble}), matched ${d.matched}. Floods: ${d.floods.length} (${d.floodHidden} addresses set aside).`)
  if (d.dropped) lines.push(`The sit was full: about ${d.dropped} more ordinary devices were heard but not recorded (trackers, Extra attention and watched devices still were).`)
  lines.push('')
  lines.push('By class: ' + d.byClass.map(([c, n]) => `${c} ${n}`).join(', '))
  lines.push('Top signatures: ' + d.bySig.map(([s, n]) => `${s} ${n}`).join(', '))
  lines.push('')
  if (d.attention.length) {
    lines.push('Extra attention:')
    for (const { r, fleets } of d.attention.slice(0, 30)) lines.push(`- ${fleets.map((f) => f.name).join('+')}: ${r.kind} ${maskMac(r.mac, privacy)} "${r.name || ''}" max ${r.maxRssi} dBm, seen ${Math.round((r.last - r.first) / 1000)} s. Note: ${fleets.find((f) => f.attentionNote)?.attentionNote}`)
    lines.push('')
  }
  if (d.coTravel.length) {
    lines.push('Possible co-travel (heard across > 200 m of my path):')
    for (const { r, spread } of d.coTravel.slice(0, 20)) lines.push(`- ${r.kind} ${maskMac(r.mac, privacy)} "${r.name || ''}" ${(r.fleetIds.map(d.fleetName).join('+')) || 'no signature'} spread ${Math.round(spread)} m over ${Math.round((r.last - r.first) / 60000)} min`)
    lines.push('')
  }
  lines.push('Questions: What stands out? Which items deserve a second look, and what benign explanations exist for each? What would you check next?')
  return lines.join('\n')
}

export function radioText(r, engine, t) {
  const privacy = engine.settings.privacy
  const out = [
    `${engine.displayName(r) || t('unknown')} — ${r.kind === 'WIFI' ? 'Wi-Fi' : 'BLE'}`,
    `MAC ${maskMac(r.mac, privacy)}${r.randomized ? ' (' + t('randomized') + ')' : ''}`,
    `${t('rssi')} ${r.rssi} dBm · ${t('avg')} ${Math.round(engine.avgRssi(r))} dBm`,
    r.vendor ? `${t('vendor')}: ${r.vendor}` : null,
    r.company ? `${t('company')}: ${r.company}` : null,
    r.channel ? `${t('channel')}: ${r.channel} (${r.freq} MHz)` : null,
    ...r.fleetIds.map((id) => `◆ ${engine.fleetById(id)?.name}`),
    // Privacy mode: no decoded coordinates (e.g. a drone's position) and no MACs inside decoded values.
    ...(r.decoded || []).map((f) => `${f.label}: ${privacy && isLocationField(f) ? '••' : maskMacText(String(f.value), privacy)}`),
    `${t('firstSeen')}: ${new Date(r.firstSeen).toISOString()}`,
  ]
  return out.filter(Boolean).join('\n')
}

// ---------- NCA ECC-1:2018 compliance pre-assessment ----------
// Saudi National Cybersecurity Authority — Essential Cybersecurity Controls (ECC-1:2018).
// Maps a passive Wi-Fi/BLE survey onto a defensive network-security checklist.
// This is an automated aid, NOT a certification and NOT an official NCA audit.

const NCA_DOMAINS = {
  governance: { en: '1 · Governance', ar: '1 · الحوكمة' },
  defense: { en: '2 · Defense', ar: '2 · الدفاع' },
  resilience: { en: '3 · Resilience', ar: '3 · المرونة' },
  thirdparty: { en: '4 · Third-party & cloud', ar: '4 · الأطراف الثالثة والسحابة' },
  ics: { en: '5 · Industrial control systems', ar: '5 · أنظمة التحكم الصناعية' },
}

const NCA_STATUS = {
  COMPLIANT: { en: 'Compliant', ar: 'متوافق' },
  PARTIAL: { en: 'Partial', ar: 'ممتثل جزئياً' },
  NON_COMPLIANT: { en: 'Non-compliant', ar: 'غير متوافق' },
  NA: { en: 'Not applicable', ar: 'غير قابل للتطبيق' },
}

export function ncaStats(sit, engine) {
  const radios = sitRadios(sit)
  let wifi = 0
  let ble = 0
  let matched = 0
  let open = 0
  let weak = 0
  let satellite = 0
  let attention = 0
  let floodHidden = 0
  for (const r of radios) {
    r.kind === 'WIFI' ? wifi++ : ble++
    if (r.fleetIds.length) matched++
    const sec = (r.security || '').toUpperCase()
    if (r.kind === 'WIFI') {
      if (!sec || sec === 'OPEN' || sec === 'ESS') open++
      else if (sec.includes('WEP') || (sec.includes('WPA') && !sec.includes('WPA2') && !sec.includes('WPA3'))) weak++
    }
    if (r.flood) floodHidden++
    if (r.fleetIds.some((id) => engine.fleetById(id)?.kind === 'SATELLITE')) satellite++
    if (r.fleetIds.some((id) => engine.fleetById(id)?.attentionNote)) attention++
  }
  const d = debrief(sit, engine)
  return {
    total: radios.length, wifi, ble, matched, unmatched: radios.length - matched,
    open, weak, satellite, attention, floodHidden,
    floods: sit.floods?.length || 0, coTravel: d.coTravel.length, duration: d.duration, pathLen: d.pathLen,
  }
}

export function ncaReport(sit, engine) {
  const s = ncaStats(sit, engine)
  const any = s.total > 0
  const controls = []
  const add = (domain, id, status, title, evidence, remediation) => controls.push({ domain, id, status, title, evidence, remediation })
  add('governance', '1-1',
    !any ? 'NA' : s.unmatched > 0 ? 'PARTIAL' : 'COMPLIANT',
    { en: 'Asset inventory', ar: 'جرد الأصول' },
    any ? `${s.matched}/${s.total} devices identified by signature` : 'no devices surveyed',
    { en: 'Build a device inventory and a whitelist; unidentified radios are not yet in an asset register.', ar: 'أنشئ سجلاً للأصول وقائمة بيضاء؛ الأجهزة غير المطابَقة ليست مقيّدة بعد في سجل الأصول.' })
  add('defense', '2-1',
    !any ? 'NA' : (s.open > 0 || s.weak > 0) ? 'NON_COMPLIANT' : 'COMPLIANT',
    { en: 'Wireless encryption', ar: 'تشفير الشبكات اللاسلكية' },
    any ? `${s.open} open · ${s.weak} weak (WEP/WPA)` : 'no networks surveyed',
    { en: 'Disable open networks and replace WEP/WPA with WPA2/WPA3, with strong per-SSID passphrases.', ar: 'عطّل الشبكات المفتوحة واستبدل WEP/WPA بـ WPA2/WPA3 مع كلمات مرور قوية لكل شبكة.' })
  add('defense', '2-2',
    !any ? 'NA' : (s.floods > 0 || s.floodHidden > 0) ? 'NON_COMPLIANT' : 'COMPLIANT',
    { en: 'Deauth / flood & rogue-AP monitoring', ar: 'رصد قطع الاتصال والإغراق ونقاط الوصول المزيفة' },
    any ? `${s.floods} flood event(s) · ${s.floodHidden} rotating address(es)` : 'no floods detected',
    { en: 'Possible deauthentication or address-flood activity. Investigate and enable management-frame protection (802.11w).', ar: 'رُصد نشاط قطع اتصال أو إغراق عناوين محتمل. حقّق فيه وفعّل حماية إطارات الإدارة (802.11w).' })
  add('defense', '2-3',
    !any ? 'NA' : s.coTravel > 0 ? 'PARTIAL' : 'COMPLIANT',
    { en: 'Co-travel / tracking detection', ar: 'رصد المرافقة والتتبّع' },
    any ? `${s.coTravel} possible co-travel candidate(s)` : 'no co-travel candidates',
    { en: 'Radios heard repeatedly across your movement warrant a closer look for tracking devices.', ar: 'الأجهزة المسموعة بشكل متكرر أثناء تحرّكك تستحق فحصاً دقيقاً لاحتمال وجود أجهزة تتبّع.' })
  add('defense', '2-4',
    !any ? 'NA' : s.attention > 0 ? 'NON_COMPLIANT' : 'COMPLIANT',
    { en: 'Surveillance / rogue device presence', ar: 'وجود أجهزة مراقبة أو غير مرخّصة' },
    any ? `${s.attention} flagged device(s)` : 'no flagged devices',
    { en: 'Devices with surveillance or tracking signatures were found. Verify authorisation and remove any rogue device.', ar: 'وُجدت أجهزة ببصمات مراقبة أو تتبّع. تحقّق من ترخيصها وأزل أي جهاز غير مرخّص.' })
  add('resilience', '3-1',
    !any ? 'NA' : (s.floods > 0) ? 'PARTIAL' : 'COMPLIANT',
    { en: 'Incident detection', ar: 'كشف الحوادث' },
    any ? (s.floods > 0 ? `${s.floods} event(s) flagged for review` : 'no anomalies detected') : 'no data',
    { en: 'Log and review anomalies and define an incident-response runbook for wireless threats.', ar: 'سجّل الحالات الشاذة وراجعها، وحدّد خطة استجابة للحوادث للتهديدات اللاسلكية.' })
  add('thirdparty', '4-1',
    !any ? 'NA' : s.satellite > 0 ? 'PARTIAL' : 'COMPLIANT',
    { en: 'External satellite / ISP terminals', ar: 'أطراف الاتصالات الفضائية ومزودي الخدمة' },
    any ? `${s.satellite} satellite terminal(s) (e.g. Starlink)` : 'no satellite terminals',
    { en: 'Satellite internet terminals (e.g. Starlink) detected in range. Confirm they are authorised and registered as third-party connectivity.', ar: 'رُصدت أطراف اتصال فضائي (مثل Starlink) في المدى. تأكد من ترخيصها وتسجيلها كاتصال طرف ثالث.' })
  add('ics', '5-1', 'NA',
    { en: 'ICS / OT exposure', ar: 'تعرض الأنظمة الصناعية' },
    'a Wi-Fi/BLE survey cannot assess ICS/OT',
    { en: 'Assess industrial control systems with a dedicated OT security review — out of scope for a passive radio survey.', ar: 'قيّم أنظمة التحكم الصناعية بمراجعة أمنية متخصصة لتقنية التشغيل — خارج نطاق المسح الراديوي السلبي.' })
  return { generatedAt: Date.now(), sit: sit.name, stats: s, controls }
}

export function ncaReportText(sit, engine, t) {
  const r = ncaReport(sit, engine)
  const L = (o) => (t.lang === 'ar' ? o.ar : o.en)
  const s = r.stats
  const lines = []
  lines.push(L({ en: 'NCA ECC-1:2018 pre-assessment', ar: 'تقييم مبدئي وفق الضوابط الأساسية ECC-1:2018' }))
  lines.push(L({ en: 'Saudi National Cybersecurity Authority — Essential Cybersecurity Controls', ar: 'الهيئة الوطنية للأمن السيبراني — الضوابط الأساسية للأمن السيبراني' }))
  lines.push('')
  lines.push(`${t('sit')}: ${r.sit}`)
  lines.push(L({
    en: `Survey: ${s.total} radios (Wi-Fi ${s.wifi} · BLE ${s.ble}) — ${s.matched} identified, ${s.unmatched} unidentified`,
    ar: `المسح: ${s.total} جهازاً (Wi-Fi ${s.wifi} · BLE ${s.ble}) — ${s.matched} مطابق، ${s.unmatched} غير مطابق`,
  }))
  lines.push(L({
    en: `Findings: ${s.open} open · ${s.weak} weak encryption · ${s.floods} floods · ${s.coTravel} co-travel · ${s.satellite} satellite`,
    ar: `النتائج: ${s.open} مفتوحة · ${s.weak} تشفير ضعيف · ${s.floods} إغراق · ${s.coTravel} مرافقة · ${s.satellite} اتصال فضائي`,
  }))
  lines.push('')
  const byDomain = {}
  for (const c of r.controls) (byDomain[c.domain] ||= []).push(c)
  for (const domain of Object.keys(NCA_DOMAINS)) {
    const cs = byDomain[domain]
    if (!cs?.length) continue
    lines.push(L(NCA_DOMAINS[domain]))
    for (const c of cs) {
      lines.push(`  [${L(NCA_STATUS[c.status])}] ${c.id} — ${L(c.title)}`)
      lines.push(`      ${L({ en: 'Evidence', ar: 'الدليل' })}: ${c.evidence}`)
      lines.push(`      ${L({ en: 'Remediation', ar: 'المعالجة' })}: ${L(c.remediation)}`)
    }
    lines.push('')
  }
  lines.push(L({
    en: 'This is an automated aid, not a certification and not an official NCA audit. Signature matches and co-travel are hypotheses — not identity and not a legal finding.',
    ar: 'هذه أداة مساعدة آلية وليست شهادة اعتماد ولا تدقيقاً رسمياً من الهيئة. مطابقات البصمات والمرافقة فرضيات — وليست هوية ولا حكماً قانونياً.',
  }))
  return lines.join('\n')
}



/** Standalone, self-contained HTML security report (open in a browser, print to PDF). */
export function securityReportHtml(sit, engine, t, privacy) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const L = (en, ar) => (t.lang === 'ar' ? ar : en)
  const d = debrief(sit, engine)
  const nca = ncaReportText(sit, engine, t)
  const radios = sitRadios(sit)
  const evil = radios.filter((r) => r.evilTwin)
  const sat = radios.filter((r) => r.fleetIds.some((id) => engine.fleetById(id)?.kind === 'SATELLITE')).length
  const css = "body{font-family:system-ui,'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:36px;color:#0e1b2a;background:#fff}h1{margin:0 0 4px;font-size:24px}h2{margin:28px 0 10px;font-size:16px;border-bottom:2px solid #0e7a6b;padding-bottom:6px;color:#0e7a6b}.meta{color:#5a6b7b;font-size:13px;margin-bottom:20px}.cards{display:flex;flex-wrap:wrap;gap:10px}.card{flex:1 1 120px;border:1px solid #dbe4ec;border-radius:10px;padding:12px 14px}.card b{display:block;font-size:22px}.card span{font-size:12px;color:#5a6b7b}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}th,td{text-align:start;padding:7px 9px;border-bottom:1px solid #e4ebf1}th{background:#f2f6f9}.tag{display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;background:#ffe9e9;color:#b3261e;margin-inline-end:6px}.mono{font-family:ui-monospace,Consolas,monospace}pre{white-space:pre-wrap;background:#f6f8fa;border:1px solid #e4ebf1;border-radius:10px;padding:14px;font-size:12.5px;line-height:1.7}.disc{color:#5a6b7b;font-size:11.5px;margin-top:24px;border-top:1px solid #e4ebf1;padding-top:12px}.muted{color:#5a6b7b}.empty{color:#9aa7b4}"
  const card = (n, label) => `<div class="card"><b>${n}</b><span>${esc(label)}</span></div>`
  const cards = [
    card(d.total, L('Radios', 'أجهزة')),
    card(d.wifi, 'Wi-Fi'),
    card(d.ble, 'BLE'),
    card(d.matched, L('Identified', 'مطابقة')),
    card(d.attention.length, L('Attention', 'تستدعي الانتباه')),
    card(d.coTravel.length, L('Co-travel', 'مرافقة')),
    card(d.floods.length, L('Floods', 'إغراق')),
    card(sat, L('Satellite', 'اتصال فضائي')),
    card(evil.length, L('Evil twins', 'شبكات مزيفة')),
  ].join('')
  const attnRows = d.attention.map(({ r, fleets }) => {
    const note = fleets.find((f) => f.attentionNote)?.attentionNote || ''
    return `<tr><td>${esc(fleets.map((f) => f.name).join(' + '))}</td><td class="mono">${esc(maskMac(r.mac, privacy))}</td><td>${r.kind}</td><td>${r.maxRssi} dBm</td><td class="muted">${esc(note)}</td></tr>`
  }).join('') || `<tr><td colspan="5" class="empty">${esc(L('None', 'لا يوجد'))}</td></tr>`
  const coRows = d.coTravel.map(({ r, spread }) => `<tr><td>${esc(r.name || r.fleetIds.map(d.fleetName).join('+') || '\u2014')}</td><td class="mono">${esc(maskMac(r.mac, privacy))}</td><td>${Math.round(spread)} m</td><td>${Math.round((r.last - r.first) / 60000)} min</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${esc(L('None', 'لا يوجد'))}</td></tr>`
  const evilRows = evil.map((r) => `<tr><td>${esc(r.name || r.mac)}</td><td class="mono">${esc(maskMac(r.mac, privacy))}</td><td>${r.evilTwin.peers}</td><td>${esc(r.evilTwin.mixedSecurity ? L('Multiple security modes', 'أوضاع تشفير متعددة') : L('Same SSID, different MACs', 'نفس الاسم بعناوين مختلفة'))}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${esc(L('None', 'لا يوجد'))}</td></tr>`
  const sigRows = d.bySig.map(([s, n]) => `<tr><td>${esc(s)}</td><td>${n}</td></tr>`).join('') || `<tr><td colspan="2" class="empty">${esc(L('None', 'لا يوجد'))}</td></tr>`
  return [
    '<!doctype html>',
    `<html lang="${t.lang === 'ar' ? 'ar' : 'en'}" dir="${t.lang === 'ar' ? 'rtl' : 'ltr'}">`,
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(sit.name)}</title><style>${css}</style></head><body>`,
    `<h1>${esc(sit.name)}</h1>`,
    `<div class="meta">${esc(L('Fieldwatch security report', 'تقرير فيلدووتش الأمني'))} \u00b7 ${new Date(sit.start).toLocaleString()} \u2192 ${sit.end ? new Date(sit.end).toLocaleString() : esc(L('running', 'جارٍ'))} \u00b7 ${Math.round(d.duration / 60000)} min \u00b7 ${Math.round(d.pathLen)} m</div>`,
    `<div class="cards">${cards}</div>`,
    `<h2>${esc(L('Devices needing attention', 'أجهزة تستدعي الانتباه'))} (${d.attention.length})</h2>`,
    `<table><tr><th>${esc(L('Signature', 'البصمة'))}</th><th>${esc(L('MAC', 'العنوان'))}</th><th>${esc(L('Kind', 'النوع'))}</th><th>${esc(L('Max RSSI', 'أقصى إشارة'))}</th><th>${esc(L('Note', 'ملاحظة'))}</th></tr>${attnRows}</table>`,
    `<h2>${esc(L('Co-travel candidates', 'مرشحو المرافقة'))} (${d.coTravel.length})</h2>`,
    `<table><tr><th>${esc(L('Device', 'الجهاز'))}</th><th>${esc(L('MAC', 'العنوان'))}</th><th>${esc(L('Spread', 'الانتشار'))}</th><th>${esc(L('Duration', 'المدة'))}</th></tr>${coRows}</table>`,
    `<h2>${esc(L('Evil twins / SSID spoofing', 'الشبكات المزيفة وانتحال الاسم'))} (${evil.length})</h2>`,
    `<table><tr><th>${esc(L('Name', 'الاسم'))}</th><th>${esc(L('MAC', 'العنوان'))}</th><th>${esc(L('Peers', 'الأقران'))}</th><th>${esc(L('Why', 'السبب'))}</th></tr>${evilRows}</table>`,
    `<h2>${esc(L('Top signatures', 'أبرز البصمات'))}</h2>`,
    `<table><tr><th>${esc(L('Signature', 'البصمة'))}</th><th>${esc(L('Count', 'العدد'))}</th></tr>${sigRows}</table>`,
    `<h2>${esc(L('NCA ECC-1:2018', 'الضوابط الأساسية ECC-1:2018'))}</h2>`,
    `<pre>${esc(nca)}</pre>`,
    `<div class="disc">${esc(L('Automated aid, not a certification and not an official NCA audit. Signature matches, co-travel and evil-twin flags are hypotheses, not identity and not a legal finding. GPS points are where YOUR device was when it heard the radio, not where the radio is.', 'أداة مساعدة آلية وليست شهادة ولا تدقيقاً رسمياً من الهيئة. مطابقات البصمات والمرافقة وبلاغات الشبكات المزيفة فرضيات وليست هوية ولا حكماً قانونياً. نقاط GPS هي مكان جهازك عند سماع الإشارة، وليست مكان الجهاز المُرسِل.'))}</div>`,
    '</body></html>',
  ].join('\n')
}
