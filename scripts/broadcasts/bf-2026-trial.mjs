// Black Friday 2026 mail 1: people who started the TagoClip Pro trial.
// Offer: 5 extra off the launch price, code valid until Sunday night.
//
// BEFORE SENDING: the coupon CODE below must exist in Moonbase (flat 25 off,
// USD and EUR, tagoclip-pro only, valid until Sun 29.11.2026 22:59 UTC, which is
// 23:59 CET). The coupon replaces the launch discount, it does not stack (same as
// the beta coupons), so the price lands at 24.
//
// Usage:
//   node scripts/broadcast.mjs scripts/broadcasts/bf-2026-trial.mjs --env .vercel/.env.production.local --test you@example.com
//   node scripts/broadcast.mjs scripts/broadcasts/bf-2026-trial.mjs --env .vercel/.env.production.local --segment tagoclip-pro-trial --exclude-file buyers.txt --dry-run

import { render } from './_bf-2026.mjs'

const CODE = 'TAGOBF24'

export default {
  id: 'bf-2026-trial',
  subject: 'Your TagoClip Pro trial',
  replyTo: 'info@tagobeats.com',
  from: 'Robin from TagoBeats <plugins@robinbusse.dev>',
  render: (email, unsubUrl) => render({
    content: 'trial-code',
    preheader: 'One more thing before the weekend is over.',
    kicker: 'BLACK FRIDAY &middot; TAGOCLIP PRO',
    headline: 'Five more off, until Sunday.',
    paragraphs: [
      'you tried TagoClip Pro a little while ago, so this one is just for you.',
      'Until Sunday night (CET) there is $5 / €5 extra off the launch price, which brings it to $24 / €24. The launch price ends on December 4, after that it is $49.',
      'After you buy, click the link in the Moonbase mail, choose a password, then activate in the plugin.',
      'If something got in your way during the trial (install, sound, Windows), just reply and tell me. I read every answer.',
    ],
    code: { value: CODE, note: 'Enter it at checkout. Valid until Sunday, 23:59 CET.' },
    button: 'GET TAGOCLIP PRO',
  }, unsubUrl),
}
