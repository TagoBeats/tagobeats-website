// Shared helpers for the one-week follow-up mail, TagoClip and TagoPitch (api/lead.js schedules,
// api/unsubscribe.js and api/trial.js cancel). The leading underscore keeps
// Vercel from exposing this file as a route, same as api/_license.js.
//
// Upstash layout used here:
//   tago:seq:<email>         STRING JSON {ids, day7, at} of the cancellable
//                            scheduled Resend mails (TTL 10 days), or the
//                            placeholder 'pending' while lead.js is scheduling
//   tago:seq:<product>:sent  SET    permanent repeat guard, one entry per address

const RESEND_API = 'https://api.resend.com'
const TIMEOUT_MS = 4000
const SEQ_TTL = 10 * 86400

// Upstash pipeline. Throws on HTTP errors and on any per-command {error}
// (the pipeline answers 200 even if a single command failed), so callers fail
// closed. Returns null when there are no credentials.
async function redis(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  const r = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!r.ok) throw new Error(`Upstash ${r.status}`)
  const out = await r.json()
  if (!Array.isArray(out) || out.length !== commands.length || out.some((x) => !x || x.error)) {
    throw new Error(`Upstash command error: ${JSON.stringify(out).slice(0, 200)}`)
  }
  return out
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// fetch to Resend with a timeout and one retry after Retry-After on 429.
async function resendFetch(url, opts) {
  const run = () => fetch(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT_MS) })
  let r = await run()
  if (r.status === 429) {
    const ra = Number(r.headers && r.headers.get ? r.headers.get('retry-after') : NaN)
    await sleep(Math.min(Number.isFinite(ra) ? ra * 1000 : 1000, 3000))
    r = await run()
  }
  return r
}

// Cancels scheduled Resend mails. Returns the IDs that are NOT settled yet
// (network error, 429, 5xx, missing key). 404 and 422 count as done: the mail
// is gone, already sent or already cancelled.
async function cancelIds(apiKey, ids) {
  if (!apiKey) return [...ids]
  const failed = []
  await Promise.all(ids.map(async (id) => {
    try {
      const r = await resendFetch(`${RESEND_API}/emails/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` }, // no body, so no Content-Type
      })
      if (r.ok || r.status === 404 || r.status === 422) return
      console.error('[seq] Resend cancel error', id, r.status)
      failed.push(id)
    } catch (err) {
      console.error('[seq] Resend cancel failed', id, err)
      failed.push(id)
    }
  }))
  return failed
}

// Cancels whatever is stored for one address. Failed IDs go back into the key
// (KEEPTTL) so a later attempt can retry, the key is only deleted when nothing
// is left. A 'pending' value belongs to lead.js, which re-checks the opt-out
// itself, so it stays untouched. Throws on Upstash problems before any DEL.
async function cancelStored(email) {
  const key = `tago:seq:${email}`
  const got = await redis([['GET', key]])
  if (!got) return
  const raw = got[0].result
  if (raw === null || raw === undefined || raw === 'pending') return
  let stored = {}
  try { stored = JSON.parse(raw) || {} } catch { /* unreadable value: nothing to cancel */ }
  const ids = Array.isArray(stored.ids) ? stored.ids : []
  const failed = ids.length ? await cancelIds(process.env.RESEND_API_KEY, ids) : []
  if (failed.length) {
    console.error('[seq] cancel incomplete, keeping IDs for', email, failed)
    await redis([['SET', key, JSON.stringify({ ...stored, ids: failed }), 'KEEPTTL']])
  } else {
    await redis([['DEL', key]])
  }
}

// Mail shell shared by the trial mails and the Day 7 follow-up mails.
// Gmail iOS dark mode inverts text and border colours but leaves gradient
// backgrounds alone. So every background and the card frame is a gradient,
// never a plain colour or a border, and every text block sits in g(), two
// wrappers whose blend modes invert Gmail's inversion back. "u + .body" only
// matches inside Gmail, other clients ignore it. Inside g() only grey or cream
// text (teal comes out red), and no g() on teal buttons (the label vanishes).
//
// paragraphs: pre-escaped HTML strings. opts.preheader: hidden inbox preview.
// opts.cta {url,label}: button under the paragraphs. opts.after: paragraphs
// below the button.
function wrapHtml(paragraphs, unsubUrl, opts = {}) {
  const g = (inner, inline) => {
    const s = inline ? ' style="display:inline-block;"' : ''
    return `<div class="gm-screen"${s}><div class="gm-diff"${s}>${inner}</div></div>`
  }
  const bg = (c) => `background-color:${c};background-image:linear-gradient(${c},${c});`
  const font = 'font-family:Arial,Helvetica,sans-serif;'
  const paras = (list) => list
    .map((p) => `<p style="margin:0 0 16px;${font}font-size:15px;line-height:1.6;color:#C9C3B8;">${p}</p>`)
    .join('')
  const cta = opts.cta
    ? `<tr><td style="padding:4px 32px 20px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                <td align="center" bgcolor="#00FDDC" style="${bg('#00FDDC')}border-radius:3px;"><a href="${opts.cta.url}" style="display:block;padding:16px 20px;text-decoration:none;${font}font-size:13px;font-weight:bold;letter-spacing:1.5px;color:#0A0908;">${opts.cta.label}&nbsp;&nbsp;&rarr;</a></td>
              </tr></table>
            </td></tr>`
    : ''
  const after = opts.after && opts.after.length
    ? `<tr><td style="padding:0 32px 14px;">${g(paras(opts.after))}</td></tr>`
    : ''
  const preheader = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0A0908;">${opts.preheader}</div>`
    : ''
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
  <style>
    :root { color-scheme: dark; supported-color-schemes: dark; }
    @media (prefers-color-scheme: dark) {
      body, .tb-bg { background-color: #0A0908 !important; }
      .tb-card { background-color: #1A1815 !important; }
    }
    u + .body .gm-screen { background: #000; mix-blend-mode: screen; }
    u + .body .gm-diff { background: #000; mix-blend-mode: difference; }
  </style></head>
  <body class="body tb-bg" style="margin:0;padding:0;${bg('#0A0908')}">${preheader}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-bg" bgcolor="#0A0908" style="${bg('#0A0908')}">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
        <tr><td style="padding:0 4px 18px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:middle;line-height:0;padding-right:10px;"><img src="https://tagobeats.com/uploads_opt/Tago_mail_mark.png?v=1" alt="" width="26" height="26" style="width:26px;height:26px;display:block;border:0;"></td>
            <td style="vertical-align:middle;">${g(`<div style="${font}font-size:14px;font-weight:bold;letter-spacing:3px;line-height:26px;color:#ECE7DE;">TAGOBEATS</div>`)}</td>
          </tr></table>
        </td></tr>
        <tr><td style="${bg('#2A2723')}padding:1px;border-radius:10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-card" bgcolor="#1A1815" style="${bg('#1A1815')}border-radius:9px;">
            <tr><td style="padding:28px 32px 14px;">${g(paras(paragraphs))}</td></tr>
            ${cta}${after}
          </table>
        </td></tr>
        <tr><td style="padding:18px 4px 0;">
          ${g(`<div style="${font}font-size:12px;line-height:1.6;color:#7A756C;">Robin (TagoBeats) &middot; <a href="https://tagobeats.com" style="color:#C9C3B8;text-decoration:none;">tagobeats.com</a><br>
          <a href="${unsubUrl}" style="color:#7A756C;text-decoration:underline;">Unsubscribe</a></div>`)}
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`
}

module.exports = { RESEND_API, TIMEOUT_MS, SEQ_TTL, redis, resendFetch, cancelIds, cancelStored, wrapHtml }
