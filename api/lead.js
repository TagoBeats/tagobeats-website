const { RESEND_API, SEQ_TTL, redis, resendFetch, cancelIds, cancelStored, wrapHtml } = require('./_seq')

// Same persona as api/trial.js: personal sender, replies land in the inbox.
const FROM = 'Robin from TagoBeats <plugins@robinbusse.dev>'
const REPLY_TO = 'info@tagobeats.com'
const DAY = 86400000
// One repeat guard per sequence: tago:seq:tagoclip:sent, tago:seq:tagopitch:sent
const sentSetFor = (productKey) => `tago:seq:${productKey}:sent`
const CLIP_SET = 'tago:contacts:tagoclip'
const TRIAL_SET = 'tago:contacts:tagoclip-pro-trial'

// One entry per plugin; the page posts its key as `source`.
const PRODUCTS = {
  tagopitch: {
    name: 'TagoPitch',
    metaLine: 'V1.2.1 &middot; MACOS 11+ AU/VST3/AAX &middot; WINDOWS VST3 &middot; FREE',
    image: 'https://tagobeats.com/uploads_opt/TagoPitch_800.jpg?v=3',
    mac: 'https://github.com/TagoBeats/TagoPitch/releases/download/v1.2.1/TagoPitch-1.2.1.pkg',
    win: 'https://github.com/TagoBeats/TagoPitch/releases/download/v1.2.1/TagoPitch-v1.2.1-Windows-VST3.zip',
    macInstallText: 'run the .pkg and pick the formats you want',
    macInstallHtml: 'run the .pkg and pick the formats you want (AU + VST3 + AAX, notarized).',
  },
  tagoclip: {
    name: 'TagoClip',
    metaLine: 'V1.3.0 &middot; MACOS 11+ AU/VST3/AAX &middot; WINDOWS VST3 &middot; FREE',
    image: 'https://tagobeats.com/uploads_opt/TagoClip_800.jpg?v=7',
    mac: 'https://github.com/TagoBeats/TagoClip/releases/download/v1.3.0/TagoClip-1.3.0.dmg',
    win: 'https://github.com/TagoBeats/TagoClip/releases/download/v1.3.0/TagoClip-v1.3.0-Windows-VST3.zip',
    macInstallText: 'open the .dmg, then run the .pkg inside and pick the formats you want',
    macInstallHtml: 'open the .dmg, then run the .pkg inside and pick the formats you want (AU + VST3 + AAX, notarized).',
    preheader: 'Direct links for macOS (AU, VST3, AAX) and Windows (VST3), plus quick install notes.',
  },
}

// Feedback survey (tagobeats.com/feedback), linked from every download mail.
function surveyUrl(product) {
  const key = product.name.toLowerCase().replace(/\s+/g, '-')
  return `https://tagobeats.com/feedback?utm_source=download-mail&utm_medium=email&utm_campaign=survey&utm_content=${key}`
}

function downloadEmail(product, unsubUrl) {
  const legacyText = [
    `Hey, thanks for grabbing ${product.name}.`,
    '',
    `macOS installer (AU + VST3 + AAX, notarized): ${product.mac}`,
    `Windows VST3 (zip): ${product.win}`,
    '',
    `macOS: ${product.macInstallText}. Windows: unzip and drop ${product.name}.vst3 into C:\\Program Files\\Common Files\\VST3.`,
    '',
    'Needs macOS 11 (Big Sur) or newer. On Windows the interface is drawn by the Edge WebView2',
    'runtime, which ships with Windows 11. If the plugin loads but its window stays black, that',
    'is the piece that is missing on either system.',
    '',
    'If anything acts up, just reply to this mail. And if it runs fine, tell me anyway:',
    'CPU load, your DAW and OS, whatever felt off. Every reply reaches me.',
    '',
    'Got 2 minutes? Tell me how you make beats, and you get a one-time 15 % code for TagoClip Pro and the next Tago plugin:',
    surveyUrl(product),
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Just here for the download? Unsubscribe from future mails: ${unsubUrl}`,
  ].join('\n')

  // Day 0 body for TagoClip (Gate-Text v2 draft, 06.12.2026). TagoPitch keeps
  // the older wording above.
  const tagoclipText = [
    'Hey, thanks for grabbing TagoClip.',
    '',
    'Here are your downloads:',
    '',
    `macOS installer (AU, VST3, AAX, notarized): ${product.mac}`,
    `Windows VST3 (zip): ${product.win}`,
    '',
    'Install:',
    'macOS: open the .dmg, run the .pkg inside and pick the formats you want. Needs macOS 11 (Big Sur) or newer.',
    'Windows: unzip and drop TagoClip.vst3 into C:\\Program Files\\Common Files\\VST3. The interface uses the Edge WebView2 runtime, which ships with Windows 11. If the plugin loads with a black window, that is the piece that is missing.',
    '',
    'If anything acts up, just reply to this mail. And if it runs fine, tell me anyway: CPU load, your DAW and OS, whatever felt off. Every reply reaches me directly.',
    '',
    `Got 2 minutes? Tell me how you make beats and get a one-time 15% code for TagoClip Pro and the next Tago plugin: ${surveyUrl(product)}`,
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Just here for the download? Unsubscribe from future mails: ${unsubUrl}`,
  ].join('\n')
  const text = product.name === 'TagoClip' ? tagoclipText : legacyText

  // Dark-mode-proof: color-scheme meta pins Apple Mail/Outlook, and every
  // background is doubled as a single-color linear-gradient because Gmail's
  // dark theme inverts plain background-colors but leaves gradients alone.
  const html = `<!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="color-scheme" content="dark">
    <meta name="supported-color-schemes" content="dark">
    <style>
      :root { color-scheme: dark; supported-color-schemes: dark; }
      @media (prefers-color-scheme: dark) {
        body, .tb-bg { background-color: #0A0908 !important; }
        .tb-card { background-color: #1A1815 !important; }
      }
    </style>
  </head>
  <body class="tb-bg" style="margin:0;padding:0;background-color:#0A0908;background-image:linear-gradient(#0A0908,#0A0908);">
  ${product.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0A0908;">${product.preheader}</div>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-bg" bgcolor="#0A0908" style="background-color:#0A0908;background-image:linear-gradient(#0A0908,#0A0908);">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

        <tr><td style="padding:0 4px 18px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:middle;line-height:0;padding-right:10px;"><img src="https://tagobeats.com/uploads_opt/Tago_mail_mark.png?v=1" alt="" width="26" height="26" style="width:26px;height:26px;display:block;border:0;"></td>
            <td style="vertical-align:middle;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;letter-spacing:3px;line-height:26px;color:#ECE7DE;">TAGOBEATS</div></td>
          </tr></table>
        </td></tr>

        <tr><td class="tb-card" bgcolor="#1A1815" style="background-color:#1A1815;background-image:linear-gradient(#1A1815,#1A1815);border:1px solid #2A2723;border-radius:10px;overflow:hidden;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="padding:0;line-height:0;">
              <img src="${product.image}" alt="${product.name} plugin UI" width="558" style="width:100%;max-width:558px;height:auto;display:block;border:0;border-radius:9px 9px 0 0;">
            </td></tr>
            <tr><td style="padding:28px 32px 32px;">
              <div style="font-family:'Courier New',Courier,monospace;font-size:11px;letter-spacing:2px;color:#8A857C;padding-bottom:10px;">${product.metaLine}</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:26px;font-weight:800;letter-spacing:-0.5px;color:#F2EEE6;padding-bottom:14px;">${product.name}</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#B5AFA4;padding-bottom:24px;">Hey, thanks for grabbing ${product.name}. Here are your downloads:</div>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr><td style="padding-bottom:12px;">
                  <a href="${product.mac}" style="display:block;background-color:#00FDDC;background-image:linear-gradient(#00FDDC,#00FDDC);color:#0A0908;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:1.5px;text-decoration:none;text-align:center;padding:16px 20px;border-radius:3px;">DOWNLOAD FOR MACOS &nbsp;&rarr;</a>
                </td></tr>
                <tr><td style="padding-bottom:6px;">
                  <a href="${product.win}" style="display:block;background-color:#26231F;background-image:linear-gradient(#26231F,#26231F);color:#ECE7DE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:1.5px;text-decoration:none;text-align:center;padding:16px 20px;border-radius:3px;border:1px solid #3A362F;">DOWNLOAD FOR WINDOWS &nbsp;&rarr;</a>
                </td></tr>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">
                <tr><td style="border-top:1px solid #2A2723;padding-top:20px;">
                  <div style="font-family:'Courier New',Courier,monospace;font-size:11px;letter-spacing:2px;color:#8A857C;padding-bottom:8px;">INSTALL</div>
                  <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.7;color:#B5AFA4;">
                    <span style="color:#ECE7DE;">macOS:</span> ${product.macInstallHtml}<br>
                    <span style="color:#ECE7DE;">Windows:</span> unzip and drop ${product.name}.vst3 into <span style="font-family:'Courier New',Courier,monospace;color:#ECE7DE;">C:\\Program Files\\Common Files\\VST3</span>.
                    <div style="margin-top:12px;color:#8A857C;font-size:12.5px;">Needs macOS 11 (Big Sur) or newer. On Windows the interface is drawn by the Edge WebView2 runtime, which ships with Windows 11. If the plugin loads but its window stays black, that is the piece that is missing.</div>
                  </div>
                </td></tr>
              </table>
            </td></tr>
          </table>
        </td></tr>

        <tr><td style="padding:22px 4px 0;">
          <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#8A857C;">
            If anything acts up, just reply to this mail. And if it runs fine, tell me anyway: CPU load, your DAW and OS, whatever felt off. Every reply reaches me directly.<br><br>
            <span style="color:#B5AFA4;">Got 2 minutes? <a href="${surveyUrl(product)}" style="color:#00FDDC;text-decoration:none;font-weight:bold;">Tell me how you make beats</a> and get a one-time 15% code for TagoClip Pro and the next Tago plugin.</span><br><br>
            Robin (TagoBeats) &middot; <a href="https://tagobeats.com" style="color:#00FDDC;text-decoration:none;">tagobeats.com</a><br>
            <span style="color:#6A655C;">Just here for the download? <a href="${unsubUrl}" style="color:#8A857C;text-decoration:underline;">Unsubscribe</a> from future mails.</span>
          </div>
        </td></tr>

      </table>
    </td></tr>
  </table>
  </body>
  </html>`

  return { subject: `Your ${product.name} download`, text, html }
}

// ---------------------------------------------------------------------------
// One follow-up mail a week after the download (merged 14.12.2026, no Day 3):
// TagoClip gets the Oversampling tip plus the Pro trial invite, TagoPitch gets
// a short pointer to the free TagoClip.
// Scheduled up front via Resend scheduled_at, the same pattern as api/trial.js.
// The Resend IDs are kept in Upstash (tago:seq:<email>, JSON, 10 day TTL) so
// api/unsubscribe.js and api/trial.js can cancel them. Shared helpers: api/_seq.js.

const UNSUB_HEADERS = (unsubUrl) => ({
  'List-Unsubscribe': `<${unsubUrl}>, <mailto:plugins@robinbusse.dev?subject=unsubscribe>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
})

const PRO_TRIAL_URL = 'https://tagobeats.com/tagoclip-pro?utm_source=welcome-seq&utm_medium=email&utm_campaign=day7-trial'

function day7Email(unsubUrl) {
  const text = [
    'Hey, Robin here.',
    '',
    'You grabbed TagoClip about a week ago. Quick note up front: TagoClip itself stays free, nothing changes there.',
    '',
    'One thing that is easy to miss: Oversampling is Off by default on purpose, because that is what matches the Fruity Soft Clipper 1:1. On a full drum bus or bright hats it can get harsh though. Try this: push Drive until it clips a few dB, hit DELTA to hear only what gets clipped away, then switch Oversampling to 4x or 8x and listen to the top end. Same curve, cleaner highs.',
    '',
    'If you like how that sounds and ever wished you could see what it is cutting, I built TagoClip Pro for that. It runs the same FL curve on a newer engine, with four additions Free does not have:',
    '',
    'Live waveform. Shows your signal in real time and marks every clipped peak in red, so you see what gets shaved off instead of guessing from a transfer curve.',
    '',
    'ADAA up to 4x. Anti-aliased clipping that measures cleaner than the 8x oversampling in TagoClip Free, at about half the processing load.',
    '',
    'True peak ceiling. Sits as the very last stage after mix and output, so nothing slips past it.',
    '',
    'Auto gain. Takes back the level Drive adds, so you compare the actual clipping and not just extra loudness.',
    '',
    'You can try the full version free for 7 days, no account and no card. Install it, open it in your DAW and click Start 7-day trial:',
    '',
    `TRY TAGOCLIP PRO FREE: ${PRO_TRIAL_URL}`,
    '',
    'Runs on macOS (AU, VST3, AAX) and Windows (VST3).',
    '',
    'Questions about Free vs Pro? Just hit reply.',
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Unsubscribe: ${unsubUrl}`,
  ].join('\n')
  const b = (t) => `<span style="color:#ECE7DE;font-weight:bold;">${t}</span>`
  const html = wrapHtml([
    'Hey, Robin here.',
    'You grabbed TagoClip about a week ago. Quick note up front: TagoClip itself stays free, nothing changes there.',
    'One thing that is easy to miss: Oversampling is Off by default on purpose, because that is what matches the Fruity Soft Clipper 1:1. On a full drum bus or bright hats it can get harsh though. Try this: push Drive until it clips a few dB, hit DELTA to hear only what gets clipped away, then switch Oversampling to 4x or 8x and listen to the top end. Same curve, cleaner highs.',
    'If you like how that sounds and ever wished you could see what it is cutting, I built TagoClip Pro for that. It runs the same FL curve on a newer engine, with four additions Free does not have:',
    `${b('Live waveform.')} Shows your signal in real time and marks every clipped peak in red, so you see what gets shaved off instead of guessing from a transfer curve.`,
    `${b('ADAA up to 4x.')} Anti-aliased clipping that measures cleaner than the 8x oversampling in TagoClip Free, at about half the processing load.`,
    `${b('True peak ceiling.')} Sits as the very last stage after mix and output, so nothing slips past it.`,
    `${b('Auto gain.')} Takes back the level Drive adds, so you compare the actual clipping and not just extra loudness.`,
    'You can try the full version free for 7 days, no account and no card. Install it, open it in your DAW and click Start 7-day trial:',
  ], unsubUrl, {
    preheader: 'Same FL curve, plus live waveform, true peak ceiling and auto gain. Free 7-day trial, no account.',
    cta: { url: PRO_TRIAL_URL, label: 'TRY TAGOCLIP PRO FREE' },
    after: ['Runs on macOS (AU, VST3, AAX) and Windows (VST3).', 'Questions about Free vs Pro? Just hit reply.'],
  })
  return { subject: "Hope you're enjoying TagoClip", text, html }
}

const TAGOCLIP_URL = 'https://tagobeats.com/tagoclip?utm_source=welcome-seq&utm_medium=email&utm_campaign=pitch-day7-clip'

// TagoPitch downloaders, one week later: a short pointer to the free TagoClip.
function pitchCrossEmail(unsubUrl) {
  const text = [
    'Hey, Robin here.',
    '',
    'You grabbed TagoPitch about a week ago, I hope you are having fun with it. If anything feels off, just hit reply.',
    '',
    'I also made a free clipper called TagoClip. I measured the Fruity Soft Clipper and set the default to match it 1:1, plus a DELTA button so you can hear exactly what gets clipped away. It is free too, if you want to check it out :)',
    '',
    `GET TAGOCLIP FREE: ${TAGOCLIP_URL}`,
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Unsubscribe: ${unsubUrl}`,
  ].join('\n')
  const html = wrapHtml([
    'Hey, Robin here.',
    'You grabbed TagoPitch about a week ago, I hope you are having fun with it. If anything feels off, just hit reply.',
    'I also made a free clipper called TagoClip. I measured the Fruity Soft Clipper and set the default to match it 1:1, plus a DELTA button so you can hear exactly what gets clipped away. It is free too, if you want to check it out :)',
  ], unsubUrl, {
    preheader: 'Same maker, also free: a clipper that matches the Fruity Soft Clipper, with a DELTA button.',
    cta: { url: TAGOCLIP_URL, label: 'GET TAGOCLIP FREE' },
  })
  return { subject: 'Have you tried TagoClip yet?', text, html }
}

// Schedules the Day 7 mail and stores the Resend IDs. Never throws: the
// download mail has already gone out. Guards come from readGuards().
//   - unsubscribed or trial contact: no sequence at all
//   - TagoPitch only: someone who already has TagoClip gets no pointer to it
//   - SADD tago:seq:<product>:sent is the permanent repeat guard (1 = first time)
//   - tago:seq:<email> holds 'pending' while scheduling, then the cancellable IDs
//   - after scheduling the opt-out and trial lists are checked again, and the
//     fresh IDs are cancelled right away if someone got there first
async function scheduleSequence(email, productKey, auth, apiKey, unsubUrl, now, guards) {
  const key = `tago:seq:${email}`
  const sentSet = sentSetFor(productKey)
  let claimed = false
  try {
    // No Upstash (or a failed guard read) means no place to keep the IDs, so
    // nothing could be cancelled later. Better no sequence than one we cannot stop.
    if (!guards.ok || guards.unsub || guards.trial) return
    if (productKey === 'tagopitch' && guards.hasClip) return
    // Someone who downloads TagoClip after TagoPitch no longer needs the pointer
    // to TagoClip. It sits under the same key, so cancel it before claiming.
    if (productKey === 'tagoclip') {
      const seen = await redis([['SISMEMBER', sentSet, email]])
      if (seen && seen[0].result !== 1) await cancelStored(email) // a repeat TagoClip download keeps its own Day 7
    }

    const claim = await redis([
      ['SADD', sentSet, email],
      ['SET', key, 'pending', 'EX', SEQ_TTL, 'NX'],
    ])
    if (!claim || claim[0].result !== 1) return // repeat download: never a second sequence
    claimed = true

    const mails = [{ day: 7, ...(productKey === 'tagoclip' ? day7Email(unsubUrl) : pitchCrossEmail(unsubUrl)) }]
    const ids = []
    const byDay = {}
    await Promise.all(mails.map(async (m) => {
      try {
        const r = await resendFetch(`${RESEND_API}/emails`, {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({
            from: FROM,
            to: [email],
            reply_to: REPLY_TO,
            subject: m.subject,
            text: m.text,
            html: m.html,
            scheduled_at: new Date(now + m.day * DAY).toISOString(),
            headers: UNSUB_HEADERS(unsubUrl),
          }),
        })
        const data = await r.json().catch(() => ({}))
        if (r.ok && data && data.id) { ids.push(data.id); byDay[`day${m.day}`] = data.id }
        else console.error('[lead] Resend schedule error', m.day, r.status, data)
      } catch (err) {
        console.error('[lead] Resend schedule failed', m.day, err)
      }
    }))

    if (!ids.length) {
      // Nothing got scheduled: release the guard so a later download can retry.
      await redis([['SREM', sentSet, email], ['DEL', key]])
      claimed = false
      return
    }

    // Store, then re-check in the same pipeline. Order matters: unsubscribe
    // and trial write their list first and read tago:seq afterwards, so one of
    // the two sides always sees the other.
    let stored = false
    let late = false
    try {
      const out = await redis([
        ['SET', key, JSON.stringify({ ids, ...byDay, at: new Date(now).toISOString() }), 'EX', SEQ_TTL],
        ['SISMEMBER', 'tago:unsub', email],
        ['SISMEMBER', TRIAL_SET, email],
      ])
      stored = true
      late = out[1].result === 1 || out[2].result === 1
    } catch (err) {
      console.error('[lead] could not store sequence IDs', err)
    }
    if (!stored || late) {
      console.error('[lead] cancelling fresh sequence', email, stored ? '(opt-out or trial during scheduling)' : '(store failed)', ids)
      const failed = await cancelIds(apiKey, ids)
      if (failed.length) console.error('[lead] could not cancel, scheduled IDs:', email, failed)
      if (stored) {
        await redis([failed.length
          ? ['SET', key, JSON.stringify({ ids: failed }), 'KEEPTTL']
          : ['DEL', key]]).catch((err) => console.error('[lead] cleanup failed', err))
      }
    }
  } catch (err) {
    console.error('[lead] sequence scheduling failed', err)
    // Claimed but nothing scheduled and nothing stored: let a later download retry.
    if (claimed) await redis([['SREM', sentSet, email], ['DEL', key]]).catch(() => {})
  }
}

// Reads the opt-out and trial lists before anything else touches the address.
// ok=false means "could not tell": scheduling stays off, and failed=true also
// keeps the consent and audience writes from reviving an opt-out.
async function readGuards(email) {
  try {
    const out = await redis([
      ['SISMEMBER', 'tago:unsub', email],
      ['SISMEMBER', TRIAL_SET, email],
      ['SISMEMBER', CLIP_SET, email],
    ])
    if (!out) return { ok: false, failed: false, unsub: false, trial: false, hasClip: false } // no Upstash creds
    return { ok: true, failed: false, unsub: out[0].result === 1, trial: out[1].result === 1, hasClip: out[2].result === 1 }
  } catch (err) {
    console.error('[lead] guard read failed', err)
    return { ok: false, failed: true, unsub: false, trial: false, hasClip: false }
  }
}

// Own contact store, independent of Resend's Audience.
//
// Why: Resend caps Marketing contacts at 1,000 on the free tier and rejects
// new ones past that, while the transactional send below has no contact cap
// at all (50,000 mails/mo on the Pro plan). Without this the gate would keep
// delivering downloads while silently dropping every new address. Keeping our
// own copy also makes the list portable to any sender later.
//
// Layout (Upstash Redis, REST API, one pipelined round trip):
//   tago:contacts            SET   every address that ever passed the gate
//   tago:contacts:<product>  SET   per-product segment, drives targeted sends
//   tago:first_seen          HASH  email -> ISO timestamp of first download
//   tago:last_seen           HASH  email -> ISO timestamp of latest download
//   tago:unsub               SET   opt-outs, written by api/unsubscribe.js
//   tago:consent:v2          SET   addresses that signed up under the Gate-Text v2 wording
//   tago:seq:<email>         STRING JSON {ids, day7} of the cancellable Day 7 mail, TTL 10 days
//   tago:seq:<product>:sent  SET    permanent repeat guard for the Day 7 mail (tagoclip, tagopitch)
// holdConsent: the address is on tago:unsub (or that could not be checked), so a
// re-download must not record consent v2 and thereby revive the opt-out.
async function storeContact(email, productKey, holdConsent) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) {
    console.log(`[lead] (no Upstash creds) ${email} · ${productKey}`)
    return
  }

  const now = new Date().toISOString()
  try {
    const store = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify([
        ['SADD', 'tago:contacts', email],
        ['SADD', `tago:contacts:${productKey}`, email],
        ...(holdConsent ? [] : [['SADD', 'tago:consent:v2', email]]),
        ['HSETNX', 'tago:first_seen', email, now],
        ['HSET', 'tago:last_seen', email, now],
      ]),
    })
    if (!store.ok) {
      console.error('[lead] Upstash store error', store.status, await store.text().catch(() => ''))
    }
  } catch (err) {
    // Never let the store break the download. A lost address is bad, a lost
    // customer is worse.
    console.error('[lead] Upstash request failed', err)
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const email = String((req.body && req.body.email) || '').trim().toLowerCase()
  const source = String((req.body && req.body.source) || 'tagopitch')
  // Fall back to a known key rather than trusting the client string: it ends up
  // in a Redis key name below, so an unknown value must never reach the store.
  const productKey = Object.prototype.hasOwnProperty.call(PRODUCTS, source) ? source : 'tagopitch'
  const product = PRODUCTS[productKey]

  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' })
  }

  const apiKey = process.env.RESEND_API_KEY
  const audienceId = process.env.RESEND_AUDIENCE_ID

  // No Resend creds (e.g. preview deploys) → log and accept so nothing breaks.
  if (!apiKey || !audienceId) {
    console.log(`[lead] (no Resend creds) ${email} · source=${source} · ${new Date().toISOString()}`)
    return res.status(200).json({ ok: true, stored: 'log-only' })
  }

  const auth = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  }

  try {
    // 1. Record the contact in both stores, in parallel.
    //    Upstash is the one that has to work: it is the list we own and the
    //    one we send broadcasts from. The Resend audience is kept in sync as
    //    long as it has room (free tier stops at 1,000 contacts) so the
    //    dashboard stays useful, but it is no longer the source of truth.
    //    409 / already exists is fine, repeat downloaders still get their mail.
    //    An address on tago:unsub is left alone in both: the audience POST is an
    //    upsert and would reset unsubscribed to false.
    const guards = await readGuards(email)
    const holdBack = guards.unsub || guards.failed
    const [contactRes] = await Promise.all([
      holdBack
        ? null
        : fetch(`${RESEND_API}/audiences/${audienceId}/contacts`, {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({ email, unsubscribed: false }),
          }),
      storeContact(email, productKey, holdBack),
    ])
    if (contactRes && !contactRes.ok && contactRes.status !== 409) {
      const data = await contactRes.json().catch(() => ({}))
      if (!/already/i.test(data?.message || '')) {
        console.error('[lead] Resend contact error', contactRes.status, data)
      }
    }

    // 2. Send the download mail. This is the actual gate: a fake address
    //    never sees the links.
    //    List-Unsubscribe (RFC 2369/8058) is the single biggest inbox-placement
    //    lever for a mail that also enrolls the address into a list: Gmail and
    //    Apple surface a one-click unsubscribe and reward its presence.
    const unsubUrl = `https://tagobeats.com/api/unsubscribe?e=${encodeURIComponent(email)}`
    const { subject, text, html } = downloadEmail(product, unsubUrl)
    const sendRes = await fetch(`${RESEND_API}/emails`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        from: FROM,
        to: [email],
        reply_to: REPLY_TO,
        subject,
        text,
        html,
        headers: UNSUB_HEADERS(unsubUrl),
      }),
    })

    if (!sendRes.ok) {
      const data = await sendRes.json().catch(() => ({}))
      console.error('[lead] Resend send error', sendRes.status, data)
      return res.status(502).json({ error: 'Could not send the download mail' })
    }

    // 3. One follow-up a week later (TagoClip: tip plus Pro trial, TagoPitch:
    //    pointer to TagoClip). Day 0 above always goes out because the person
    //    asked for the download; the guards live in scheduleSequence.
    if (productKey === 'tagoclip' || productKey === 'tagopitch') {
      await scheduleSequence(email, productKey, auth, apiKey, unsubUrl, Date.now(), guards)
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[lead] Resend request failed', err)
    return res.status(502).json({ error: 'Network error' })
  }
}
