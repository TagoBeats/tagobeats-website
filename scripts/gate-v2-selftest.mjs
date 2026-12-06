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
const trial = require('../api/trial.js')

let kv, sets, resendCalls, cancelStatus, nextId, redisFail, onScheduled, cancelHeaders
function reset() {
  kv = new Map(); sets = new Map(); resendCalls = []; cancelStatus = () => 200; nextId = 1
  redisFail = () => false; onScheduled = null; cancelHeaders = []
}
const setOf = (n) => { if (!sets.has(n)) sets.set(n, new Set()); return sets.get(n) }

function redisCmd(cmd) {
  const [c, ...a] = cmd
  if (redisFail(cmd)) return { error: 'ERR injected' }
  switch (c) {
    case 'SADD': { const had = setOf(a[0]).has(a[1]); setOf(a[0]).add(a[1]); return { result: had ? 0 : 1 } }
    case 'SREM': return { result: setOf(a[0]).delete(a[1]) ? 1 : 0 }
    case 'SISMEMBER': return { result: setOf(a[0]).has(a[1]) ? 1 : 0 }
    case 'HSETNX': case 'HSET': case 'INCR': case 'EXPIRE': case 'LPUSH': case 'LTRIM': return { result: 1 }
    case 'HGET': return { result: null }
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
  const json = (status, data, headers = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => data, text: async () => JSON.stringify(data) })
  if (url.startsWith('https://mock-upstash.test')) return json(200, body.map(redisCmd))
  resendCalls.push({ url, method: opts.method, body })
  if (url.endsWith('/emails') && opts.method === 'POST') {
    if (body.scheduled_at && onScheduled) onScheduled()
    return json(200, { id: 'id' + nextId++ })
  }
  if (url.endsWith('/cancel')) {
    cancelHeaders.push(opts.headers)
    const id = url.split('/').slice(-2)[0]
    const st = cancelStatus(id, resendCalls.filter((c) => c.url === url).length)
    return st === 429 ? json(429, { message: 'slow' }, { 'retry-after': '0' }) : json(st, st < 400 ? { ok: true } : { message: 'x' })
  }
  return json(200, {})
}

function mkRes() { return { code: 0, body: null, headers: {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this }, setHeader(k, v) { this.headers[k] = v } } }
async function signup(email, source) { const res = mkRes(); await lead({ method: 'POST', body: { email, source } }, res); return res }
const mails = () => resendCalls.filter((c) => c.url.endsWith('/emails'))
const cancels = () => resendCalls.filter((c) => c.url.endsWith('/cancel'))
const audience = () => resendCalls.filter((c) => c.url.includes('/audiences/') && c.method === 'POST')
const seq = (e) => JSON.parse(kv.get('tago:seq:' + e))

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
  const st = seq('a@x.com')
  assert.deepEqual(st.ids.slice().sort(), ['id2', 'id3'])
  assert.equal(st.day3, 'id2'); assert.equal(st.day7, 'id3')
  assert.ok(setOf('tago:seq:tagoclip:sent').has('a@x.com'))
  // 13: Day 3/7 use the Gmail iOS dark-mode wrapper
  for (const x of [m[1], m[2]]) assert.match(x.body.html, /gm-screen/)
  // 14: Day 0 HTML matches plaintext
  assert.match(m[0].body.html, /Every reply reaches me directly\./)
  assert.match(m[0].body.html, /15% code/)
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

await t('(c3) trial contact: no sequence at all, Day 0 only', async () => {
  setOf('tago:contacts:tagoclip-pro-trial').add('t@x.com')
  await signup('t@x.com', 'tagoclip')
  assert.equal(mails().length, 1)
  assert.equal(kv.has('tago:seq:t@x.com'), false)
  assert.equal(setOf('tago:seq:tagoclip:sent').has('t@x.com'), false)
})

await t('(d) unsubscribe (GET + one-click POST) cancels both IDs and deletes key', async () => {
  for (const method of ['GET', 'POST']) {
    reset()
    await signup('d@x.com', 'tagoclip')
    const res = mkRes()
    await unsub({ method, query: { e: 'd@x.com' } }, res)
    assert.equal(res.code, 200)
    assert.equal(res.headers['Cache-Control'], 'no-store')
    assert.deepEqual(cancels().map((c) => c.url).sort(), ['https://api.resend.com/emails/id2/cancel', 'https://api.resend.com/emails/id3/cancel'])
    for (const h of cancelHeaders) { assert.equal(h['Content-Type'], undefined); assert.ok(h.Authorization) } // 1
    assert.ok(setOf('tago:unsub').has('d@x.com'))
    assert.equal(kv.has('tago:seq:d@x.com'), false)
  }
})

await t('(e) failing cancel still returns success, failed IDs stay in the key', async () => {
  for (const method of ['GET', 'POST']) {
    reset()
    await signup('e@x.com', 'tagoclip')
    cancelStatus = (id) => (id === 'id3' ? 500 : 200)
    const res = mkRes()
    await unsub({ method, query: { e: 'e@x.com' } }, res)
    assert.equal(res.code, 200)
    assert.ok(setOf('tago:unsub').has('e@x.com'))
    assert.deepEqual(seq('e@x.com').ids, ['id3']) // 2: not deleted
    // a second attempt settles it
    cancelStatus = () => 200
    await unsub({ method: 'POST', query: { e: 'e@x.com' } }, mkRes())
    assert.equal(kv.has('tago:seq:e@x.com'), false)
  }
})

await t('(f) 404 and 422 count as cancelled, 429 is retried once', async () => {
  await signup('f@x.com', 'tagoclip')
  cancelStatus = (id) => (id === 'id2' ? 404 : 422)
  await unsub({ method: 'POST', query: { e: 'f@x.com' } }, mkRes())
  assert.equal(kv.has('tago:seq:f@x.com'), false)
  reset()
  await signup('g@x.com', 'tagoclip')
  cancelStatus = (id, n) => (n === 1 ? 429 : 200)
  await unsub({ method: 'POST', query: { e: 'g@x.com' } }, mkRes())
  assert.equal(cancels().length, 4) // 2 ids, each tried twice
  assert.equal(kv.has('tago:seq:g@x.com'), false)
})

await t('(g) unsubscribe leaves a pending placeholder alone', async () => {
  kv.set('tago:seq:p@x.com', 'pending')
  await unsub({ method: 'POST', query: { e: 'p@x.com' } }, mkRes())
  assert.equal(kv.get('tago:seq:p@x.com'), 'pending')
  assert.ok(setOf('tago:unsub').has('p@x.com'))
})

await t('(h1) unsubscribed while scheduling: fresh IDs cancelled right away', async () => {
  onScheduled = () => setOf('tago:unsub').add('h@x.com')
  await signup('h@x.com', 'tagoclip')
  assert.deepEqual(cancels().map((c) => c.url).sort(), ['https://api.resend.com/emails/id2/cancel', 'https://api.resend.com/emails/id3/cancel'])
  assert.equal(kv.has('tago:seq:h@x.com'), false)
})

await t('(h2) final SET fails: fresh IDs cancelled and logged', async () => {
  redisFail = ([c, k, v]) => c === 'SET' && typeof v === 'string' && v.startsWith('{')
  await signup('h2@x.com', 'tagoclip')
  assert.equal(cancels().length, 2)
})

await t('(i1) trial start cancels stored sequence IDs', async () => {
  await signup('i@x.com', 'tagoclip')
  const res = mkRes()
  await trial({ method: 'POST', body: { email: 'i@x.com' }, headers: {} }, res)
  assert.equal(res.code, 200)
  assert.deepEqual(cancels().map((c) => c.url).sort(), ['https://api.resend.com/emails/id2/cancel', 'https://api.resend.com/emails/id3/cancel'])
  assert.equal(kv.has('tago:seq:i@x.com'), false)
})

await t('(i2) trial started while scheduling: fresh IDs cancelled', async () => {
  onScheduled = () => setOf('tago:contacts:tagoclip-pro-trial').add('i2@x.com')
  await signup('i2@x.com', 'tagoclip')
  assert.equal(cancels().length, 2)
})

await t('(j) repeat guard survives expiry of the ID key', async () => {
  await signup('j@x.com', 'tagoclip')
  kv.delete('tago:seq:j@x.com') // TTL ran out
  await signup('j@x.com', 'tagoclip')
  assert.equal(mails().length, 3 + 1)
})

await t('(k) re-download after unsubscribe: Day 0 only, no consent, no audience reset', async () => {
  setOf('tago:unsub').add('k@x.com')
  const res = await signup('k@x.com', 'tagoclip')
  assert.equal(res.code, 200)
  assert.equal(mails().length, 1)
  assert.equal(audience().length, 0)
  assert.equal(setOf('tago:consent:v2').has('k@x.com'), false)
  assert.ok(setOf('tago:contacts').has('k@x.com'))
  const page = mkRes()
  await unsub({ method: 'GET', query: { e: 'k@x.com' } }, page)
  assert.doesNotMatch(page.body, /Changed your mind/)
})

await t('(l1) Upstash per-command error on the guards fails closed', async () => {
  redisFail = ([c]) => c === 'SISMEMBER'
  const res = await signup('l@x.com', 'tagoclip')
  assert.equal(res.code, 200)
  assert.equal(mails().length, 1)
  assert.equal(audience().length, 0)
  assert.equal(kv.has('tago:seq:l@x.com'), false)
  assert.equal(setOf('tago:seq:tagoclip:sent').has('l@x.com'), false)
})

await t('(l2) Upstash error on unsubscribe GET aborts before DEL', async () => {
  await signup('m@x.com', 'tagoclip')
  redisFail = ([c]) => c === 'GET'
  await unsub({ method: 'POST', query: { e: 'm@x.com' } }, mkRes())
  assert.equal(cancels().length, 0)
  assert.ok(kv.has('tago:seq:m@x.com'))
})

await t('(m) unsubscribe page escapes the address, rejects markup', async () => {
  for (const [e, expect] of [["o'b&c@x.com", "o&#39;b&amp;c@x.com"]]) {
    const res = mkRes()
    await unsub({ method: 'GET', query: { e } }, res)
    assert.equal(res.code, 200)
    assert.ok(res.body.includes(expect), res.body)
    assert.ok(!res.body.includes(e))
  }
  for (const e of ['<img src=x onerror=alert(1)>@a.b', 'a"b@x.com', 'a<b@x.com']) {
    const res = mkRes()
    await unsub({ method: 'GET', query: { e } }, res)
    assert.equal(res.code, 400)
    assert.ok(!res.body.includes('<img'))
  }
})

console.log(`\n${pass} groups passed`)
