import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const directory = mkdtempSync(path.join(tmpdir(), 'roleplay-online-'))
process.env.NODE_ENV = 'production'
process.env.PUBLIC_ORIGIN = 'https://game.example.test'
process.env.GAME_TEST_MODE = '1'
process.env.GAME_DB_PATH = path.join(directory, 'game.db')
process.env.LLM_API_KEY = 'server-key-must-never-be-used-in-public-mode'
process.env.BREEZE_API_KEY = 'server-tts-must-never-be-used'
const { app } = await import('./server/index')
const { db, sessionContext } = await import('./server/db')
const request = (url: string, cookie = '', method = 'GET', body?: unknown, extra: Record<string, string> = {}) => app.request(url, {
  method, headers: { Cookie: cookie, 'X-Roleplay-Client': '1', 'X-Roleplay-Session': sessionContext(cookie.split('=')[1] || ''), 'Content-Type': 'application/json', ...extra },
  body: body === undefined ? undefined : JSON.stringify(body),
})
async function create() {
  const res = await request('/api/session', '', 'POST')
  assert.equal(res.status, 200)
  const set = res.headers.get('set-cookie')!
  assert.ok(set.includes('HttpOnly') && set.includes('Secure') && set.includes('SameSite=Lax'))
  return set.split(';')[0]
}
try {
  const a = await create()
  const b = await create()
  assert.notEqual(a, b)
  const unauth = await request('/api/state?world=xingye', '', 'GET', undefined, { 'X-Player-Id': 'default' })
  assert.equal(unauth.status, 401)
  const stateA = await (await request('/api/state?world=xingye', a)).json()
  const stateB = await (await request('/api/state?world=xingye', b)).json()
  const id = randomUUID()
  const body = { worldId: 'xingye', expectedRevision: stateA.revision, action: { type: 'FREE_ACTION', text: '你好' } }
  const turn = await request('/api/action', a, 'POST', body, { 'Idempotency-Key': id })
  assert.equal(turn.status, 200)
  const done = await turn.json()
  assert.equal(done.aiStatus.mode, 'offline')
  assert.equal(done.state.turn, 1)
  const duplicate = await request('/api/action', a, 'POST', body, { 'Idempotency-Key': id })
  assert.deepEqual(await duplicate.json(), done)
  const stale = await request('/api/action', a, 'POST', body, { 'Idempotency-Key': randomUUID() })
  assert.equal(stale.status, 409)
  const tamper = await request('/api/state?world=xingye', b, 'GET', undefined, { 'X-Player-Id': 'default', 'X-Player': a })
  assert.deepEqual((await tamper.json()).state, stateB.state)
  const resetB = await request('/api/reset', b, 'POST', { worldId: 'xingye', expectedRevision: stateB.revision, playerId: a })
  assert.equal(resetB.status, 200)
  assert.equal((await (await request('/api/state?world=xingye', a)).json()).state.turn, 1)
  assert.equal((await request('/api/reset', a, 'POST', { worldId: 'xingye', expectedRevision: 0 })).status, 409)
  console.log('PASS authentication, header forgery, save isolation, stale-tab rejection, action idempotency, isolated reset')

  const generated = await (await request('/api/session/recovery', a, 'POST')).json()
  const invalid = await request('/api/session/recover', b, 'POST', { code: 'default' })
  assert.equal(invalid.status, 400)
  const restored = await request('/api/session/recover', b, 'POST', { code: generated.code })
  assert.equal(restored.status, 200)
  const recoveredCookie = restored.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await (await request('/api/state?world=xingye', recoveredCookie)).json()).state.turn, 1)
  const rotated = await (await request('/api/session/recovery', a, 'POST')).json()
  assert.notEqual(rotated.code, generated.code)
  assert.equal((await request('/api/session/recover', b, 'POST', { code: generated.code })).status, 400)
  const players = JSON.stringify(db.prepare('SELECT * FROM players').all())
  assert.ok(!players.includes(rotated.code) && !players.includes(generated.code))
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM sessions').all()).includes(a.split('=')[1]))
  const exported = await request('/api/saves/export', a)
  const exportedJson = await exported.json()
  assert.equal(exportedJson.saves.length, 1)
  assert.equal(exportedJson.saves[0].state.turn, 1)
  assert.ok(!JSON.stringify(exportedJson).includes('recovery_hash'))
  assert.equal(exported.headers.get('cache-control'), 'no-store')
  console.log('PASS recovery on another device, recovery rotation, hashed credentials, private export')
  const switchedTab = await request('/api/action', recoveredCookie, 'POST', { ...body, expectedRevision: 1 }, { 'Idempotency-Key': randomUUID(), 'X-Roleplay-Session': sessionContext(b.split('=')[1]) })
  assert.equal(switchedTab.status, 409)

  const csrf = await request('/api/reset', a, 'POST', { worldId: 'xingye', expectedRevision: 1 }, { Origin: 'https://evil.example' })
  assert.equal(csrf.status, 403)
  const simple = await app.request('/api/session/recovery', { method: 'POST', headers: { Cookie: a } })
  assert.equal(simple.status, 403)
  assert.equal((await request('/api/session/recover', a, 'POST', { code: 'x'.repeat(40000) })).status, 413)
  const config = await (await request('/api/config', a)).json()
  assert.equal(config.configured, false)
  assert.equal(config.maskedKey, '')
  const ttsA = await (await request('/api/tts/config', a, 'GET', undefined, { 'X-TTS-Key': 'personal-key-A', 'X-TTS-Voice': 'voice-A' })).json()
  const ttsB = await (await request('/api/tts/config', b)).json()
  assert.equal(ttsA.configured, true)
  assert.equal(ttsB.configured, false)
  assert.notEqual(ttsA.defaultVoiceId, ttsB.defaultVoiceId)
  assert.equal((await request('/api/tts/config', a, 'POST', { apiKey: 'replace-everyones-key' })).status, 405)
  const ssrf = await request('/api/action', a, 'POST', { ...body, expectedRevision: 1 }, { 'Idempotency-Key': randomUUID(), 'X-LLM-Key': 'personal', 'X-LLM-Base-URL': 'http://169.254.169.254/latest/meta-data' })
  assert.notEqual(ssrf.status, 200)
  for (let i = 0; i < 6; i++) await request('/api/config/test', a, 'POST')
  assert.equal((await request('/api/config/test', a, 'POST')).status, 429)
  assert.equal((await request('/api/does-not-exist', a)).status, 404)
  console.log('PASS CSRF, request limits, BYOK-only public mode, private TTS, SSRF rejection, rate limiting')

  const child = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    const { app } = await import('./server/index.ts');
    const res = await app.request('/api/state?world=xingye', {headers: {Cookie: process.env.RESTART_COOKIE}});
    assert.equal(res.status, 200); assert.equal((await res.json()).state.turn, 1);
    console.log('PASS process restart preserves both session and save');
  `], { env: { ...process.env, RESTART_COOKIE: a }, encoding: 'utf8' })
  console.log(child.trim())
  const backupEnv = { ...process.env, BACKUP_DIR: path.join(directory, 'backups') }
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/backup.ts'], { env: backupEnv, encoding: 'utf8' })
  const backupFile = path.join(backupEnv.BACKUP_DIR!, readdirSync(backupEnv.BACKUP_DIR!)[0])
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    const { app } = await import('./server/index.ts');
    const { db } = await import('./server/db.ts');
    assert.equal(db.pragma('integrity_check', {simple:true}), 'ok');
    const response = await app.request('/api/state?world=xingye', {headers:{Cookie:process.env.RESTART_COOKIE}});
    assert.equal(response.status, 200); assert.equal((await response.json()).state.turn, 1);
    db.close();
  `], { env: { ...backupEnv, GAME_DB_PATH: backupFile, RESTART_COOKIE: a }, encoding: 'utf8' })
  console.log('PASS live SQLite backup restores player sessions and progress with verified integrity')
  const invalidAvatar = await request('/api/profile', a, 'POST', { worldId: 'xingye', expectedRevision: done.revision, name: '甲', avatar: 'https://evil.example/avatar.svg' })
  assert.equal(invalidAvatar.status, 400)
  const profile = await request('/api/profile', a, 'POST', { worldId: 'xingye', expectedRevision: done.revision, name: '旅人甲', avatar: '🌙' })
  assert.equal(profile.status, 200)
  assert.equal((await profile.json()).state.turn, 1, 'profile edits do not advance story time')
  const restoredProfile = await (await request('/api/state?world=xingye', recoveredCookie)).json()
  assert.deepEqual(restoredProfile.state.playerProfile, { name: '旅人甲', avatar: '🌙' })
  assert.equal((await (await request('/api/state?world=xingye', b)).json()).state.playerProfile, undefined)
  console.log('PASS profile saves across devices, stays player-private and rejects external avatar URLs')
  const deleted = await request('/api/account', a, 'DELETE')
  assert.equal(deleted.status, 200)
  assert.equal((await request('/api/state?world=xingye', recoveredCookie)).status, 401)
  assert.equal((await (await request('/api/state?world=xingye', b)).json()).state.turn, 0)
  console.log('PASS deletion revokes all device sessions and leaves other players intact')
} finally {
  db.close()
  if (path.dirname(directory) === path.resolve(tmpdir()) && path.basename(directory).startsWith('roleplay-online-')) rmSync(directory, { recursive: true, force: true })
}
