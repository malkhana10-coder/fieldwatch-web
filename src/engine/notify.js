// Outbound alert delivery: the Telegram Bot API plus a generic webhook template
// (WhatsApp via CallMeBot, a self-hosted bridge, or any {text} URL). Everything
// here is fire-and-forget and never blocks scanning or alerting on-device.
//
// Pure URL builders are exported separately so they can be unit-tested without
// network access.

/** https://core.telegram.org/bots/api#sendmessage */
export function telegramUrl(bot, chat, text) {
  const b = String(bot || '').trim()
  const c = String(chat || '').trim()
  if (!b || !c) return null
  return `https://api.telegram.org/bot${b}/sendMessage?chat_id=${encodeURIComponent(c)}&text=${encodeURIComponent(text)}&parse_mode=HTML`
}

/** Generic webhook: the configured URL with every `{text}` replaced by the alert. */
export function webhookUrl(template, text) {
  const tmpl = String(template || '').trim()
  if (!tmpl || !tmpl.includes('{text}')) return null
  return tmpl.split('{text}').join(encodeURIComponent(text))
}

/** Deliver an alert to every configured outbound channel. Returns the URLs used. */
export function postAlert(settings, text) {
  const urls = []
  const tg = telegramUrl(settings.telegramBot, settings.telegramChat, text)
  if (tg) urls.push(tg)
  const wh = webhookUrl(settings.webhookUrl, text)
  if (wh) urls.push(wh)
  if (typeof fetch === 'function') {
    for (const u of urls) {
      try { fetch(u, { mode: 'no-cors' }).catch(() => {}) } catch { /* ignore */ }
    }
  }
  return urls
}
