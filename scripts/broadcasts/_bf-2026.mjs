// Shared shell of the two Black Friday 2026 mails (27.11.2026). Same look as the
// TagoClip Pro launch mail (_pro-launch.mjs): dark card, teal accents, Gmail
// dark-mode wrappers, static shot at the end. Shorter on purpose: a headline, two
// or three lines, one button. The variants only differ in audience and code.
//
// UTM scheme, so Moonbase's initialUTM and the site analytics can split them:
//   utm_source=newsletter  utm_medium=email  utm_campaign=bf-2026
//   utm_content=trial-code | reminder-sample
// scripts/bf-report.mjs reads exactly these values.

const PAGE_BASE = 'https://tagobeats.com/tagoclip-pro'
const STILL = 'https://tagobeats.com/uploads_opt/TagoClipPro_mail_still.jpg?v=1'
export const CAMPAIGN = 'bf-2026'

export const pageUrl = (content) =>
  `${PAGE_BASE}?utm_source=newsletter&utm_medium=email&utm_campaign=${CAMPAIGN}&utm_content=${content}`

// kicker: small teal label above the headline. code: optional { value, note }
// shown in a box under the text. paragraphs: array of strings.
export function render({ content, preheader, kicker, headline, paragraphs, code, button }, unsubUrl) {
  const PAGE = pageUrl(content)

  const text = [
    'Hey,',
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...(code ? [`Code: ${code.value} (${code.note})`, ''] : []),
    `${button}: ${PAGE}`,
    '',
    'Robin',
    '',
    `Unsubscribe from future plugin drops: ${unsubUrl}`,
  ].join('\n')

  // Gmail's iOS app inverts text and border colours in dark mode but leaves
  // gradient backgrounds alone. So: every background and every line is a
  // gradient (never a plain colour or a border), and every text block sits in
  // g(), two wrappers whose blend modes invert Gmail's inversion back. The
  // "u + .body" selector only matches inside Gmail, other clients ignore it.
  const g = (inner) => `<div class="gm-screen"><div class="gm-diff">${inner}</div></div>`
  const bg = (c) => `background-color:${c};background-image:linear-gradient(${c},${c});`
  const font = 'font-family:Arial,Helvetica,sans-serif;'
  const mono = "font-family:'Courier New',Courier,monospace;"

  const body = paragraphs.join('<br><br>')

  const codeBox = code
    ? `<div style="padding:0 0 20px;">
                <div style="${bg('#2A2723')}padding:1px;border-radius:6px;">
                  <div style="${bg('#0F0E0C')}border-radius:5px;padding:14px 16px;text-align:center;">
                    ${g(`<div style="${font}font-size:11px;letter-spacing:2px;color:#9A958C;padding-bottom:6px;">YOUR CODE</div>
                    <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;font-size:24px;font-weight:600;letter-spacing:5px;color:#00FDDC;">${code.value}</div>
                    <div style="${font}font-size:12px;color:#9A958C;padding-top:6px;">${code.note}</div>`)}
                  </div>
                </div>
              </div>`
    : ''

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
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#0A0908;opacity:0;">${preheader}${'&#847;&zwnj;&nbsp;'.repeat(60)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-bg" bgcolor="#0A0908" style="${bg('#0A0908')}">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

        <tr><td style="padding:0 4px 18px;">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;${bg('#00FDDC')}"></span>
          ${g(`<span style="${font}font-size:14px;font-weight:bold;letter-spacing:3px;color:#ECE7DE;">&nbsp;TAGOBEATS</span>`).replace('<div class="gm-screen">', '<div class="gm-screen" style="display:inline-block;">').replace('<div class="gm-diff">', '<div class="gm-diff" style="display:inline-block;">')}
        </td></tr>

        <!-- Card. The 1px frame is the outer cell's gradient, not a border. -->
        <tr><td style="${bg('#2A2723')}padding:1px;border-radius:10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="tb-card" bgcolor="#1A1815" style="${bg('#1A1815')}border-radius:9px;">
            <tr><td style="padding:28px 32px 30px;">
              ${g(`<div style="${mono}font-size:11px;letter-spacing:2px;color:#00FDDC;padding-bottom:10px;">${kicker}</div>
              <div style="${font}font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#F2EEE6;padding-bottom:16px;line-height:1.3;">${headline}</div>
              <div style="${font}font-size:15px;line-height:1.65;color:#C9C3B8;padding-bottom:22px;">Hey,<br><br>${body}</div>`)}

              ${codeBox}

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr><td style="${bg('#00FDDC')}border-radius:3px;">
                  <a href="${PAGE}" style="display:block;color:#0A0908;${font}font-size:14px;font-weight:bold;letter-spacing:1.5px;text-decoration:none;text-align:center;padding:17px 20px;">${button} &nbsp;&rarr;</a>
                </td></tr>
              </table>
            </td></tr>
            <!-- Static shot at the end. -->
            <tr><td style="padding:0 32px 30px;line-height:0;">
              <a href="${PAGE}"><img src="${STILL}" alt="TagoClip Pro interface: Fruity curve, drive at +8 dB, true peak ceiling at -1.0 dBTP" width="494" style="width:100%;max-width:494px;height:auto;display:block;border:0;border-radius:6px;"></a>
            </td></tr>
        </table>
        </td></tr>

        <tr><td style="padding:22px 4px 0;">
          ${g(`<div style="${font}font-size:13px;line-height:1.6;color:#9A958C;">Robin<br>TagoBeats</div>`)}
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
