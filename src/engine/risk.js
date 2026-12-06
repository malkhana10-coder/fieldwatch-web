// Defensive risk scoring: a 0-100 heuristic per radio built from passive signals
// only — signature class, address type, encryption, proximity and behaviour.
// A higher score means "look closer", never proof of malice. Purely functional
// and side-effect free so it is unit-testable in Node.

import { hexOnly } from './catalog.js'

export const TIERS = [
  [70, 'CRITICAL'],
  [45, 'HIGH'],
  [20, 'MEDIUM'],
  [0, 'LOW'],
]

export function tierOf(score) {
  for (const [min, tier] of TIERS) if (score >= min) return tier
  return 'LOW'
}

/** Locally-administered / randomized address detection, plus the real OUI when present. */
export function macRandomizationInfo(mac) {
  const h = hexOnly(mac)
  if (h.length < 12) return { randomized: false, multicast: false, oui: null }
  const first = parseInt(h.slice(0, 2), 16)
  const multicast = (first & 0x01) !== 0
  const randomized = (first & 0x02) !== 0
  return { randomized, multicast, oui: randomized || multicast ? null : h.slice(0, 6) }
}

/** Classic rogue access-point pattern: spoofed (locally-administered) MAC + hidden or open SSID. */
export function rogueAp(r) {
  if (r?.kind !== 'WIFI') return false
  const randomized = r.randomized ?? macRandomizationInfo(r.mac).randomized
  if (!randomized) return false
  const sec = (r.security || '').toUpperCase()
  return !!r.hidden || !sec || sec === 'OPEN' || sec === 'ESS'
}

/**
 * Score one radio. Works with live radios and sit entries alike (falls back on
 * maxRssi and re-derives the address type from the MAC when needed).
 */
export function riskScore(r, engine) {
  if (!r) return { score: 0, tier: 'LOW', factors: [] }
  if (engine?.isMine?.(r)) return { score: 0, tier: 'LOW', factors: [] }
  const fleetIds = r.fleetIds || []
  const kinds = fleetIds.map((id) => engine?.fleetById?.(id)?.kind).filter(Boolean)
  const has = (k) => kinds.includes(k)
  const randomized = r.randomized ?? macRandomizationInfo(r.mac).randomized
  const rssi = r.rssi ?? r.maxRssi
  const sec = (r.security || '').toUpperCase()
  const open = r.kind === 'WIFI' && (!sec || sec === 'OPEN' || sec === 'ESS')
  const weak = r.kind === 'WIFI' && (sec.includes('WEP') || (sec.includes('WPA') && !sec.includes('WPA2') && !sec.includes('WPA3')))

  const factors = []
  const add = (key, weight, labelEn, labelAr, fixEn, fixAr) => {
    factors.push({ key, weight, label: { en: labelEn, ar: labelAr }, fix: { en: fixEn, ar: fixAr } })
  }

  if (r.evilTwin) add('evil-twin', 35,
    'Same SSID across several MACs / mixed encryption', 'نفس اسم الشبكة عبر عدة عناوين / أوضاع تشفير متعددة',
    'Verify your own SSID against each BSSID, do not connect, and if it is your network rotate the passphrase and enable 802.11w (MFP).',
    'تحقّق من اسم شبكتك مقابل كل عنوان BSSID، لا تتصل، وإن كانت شبكتك فغيّر كلمة المرور وفعّل حماية إطارات الإدارة 802.11w.')
  if (has('HACKING')) add('hacking', 30,
    'Pentest / attack tooling nearby', 'أدوات اختبار اختراق قريبة',
    'Confirm any authorised engagement; otherwise treat as hostile intent and document it.',
    'تأكد من وجود ترخيص رسمي لأي نشاط؛ وإلا اعتبرها نية عدائية ووثّقها.')
  if (has('SURVEILLANCE') || has('CAMERA')) add('surveillance', 26,
    'Hidden camera / recorder signature', 'بصمة كاميرا خفية / جهاز تسجيل',
    'Physically inspect the area and remove the device if it is unauthorised.',
    'افحص المكان فيزيائياً وأزل الجهاز إن كان غير مرخّص.')
  if (has('DRONE')) add('drone', 24,
    'A drone is overhead', 'طائرة مسيّرة فوقك',
    'Identify the operator and document; report to authorities if it is intrusive.',
    'حدّد المشغّل ووثّق؛ وأبلغ الجهات المختصة إن كانت متطفلة.')
  if (has('FINDER')) add('tracker', 20,
    'Tracking tag', 'علامة تتبّع',
    'Use Hunt to locate it, then disable or remove it.',
    'استخدم «تعقّب» لتحديد مكانها ثم عطّلها أو أزلها.')
  if (open) add('open-network', 18,
    'Open (unencrypted) network', 'شبكة مفتوحة (بلا تشفير)',
    'Close it or add WPA2/WPA3 with a strong passphrase.',
    'أغلقها أو أضف WPA2/WPA3 بكلمة مرور قوية.')
  if (has('GLASSES')) add('glasses', 16,
    'Smart glasses that may record', 'نظارات ذكية قد تسجّل',
    'Be aware of who is wearing them.',
    'انتبه لمن يرتديها.')
  if (weak) add('weak-security', 15,
    'Weak WEP / WPA encryption', 'تشفير WEP/WPA ضعيف',
    'Upgrade to WPA2/WPA3.',
    'حدّث التشفير إلى WPA2/WPA3.')
  if (has('SATELLITE')) add('satellite', 14,
    'Satellite terminal in range (e.g. Starlink)', 'طرف اتصال فضائي في المدى (مثل Starlink)',
    'Confirm it is authorised; a finding, not a threat by itself.',
    'تأكد من ترخيصه؛ نتيجة وليست تهديداً بحد ذاتها.')
  if (typeof rssi === 'number' && rssi >= -50) add('very-strong', 12,
    'Very strong signal — the transmitter is physically close', 'إشارة قوية جداً — المرسِل قريب فيزيائياً',
    'Locate it if unexpected.',
    'حدّد مكانه إن كان غير متوقع.')
  if (r.kind === 'WIFI' && r.hidden) add('hidden-ssid', 10,
    'Hidden SSID — a cloaked network', 'شبكة مخفية',
    'Identify it before trusting it.',
    'حدّدها قبل الوثوق بها.')
  if (randomized) add('random-mac', 8,
    'Locally-administered (rotating) address, no real vendor', 'عنوان مدار محلياً (متغيّر) بلا مصنّع حقيقي',
    'Identify the device by name / UUID instead of address.',
    'حدّد الجهاز بالاسم أو UUID بدلاً من العنوان.')
  if (!randomized && !r.vendor && !fleetIds.length) add('unknown-vendor', 6,
    'Unrecognised manufacturer', 'مصنّع غير معروف',
    'Add it to your asset inventory.',
    'أضفه إلى سجل أصولك.')
  if (!fleetIds.length) add('unmatched', 3,
    'No signature matched', 'لم تطابق أي بصمة',
    'Identify and name this device.',
    'حدّد هذا الجهاز وسمّه.')

  factors.sort((a, b) => b.weight - a.weight)
  const score = Math.max(0, Math.min(100, factors.reduce((s, f) => s + f.weight, 0)))
  return { score, tier: tierOf(score), factors }
}

/** Ordered, de-duplicated remediation steps for one radio (priority order). */
export function remediationSteps(r, engine) {
  return riskScore(r, engine).factors.map((f) => f.fix)
}
