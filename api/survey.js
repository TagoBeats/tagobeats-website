const RESEND_API = 'https://api.resend.com'

// The feedback survey on /feedback. Open questions about what people actually
// did (Mom Test), a few facts (DAW, which Tago plugins), an optional wish.
// As a thank-you every address gets one single-use 15 % code for TagoClip Pro
// (later also the next plugins), mailed to that address so it has to be real.
//
// The codes are pre-made in Moonbase (coupon "Feedback 15% (single-use)",
// max one redemption per code) and parked in Upstash; one is popped per new
// address. Like /api/feedback, the address never enters tago:contacts:
// answering a survey is not consent to the plugin mails.
//
// Layout (Upstash Redis, REST API):
//   tago:feedback:codes     SET     unused codes
//   tago:survey:claimed     HASH    email -> code handed out
//   tago:survey             LIST    newest first, JSON per answer, capped at 2,000
//   tago:survey:rl:<ip>     STRING  submissions per IP in the current hour

const MAX_PER_HOUR = 4
const MAX_LEN = 2000
// The open answers together need this many characters for the code. Short
// enough for two honest sentences, long enough that "good plugin" won't do.
const MIN_OPEN = 60
const LOW_POOL = 10

const DAWS = ['fl', 'ableton', 'logic', 'protools', 'studioone', 'reaper', 'other']
const PLUGINS = ['tagoclip', 'tagoclip-pro', 'tagopitch', 'none']
const PRO_URL = 'https://tagobeats.com/tagoclip-pro'

async function redis(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  })
  if (!res.ok) throw new Error(`Upstash ${res.status}`)
  return res.json()
}

const clean = (v, n = MAX_LEN) => String(v || '').trim().slice(0, n)

// Same Gmail dark mode handling as api/trial.js: gradient backgrounds, text
// wrapped in two blend-mode layers that undo Gmail's inversion.
function codeMail(code) {
  const g = (inner, inline) => {
    const s = inline ? ' style="display:inline-block;"' : ''
    return `<div class="gm-screen"${s}><div class="gm-diff"${s}>${inner}</div></div>`
  }
  const bg = (c) => `background-color:${c};background-image:linear-gradient(${c},${c});`
  const font = 'font-family:Arial,Helvetica,sans-serif;'
  const p = (t) => `<p style="margin:0 0 16px;${font}font-size:15px;line-height:1.6;color:#C9C3B8;">${t}</p>`
  const lines = [
    'Hey, Robin here. Thanks for taking the time, I read every answer myself.',
    'Here is your code: 15 % off TagoClip Pro, and it will also work on the next Tago plugin when it is out. Enter it at checkout. It works once.',
  ]
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
  <style>
    :root { color-scheme: dark; supported-color-schemes: dark; }
    @media (prefers-color-scheme: dark) {
      body, .tb-bg { background-color: #0A0908 !important; }
      .tb-card { background-color: #1A1815 !important; }
    }
    u + .body .gm-screen { background: #000; mix-blend-mode: screen; }
    u + .body .gm-diff { background: #000; mix-blend-mode: difference; }
  </style></head>
  <body class="body tb-bg" style="margin:0;padding:0;${bg('#0A0908')}">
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
            <tr><td style="padding:28px 32px 14px;">${g(lines.map(p).join(''))}</td></tr>
            <tr><td style="padding:0 32px 22px;">
              <div style="${bg('#26231F')}border-radius:3px;padding:16px 20px;text-align:center;">
                ${g(`<span style="${font}font-size:22px;font-weight:bold;letter-spacing:3px;color:#00FDDC;">${code}</span>`, true)}
              </div>
            </td></tr>
            <tr><td style="padding:0 32px 26px;">
              <a href="${PRO_URL}?utm_source=feedback&amp;utm_medium=email&amp;utm_campaign=survey-code" style="display:block;${bg('#00FDDC')}color:#0A0908;${font}font-size:13px;font-weight:bold;letter-spacing:1.5px;text-decoration:none;text-align:center;padding:16px 20px;border-radius:3px;">GET TAGOCLIP PRO &nbsp;&rarr;</a>
            </td></tr>
            <tr><td style="padding:0 32px 14px;">${g(p('If I have a follow-up question about your answer, I will reply to this address. You can always just hit reply too.'))}</td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:18px 4px 0;">
          ${g(`<div style="${font}font-size:12px;line-height:1.6;color:#7A756C;">Robin (TagoBeats) &middot; <a href="https://tagobeats.com" style="color:#00FDDC;text-decoration:none;">tagobeats.com</a><br>You got this mail because you filled in the feedback form. You are not on any mailing list.</div>`)}
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`
  const text = [
    ...lines,
    `Your code: ${code}`,
    `TagoClip Pro: ${PRO_URL}`,
    'If I have a follow-up question about your answer, I will reply to this address. You can always just hit reply too.',
    'Robin (TagoBeats)',
    'You got this mail because you filled in the feedback form. You are not on any mailing list.',
  ].join('\n\n')
  return { subject: 'Your 15 % code, and thanks', html, text }
}

async function resend(apiKey, payload) {
  const send = await fetch(`${RESEND_API}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!send.ok) throw new Error(`Resend ${send.status} ${await send.text().catch(() => '')}`)
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const body = req.body || {}
  // Honeypot, same as the other forms: bots get a normal answer, nothing happens.
  if (clean(body.website)) {
    return res.status(200).json({ ok: true })
  }

  const email = clean(body.email, 200).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'That email address looks off. The code goes there.' })
  }

  const entry = {
    at: new Date().toISOString(),
    email,
    slowTask: clean(body.slowTask),
    lastBuy: clean(body.lastBuy),
    flip: clean(body.flip),
    wish: clean(body.wish),
    daw: DAWS.includes(body.daw) ? body.daw : '',
    plugins: (Array.isArray(body.plugins) ? body.plugins : []).filter((p) => PLUGINS.includes(p)),
    mayReply: body.mayReply === true,
    src: clean(body.src, 80),
  }
  const openLen = (entry.slowTask + entry.lastBuy + entry.flip).replace(/\s+/g, ' ').length
  if (openLen < MIN_OPEN) {
    return res.status(400).json({ error: 'Tell me a bit more in one of the first three questions, two sentences are plenty.' })
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'

  let code = ''
  let repeat = false
  let poolLeft = null
  try {
    const rl = await redis([
      ['INCR', `tago:survey:rl:${ip}`],
      ['EXPIRE', `tago:survey:rl:${ip}`, 3600, 'NX'],
      ['HGET', 'tago:survey:claimed', email],
    ])
    if (rl && rl[0] && rl[0].result > MAX_PER_HOUR) {
      return res.status(429).json({ error: 'Thanks, that is plenty for now. Try again in an hour.' })
    }
    code = (rl && rl[2] && rl[2].result) || ''
    repeat = Boolean(code)
    if (!code) {
      const pop = await redis([['SPOP', 'tago:feedback:codes']])
      code = (pop && pop[0] && pop[0].result) || ''
      if (code) {
        // HSETNX: if the same address raced in twice, the first code wins and
        // the second popped code goes back into the pool.
        const set = await redis([['HSETNX', 'tago:survey:claimed', email, code], ['HGET', 'tago:survey:claimed', email]])
        const kept = set && set[1] && set[1].result
        if (kept && kept !== code) {
          await redis([['SADD', 'tago:feedback:codes', code]])
          code = kept
          repeat = true
        }
      }
    }
    const store = await redis([
      ['LPUSH', 'tago:survey', JSON.stringify({ ...entry, code, repeat })],
      ['LTRIM', 'tago:survey', 0, 1999],
      ['SCARD', 'tago:feedback:codes'],
    ])
    poolLeft = store && store[2] ? store[2].result : null
  } catch (err) {
    // No store means no code we can trust. The notification below still
    // carries the answers, and Robin sends the code by hand.
    console.error('[survey] Upstash failed', err)
  }

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.log('[survey] (no Resend key)', JSON.stringify(entry), code)
    return res.status(200).json({ ok: true, mailed: false })
  }

  let mailed = false
  if (code) {
    try {
      const m = codeMail(code)
      await resend(apiKey, {
        from: 'Robin from TagoBeats <plugins@robinbusse.dev>',
        to: [email],
        reply_to: 'info@tagobeats.com',
        subject: m.subject,
        html: m.html,
        text: m.text,
      })
      mailed = true
    } catch (err) {
      console.error('[survey] code mail failed', err)
    }
  }

  const flags = []
  if (!code) flags.push('NO CODE SENT (pool empty or store down), send one by hand')
  else if (!mailed) flags.push(`CODE MAIL FAILED, send ${code} by hand`)
  if (repeat) flags.push('repeat submission, same code again')
  if (poolLeft !== null && poolLeft < LOW_POOL) flags.push(`only ${poolLeft} codes left, add more in Moonbase and Upstash`)

  const text = [
    ...(flags.length ? [`!! ${flags.join(' | ')}`, ''] : []),
    `From: ${email}${entry.mayReply ? ' (ok to reply)' : ' (did NOT tick "ok to reply")'}`,
    `DAW: ${entry.daw || '-'} | Uses: ${entry.plugins.join(', ') || '-'} | Source: ${entry.src || '-'}`,
    `Code: ${code || '-'}`,
    '',
    'Took way longer than it should have:',
    entry.slowTask || '-',
    '',
    'Last plugin paid for, and why:',
    entry.lastBuy || '-',
    '',
    'Last sample flip, how the chops got into the arrangement:',
    entry.flip || '-',
    '',
    'Wish:',
    entry.wish || '-',
  ].join('\n')

  try {
    await resend(apiKey, {
      from: 'TagoBeats Feedback <plugins@robinbusse.dev>',
      to: ['info@tagobeats.com'],
      ...(entry.mayReply ? { reply_to: email } : {}),
      subject: `[Survey] ${(entry.slowTask || entry.flip || entry.lastBuy).replace(/\s+/g, ' ').slice(0, 60)}`,
      text,
    })
  } catch (err) {
    console.error('[survey] notification failed', err)
  }

  return res.status(200).json({ ok: true, mailed, repeat })
}
