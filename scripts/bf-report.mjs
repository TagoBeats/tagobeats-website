// Evaluate the Black Friday 2026 mails (bf-2026-trial, bf-2026-reminder).
//
// What it answers: of the people who got each mail, how many bought since the send,
// compared with the people on the same list who did not get it (the control).
// Orders are matched two ways, because not everyone arrives through the mail link:
//   - by e-mail address: the order's address is in the mail's sent log
//   - by UTM: the order's initialUTM says utm_campaign=bf-2026 and the variant
// Moonbase has no export this script can call, so the orders come in as a JSON file.
// Pull them in Claude Code with the Moonbase list_orders tool (status Completed,
// after the send time) and save the array as orders.json, each entry:
//   { "email": "a@b.c", "completedAt": "2026-11-28T10:00:00Z",
//     "utmCampaign": "bf-2026" | null, "utmContent": "trial-code" | null,
//     "amount": 24, "currency": "USD" }
//
// Usage:
//   node scripts/bf-report.mjs --env .vercel/.env.production.local --orders orders.json [--since 2026-11-27T00:00:00Z]
//
// Read it with the sample size in mind: 50 mails is a direction, not a result.
// One or two buyers either way is noise (Fitzpatrick: a signal is not validation).

import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}

const envPath = flag('env')
if (envPath) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN
if (!UPSTASH_URL || !UPSTASH_TOKEN) throw new Error('UPSTASH_REDIS_REST_URL / _TOKEN missing')
if (!flag('orders')) throw new Error('--orders <orders.json> is required')

const since = new Date(flag('since', '2026-11-27T00:00:00Z'))
const orders = JSON.parse(readFileSync(flag('orders'), 'utf8'))
  .filter((o) => new Date(o.completedAt) >= since)
  .map((o) => ({ ...o, email: o.email.toLowerCase() }))

async function upstash(commands) {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${UPSTASH_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  })
  if (!res.ok) throw new Error(`Upstash failed: ${res.status} ${await res.text()}`)
  return (await res.json()).map((r) => r.result)
}

const [trialSent, reminderSent, clip, trial, unsub, bounced] = await upstash([
  ['SMEMBERS', 'tago:sent:bf-2026-trial'],
  ['SMEMBERS', 'tago:sent:bf-2026-reminder'],
  ['SMEMBERS', 'tago:contacts:tagoclip'],
  ['SMEMBERS', 'tago:contacts:tagoclip-pro-trial'],
  ['SMEMBERS', 'tago:unsub'],
  ['SMEMBERS', 'tago:bounced'],
])

const lower = (a) => new Set(a.map((e) => e.toLowerCase()))
const cohorts = {
  'bf-2026-trial (Trial-Segment, mit Code)': { set: lower(trialSent), content: 'trial-code' },
  'bf-2026-reminder (50 Zufaellige, ohne Code)': { set: lower(reminderSent), content: 'reminder-sample' },
}

// Control for the sample: TagoClip users who could have been picked but were not.
// Everyone mailed in either variant, the trial segment, unsubscribed and bounced
// addresses are out. Buyers before the send are not in the orders list (--since).
const mailed = new Set([...cohorts['bf-2026-trial (Trial-Segment, mit Code)'].set, ...cohorts['bf-2026-reminder (50 Zufaellige, ohne Code)'].set])
const out = new Set([...lower(unsub), ...lower(bounced), ...lower(trial), ...mailed])
const control = new Set([...lower(clip)].filter((e) => !out.has(e)))

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)} %` : 'n/a')
const sum = (list) => list.reduce((s, o) => s + (o.amount || 0), 0)

console.log(`Orders seit ${since.toISOString()}: ${orders.length}\n`)

for (const [name, { set, content }] of Object.entries(cohorts)) {
  const byEmail = orders.filter((o) => set.has(o.email))
  const byUtm = orders.filter((o) => o.utmCampaign === 'bf-2026' && o.utmContent === content)
  const union = new Set([...byEmail, ...byUtm].map((o) => o.email))
  console.log(name)
  console.log(`  Empfaenger:                 ${set.size}`)
  console.log(`  Kaeufer (Adresse in Log):   ${byEmail.length}  (${pct(byEmail.length, set.size)})`)
  console.log(`  Kaeufer (UTM-Zuordnung):    ${byUtm.length}`)
  console.log(`  Kaeufer gesamt, ohne Dopplung: ${union.size}`)
  const all = [...byEmail, ...byUtm.filter((o) => !byEmail.includes(o))]
  console.log(`  Umsatz:                     ${sum(all)} (Betraege laut orders.json, Waehrungen nicht umgerechnet)\n`)
}

const controlBuyers = orders.filter((o) => control.has(o.email))
console.log('Kontrollgruppe (TagoClip-Liste ohne Mail, ohne Trial-Segment)')
console.log(`  Personen:                   ${control.size}`)
console.log(`  Kaeufer:                    ${controlBuyers.length}  (${pct(controlBuyers.length, control.size)})`)

const trialSet = cohorts['bf-2026-trial (Trial-Segment, mit Code)'].set
const unmatched = orders.filter(
  (o) => !trialSet.has(o.email) && !cohorts['bf-2026-reminder (50 Zufaellige, ohne Code)'].set.has(o.email) && !control.has(o.email),
)
console.log(`\nOrders ausserhalb aller Gruppen (z.B. Pitch-Liste, Creator, direkt): ${unmatched.length}`)
