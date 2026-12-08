// End-to-end API smoke test for shared/contract.md. Node 20+, no dependencies.
import { deflateSync } from 'node:zlib'

const API = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '')
const WEATHER_FAIL = process.env.EXPECT_WEATHER_FAIL === '1'
const MAX_ADVANCE = 25
const STOP = ['awaiting_approval', 'completed', 'cancelled', 'failed']

let passed = 0
let failed = 0
let last = null // last request/response, printed on failure

const clip = (v) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  return s && s.length > 3000 ? `${s.slice(0, 3000)}...(truncated)` : s
}

function check(name, ok, detail) {
  if (ok) {
    passed++
    console.log(`PASS ${name}`)
  } else {
    failed++
    console.log(`FAIL ${name}`)
    if (detail !== undefined) console.log(`     detail: ${clip(detail)}`)
    if (last) {
      console.log(`     request:  ${last.method} ${last.path} ${clip(last.body) ?? ''}`)
      console.log(`     response: ${last.status} ${clip(last.json)}`)
    }
  }
  return !!ok
}

async function req(method, path, { body, token, raw } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json'
  const payload = raw ?? (body === undefined ? undefined : JSON.stringify(body))
  last = { method, path, body: raw ?? body, status: 'no response', json: null }
  const res = await fetch(API + path, { method, headers, body: payload, signal: AbortSignal.timeout(30000) })
  const text = await res.text()
  let json
  try { json = JSON.parse(text) } catch { json = text }
  Object.assign(last, { status: res.status, json })
  return { status: res.status, json }
}

function expectError(name, res, status, code) {
  const e = res.json?.error
  return check(name, res.status === status && e?.code === code && typeof e?.message === 'string',
    `expected ${status} ${code}`)
}

// Throws when a later check cannot proceed without a run.
function needRun(name, res, status = 200) {
  if (!check(name, res.status === status && res.json?.run?.id, `expected ${status} { run }`)) {
    throw new Error(`cannot continue: ${name}`)
  }
  return res.json.run
}

async function section(title, fn) {
  console.log(`\n# ${title}`)
  try {
    await fn()
  } catch (err) {
    check(`${title}: section completed`, false, `${err.message}${err.cause ? ` (${err.cause.message || err.cause.code})` : ''}`)
  }
}

// ---- fixtures ----
function tinyPng() {
  const crc = (buf) => {
    let c = ~0
    for (const b of buf) {
      c ^= b
      for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
    return ~c >>> 0
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc(body), body.length + 4)
    return out
  }
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]) // 1x1 RGB
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from([0, 40, 160, 40]))),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return `data:image/png;base64,${png.toString('base64')}`
}

const randomPhone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`
const PASSWORD = `smoke-${Math.random().toString(36).slice(2, 12)}`
const TEXT = 'నా వరి పంటలో ఆకులపై మచ్చలు ఉన్నాయి. My paddy leaves have spindle-shaped spots with grey centre (blast).'

let district = 'Guntur'
let options = null

async function register(label) {
  const phone = randomPhone()
  const res = await req('POST', '/auth/register', { body: { name: `Smoke ${label}`, phone, password: PASSWORD, district } })
  const ok = check(`register ${label}: 201 with token and user`,
    res.status === 201 && typeof res.json?.token === 'string' && res.json?.user?.id && res.json.user.phone === phone &&
    !('password' in res.json.user) && !('password_hash' in res.json.user) && !('passwordHash' in res.json.user))
  if (!ok) throw new Error('registration failed')
  return { token: res.json.token, phone }
}

const createRun = (token, extra = {}) =>
  req('POST', '/runs', { token, body: { text: TEXT, district, acres: 2, ...extra } })

const confirm = (token, id, crop, disease) =>
  req('PATCH', `/runs/${id}/understood`, {
    token, body: { crop, disease, symptoms: ['spots on leaves'], district, acres: 2.5 },
  })

async function plannedRun(token, label, crop, disease) {
  const run = needRun(`${label}: create run`, await createRun(token), 201)
  needRun(`${label}: confirm understood`, await confirm(token, run.id, crop, disease))
  const planned = needRun(`${label}: plan`, await req('POST', `/runs/${run.id}/plan`, { token, body: {} }))
  check(`${label}: status planned with steps`, planned.status === 'planned' && planned.steps.length > 0)
  return planned
}

// Loop advance like the client does.
async function drive(token, run, label) {
  for (let i = 0; i < MAX_ADVANCE && !STOP.includes(run.status); i++) {
    const before = run.steps.filter((s) => s.status === 'pending').length
    run = needRun(`${label}: advance ${i + 1}`, await req('POST', `/runs/${run.id}/advance`, { token, body: {} }))
    const done = run.trace.filter((t) => t.type === 'replan').length
    if (!done) {
      const after = run.steps.filter((s) => s.status === 'pending').length
      // one step per call; a skipped calculate_dosage may drop the count by one more
      if (before - after > 2) check(`${label}: advance runs at most one step`, false, { before, after })
    }
  }
  check(`${label}: advance loop stops`, STOP.includes(run.status), { status: run.status, steps: run.steps })
  return run
}

const notifyStep = (run) => run.steps.find((s) => s.tool === 'notify_agri_officer')

function assertNotEscalated(run, label) {
  const step = notifyStep(run)
  check(`${label}: notify step is high risk and awaiting approval`,
    step?.risk === 'high' && step.status === 'awaiting_approval' && run.status === 'awaiting_approval', step)
  check(`${label}: nothing escalated before approval`,
    step && step.approvedAt === null && step.output === null && step.attempts === 0 &&
    !JSON.stringify(run).includes('escalationId') &&
    !run.trace.some((t) => t.tool === 'notify_agri_officer' && ['tool_call', 'observation'].includes(t.type)),
    { step, trace: run.trace })
}

function assertReport(run, label) {
  const r = run.report
  check(`${label}: report fields`,
    r && ['te', 'en', 'disclaimer'].every((k) => typeof r[k] === 'string' && r[k].length > 0) &&
    Array.isArray(r.done) && Array.isArray(r.todo) &&
    (r.totalCost === null || typeof r.totalCost === 'number') &&
    (r.sprayWindow === null || typeof r.sprayWindow === 'string'), r)
  check(`${label}: report trace event`, run.trace.some((t) => t.type === 'report'))
}

// ---- tests ----
let main = null
let other = null

await section('health and options', async () => {
  const h = await req('GET', '/health')
  check('health: 200 { ok: true }', h.status === 200 && h.json?.ok === true)
  const o = await req('GET', '/options')
  const ok = check('options: districts and diseases',
    o.status === 200 && o.json?.districts?.length > 0 && o.json?.diseases?.length > 0 &&
    o.json.districts.every((d) => d.name && d.state) && o.json.diseases.every((d) => d.crop && d.disease))
  if (ok) {
    options = o.json
    district = options.districts.find((d) => d.name === 'Guntur')?.name ?? options.districts[0].name
  }
})

await section('auth', async () => {
  main = await register('main')
  other = await register('other')
  const l = await req('POST', '/auth/login', { body: { phone: main.phone, password: PASSWORD } })
  check('login: returns token and user', l.status === 200 && l.json?.token && l.json?.user?.phone === main.phone)
  expectError('login: wrong password -> 401', await req('POST', '/auth/login', { body: { phone: main.phone, password: `${PASSWORD}x` } }), 401, 'UNAUTHORIZED')
  expectError('unauthenticated GET /runs -> 401', await req('GET', '/runs'), 401, 'UNAUTHORIZED')
  expectError('unauthenticated POST /runs -> 401', await req('POST', '/runs', { body: { text: TEXT, district, acres: 1 } }), 401, 'UNAUTHORIZED')
  expectError('garbage token -> 401', await req('GET', '/runs', { token: 'not.a.jwt' }), 401, 'UNAUTHORIZED')
})

if (!main || !other) {
  console.log(`\nAborting: no authenticated users. ${passed} passed, ${failed} failed.`)
  process.exit(1)
}

await section('invalid bodies', async () => {
  const bad = (name, body) => req('POST', '/runs', { token: main.token, body }).then((r) => expectError(name, r, 400, 'VALIDATION'))
  expectError('register: short phone -> 400', await req('POST', '/auth/register', { body: { name: 'x', phone: '12345', password: PASSWORD, district } }), 400, 'VALIDATION')
  expectError('register: short password -> 400', await req('POST', '/auth/register', { body: { name: 'x', phone: randomPhone(), password: 'short', district } }), 400, 'VALIDATION')
  await bad('run: neither text nor image -> 400', { district, acres: 1 })
  await bad('run: acres 0 -> 400', { text: TEXT, district, acres: 0 })
  await bad('run: acres 101 -> 400', { text: TEXT, district, acres: 101 })
  await bad('run: non-image data URL -> 400', { text: TEXT, image: 'data:text/plain;base64,aGVsbG8=', district, acres: 1 })
  expectError('run: malformed JSON -> 400', await req('POST', '/runs', { token: main.token, raw: '{"text":' }), 400, 'VALIDATION')
})

let sourceRun = null

await section('approve flow (unknown disease adds notify_agri_officer)', async () => {
  const token = main.token
  const created = needRun('create run from Telugu/English text: 201', await createRun(token), 201)
  sourceRun = created // so isolation and rerun still run if this flow fails later
  check('create: shape', ['understood', 'needs_clarification'].includes(created.status) && created.inputText === TEXT &&
    created.hadImage === false && created.understood?.district === district && created.steps.length === 0 && created.report === null)
  check('create: understand trace event', created.trace.some((t) => t.type === 'understand'))

  const edited = needRun('edit understood', await confirm(token, created.id, 'paddy', 'unknown'))
  check('edit understood: farmer-confirmed values', edited.status === 'understood' && edited.understood.disease === 'unknown' &&
    edited.understood.acres === 2.5 && edited.understood.confidence === 1 && edited.understood.needsClarification === false &&
    edited.steps.length === 0, edited)
  expectError('advance before plan -> 409', await req('POST', `/runs/${created.id}/advance`, { token, body: {} }), 409, 'CONFLICT')

  let run = needRun('plan', await req('POST', `/runs/${created.id}/plan`, { token, body: {} }))
  check('plan: status planned, includes notify_agri_officer', run.status === 'planned' && notifyStep(run), run.steps)
  check('plan: only notify is high risk', run.steps.every((s) => (s.risk === 'high') === (s.tool === 'notify_agri_officer')), run.steps)
  check('plan: plan trace event', run.trace.some((t) => t.type === 'plan'))
  expectError('plan again -> 409', await req('POST', `/runs/${run.id}/plan`, { token, body: {} }), 409, 'CONFLICT')

  run = await drive(token, run, 'approve flow')
  assertNotEscalated(run, 'approve flow')
  const lookup = run.steps.find((s) => s.tool === 'lookup_treatment')
  if (lookup?.status === 'done') check('unknown disease: lookup found false', lookup.output?.found === false, lookup)
  check('unknown disease: no dosage calculated', run.steps.every((s) => s.tool !== 'calculate_dosage' || s.status === 'skipped' || (!lookup && s.status === 'pending')), run.steps)

  const again = needRun('advance while awaiting approval', await req('POST', `/runs/${run.id}/advance`, { token, body: {} }))
  check('advance while awaiting approval leaves run unchanged', JSON.stringify(again.steps) === JSON.stringify(run.steps) && again.trace.length === run.trace.length)

  const stepId = notifyStep(run).id
  expectError('other user cannot approve -> 404', await req('POST', `/runs/${run.id}/steps/${stepId}/approve`, { token: other.token, body: {} }), 404, 'NOT_FOUND')
  run = needRun('approve', await req('POST', `/runs/${run.id}/steps/${stepId}/approve`, { token, body: {} }))
  check('approve: step pending with approvedAt, run running', run.status === 'running' && notifyStep(run).status === 'pending' && notifyStep(run).approvedAt, run)
  run = await drive(token, run, 'after approve')
  check('after approve: completed', run.status === 'completed', run.status)
  const step = notifyStep(run)
  check('after approve: escalation sent', step?.status === 'done' && step.output?.escalationId && step.output.status === 'sent', step)
  check('after approve: approval trace event', run.trace.some((t) => t.type === 'approval'))
  assertReport(run, 'approve flow')
  expectError('approve twice -> 409', await req('POST', `/runs/${run.id}/steps/${stepId}/approve`, { token, body: {} }), 409, 'CONFLICT')
  const same = needRun('advance when completed', await req('POST', `/runs/${run.id}/advance`, { token, body: {} }))
  check('advance when completed is unchanged', same.status === 'completed' && same.trace.length === run.trace.length)
  sourceRun = run
})

await section('reject flow', async () => {
  const token = main.token
  let run = await plannedRun(token, 'reject flow', 'paddy', 'unknown')
  run = await drive(token, run, 'reject flow')
  assertNotEscalated(run, 'reject flow')
  const stepId = notifyStep(run).id
  run = needRun('reject', await req('POST', `/runs/${run.id}/steps/${stepId}/reject`, { token, body: {} }))
  check('reject: step rejected, run running', run.status === 'running' && notifyStep(run).status === 'rejected', run)
  run = await drive(token, run, 'after reject')
  check('after reject: completed, never escalated', run.status === 'completed' && notifyStep(run).status === 'rejected' &&
    !JSON.stringify(run).includes('escalationId'), run)
  assertReport(run, 'reject flow')
})

await section(`known disease (paddy blast)${WEATHER_FAIL ? ' with weather failure' : ''}`, async () => {
  const token = main.token
  check('options include paddy blast', options?.diseases.some((d) => d.crop === 'paddy' && d.disease === 'blast'))
  let run = await plannedRun(token, 'blast', 'paddy', 'blast')
  run = await drive(token, run, 'blast')
  if (run.status === 'awaiting_approval') {
    assertNotEscalated(run, 'blast')
    run = needRun('blast: approve', await req('POST', `/runs/${run.id}/steps/${notifyStep(run).id}/approve`, { token, body: {} }))
    run = await drive(token, run, 'blast after approve')
  }
  check('blast: completed', run.status === 'completed', run)
  assertReport(run, 'blast')
  const by = (tool) => run.steps.find((s) => s.tool === tool)
  const lookup = by('lookup_treatment')
  check('blast: lookup_treatment done with treatment', lookup?.status === 'done' && lookup.output?.found === true && lookup.output.chemical, lookup)
  const dose = by('calculate_dosage')
  check('blast: calculate_dosage output', dose?.status === 'done' && dose.output?.totalQuantity > 0 && dose.output.unit &&
    typeof dose.output.estimatedCost === 'number' && typeof dose.output.waterLitres === 'number', dose)
  const spray = by('get_spray_window')
  if (!WEATHER_FAIL) {
    check('blast: get_spray_window output', spray?.status === 'done' && typeof spray.output?.available === 'boolean' && typeof spray.output.summary === 'string', spray)
  } else {
    check('weather fail: step failed after 2 attempts with error and fallback output',
      spray?.status === 'failed' && spray.attempts === 2 && spray.error && spray.output, spray)
    for (const type of ['retry', 'error', 'replan']) {
      check(`weather fail: ${type} trace event`, run.trace.some((t) => t.type === type), run.trace.map((t) => `${t.type}:${t.tool ?? ''}`))
    }
    check('weather fail: at most 2 replans', run.trace.filter((t) => t.type === 'replan').length <= 2)
  }
})

await section('no treatment row (groundnut disease on paddy)', async () => {
  const token = main.token
  const created = needRun('no row: create run', await createRun(token), 201)
  const patched = await confirm(token, created.id, 'paddy', 'rust')
  if (patched.status === 400 && patched.json?.error?.code === 'VALIDATION') {
    check('no row: server rejects mismatched crop/disease pair', true)
    return
  }
  needRun('no row: confirm understood', patched)
  let run = needRun('no row: plan', await req('POST', `/runs/${created.id}/plan`, { token, body: {} }))
  run = await drive(token, run, 'no row')
  const lookup = run.steps.find((s) => s.tool === 'lookup_treatment')
  check('no row: lookup done with found false', lookup?.status === 'done' && lookup.output?.found === false, lookup)
  check('no row: calculate_dosage not executed', !run.steps.some((s) => s.tool === 'calculate_dosage' && s.status === 'done'), run.steps)
  check('no row: notify_agri_officer present', notifyStep(run), run.steps)
})

await section('vague text', async () => {
  const token = main.token
  const run = needRun('vague: create', await createRun(token, { text: 'ఏదో సమస్య ఉంది. something is wrong' }), 201)
  check('vague: needs_clarification with question', run.status === 'needs_clarification' && run.understood.needsClarification === true &&
    typeof run.understood.question === 'string' && run.understood.question.length > 0, run)
  expectError('vague: plan -> 409', await req('POST', `/runs/${run.id}/plan`, { token, body: {} }), 409, 'CONFLICT')
})

await section('image only', async () => {
  const run = needRun('image only: 201', await createRun(main.token, { text: '', image: tinyPng() }), 201)
  check('image only: hadImage, valid status', run.hadImage === true && ['understood', 'needs_clarification'].includes(run.status), run)
})

await section('isolation between users', async () => {
  if (!sourceRun) throw new Error('no source run')
  const id = sourceRun.id
  const token = other.token
  expectError('other user GET run -> 404', await req('GET', `/runs/${id}`, { token }), 404, 'NOT_FOUND')
  for (const action of ['plan', 'advance', 'cancel', 'rerun']) {
    expectError(`other user ${action} -> 404`, await req('POST', `/runs/${id}/${action}`, { token, body: {} }), 404, 'NOT_FOUND')
  }
  const list = await req('GET', '/runs?page=1', { token })
  check('other user history is empty', list.status === 200 && list.json?.runs?.length === 0 && list.json.hasMore === false)
  needRun('owner GET run', await req('GET', `/runs/${id}`, { token: main.token }))
})

await section('rerun', async () => {
  if (!sourceRun) throw new Error('no source run')
  const run = needRun('rerun: 201', await req('POST', `/runs/${sourceRun.id}/rerun`, { token: main.token, body: {} }), 201)
  check('rerun: new run copying inputText and understood', run.id !== sourceRun.id && run.status === 'understood' &&
    run.inputText === sourceRun.inputText && run.steps.length === 0 && run.report === null &&
    ['crop', 'disease', 'district', 'acres'].every((k) => run.understood[k] === sourceRun.understood[k]), run)
})

await section('skip and cancel', async () => {
  const token = main.token
  let run = await plannedRun(token, 'cancel', 'paddy', 'blast')
  const skip = run.steps[0].id
  run = needRun('skip step', await req('PATCH', `/runs/${run.id}/plan`, { token, body: { skipStepIds: [skip] } }))
  check('skip step: skipped, others pending', run.steps.every((s) => s.status === (s.id === skip ? 'skipped' : 'pending')), run.steps)
  run = needRun('cancel', await req('POST', `/runs/${run.id}/cancel`, { token, body: {} }))
  check('cancel: status cancelled', run.status === 'cancelled')
  const after = await req('POST', `/runs/${run.id}/advance`, { token, body: {} })
  check('advance after cancel does nothing (409, or unchanged run)',
    (after.status === 409 && after.json?.error?.code === 'CONFLICT') ||
    (after.status === 200 && after.json?.run?.status === 'cancelled' && JSON.stringify(after.json.run.steps) === JSON.stringify(run.steps)))
})

await section('history pagination', async () => {
  const { token } = await register('pager')
  for (let i = 0; i < 11; i++) {
    const r = await createRun(token)
    if (r.status !== 201) { check(`pagination: create run ${i + 1}`, false); return }
  }
  const p1 = await req('GET', '/runs?page=1', { token })
  check('page 1: 10 runs, hasMore', p1.status === 200 && p1.json?.runs?.length === 10 && p1.json.page === 1 && p1.json.hasMore === true)
  check('page 1: summary fields', p1.json?.runs?.every((r) => r.id && r.status && r.crop && r.disease && r.createdAt))
  const p2 = await req('GET', '/runs?page=2', { token })
  check('page 2: 1 run, no more', p2.status === 200 && p2.json?.runs?.length === 1 && p2.json.page === 2 && p2.json.hasMore === false)
  check('pages do not overlap', new Set([...(p1.json?.runs ?? []), ...(p2.json?.runs ?? [])].map((r) => r.id)).size === 11)
})

console.log(`\n${passed} passed, ${failed} failed (${API})`)
process.exitCode = failed ? 1 : 0
