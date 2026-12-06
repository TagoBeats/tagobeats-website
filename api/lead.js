const RESEND_API = 'https://api.resend.com'

// Same persona as api/trial.js: personal sender, replies land in the inbox.
const FROM = 'Robin from TagoBeats <plugins@robinbusse.dev>'
const REPLY_TO = 'info@tagobeats.com'
const DAY = 86400000
const SEQ_TTL = 10 * 86400

// One entry per plugin; the page posts its key as `source`.
const PRODUCTS = {
  tagopitch: {
    name: 'TagoPitch',
    metaLine: 'V1.1.0 &middot; MACOS 11+ AU/VST3/AAX &middot; WINDOWS VST3 &middot; FREE',
    image: 'https://tagobeats.com/uploads_opt/TagoPitch_800.jpg?v=2',
    mac: 'https://github.com/TagoBeats/TagoPitch/releases/download/v1.1.0/TagoPitch-1.1.0.pkg',
    win: 'https://github.com/TagoBeats/TagoPitch/releases/download/v1.1.0/TagoPitch-v1.1.0-Windows-VST3.zip',
    macInstallText: 'run the .pkg and pick the formats you want',
    macInstallHtml: 'run the .pkg and pick the formats you want (AU + VST3 + AAX, notarized).',
  },
  tagoclip: {
    name: 'TagoClip',
    metaLine: 'V1.2.0 &middot; MACOS 11+ AU/VST3/AAX &middot; WINDOWS VST3 &middot; FREE',
    image: 'https://tagobeats.com/uploads_opt/TagoClip_800.jpg?v=6',
    mac: 'https://github.com/TagoBeats/TagoClip/releases/download/v1.2.0/TagoClip-1.2.0.dmg',
    win: 'https://github.com/TagoBeats/TagoClip/releases/download/v1.2.0/TagoClip-v1.2.0-Windows-VST3.zip',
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
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:#00FDDC;background-image:linear-gradient(#00FDDC,#00FDDC);"></span>
          <span style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;letter-spacing:3px;color:#ECE7DE;">&nbsp;TAGOBEATS</span>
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
            If anything acts up, just reply to this mail. And if it runs fine, tell me anyway: CPU load, your DAW and OS, whatever felt off. Every reply reaches me.<br><br>
            <span style="color:#B5AFA4;">Got 2 minutes? <a href="${surveyUrl(product)}" style="color:#00FDDC;text-decoration:none;font-weight:bold;">Tell me how you make beats</a> and get a one-time 15&nbsp;% code for TagoClip Pro and the next Tago plugin.</span><br><br>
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
// Welcome sequence (TagoClip only): Day 3 tip, Day 7 Pro trial invite.
// Scheduled up front via Resend scheduled_at, the same pattern as api/trial.js.
// The Resend IDs are kept in Upstash (tago:seq:<email>, JSON, 10 day TTL) so
// api/unsubscribe.js can cancel them.

const UNSUB_HEADERS = (unsubUrl) => ({
  'List-Unsubscribe': `<${unsubUrl}>, <mailto:plugins@robinbusse.dev?subject=unsubscribe>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
})

const PRO_TRIAL_URL = 'https://tagobeats.com/tagoclip-pro?utm_source=welcome-seq&utm_medium=email&utm_campaign=day7-trial'

// Plain brand shell for text-led mails: paragraphs are pre-escaped HTML.
function simpleHtml({ preheader, paragraphs, cta, unsubUrl }) {
  const p = (t) => `<div style="padding-bottom:16px;">${t}</div>`
  return `<!DOCTYPE html>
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
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0A0908;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-bg" bgcolor="#0A0908" style="background-color:#0A0908;background-image:linear-gradient(#0A0908,#0A0908);">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

        <tr><td style="padding:0 4px 18px;">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:#00FDDC;background-image:linear-gradient(#00FDDC,#00FDDC);"></span>
          <span style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;letter-spacing:3px;color:#ECE7DE;">&nbsp;TAGOBEATS</span>
        </td></tr>

        <tr><td class="tb-card" bgcolor="#1A1815" style="background-color:#1A1815;background-image:linear-gradient(#1A1815,#1A1815);border:1px solid #2A2723;border-radius:10px;padding:28px 32px 16px;">
          <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#B5AFA4;">
            ${paragraphs.map(p).join('\n            ')}
          </div>${cta ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:4px 0 20px;">
            <a href="${cta.url}" style="display:block;background-color:#00FDDC;background-image:linear-gradient(#00FDDC,#00FDDC);color:#0A0908;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:1.5px;text-decoration:none;text-align:center;padding:16px 20px;border-radius:3px;">${cta.label} &nbsp;&rarr;</a>
          </td></tr></table>` : ''}
        </td></tr>

        <tr><td style="padding:22px 4px 0;">
          <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#8A857C;">
            Robin (TagoBeats) &middot; <a href="https://tagobeats.com" style="color:#00FDDC;text-decoration:none;">tagobeats.com</a><br>
            <span style="color:#6A655C;"><a href="${unsubUrl}" style="color:#8A857C;text-decoration:underline;">Unsubscribe</a></span>
          </div>
        </td></tr>

      </table>
    </td></tr>
  </table>
  </body>
  </html>`
}

function day3Email(unsubUrl) {
  const text = [
    'Hey, Robin here.',
    '',
    'One thing in TagoClip that is easy to miss: Oversampling loads set to Off on purpose.',
    '',
    'When I measured the Fruity Soft Clipper, I wanted the default to be a 1:1 match. The original has no oversampling, so when you push it hard, it aliases. On a dark 808 by itself you barely notice it, sometimes it even feels raw in a good way.',
    '',
    'On a full drum bus or bright hats and snares, that aliasing turns harsh pretty fast. Try this next time you put TagoClip on drums:',
    '',
    '1. Push Drive until the GR readout in the top left of the scope starts taking off a few dB on the peaks.',
    '2. Click DELTA. Now you only hear what gets clipped away. If it is mostly sharp transient ticks, you are in a good spot. If the whole snare body or kick thump is sitting in there, back Drive off a bit.',
    '3. Click Oversampling to 4x or 8x and toggle back to Off while listening to the top end. Same curve, noticeably cleaner highs.',
    '',
    'Leave it Off whenever you want the exact FL grit, flip it on when the top end gets brittle.',
    '',
    'How has TagoClip been running in your DAW so far? Just hit reply if anything feels off.',
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Unsubscribe: ${unsubUrl}`,
  ].join('\n')
  const html = simpleHtml({
    preheader: 'Default is Off on purpose. Here is when to flip it to 4x or 8x, and how to check with DELTA.',
    unsubUrl,
    paragraphs: [
      'Hey, Robin here.',
      'One thing in TagoClip that is easy to miss: Oversampling loads set to Off on purpose.',
      'When I measured the Fruity Soft Clipper, I wanted the default to be a 1:1 match. The original has no oversampling, so when you push it hard, it aliases. On a dark 808 by itself you barely notice it, sometimes it even feels raw in a good way.',
      'On a full drum bus or bright hats and snares, that aliasing turns harsh pretty fast. Try this next time you put TagoClip on drums:',
      `<span style="color:#ECE7DE;">1.</span> Push Drive until the GR readout in the top left of the scope starts taking off a few dB on the peaks.<br><br>
            <span style="color:#ECE7DE;">2.</span> Click DELTA. Now you only hear what gets clipped away. If it is mostly sharp transient ticks, you are in a good spot. If the whole snare body or kick thump is sitting in there, back Drive off a bit.<br><br>
            <span style="color:#ECE7DE;">3.</span> Click Oversampling to 4x or 8x and toggle back to Off while listening to the top end. Same curve, noticeably cleaner highs.`,
      'Leave it Off whenever you want the exact FL grit, flip it on when the top end gets brittle.',
      'How has TagoClip been running in your DAW so far? Just hit reply if anything feels off.',
    ],
  })
  return { subject: 'Why Oversampling starts off in TagoClip', text, html }
}

function day7Email(unsubUrl) {
  const text = [
    'Hey, Robin here.',
    '',
    'You grabbed TagoClip about a week ago. Quick note up front: TagoClip itself stays free, nothing changes there.',
    '',
    'If you have been using it on drums or a master bus and ever wished you could actually see what it is cutting, I built TagoClip Pro for that. It runs the same FL curve on a newer engine, with four additions Free does not have:',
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
    'If you want to keep it afterwards, it is $49 / \u20ac49 once (no subscription, 3 activations). Runs on macOS (AU, VST3, AAX) and Windows (VST3).',
    '',
    'Questions about Free vs Pro? Just hit reply.',
    '',
    'Robin (TagoBeats)',
    'https://tagobeats.com',
    '',
    `Unsubscribe: ${unsubUrl}`,
  ].join('\n')
  const b = (t) => `<span style="color:#ECE7DE;font-weight:bold;">${t}</span>`
  const html = simpleHtml({
    preheader: 'Same FL curve, plus live waveform, true peak ceiling and auto gain. Free 7-day trial, no account.',
    unsubUrl,
    cta: { url: PRO_TRIAL_URL, label: 'TRY TAGOCLIP PRO FREE' },
    paragraphs: [
      'Hey, Robin here.',
      'You grabbed TagoClip about a week ago. Quick note up front: TagoClip itself stays free, nothing changes there.',
      'If you have been using it on drums or a master bus and ever wished you could actually see what it is cutting, I built TagoClip Pro for that. It runs the same FL curve on a newer engine, with four additions Free does not have:',
      `${b('Live waveform.')} Shows your signal in real time and marks every clipped peak in red, so you see what gets shaved off instead of guessing from a transfer curve.`,
      `${b('ADAA up to 4x.')} Anti-aliased clipping that measures cleaner than the 8x oversampling in TagoClip Free, at about half the processing load.`,
      `${b('True peak ceiling.')} Sits as the very last stage after mix and output, so nothing slips past it.`,
      `${b('Auto gain.')} Takes back the level Drive adds, so you compare the actual clipping and not just extra loudness.`,
      'You can try the full version free for 7 days, no account and no card. Install it, open it in your DAW and click Start 7-day trial:',
    ],
  })
  // The closing paragraphs come after the button, so append them to the card.
  const tail = ['If you want to keep it afterwards, it is $49 / &euro;49 once (no subscription, 3 activations). Runs on macOS (AU, VST3, AAX) and Windows (VST3).', 'Questions about Free vs Pro? Just hit reply.']
  const tailHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#B5AFA4;">${tail.map((t) => `<div style="padding-bottom:16px;">${t}</div>`).join('')}</div>`
  return {
    subject: 'Want to try TagoClip Pro for a week?',
    text,
    html: html.replace('</td></tr>\n\n        <tr><td style="padding:22px 4px 0;">', `${tailHtml}\n        </td></tr>\n\n        <tr><td style="padding:22px 4px 0;">`),
  }
}

async function redis(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  const r = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  })
  if (!r.ok) throw new Error(`Upstash ${r.status}`)
  return r.json()
}

// Schedules Day 3 (+ Day 7 unless the address already trials Pro) and stores
// the Resend IDs. Never throws: the download mail has already gone out.
async function scheduleSequence(email, auth, unsubUrl, now) {
  try {
    const key = `tago:seq:${email}`
    const guards = await redis([
      ['SISMEMBER', 'tago:unsub', email],
      ['SISMEMBER', 'tago:contacts:tagoclip-pro-trial', email],
    ])
    // No Upstash means no place to keep the IDs, so nothing could be cancelled
    // on unsubscribe. Better no sequence than one we cannot stop.
    if (!guards) return
    if (guards[0] && guards[0].result === 1) return // unsubscribed earlier
    const trialing = !!(guards[1] && guards[1].result === 1)

    // Claim atomically: a repeat download or a double submit gets null here
    // and skips, so there is never a second sequence for one address.
    const claim = await redis([['SET', key, 'pending', 'EX', SEQ_TTL, 'NX']])
    if (!claim || !claim[0] || claim[0].result !== 'OK') return

    const mails = [{ day: 3, ...day3Email(unsubUrl) }]
    if (!trialing) mails.push({ day: 7, ...day7Email(unsubUrl) })

    const ids = []
    await Promise.all(mails.map(async (m) => {
      try {
        const r = await fetch(`${RESEND_API}/emails`, {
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
        if (r.ok && data && data.id) ids.push(data.id)
        else console.error('[lead] Resend schedule error', m.day, r.status, data)
      } catch (err) {
        console.error('[lead] Resend schedule failed', m.day, err)
      }
    }))

    if (ids.length) await redis([['SET', key, JSON.stringify({ ids, at: new Date(now).toISOString() }), 'EX', SEQ_TTL]])
    else await redis([['DEL', key]])
  } catch (err) {
    console.error('[lead] sequence scheduling failed', err)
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
//   tago:seq:<email>         STRING JSON {ids:[...]} of scheduled Day 3/7 mails, TTL 10 days
async function storeContact(email, productKey) {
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
      body: JSON.stringify([
        ['SADD', 'tago:contacts', email],
        ['SADD', `tago:contacts:${productKey}`, email],
        ['SADD', 'tago:consent:v2', email],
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

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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
    const [contactRes] = await Promise.all([
      fetch(`${RESEND_API}/audiences/${audienceId}/contacts`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ email, unsubscribed: false }),
      }),
      storeContact(email, productKey),
    ])
    if (!contactRes.ok && contactRes.status !== 409) {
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

    // 3. Day 3 and Day 7 follow-ups, TagoClip only. Day 0 above always goes
    //    out because the person asked for the download; the guards live in
    //    scheduleSequence.
    if (productKey === 'tagoclip') {
      await scheduleSequence(email, auth, unsubUrl, Date.now())
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[lead] Resend request failed', err)
    return res.status(502).json({ error: 'Network error' })
  }
}
