// Send a broadcast to the own contact store, over the transactional Resend API.
//
// Why not Resend Broadcasts: those need Marketing contacts, which are capped at
// 1,000 on the free tier and cost 40 $/mo beyond that. The transactional plan we
// already pay for allows 50,000 mails a month with no contact cap, and
// /emails/batch sends 100 per request. The list itself lives in Upstash (see
// api/lead.js) so nothing here depends on a Resend audience.
//
// Safety rails, in order of how much they matter:
//   1. tago:unsub and tago:bounced are always subtracted. No exceptions.
//   2. Every recipient gets List-Unsubscribe + one-click POST, same as the
//      download mail. Without it Gmail treats a bulk send as suspicious.
//   3. Every delivered address is recorded in tago:sent:<id>, and addresses
//      already in that set are skipped. A crash mid-send never double-mails.
//
// Usage:
//   node scripts/broadcast.mjs <template.mjs> --env <path> [options]
//
// Options:
//   --segment <all|tagopitch|tagoclip>   default: all
//   --exclude <segment[,segment]>        e.g. --segment tagopitch --exclude tagoclip
//   --exclude-file <path>                text file, one address per line (e.g. buyers), subtracted too
//   --sample <n>                         random sample of n recipients instead of everyone
//   --seed <text>                        seed for --sample, default "<template id>". Same seed + same
//                                        pool = same picks, so a dry run shows exactly who gets it and
//                                        a re-run after a crash continues with the same people.
//   --test <email>                       send only to this address, ignore the list
//   --to <a@x.com,b@y.com>               send to exactly these addresses instead of a segment
//                                        (unsub, bounced and the sent log still apply)
//   --limit <n>                          send to the first n recipients (warm-up wave)
//   --dry-run                            resolve the audience and print it, send nothing
//
// A template is an .mjs file with a default export:
//   export default {
//     id: 'tagoclip-v11',                      // unique, keys the sent log
//     subject: 'TagoClip 1.1 is out',
//     render(email, unsubUrl) { return { text, html } },
//     replyTo: 'info@tagobeats.com',           // optional, default plugins@robinbusse.dev
//     from: 'Robin from TagoBeats <plugins@robinbusse.dev>', // optional, default TagoBeats
//   }

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const has = (name) => args.includes(`--${name}`)

const templatePath = args[0]
if (!templatePath || templatePath.startsWith('--')) {
  throw new Error('First argument must be the template file, e.g. scripts/broadcasts/tagoclip-v11.mjs')
}

const envPath = flag('env')
if (envPath) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

const RESEND_KEY = process.env.RESEND_API_KEY
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN
if (!RESEND_KEY) throw new Error('RESEND_API_KEY missing')
if (!UPSTASH_URL || !UPSTASH_TOKEN) throw new Error('UPSTASH_REDIS_REST_URL / _TOKEN missing')

const template = (await import(resolve(process.cwd(), templatePath))).default
for (const field of ['id', 'subject', 'render']) {
  if (!template?.[field]) throw new Error(`Template is missing "${field}"`)
}

const dryRun = has('dry-run')
const segment = flag('segment', 'all')
const exclude = flag('exclude')
const testTo = flag('test')
const toList = flag('to')
const replyTo = template.replyTo || 'plugins@robinbusse.dev'
const limit = flag('limit') ? Number(flag('limit')) : null
const excludeFile = flag('exclude-file')
const sampleSize = flag('sample') ? Number(flag('sample')) : null
const seed = flag('seed', template.id)

// Small seeded PRNG (mulberry32 over an FNV-1a hash of the seed), so --sample is
// reproducible without a dependency.
function seededRandom(text) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function upstash(commands) {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${UPSTASH_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  })
  if (!res.ok) throw new Error(`Upstash failed: ${res.status} ${await res.text()}`)
  return (await res.json()).map((r) => r.result)
}

// 1. Resolve the audience.
let recipients
if (testTo) {
  recipients = [testTo.toLowerCase()]
} else {
  const sourceKey = segment === 'all' ? 'tago:contacts' : `tago:contacts:${segment}`
  const excludeSegments = exclude ? exclude.split(',').map((s) => s.trim()).filter(Boolean) : []
  const [segmentMembers, unsub, bounced, alreadySent, ...excludedSets] = await upstash([
    ['SMEMBERS', sourceKey],
    ['SMEMBERS', 'tago:unsub'],
    ['SMEMBERS', 'tago:bounced'],
    ['SMEMBERS', `tago:sent:${template.id}`],
    ...excludeSegments.map((s) => ['SMEMBERS', `tago:contacts:${s}`]),
  ])
  const fileExcluded = excludeFile
    ? readFileSync(excludeFile, 'utf8').split('\n').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : []
  const excluded = [...excludedSets.flat(), ...fileExcluded]
  const source = toList ? toList.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean) : segmentMembers
  // The sent log is applied AFTER sampling (see below), so the sample does not
  // change when a run is repeated after a crash.
  const skip = new Set([...unsub, ...bounced, ...excluded])
  recipients = source.filter((e) => !skip.has(e)).sort()
  const poolSize = recipients.length
  if (sampleSize) {
    const rand = seededRandom(seed)
    // Fisher-Yates over the sorted pool, then take the first n.
    for (let i = recipients.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[recipients[i], recipients[j]] = [recipients[j], recipients[i]]
    }
    recipients = recipients.slice(0, sampleSize).sort()
    console.log(`Sample: ${recipients.length} of ${poolSize} (seed "${seed}")`)
  }
  const sentSet = new Set(alreadySent)
  recipients = recipients.filter((e) => !sentSet.has(e))
  // Resend rejects a whole batch with 422 if one address has non-ASCII
  // characters (19.10.2026: one address cost 64 recipients their mail).
  const nonAscii = recipients.filter((e) => /[^\x00-\x7F]/.test(e))
  if (nonAscii.length) {
    console.log(`Skipping ${nonAscii.length} non-ASCII address(es), Resend refuses them`)
    recipients = recipients.filter((e) => !/[^\x00-\x7F]/.test(e))
  }
  console.log(
    `${toList ? 'Explicit --to list' : `Segment "${segment}"`}: ${source.length} · unsub ${unsub.length} · bounced ${bounced.length} · ` +
      `already sent ${alreadySent.length}${excluded.length ? ` · excluded ${excluded.length} (${[exclude, excludeFile].filter(Boolean).join(' + ')})` : ''} ` +
      `-> ${recipients.length} recipients`,
  )
  if (limit) {
    recipients = recipients.slice(0, limit)
    console.log(`Limited to first ${recipients.length}`)
  }
}

if (!recipients.length) {
  console.log('Nothing to send.')
  process.exit(0)
}

if (dryRun) {
  console.log(`\nDRY RUN, nothing sent. Subject: "${template.subject}"`)
  console.log(recipients.slice(0, 20).join('\n'))
  if (recipients.length > 20) console.log(`... and ${recipients.length - 20} more`)
  process.exit(0)
}

// Templates that differ per recipient name the segments they need
// (`segments: ['tagoclip']`) and get the ones this address is in as the third
// argument of render().
const segmentNames = template.segments || []
const segmentSets = segmentNames.length
  ? (await upstash(segmentNames.map((s) => ['SMEMBERS', `tago:contacts:${s}`]))).map((members) => new Set(members))
  : []
const segmentsOf = (email) => segmentNames.filter((_, i) => segmentSets[i].has(email))

// 2. Send in batches of 100, the maximum /emails/batch accepts.
const chunk = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size))
let sent = 0
let failed = 0

for (const [index, batch] of chunk(recipients, 100).entries()) {
  const payload = batch.map((email) => {
    const unsubUrl = `https://tagobeats.com/api/unsubscribe?e=${encodeURIComponent(email)}`
    const { text, html } = template.render(email, unsubUrl, segmentsOf(email))
    return {
      from: template.from || 'TagoBeats <plugins@robinbusse.dev>',
      to: [email],
      reply_to: replyTo,
      subject: template.subject,
      text,
      html,
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>, <mailto:plugins@robinbusse.dev?subject=unsubscribe>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }
  })

  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_KEY}`,
      'Content-Type': 'application/json',
      'User-Agent': 'tagobeats-broadcast/1.0',
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    failed += batch.length
    console.error(`Batch ${index + 1} failed: ${res.status} ${await res.text()}`)
    // Stop rather than hammer on: a failing batch usually means a bad key,
    // a rate limit, or a malformed payload, and all three repeat.
    break
  }

  // Record the batch as sent before moving on, so an abort here cannot
  // resend it on the next run.
  if (!testTo) {
    for (const part of chunk(batch, 500)) await upstash([['SADD', `tago:sent:${template.id}`, ...part]])
  }
  sent += batch.length
  console.log(`Batch ${index + 1}: ${sent}/${recipients.length} sent`)
  await sleep(700)
}

console.log(`\nDone. Sent ${sent}, failed ${failed}.`)
if (!testTo) console.log(`Sent log: tago:sent:${template.id}`)
