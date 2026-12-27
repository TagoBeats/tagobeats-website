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
//   --at <ISO time with zone>            let Resend send it at this time, e.g. 2026-12-28T01:48:00+10:00.
//                                        Runs on their side, this computer can be off. Until then an
//                                        unsubscribe cancels the mail: the Resend ID goes into
//                                        tago:seq:<email>, which api/unsubscribe.js already reads.
//   --cancel-scheduled                   call off everything planned with --at for this template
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
const sendAt = has('at') ? new Date(flag('at')) : null
if (sendAt) {
  const ahead = sendAt - Date.now()
  if (!/(Z|[+-]\d\d:\d\d)$/.test(flag('at')) || !(ahead > 5 * 60e3 && ahead < 29 * 86400e3)) {
    throw new Error('--at needs a time with zone, 5 minutes to 29 days ahead')
  }
}
const scheduledKey = `tago:scheduled:${template.id}` // HASH email -> Resend ID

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
const chunk = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size))

async function upstash(commands) {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${UPSTASH_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  })
  if (!res.ok) throw new Error(`Upstash failed: ${res.status} ${await res.text()}`)
  return (await res.json()).map((r) => r.result)
}

const resendHeaders = {
  Authorization: `Bearer ${RESEND_KEY}`,
  'Content-Type': 'application/json',
  'User-Agent': 'tagobeats-broadcast/1.0',
}

// Resend allows 10 requests per second. Returns the addresses that are off.
async function cancelMails(entries) {
  const off = []
  for (const part of chunk(entries, 5)) {
    await Promise.all(part.map(async ([email, id]) => {
      const res = await fetch(`https://api.resend.com/emails/${id}/cancel`, { method: 'POST', headers: resendHeaders })
      if (res.ok) off.push(email)
      else console.error(`Cancel failed: ${res.status} ${id}`)
    }))
    await sleep(700)
  }
  return off
}

if (has('cancel-scheduled')) {
  const [flat] = await upstash([['HGETALL', scheduledKey]])
  const entries = chunk(flat || [], 2)
  console.log(`Cancelling ${entries.length} scheduled mails, about ${Math.ceil(entries.length / 5)} seconds`)
  const off = await cancelMails(entries)
  for (const part of chunk(off, 500)) {
    await upstash([['HDEL', scheduledKey, ...part], ['SREM', `tago:sent:${template.id}`, ...part]])
  }
  console.log(`Cancelled ${off.length} of ${entries.length}`)
  process.exit(off.length === entries.length ? 0 : 1)
}

// Keeps the IDs where the unsubscribe endpoint looks for them. An address that
// already has a planned follow-up mail there keeps it.
async function rememberScheduled(pairs) {
  const ttl = Math.ceil((sendAt - Date.now()) / 1000) + 3600
  const old = await upstash(pairs.map(([email]) => ['GET', `tago:seq:${email}`]))
  await upstash([
    ['HSET', scheduledKey, ...pairs.flat()],
    ['EXPIRE', scheduledKey, ttl + 86400],
    ...pairs.map(([email, id], i) => {
      const key = `tago:seq:${email}`
      if (!old[i] || old[i] === 'pending') return ['SET', key, JSON.stringify({ ids: [id], at: new Date().toISOString() }), 'EX', ttl, 'NX']
      const stored = JSON.parse(old[i])
      return ['SET', key, JSON.stringify({ ...stored, ids: [...(stored.ids || []), id] }), 'KEEPTTL']
    }),
  ])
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
let sent = 0
let failed = 0

const queue = chunk(recipients, 100)
for (let index = 0; queue.length; index++) {
  const batch = queue.shift()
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
      ...(sendAt ? { scheduled_at: sendAt.toISOString() } : {}),
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>, <mailto:plugins@robinbusse.dev?subject=unsubscribe>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }
  })

  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: resendHeaders,
    body: JSON.stringify(payload),
  })

  // One malformed address makes Resend refuse the whole batch. Halve it until
  // only that address is left, and skip it.
  if (res.status === 422 && batch.length > 1) {
    queue.unshift(...chunk(batch, Math.ceil(batch.length / 2)))
    await sleep(300)
    continue
  }
  if (res.status === 422) {
    failed++
    console.error(`Skipped, Resend refuses it: ${batch[0]} ${await res.text()}`)
    await sleep(300)
    continue
  }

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
  if (sendAt) {
    const { data } = await res.json()
    if (data?.length !== batch.length) throw new Error(`Batch ${index + 1}: expected ${batch.length} IDs, got ${data?.length}`)
    await rememberScheduled(batch.map((email, i) => [email, data[i].id]))
  }
  sent += batch.length
  console.log(`Batch ${index + 1}: ${sent}/${recipients.length} ${sendAt ? 'scheduled' : 'sent'}`)
  await sleep(700)
}

// Someone may have unsubscribed while this was running.
if (sendAt) {
  const [unsub, flat] = await upstash([['SMEMBERS', 'tago:unsub'], ['HGETALL', scheduledKey]])
  const gone = new Set(unsub)
  const late = chunk(flat || [], 2).filter(([email]) => gone.has(email))
  if (late.length) console.log(`Unsubscribed meanwhile, cancelled: ${(await cancelMails(late)).length} of ${late.length}`)
}

console.log(`\nDone. ${sendAt ? `Scheduled for ${sendAt.toISOString()}:` : 'Sent'} ${sent}, failed ${failed}.`)
if (!testTo) console.log(`Sent log: tago:sent:${template.id}`)
