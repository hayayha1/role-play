// Local-only verification of the bundled Function handler via dev/function-local.mjs
const BASE = 'http://127.0.0.1:8000/functions/v1/app'
let cookie = ''
let context = ''
let failures = 0

function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failures++
}

async function call(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'X-Roleplay-Client': '1',
      'X-Roleplay-Session': context,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  })
  const setCookie = res.headers.getSetCookie?.() ?? []
  for (const c of setCookie) {
    const pair = c.split(';')[0]
    if (pair.startsWith('__Host-roleplay_session=')) cookie = pair
  }
  if (raw) return res
  return { status: res.status, json: await res.json().catch(() => null) }
}

const session = await call('/api/session', { method: 'POST' })
check('session', session.status === 200 && session.json.ok && cookie.length > 20)
context = session.json.context

const worlds = await call('/api/worlds')
check('worlds', worlds.status === 200 && worlds.json.length === 5, worlds.json.map((w) => w.id).join(','))

const state = await call('/api/state?world=xingye')
check('state', state.status === 200 && state.json.revision === 0 && state.json.logs.length === 2)

const noAuth = await fetch(`${BASE}/api/state?world=xingye`)
check('unauthenticated rejected', noAuth.status === 401)

const noClient = await fetch(`${BASE}/api/session`, { method: 'POST', headers: { cookie } })
check('missing client header rejected', noClient.status === 403)

const requestId = 'test-request-0001'
const actionBody = { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '你好' }, expectedRevision: 0 }
const turn = await call('/api/action', { method: 'POST', body: actionBody, headers: { 'Idempotency-Key': requestId } })
check('action turn', turn.status === 200 && turn.json.revision === 1 && turn.json.logs.length >= 2, `ai=${turn.json.aiStatus?.mode}`)

const replay = await call('/api/action', { method: 'POST', body: actionBody, headers: { 'Idempotency-Key': requestId } })
check('idempotent replay', replay.status === 200 && replay.json.revision === 1 && JSON.stringify(replay.json.logs) === JSON.stringify(turn.json.logs))

const stale = await call('/api/action', { method: 'POST', body: { ...actionBody, expectedRevision: 0 }, headers: { 'Idempotency-Key': 'test-request-0002' } })
check('stale revision rejected', stale.status === 409)

const profile = await call('/api/profile', { method: 'POST', body: { worldId: 'xingye', name: '测试旅人', avatar: '🌙', expectedRevision: 1 } })
check('profile', profile.status === 200 && profile.json.state.playerProfile.name === '测试旅人' && profile.json.revision === 2)

const badAvatar = await call('/api/profile', { method: 'POST', body: { worldId: 'xingye', name: 'x', avatar: 'data:image/png;base64,aGVsbG8=', expectedRevision: 2 } })
check('invalid avatar rejected', badAvatar.status === 400)

const saves = await call('/api/saves')
check('saves list', saves.status === 200 && saves.json.saves.length === 1 && saves.json.saves[0].revision === 2)

const exported = await call('/api/saves/export')
check('saves export', exported.status === 200 && exported.json.saves[0].logs.length >= 4)

const recovery = await call('/api/session/recovery', { method: 'POST' })
check('recovery code', recovery.status === 200 && /^rp_recover_/.test(recovery.json.code))

const reset = await call('/api/reset', { method: 'POST', body: { worldId: 'xingye', expectedRevision: 2 } })
check('reset', reset.status === 200 && reset.json.revision === 3 && reset.json.state.turn === 0 && reset.json.state.playerProfile.name === '测试旅人')

const recover = await call('/api/session/recover', { method: 'POST', body: { code: recovery.json.code } })
check('recover session', recover.status === 200)
// The real frontend reloads the page after recovery; re-bootstrap the context.
const rebootstrap = await call('/api/session', { method: 'POST' })
context = rebootstrap.json.context
const afterRecover = await call('/api/saves')
check('saves after recover', afterRecover.status === 200 && afterRecover.json.saves.length === 1)

const config = await call('/api/config')
check('config (BYO key mode)', config.status === 200 && config.json.configured === false)

const ttsConfig = await call('/api/tts/config')
check('tts config', ttsConfig.status === 200 && ttsConfig.json.configured === false)

const unknown = await call('/api/nope')
check('unknown route 404', unknown.status === 404)

const physicalPrefix = await fetch('http://127.0.0.1:8000/functions/v1/app-d0123456789abcdef0123456789abcdef/api/worlds')
check('physical function prefix routing', physicalPrefix.status === 200)

const logout = await call('/api/session/logout', { method: 'POST' })
check('logout', logout.status === 200)

console.log(failures ? `\n${failures} FAILURES` : '\nALL CHECKS PASSED')
process.exit(failures ? 1 : 0)