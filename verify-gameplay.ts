import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { availableActions, matchPlayerAction } from './server/gameplay'
import { generateDialogueChoices } from './src/services/roleplayApi'
import { selectSceneDialogue } from './src/services/sceneDialogue'
import type { StateResponse, TurnResponse } from './server/types'

// Isolate verification from real saves, keys and paid model calls.
process.env.GAME_TEST_MODE = '1'
process.env.GAME_DB_PATH = ':memory:'
process.env.LLM_API_KEY = ''
const { app } = await import('./server/index')
const { sessionContext } = await import('./server/db')
let player = 'verify-gameplay'
const cookies = new Map<string, string>()
const revisions = new Map<string, number>()
async function api<T>(path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  if (!cookies.has(player)) {
    const session = await app.request('/api/session', { method: 'POST', headers: { 'X-Roleplay-Client': '1' } })
    assert.equal(session.status, 200)
    cookies.set(player, session.headers.get('set-cookie')!.split(';')[0])
  }
  const input = body as { worldId?: string } | undefined
  const key = `${player}:${input?.worldId}`
  const payload = input?.worldId ? { ...input, expectedRevision: revisions.get(key) ?? 0 } : body
  const response = await app.request(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Cookie: cookies.get(player)!, 'X-Roleplay-Client': '1', 'X-Roleplay-Session': sessionContext(cookies.get(player)!.split('=')[1]), 'Idempotency-Key': randomUUID(), ...extraHeaders },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  assert.equal(response.status, 200, await response.clone().text())
  const value = await response.json() as T & { revision?: number; state?: unknown; world?: { id: string } }
  if (value.state && value.revision !== undefined) revisions.set(`${player}:${input?.worldId ?? value.world?.id}`, value.revision)
  return value
}

for (const id of ['xingye', 'tang', 'kowloon', 'catcafe', 'mobius']) {
  player = `verify-${id}`
  let initial = await api<StateResponse>('/api/reset', { worldId: id })
  assert.equal(initial.world.storyEvents?.length, 0, 'future events stay off the public world response')
  assert.equal(initial.world.clues?.length, 0, 'undiscovered clues stay off the public world response')
  initial = await api<StateResponse>('/api/profile', { worldId: id, name: '星海旅人', avatar: '🧭' })
  assert.equal(initial.state.turn, 0)
  assert.deepEqual(initial.state.playerProfile, { name: '星海旅人', avatar: '🧭' })
  const { world } = initial
  let { state, logs } = initial
  const blocked = await api<TurnResponse>('/api/action', { worldId: id, action: { type: 'MOVE', roomId: world.rooms.at(-1)!.id } })
  assert.equal(blocked.state.turn, 0)
  assert.equal(matchPlayerAction(world, state, '不要去' + world.rooms[1].name), undefined)
  assert.equal(matchPlayerAction(world, state, world.rooms[1].name + '在哪里？'), undefined)
  const door = world.objects.find((object) => object.unlockWith)!
  assert.deepEqual(matchPlayerAction(world, { ...state, inventory: [door.unlockWith!] }, `打开${door.name}`), { type: 'USE_ITEM', itemId: door.unlockWith, targetId: door.id })
  let turns = 0
  const roll = Math.random
  Math.random = () => 0.9
  try {
    // Select the actual UI recommendation. No test-only route or hardcoded item chain.
    while (!state.ending && turns++ < 45) {
      const choices = generateDialogueChoices(world, state, logs, ['接下来呢？', '我想再了解一些'])
      assert.ok(choices.length >= 2)
      const choice = choices[0]
      assert.ok(availableActions(world, state).some((a) => a.id === JSON.stringify(choice.action)))
      // Feed the visible label back as typed text to exercise intent -> rules -> storage.
      const result = await api<TurnResponse>('/api/action', { worldId: id, action: { type: 'FREE_ACTION', text: choice.text } })
      assert.equal(result.state.turn, state.turn + 1, `${id}: ${choice.text}`)
      assert.equal(result.state.worldTime?.elapsedMinutes, (state.worldTime?.elapsedMinutes ?? 0) + world.clock!.minutesPerTurn)
      assert.equal(result.aiStatus?.mode, 'offline')
      state = result.state
      logs = [...logs, ...result.logs]
      const restored = await api<StateResponse>(`/api/state?world=${id}`)
      assert.deepEqual(restored.state, state)
      assert.deepEqual(restored.logs.slice(-result.logs.length), result.logs)
      assert.equal(selectSceneDialogue(world, restored.state).id, selectSceneDialogue(world, state).id)
    }
  } finally { Math.random = roll }
  assert.ok(state.ending, `${id}: recommendations must reach an ending`)
  assert.notEqual(state.ending, world.badEnding)
  const afterEnding = await api<TurnResponse>('/api/action', { worldId: id, action: { type: 'FREE_ACTION', text: '你好' } })
  assert.equal(afterEnding.state.turn, state.turn)
  assert.equal(generateDialogueChoices(world, state, logs).length, 0)
  const reset = await api<StateResponse>('/api/reset', { worldId: id })
  assert.equal(reset.state.turn, 0)
  assert.ok(reset.logs.some((log) => log.kind === 'narration'))
  assert.equal(reset.state.playerProfile?.name, '星海旅人')
  assert.equal(reset.state.worldTime?.elapsedMinutes, 0)
  console.log(`PASS ${id}: UI choices -> typed actions -> inventory / dice / unlock -> ${state.ending} (${turns} turns), persisted and reset`)
}

player = 'verify-dialogue'
await api('/api/reset', { worldId: 'xingye' })
const first = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '你好' } })
const second = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '什么意思？' } })
assert.notEqual(first.logs.find((l) => l.kind === 'npc')?.text, second.logs.find((l) => l.kind === 'npc')?.text)
assert.ok(!JSON.stringify(second.logs).includes('我明白了'))
player = 'unrelated-player'
assert.equal((await api<StateResponse>('/api/state?world=xingye')).state.turn, 0)

// Mock a real OpenAI-compatible HTTP provider, exercising the production client.
const requests: Record<string, unknown>[] = []
let plannerIndex: number | null = null
let fail = false
let malformed = false
const provider = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  const payload = JSON.parse(body)
  requests.push(payload)
  await new Promise((resolve) => setTimeout(resolve, 15))
  if (fail) { res.writeHead(401); res.end('{"error":{"message":"Invalid key"}}'); return }
  const system = payload.messages[0].content
  const value = system.includes('行动理解器') ? { index: plannerIndex }
    : system.includes('连接测试') ? { ok: true }
    : { narration: '星烨将热茶推近一些，目光停在你身上。', npc_reply: '你问的是这间茶室的约定，对吗？我们可以慢慢说。', npc_emotion: 'happy', state_changes: {}, suggested_replies: ['那份约定是什么？', '我愿意听你说'], memory: '玩家想了解茶室的约定。' }
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ choices: [{ message: { content: malformed ? 'invalid json' : JSON.stringify(value) } }] }))
})
provider.listen(0, '127.0.0.1')
await once(provider, 'listening')
const port = (provider.address() as { port: number }).port
const headers = { 'X-LLM-Key': 'test-only-not-a-real-key', 'X-LLM-Base-URL': `http://127.0.0.1:${port}/v1`, 'X-LLM-Model': 'test-model' }
try {
  player = 'verify-ai'
  const connectionTest = await api<{ ok: boolean }>('/api/config/test', {}, headers)
  assert.equal(connectionTest.ok, true)
  const initial = await api<StateResponse>('/api/reset', { worldId: 'xingye' })
  const result = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '你好' } }, headers)
  assert.equal(result.aiStatus?.mode, 'ai')
  assert.ok(result.logs.some((l) => l.kind === 'npc' && l.text.includes('约定')))
  assert.ok(result.state.storyMemory?.some((memory) => memory.includes('约定')))
  const recalled = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '我刚才问了什么？' } }, headers)
  assert.equal(recalled.aiStatus?.mode, 'ai')
  assert.ok(JSON.stringify(requests.at(-1)).includes('玩家想了解茶室的约定'))
  const offered = availableActions(initial.world, recalled.state)
  plannerIndex = offered.findIndex((c) => c.action.type === 'MOVE')
  const moved = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '沿着你刚才指的方向走' } }, headers)
  assert.notEqual(moved.state.roomId, initial.state.roomId)
  plannerIndex = 99999
  const invalidPlan = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'FREE_ACTION', text: '继续和你聊聊' } }, headers)
  assert.equal(invalidPlan.state.roomId, moved.state.roomId)

  const makeTurn = () => app.request('/api/action', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Cookie: cookies.get(player)!, 'X-Roleplay-Client': '1', 'X-Roleplay-Session': sessionContext(cookies.get(player)!.split('=')[1]), 'Idempotency-Key': randomUUID() }, body: JSON.stringify({ worldId: 'xingye', expectedRevision: revisions.get(`${player}:xingye`), action: { type: 'INSPECT', targetId: 'room' } }) })
  const concurrent = await Promise.all([makeTurn(), makeTurn()])
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409])
  revisions.set(`${player}:xingye`, (await concurrent.find((r) => r.status === 200)!.json()).revision)
  fail = true
  const failedConnection = await app.request('/api/config/test', { method: 'POST', headers: { ...headers, Cookie: cookies.get(player)!, 'X-Roleplay-Client': '1', 'X-Roleplay-Session': sessionContext(cookies.get(player)!.split('=')[1]) } })
  assert.equal(failedConnection.status, 502)
  assert.ok((await failedConnection.json()).message.includes('密钥'))
  const failed = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'INSPECT', targetId: 'room' } }, headers)
  assert.equal(failed.aiStatus?.mode, 'unavailable')
  assert.ok(failed.aiStatus?.message.includes('密钥'))
  fail = false
  malformed = true
  const broken = await api<TurnResponse>('/api/action', { worldId: 'xingye', action: { type: 'INSPECT', targetId: 'room' } }, headers)
  assert.equal(broken.aiStatus?.mode, 'unavailable')
  console.log('PASS AI: provider HTTP, contextual dialogue, persistent memory, bounded planner, concurrent turn protection, explicit auth / JSON failure')
} finally { provider.closeAllConnections(); provider.close() }

const worlds = await api<Array<{ id: string; background?: string }>>('/api/worlds')
const cover = worlds.find((w) => w.id === 'xingye')?.background
assert.equal(cover, '/covers/teahouse.png')
assert.equal(createHash('sha256').update(readFileSync(`public${cover}`)).digest('hex'), '6ac16ed320d29dc007f08fdaae4a18e064eb51ac89f94ed915850a0c442926e0')
console.log('PASS cover: world picker uses the supplied image, separately from the game background')
