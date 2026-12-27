// New look update mail (27.12.2026): TagoClip Pro 1.2.0, TagoClip 1.3.0 and
// TagoPitch 1.2.0, plus one question to the list. One version for everyone, no
// price. Look and Gmail dark mode handling follow aax-update.mjs.
//
// Send only after the GitHub releases, the Moonbase upload and the website are
// live, the links and the header image point there.
//
// Usage:
//   node scripts/broadcast.mjs scripts/broadcasts/new-look.mjs --env .vercel/.env.production.local --test you@example.com
//   node scripts/broadcast.mjs scripts/broadcasts/new-look.mjs --env .vercel/.env.production.local --dry-run
//   node scripts/broadcast.mjs scripts/broadcasts/new-look.mjs --env .vercel/.env.production.local --limit 50
//   node scripts/broadcast.mjs scripts/broadcasts/new-look.mjs --env .vercel/.env.production.local

const HERO = 'https://tagobeats.com/uploads_opt/Tago_mail_newlook.jpg?v=1'
const HERO_ALT = 'The new interfaces of TagoClip Pro, TagoClip and TagoPitch'
const MARK = 'https://tagobeats.com/uploads_opt/Tago_mail_mark.png?v=1'
const HOME = 'https://tagobeats.com/?utm_source=newsletter&utm_medium=email&utm_campaign=new-look'
const PRO = 'https://tagobeats.com/tagoclip-pro?utm_source=newsletter&utm_medium=email&utm_campaign=new-look'
const CLIP = 'https://github.com/TagoBeats/TagoClip/releases/tag/v1.3.0'
const PITCH = 'https://github.com/TagoBeats/TagoPitch/releases/tag/v1.2.0'
const ACCOUNT = 'https://tagobeats.moonbase.sh'

const HELLO = 'I hope you had a nice Christmas, or just a few good days off if you don\'t celebrate it. Before the year is over I have some news and a free update for you :)'
const INTRO = 'All three Tago plugins got a new look: TagoClip Pro, TagoClip and TagoPitch. The sound is the same, so your old projects are safe.'
const ALSO = [
  ['You can type in values now.', 'Double-click the number under a knob, type it in and press Enter.'],
  ['Play and stop with the space bar on Mac.', 'Also right after you moved a knob, without clicking around in your DAW first. That one bugged me too.'],
  ['True Peak has an on/off switch (TagoClip Pro).', 'One of you asked for it, thanks for that.'],
]
const INSTALL = 'Just install it over the old version, your settings and presets stay.'
const TRIAL = 'Don\'t have Pro yet? You can try it free for 7 days.'
const QUESTION = 'How did you get your last vocal wide? A plugin, doubled takes, some trick? And were you happy with it?'
const REPLY = 'Just hit reply, one line is enough. I read all of them.'
const TEASER = 'I\'m asking because I\'m working on a new plugin for exactly that. If you want to try an early version, tell me in the same reply.'
const OUTRO = 'Thanks for using my plugins this year, and have a good start into 2027!'

function render(unsubUrl) {
  const text = [
    'Hey,',
    '',
    HELLO,
    '',
    INTRO,
    '',
    'Also new:',
    ...ALSO.map(([h, b]) => `${h} ${b}`),
    '',
    'Get the update:',
    `TagoClip 1.3: ${CLIP}`,
    `TagoPitch 1.2: ${PITCH}`,
    `TagoClip Pro owners: ${ACCOUNT}`,
    INSTALL,
    '',
    `${TRIAL} ${PRO}`,
    '',
    'One question for you:',
    QUESTION,
    REPLY,
    '',
    TEASER,
    '',
    OUTRO,
    '',
    'Robin',
    '',
    `Unsubscribe from future plugin drops: ${unsubUrl}`,
  ].join('\n')

  // Gmail iOS dark mode: gradients instead of plain colours and borders, text
  // inside g() blend wrappers, buttons outside of them.
  const g = (inner) => `<div class="gm-screen"><div class="gm-diff">${inner}</div></div>`
  const bg = (c) => `background-color:${c};background-image:linear-gradient(${c},${c});`
  const line = (c = '#2A2723') => `<div style="height:1px;line-height:1px;font-size:1px;${bg(c)}">&nbsp;</div>`
  const font = 'font-family:Arial,Helvetica,sans-serif;'
  const mono = "font-family:'Courier New',Courier,monospace;"
  const link = (href, label) => `<a href="${href}" style="color:#00FDDC;text-decoration:none;">${label}</a>`
  const button = (href, label) => `<td width="48%" style="width:48%;${bg('#00FDDC')}border-radius:3px;">
                    <a href="${href}" style="display:block;color:#0A0908;${font}font-size:13px;font-weight:bold;letter-spacing:1px;text-decoration:none;text-align:center;padding:16px 6px;">${label}</a>
                  </td>`

  const alsoRows = ALSO.map(([h, b]) =>
    `<div style="padding-bottom:14px;"><span style="color:#F2EEE6;font-weight:bold;">${h}</span> ${b}</div>`
  ).join('')

  const html = `<!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <meta name="supported-color-schemes" content="dark">
    <style>
      :root { color-scheme: dark; supported-color-schemes: dark; }
      @media (prefers-color-scheme: dark) {
        body, .tb-bg { background-color: #0A0908 !important; }
        .tb-card { background-color: #1A1815 !important; }
      }
      u + .body .gm-screen { background: #000; mix-blend-mode: screen; }
      u + .body .gm-diff { background: #000; mix-blend-mode: difference; }
    </style>
  </head>
  <body class="body tb-bg" style="margin:0;padding:0;${bg('#0A0908')}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#0A0908;opacity:0;">New look for all three plugins, plus a question for you.${'&#847;&zwnj;&nbsp;'.repeat(60)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-bg" bgcolor="#0A0908" style="${bg('#0A0908')}">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

        <tr><td style="padding:0 4px 18px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:middle;line-height:0;padding-right:10px;"><img src="${MARK}" alt="" width="26" height="26" style="width:26px;height:26px;display:block;border:0;"></td>
            <td style="vertical-align:middle;">${g(`<div style="${font}font-size:14px;font-weight:bold;letter-spacing:3px;line-height:26px;color:#ECE7DE;">TAGOBEATS</div>`)}</td>
          </tr></table>
        </td></tr>

        <tr><td style="${bg('#2A2723')}padding:1px;border-radius:10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-card" bgcolor="#1A1815" style="${bg('#1A1815')}border-radius:9px;">
            <tr><td style="padding:0;line-height:0;">
              <a href="${HOME}"><img src="${HERO}" alt="${HERO_ALT}" width="558" style="width:100%;max-width:558px;height:auto;display:block;border:0;border-radius:9px 9px 0 0;"></a>
            </td></tr>
            <tr><td style="padding:28px 32px 30px;">
              ${g(`<div style="${font}font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#F2EEE6;padding-bottom:16px;line-height:1.3;">A new look for all three plugins</div>
              <div style="${font}font-size:15px;line-height:1.65;color:#C9C3B8;padding-bottom:22px;">Hey,<br><br>${HELLO}<br><br>${INTRO}</div>`)}

              ${line()}
              <div style="padding:18px 0 6px;">
                ${g(`<div style="${mono}font-size:11px;letter-spacing:2px;color:#9A958C;padding-bottom:12px;">ALSO NEW</div>
                <div style="${font}font-size:14px;line-height:1.7;color:#C9C3B8;">${alsoRows}</div>`)}
              </div>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr>
                  ${button(CLIP, 'TAGOCLIP 1.3')}
                  <td width="4%" style="width:4%;font-size:1px;line-height:1px;">&nbsp;</td>
                  ${button(PITCH, 'TAGOPITCH 1.2')}
                </tr>
              </table>

              <div style="padding:16px 0 0;">
                ${g(`<div style="${font}font-size:14px;line-height:1.7;color:#C9C3B8;">TagoClip Pro owners: ${link(ACCOUNT, 'get it in your account &rarr;')}</div>
                <div style="${font}font-size:12.5px;line-height:1.6;color:#9A958C;padding-top:10px;">${INSTALL}<br>Don't have Pro yet? You can ${link(PRO, 'try it free for 7 days')}.</div>`)}
              </div>

              <div style="padding:24px 0 0;">${line()}</div>
              <div style="padding:20px 0 0;">
                ${g(`<div style="${mono}font-size:11px;letter-spacing:2px;color:#00FDDC;padding-bottom:12px;">ONE QUESTION FOR YOU</div>
                <div style="${font}font-size:18px;font-weight:bold;line-height:1.45;color:#F2EEE6;padding-bottom:10px;">${QUESTION}</div>
                <div style="${font}font-size:15px;line-height:1.65;color:#C9C3B8;">${REPLY}<br><br>${TEASER}</div>`)}
              </div>
            </td></tr>
        </table>
        </td></tr>

        <tr><td style="padding:22px 4px 0;">
          ${g(`<div style="${font}font-size:14px;line-height:1.65;color:#C9C3B8;">${OUTRO}<br><br>Robin</div>`)}
        </td></tr>

        <tr><td style="padding:18px 4px 0;">
          ${g(`<div style="${font}font-size:12px;line-height:1.6;color:#7A756C;"><a href="https://tagobeats.com" style="color:#00FDDC;text-decoration:none;">tagobeats.com</a> &middot; <a href="${unsubUrl}" style="color:#7A756C;text-decoration:underline;">Unsubscribe</a> from future plugin drops.</div>`)}
        </td></tr>

      </table>
    </td></tr>
  </table>
  </body>
  </html>`

  return { text, html }
}

export default {
  id: 'new-look',
  subject: 'Some news before the year ends',
  replyTo: 'info@tagobeats.com',
  from: 'Robin from TagoBeats <plugins@robinbusse.dev>',
  render: (email, unsubUrl) => render(unsubUrl),
}
