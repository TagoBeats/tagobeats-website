// Black Friday 2026 mail 2: the test mail for a random sample of TagoClip users.
// Same shell as the trial mail, but no code: only the reminder that the launch
// price has an end date. Sent to 50 random addresses to see how the list reacts
// before the last-chance mail on 3.12. goes to everyone.
//
// Usage (the exact pool and sample are reproducible, see --seed):
//   node scripts/broadcast.mjs scripts/broadcasts/bf-2026-reminder.mjs --env .vercel/.env.production.local \
//     --segment tagoclip --exclude tagoclip-pro-trial --exclude-file buyers.txt --sample 50 --dry-run

import { render } from './_bf-2026.mjs'

export default {
  id: 'bf-2026-reminder',
  subject: 'A Black Friday heads-up on TagoClip Pro',
  replyTo: 'info@tagobeats.com',
  from: 'Robin from TagoBeats <plugins@robinbusse.dev>',
  render: (email, unsubUrl) => render({
    content: 'reminder-sample',
    preheader: 'The launch price has a date on it.',
    kicker: 'BLACK FRIDAY &middot; TAGOCLIP PRO',
    headline: 'The launch price ends December 4.',
    paragraphs: [
      'you use TagoClip, and it is Black Friday, so a short note: TagoClip Pro is $29 instead of $49 until December 4. No extra code, the launch price is the deal. After that it is $49.',
      'If you want to try it first, there is a free 7-day trial with every feature, no account needed. TagoClip itself stays free, nothing changes there.',
    ],
    button: 'SEE TAGOCLIP PRO',
  }, unsubUrl),
}
