// Offline selftest for api/lead.js + api/unsubscribe.js (Gate v2 sequence).
// Mocks global fetch for Upstash and Resend; nothing leaves the machine.
// Run: node scripts/gate-v2-selftest.mjs   (exit code 1 on any failure)
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)

process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.test'
process.env.UPSTASH_REDIS_REST_TOKEN = 't'
process.env.RESEND_API_KEY = 'k'
process.env.RESEND_AUDIENCE_ID = 'aud'

const lead = require('../api/lead.js')
const unsub = require('../api/unsubscribe.js')

let kv, sets, resendCalls, failCancel, nextId
function reset() { kv = new Map(); sets = new Map(); resendCalls = []; failCancel = false; nextId = 1 }
const setOf = (n) => { if (!sets.has(n)) sets.set(n, new Set()); return sets.get(n) }

function redisCmd([c, ...a]) {
  switch (c) {
    case 'SADD': setOf(a[0]).add(a[1]); return { result: 1 }
    case 'SISMEMBER': return { result: setOf(a[0]).has(a[1]) ? 1 : 0 }
    case 'HSETNX': case 'HSET': return { result: 1 }
    case 'GET': return { result: kv.has(a[0]) ? kv.get(a[0]) : null }
    case 'DEL': kv.delete(a[0]); return { result: 1 }
    case 'SET': {
      if (a.includes('NX') && kv.has(a[0])) return { result: null }
      kv.set(a[0], a[1]); return { result: 'OK' }
    }
    default: throw new Error('unmocked redis cmd ' + c)
  }
}

globalThis.fetch = async (url, opts = {}) => {
  const body = opts.body ? JSON.parse(opts.body) : null
  const json = (status, data) => ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) })
  if (url.startsWith('https://mock-upstash.test')) return json(200, body.map(redisCmd))
  resendCalls.push({ url, method: opts.method, body })
  if (url.endsWith('/emails') && opts.method === 'POST') return json(200, { id: 'id' + nextId++ })
  if (url.endsWith('/cancel')) return failCancel ? json(500, { message: 'boom' }) : json(200, { ok: true })
  return json(200, {})
}

function mkRes() { return { code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this }, setHeader() {} } }
async function signup(email, source) { const res = mkRes(); await lead({ method: 'POST', body: { email, source } }, res); return res }
const mails = () => resendCalls.filter((c) => c.url.endsWith('/emails'))
const cancels = () => resendCalls.filter((c) => c.url.endsWith('/cancel'))

let pass = 0
async function t(name, fn) { reset(); await fn(); pass++; console.log('ok  ' + name) }

await t('(a) tagoclip schedules Day 3 + Day 7 and stores IDs', async () => {
  const res = await signup('A@x.com', 'tagoclip')
  assert.equal(res.code, 200)
  const m = mails()
  assert.equal(m.length, 3)
  assert.equal(m[0].body.scheduled_at, undefined)
  assert.equal(m[0].body.from, 'Robin from TagoBeats <plugins@robinbusse.dev>')
  assert.equal(m[0].body.reply_to, 'info@tagobeats.com')
  assert.match(m[0].body.text, /Unsubscribe from future mails/)
  assert.doesNotMatch(m[0].body.text + m[0].body.html, /TAGOCLIP PRO<|tagoclip-free|TRY TAGOCLIP PRO/)
  const d3 = new Date(m[1].body.scheduled_at).getTime(), d7 = new Date(m[2].body.scheduled_at).getTime()
  assert.ok(Math.abs(d3 - Date.now() - 3 * 86400000) < 60000)
  assert.ok(Math.abs(d7 - Date.now() - 7 * 86400000) < 60000)
  assert.match(m[2].body.text, /utm_campaign=day7-trial/)
  for (const x of m) { assert.ok(x.body.headers['List-Unsubscribe']); assert.equal(x.body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click') }
  assert.ok(setOf('tago:consent:v2').has('a@x.com'))
  assert.deepEqual(JSON.parse(kv.get('tago:seq:a@x.com')).ids.sort(), ['id2', 'id3'])
})

await t('(b) tagopitch schedules nothing, still consent v2', async () => {
  await signup('p@x.com', 'tagopitch')
  assert.equal(mails().length, 1)
  assert.equal(kv.has('tago:seq:p@x.com'), false)
  assert.ok(setOf('tago:consent:v2').has('p@x.com'))
})

await t('(c1) unsubscribed address: Day 0 only', async () => {
  setOf('tago:unsub').add('u@x.com')
  await signup('u@x.com', 'tagoclip')
  assert.equal(mails().length, 1)
  assert.equal(kv.has('tago:seq:u@x.com'), false)
})

await t('(c2) repeat download: no second sequence', async () => {
  await signup('r@x.com', 'tagoclip')
  await signup('r@x.com', 'tagoclip')
  assert.equal(mails().length, 3 + 1)
})

await t('(c3) trial contact: Day 3 only, no Day 7', async () => {
  setOf('tago:contacts:tagoclip-pro-trial').add('t@x.com')
  await signup('t@x.com', 'tagoclip')
  const m = mails()
  assert.equal(m.length, 2)
  assert.match(m[1].body.subject, /Oversampling/)
  assert.equal(JSON.parse(kv.get('tago:seq:t@x.com')).ids.length, 1)
})

await t('(d) unsubscribe (GET + one-click POST) cancels both IDs and deletes key', async () => {
  for (const method of ['GET', 'POST']) {
    reset()
    await signup('d@x.com', 'tagoclip')
    const res = mkRes()
    await unsub({ method, query: { e: 'd@x.com' } }, res)
    assert.equal(res.code, 200)
    assert.deepEqual(cancels().map((c) => c.url).sort(), ['https://api.resend.com/emails/id2/cancel', 'https://api.resend.com/emails/id3/cancel'])
    assert.ok(setOf('tago:unsub').has('d@x.com'))
    assert.equal(kv.has('tago:seq:d@x.com'), false)
  }
})

await t('(e) failing cancel still returns success', async () => {
  for (const method of ['GET', 'POST']) {
    reset()
    await signup('e@x.com', 'tagoclip')
    failCancel = true
    const res = mkRes()
    await unsub({ method, query: { e: 'e@x.com' } }, res)
    assert.equal(res.code, 200)
    assert.ok(setOf('tago:unsub').has('e@x.com'))
  }
})

console.log(`\n${pass} groups passed`)
