const { wrapHtml, cancelStored } = require('./_seq')

const RESEND_API = 'https://api.resend.com'

// Trial gate for /tagoclip-pro. The trial itself runs without an account in
// the plugin, so without this the page never learns who is trying Pro and the
// trial mails below would have no one to go to.
//
// On submit: store the address like api/lead.js does (own list in Upstash),
// then schedule two mails with Resend's scheduled_at (up to 30 days ahead,
// no cron needed): tips on day 1, "trial ends soon" on day 5. The page starts
// the Moonbase download right after this answers.
//
// Layout (Upstash Redis):
//   tago:contacts                     SET   every address that ever opted in
//   tago:contacts:tagoclip-pro-trial  SET   trial segment
//   tago:first_seen / tago:last_seen  HASH  email -> ISO timestamp
//   tago:trials                       LIST  JSON per trial signup, newest first
//   tago:trial:rl:<ip>                STRING signups per IP in the current hour
//   tago:trial:last                   HASH  email -> ISO of the last mailed signup
//   tago:trial:repeats                STRING repeat signups inside 7 days (no mails)

const FROM = 'Robin from TagoBeats <plugins@robinbusse.dev>'
const PAGE = 'https://tagobeats.com/tagoclip-pro'
const SURVEY = 'https://tagobeats.com/feedback?utm_source=trial-end-mail&utm_medium=email&utm_campaign=survey'
// End of the Moonbase "Launch price" discount, same date as js/tagoclip-pro-cta.js.
const INTRO_END = Date.parse('2026-12-05T08:00:00Z')
const DAY = 86400000
const MAX_PER_HOUR = 5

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

function link(href, label) {
  return `<a href="${href}" style="color:#00FDDC;text-decoration:none;font-weight:bold;">${label}</a>`
}

// Sent right away. Launch data (11.11.2026): everyone who signed up downloaded,
// nobody started the trial, because 1.0.0 only shows "Activate" and the trial
// is picked in the browser after that. This mail spells out those steps.
function startMail(unsubUrl) {
  const lines = [
    'Hey, Robin here. Your TagoClip Pro download should be running.',
    'To start the 7-day trial:',
    '1. Run the installer (Mac .pkg or Windows Setup.exe). The download page also lists the manual, that one is just the PDF.',
    '2. Open TagoClip Pro in your DAW. A small box opens by itself, click Start 7-day trial. No card, no account, no second email. If the box is gone, click the Unlicensed badge next to the wordmark.',
    'Until the trial runs, the plugin drops out for 3 seconds every 30 seconds. If you hear that, step 2 is still missing.',
    'On Windows the installer isn\'t signed yet, so SmartScreen asks once. Click More info, then Run anyway.',
    'Stuck anywhere? Just reply to this mail, it reaches me directly.',
  ]
  return {
    subject: 'How to start your TagoClip Pro trial',
    text: [...lines, '', 'Robin (TagoBeats)', PAGE, '', `Unsubscribe: ${unsubUrl}`].join('\n\n'),
    html: wrapHtml(lines, unsubUrl),
  }
}

function tipsMail(unsubUrl) {
  const lines = [
    'Hey, Robin here. You grabbed the TagoClip Pro trial yesterday.',
    'In case it isn\'t running yet: open the plugin and click Start 7-day trial, that starts the 7 days. On Windows the installer isn\'t signed yet, so SmartScreen asks once. Click More info, then Run anyway.',
    'Three things worth trying first:',
    '1. Put it on your 808 or drum bus, pick FRUITY and push the drive. Then hit LINK, so you compare the clipping and not just the extra loudness.',
    '2. Set the true peak ceiling to -1.0 on your master and push hard. Whatever you do before it, nothing gets past.',
    '3. Click DELTA to hear only what the clipper takes off. If you hear the kick or the vocal in there, back off.',
    'If something looks off or doesn\'t load, just reply to this mail. It reaches me directly.',
  ]
  return {
    subject: '3 things to try in TagoClip Pro',
    text: [...lines, '', `Robin (TagoBeats)`, PAGE, '', `Unsubscribe: ${unsubUrl}`].join('\n\n'),
    html: wrapHtml(lines, unsubUrl),
  }
}

function endingMail(unsubUrl, saleOn) {
  const lines = [
    'Hey, your TagoClip Pro trial runs out in about two days. After that the audio drops out for 3 seconds every 30 seconds until you activate it. Your projects and settings stay as they are.',
    saleOn
      ? `If it earned its spot in your chain, the launch price is still on: $29 instead of $49, until December 4. ${link(PAGE, 'Get TagoClip Pro')}`
      : `If it earned its spot in your chain, you can keep it here: ${link(PAGE, 'Get TagoClip Pro')}`,
    'One payment, no subscription, 3 activations. Already bought it? Then ignore this one, and thanks.',
    'And if it didn\'t click for you, I\'d really like to know why. Just hit reply.',
    `Got 2 minutes? ${link(SURVEY, 'Tell me how you make beats')} and get a one-time 15 % code for TagoClip Pro and the next Tago plugin.`,
  ]
  // Plain-text version: every link becomes "label: url" with its own target.
  const textLines = lines.map((l) => l.replace(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g, '$2: $1'))
  return {
    subject: 'Your TagoClip Pro trial ends soon',
    text: [...textLines, '', 'Robin (TagoBeats)', '', `Unsubscribe: ${unsubUrl}`].join('\n\n'),
    html: wrapHtml(lines, unsubUrl),
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const body = req.body || {}
  if (String(body.website || '').trim()) {
    return res.status(200).json({ ok: true })
  }

  const email = String(body.email || '').trim().toLowerCase().slice(0, 200)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'That email address looks off.' })
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  const now = new Date()
  const iso = now.toISOString()

  let unsubscribed = false
  let repeat = false
  try {
    const rl = await redis([
      ['INCR', `tago:trial:rl:${ip}`],
      ['EXPIRE', `tago:trial:rl:${ip}`, 3600, 'NX'],
      ['SISMEMBER', 'tago:unsub', email],
      ['HGET', 'tago:trial:last', email],
    ])
    if (rl && rl[0] && rl[0].result > MAX_PER_HOUR) {
      return res.status(429).json({ error: 'Too many tries, give it an hour.' })
    }
    unsubscribed = !!(rl && rl[2] && rl[2].result === 1)
    // Same address again inside one trial length (7 days): the first signup
    // already scheduled the whole mail series, so a second click, which people
    // do when the download does not visibly start, must not schedule another.
    const lastTrial = rl && rl[3] && rl[3].result ? Date.parse(rl[3].result) : NaN
    repeat = Number.isFinite(lastTrial) && now.getTime() - lastTrial < 7 * DAY
    if (repeat) {
      await redis([
        ['HSET', 'tago:last_seen', email, iso],
        ['INCR', 'tago:trial:repeats'],
      ])
    } else {
      await redis([
        ['SADD', 'tago:contacts', email],
        ['SADD', 'tago:contacts:tagoclip-pro-trial', email],
        ['HSETNX', 'tago:first_seen', email, iso],
        ['HSET', 'tago:last_seen', email, iso],
        ['HSET', 'tago:trial:last', email, iso],
        ['LPUSH', 'tago:trials', JSON.stringify({ at: iso, email })],
        ['LTRIM', 'tago:trials', 0, 4999],
      ])
    }
  } catch (err) {
    // Never block the download over the store.
    console.error('[trial] Upstash failed', err)
  }

  // A pending TagoClip welcome sequence (Day 3/7 from api/lead.js) must not
  // run next to the trial mails. Best effort, never breaks the trial answer.
  // lead.js re-checks the trial segment after scheduling, which covers the
  // case where its IDs are not stored yet.
  if (!repeat) {
    try {
      await cancelStored(email)
    } catch (err) {
      console.error('[trial] could not cancel welcome sequence', err)
    }
  }

  const apiKey = process.env.RESEND_API_KEY
  // Someone who unsubscribed earlier still gets the download, but no mails.
  if (!apiKey || unsubscribed || repeat) {
    if (!apiKey) console.log(`[trial] (no Resend key) ${email}`)
    return res.status(200).json({ ok: true })
  }

  const unsubUrl = `https://tagobeats.com/api/unsubscribe?e=${encodeURIComponent(email)}`
  const day5 = new Date(now.getTime() + 5 * DAY)
  const mails = [
    { at: null, ...startMail(unsubUrl) },
    { at: new Date(now.getTime() + 1 * DAY), ...tipsMail(unsubUrl) },
    { at: day5, ...endingMail(unsubUrl, day5.getTime() < INTRO_END) },
  ]

  await Promise.all(
    mails.map((m) =>
      fetch(`${RESEND_API}/emails`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM,
          to: [email],
          reply_to: 'info@tagobeats.com',
          subject: m.subject,
          text: m.text,
          html: m.html,
          ...(m.at ? { scheduled_at: m.at.toISOString() } : {}),
          headers: {
            'List-Unsubscribe': `<${unsubUrl}>, <mailto:plugins@robinbusse.dev?subject=unsubscribe>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        }),
      })
        .then(async (r) => {
          if (!r.ok) console.error('[trial] Resend schedule error', r.status, await r.text().catch(() => ''))
        })
        .catch((err) => console.error('[trial] Resend request failed', err))
    )
  )

  return res.status(200).json({ ok: true })
}
