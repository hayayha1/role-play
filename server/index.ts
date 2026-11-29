import 'dotenv/config'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { Hono, type Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Action, GameState, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from './types'
import { initialState } from './types'
import { appendLog, commitTurn, getLogs, loadState, saveState, db, allSaves, deletePlayer, newSession, recoverPlayer, recoveryCode, revision, resetGameSave, previousRequest, rememberRequest, revokeSession, sessionPlayer, sessionContext } from './db'
import { apiSecurity, auth, cookieName, rateLimit, setSessionCookie } from './security'
import { production, validateAiUrl } from './config'
import { applyEffects, applySoftChanges, checkBadEnding, resolveAction } from './engine'
import { connectionError, getLlmConfigStatus, isAiEnabled, narrate, planPlayerAction, testLlmConnection, type LlmOverride } from './ai'
import { actionLabel, matchPlayerAction } from './gameplay'
import { advanceWorld, knownClues, occurredEvents } from './worldProgress'
import {
  getTtsConfigStatus,
  isTtsEnabled,
  listBreezeVoices,
  synthesizeNpcSpeech,
} from './tts'

const WORLD_ORDER = ['xingye', 'tang', 'kowloon', 'catcafe', 'mobius']
const worlds = new Map<string, World>()
for (const file of readdirSync(path.resolve('worlds')).filter((f) => f.endsWith('.json'))) {
  const w = JSON.parse(readFileSync(path.resolve('worlds', file), 'utf-8')) as World
  worlds.set(w.id, w)
}
const orderedWorlds = [...worlds.values()].sort(
  (a, b) => WORLD_ORDER.indexOf(a.id) - WORLD_ORDER.indexOf(b.id)
)

function getWorld(id: string | undefined): World | null {
  return (id && worlds.get(id)) || null
}

function getPlayerId(c: Context): string {
  return c.get('playerId') as string
}

function getLlmOverride(c: Context): LlmOverride | undefined {
  const apiKey = c.req.header('x-llm-key')?.trim()
  if (!apiKey) return undefined
  if (apiKey.length > 512) throw new Error('Invalid API key')
  validateAiUrl(c.req.header('x-llm-base-url') || process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1')
  return {
    apiKey,
    baseUrl: c.req.header('x-llm-base-url')?.trim(),
    model: c.req.header('x-llm-model')?.trim(),
  }
}

function ensureGame(world: World, playerId: string): StateResponse {
  return db.transaction(() => {
  let state = loadState(world.id, playerId)
  if (!state) {
    state = initialState(world)
    saveState(world.id, state, playerId)
    appendLog(world.id, 0, 'system', world.intro, undefined, undefined, playerId)
    appendLog(
      world.id,
      0,
      'narration',
      `你站在${world.rooms[0].name}里。${world.rooms[0].description}`,
      undefined,
      undefined,
      playerId
    )
  }
  return { world: playerWorld(world, state), state, logs: getLogs(world.id, 300, playerId), revision: revision(world.id, playerId) }
  })()
}

function playerWorld(world: World, state: GameState): World {
  return { ...world, storyEvents: occurredEvents(world, state), clues: knownClues(world, state) }
}

export const app = new Hono()
app.use('*', secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'], connectSrc: ["'self'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"] }, strictTransportSecurity: production ? 'max-age=31536000' : false }))
app.use('/api/*', bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: '请求内容过大。' }, 413) }))
app.use('/api/*', apiSecurity)
app.onError((_error, c) => c.json({ error: '请求未能完成，请稍后重试。', requestId: c.res.headers.get('X-Request-Id') }, 500))
app.get('/healthz', (c) => {
  db.prepare('SELECT 1').get()
  return c.json({ status: 'ok' })
})
app.post('/api/session', (c) => {
  const existingToken = getCookie(c, cookieName)
  const existing = existingToken && sessionPlayer(existingToken)
  const token = existing ? existingToken! : newSession().token
  if (!existing) setSessionCookie(c, token)
  return c.json({ ok: true, context: sessionContext(token) })
})
app.post('/api/session/recover', async (c) => {
  const body = await c.req.json().catch(() => null) as { code?: unknown } | null
  const playerId = typeof body?.code === 'string' ? recoverPlayer(body.code.trim()) : undefined
  if (!playerId) return c.json({ error: '恢复码无效。' }, 400)
  setSessionCookie(c, newSession(playerId).token)
  return c.json({ ok: true })
})
app.use('/api/*', async (c, next) => {
  if (['/api/worlds', '/api/config'].includes(c.req.path)) return next()
  return auth(c, next)
})
app.post('/api/session/recovery', (c) => c.json({ code: recoveryCode(getPlayerId(c)) }))
app.post('/api/session/logout', (c) => {
  revokeSession(getCookie(c, cookieName) || '')
  setSessionCookie(c, '')
  return c.json({ ok: true })
})
app.get('/api/saves', (c) => c.json({ saves: allSaves(getPlayerId(c)).map((row) => { const save = row as { world_id: string; updated_at: string; revision: number }; return { worldId: save.world_id, updatedAt: save.updated_at, revision: save.revision } }) }))
app.get('/api/saves/export', (c) => {
  const player = getPlayerId(c)
  c.header('Content-Disposition', 'attachment; filename="roleplay-saves.json"')
  return c.json({ version: 1, exportedAt: new Date().toISOString(), saves: allSaves(player).map((row) => { const save = row as { world_id: string; state_json: string; updated_at: string }; return { worldId: save.world_id, state: JSON.parse(save.state_json), updatedAt: save.updated_at, logs: getLogs(save.world_id, 2000, player) } }) })
})
app.delete('/api/account', (c) => {
  if ([...activeTurns].some((key) => JSON.parse(key)[0] === getPlayerId(c))) return c.json({ error: '请等待当前回合结束后再删除。' }, 409)
  deletePlayer(getPlayerId(c))
  setSessionCookie(c, '')
  return c.json({ ok: true })
})
const activeTurns = new Set<string>()
app.use('/api/*', async (c, next) => {
  if (c.req.header('x-llm-key')) {
    try { getLlmOverride(c) } catch { return c.json({ error: '模型接口未获允许，请使用设置中支持的服务商地址。' }, 400) }
  }
  await next()
})
app.use('/api/*', async (c, next) => {
  if (!['/api/action', '/api/reset', '/api/profile'].includes(c.req.path)) return next()
  const body = await c.req.json().catch(() => null) as { worldId?: string } | null
  const key = JSON.stringify([getPlayerId(c), body?.worldId])
  if (!rateLimit(`action:${getPlayerId(c)}`, 30, 60)) return c.json({ error: '行动过于频繁，请稍后重试。' }, 429)
  if (activeTurns.size >= 12) return c.json({ error: '当前玩家较多，请稍后重试。' }, 503)
  if (activeTurns.has(key)) return c.json({ error: '上一回合仍在进行，请稍候。' }, 409)
  activeTurns.add(key)
  try { await next() } finally { activeTurns.delete(key) }
})

app.get('/api/worlds', (c) =>
  c.json(
    orderedWorlds.map(
      (w): WorldMeta => ({
        id: w.id,
        title: w.title,
        tags: w.tags,
        intro: w.intro,
        theme: w.theme,
        background: w.visual.cover || w.visual.background,
      })
    )
  )
)

app.get('/api/config', (c) => c.json(getLlmConfigStatus()))
app.post('/api/config/test', async (c) => {
  if (!rateLimit(`model-test:${getPlayerId(c)}`, 5, 60)) return c.json({ error: '测试过于频繁，请稍候。' }, 429)
  try {
    await testLlmConnection(getLlmOverride(c))
    return c.json({ ok: true, message: '连接成功，模型可以生成剧情。' })
  } catch (error) {
    return c.json({ ok: false, message: connectionError(error) }, 502)
  }
})

const ttsOverride = (c: Context) => ({ apiKey: c.req.header('x-tts-key'), defaultVoiceId: c.req.header('x-tts-voice') })
app.get('/api/tts/config', (c) => c.json(getTtsConfigStatus(ttsOverride(c))))

app.post('/api/tts/config', (c) => c.json({ error: '语音配置仅保存在个人浏览器，请更新页面。' }, 405))

app.get('/api/tts/voices', async (c) => {
  try {
    const voices = await listBreezeVoices(ttsOverride(c))
    return c.json({ voices })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '获取音色列表失败' }, 400)
  }
})

app.post('/api/tts/speak', async (c) => {
  if (!rateLimit(`tts:${getPlayerId(c)}`, 15, 60)) return c.json({ error: '朗读过于频繁，请稍后再试。' }, 429)
  const body = (await c.req.json().catch(() => null)) as
    | { text?: string; npcId?: string; voiceId?: string }
    | null
  if (!body || typeof body.text !== 'string' || !body.text.trim()) {
    return c.json({ error: '缺少朗读文本' }, 400)
  }
  try {
    const audio = await synthesizeNpcSpeech({
      text: body.text,
      npcId: typeof body.npcId === 'string' ? body.npcId : undefined,
      voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
    }, ttsOverride(c))
    return new Response(new Uint8Array(audio), {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '语音合成失败' }, 400)
  }
})

app.get('/api/state', (c) => {
  const world = getWorld(c.req.query('world'))
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  return c.json(ensureGame(world, getPlayerId(c)))
})

app.post('/api/reset', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { worldId?: string; expectedRevision?: number } | null
  const world = getWorld(body?.worldId)
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  const playerId = getPlayerId(c)
  if (body?.expectedRevision !== revision(world.id, playerId)) return c.json({ error: '存档已在其他页面更新，请刷新后重试。' }, 409)
  const fresh = initialState(world)
  fresh.playerProfile = loadState(world.id, playerId)?.playerProfile
  resetGameSave(world.id, playerId, fresh, [
    { kind: 'system', text: world.intro },
    { kind: 'narration', text: `你站在${world.rooms[0].name}里。${world.rooms[0].description}` },
  ])
  return c.json(ensureGame(world, playerId))
})

app.post('/api/profile', async (c) => {
  const body = await c.req.json().catch(() => null) as { worldId?: string; expectedRevision?: number; name?: unknown; avatar?: unknown } | null
  const world = getWorld(body?.worldId)
  if (!world || typeof body?.name !== 'string' || typeof body.avatar !== 'string') return c.json({ error: '角色配置不完整。' }, 400)
  const name = body.name.trim().normalize('NFC')
  if (!name || [...name].length > 24 || /[\u0000-\u001f\u007f]/.test(name)) return c.json({ error: '名字需为 1～24 个字符。' }, 400)
  const presets = ['🌙', '🍃', '🦊', '🐈', '🪶', '⭐', '🎭', '🧭']
  const avatar = body.avatar
  if (!presets.includes(avatar)) {
    const image = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(avatar)
    if (!image || avatar.length > 24000) return c.json({ error: '请选择头像，或上传较小的图片。' }, 400)
    const bytes = Buffer.from(image[2], 'base64')
    const valid = image[1] === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) : image[1] === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    if (!valid) return c.json({ error: '头像图片格式无效。' }, 400)
  }
  const player = getPlayerId(c)
  if (body.expectedRevision !== revision(world.id, player)) return c.json({ error: '存档已更新，请刷新后配置角色。' }, 409)
  const state = ensureGame(world, player).state
  state.playerProfile = { name, avatar }
  commitTurn(world.id, state, [], player)
  return c.json(ensureGame(world, player))
})

const ACTION_TYPES = ['MOVE', 'INSPECT', 'USE_ITEM', 'TALK', 'FREE_ACTION']

function validateAction(body: unknown): Action | null {
  if (!body || typeof body !== 'object') return null
  const a = body as Record<string, unknown>
  if (typeof a.type !== 'string' || !ACTION_TYPES.includes(a.type)) return null
  switch (a.type) {
    case 'MOVE':
      return typeof a.roomId === 'string' ? { type: 'MOVE', roomId: a.roomId } : null
    case 'INSPECT':
      return typeof a.targetId === 'string' ? { type: 'INSPECT', targetId: a.targetId } : null
    case 'USE_ITEM':
      return typeof a.itemId === 'string' && typeof a.targetId === 'string'
        ? { type: 'USE_ITEM', itemId: a.itemId, targetId: a.targetId }
        : null
    case 'TALK':
      return typeof a.npcId === 'string' ? { type: 'TALK', npcId: a.npcId } : null
    case 'FREE_ACTION':
      return typeof a.text === 'string' ? { type: 'FREE_ACTION', text: a.text.slice(0, 200) } : null
    default:
      return null
  }
}

app.post('/api/action', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { worldId?: string; action?: unknown; expectedRevision?: number } | null
  const world = getWorld(body?.worldId)
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  const inputAction = validateAction(body?.action)
  if (!inputAction) return c.json({ error: '无效的动作' }, 400)
  const playerId = getPlayerId(c)
  const requestId = c.req.header('Idempotency-Key') || ''
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) return c.json({ error: '缺少有效请求标识，请刷新页面。' }, 400)
  const previous = previousRequest(world.id, playerId, requestId)
  if (previous) {
    if ((previous as TurnResponse).revision !== revision(world.id, playerId)) return c.json({ error: '存档已更新，请刷新后继续。' }, 409)
    return c.json(previous)
  }
  if (body?.expectedRevision !== revision(world.id, playerId)) return c.json({ error: '存档已在其他页面更新，请刷新后重试。' }, 409)
  const llmOverride = getLlmOverride(c)
  const state = loadState(world.id, playerId) ?? initialState(world)
  const history = getLogs(world.id, 40, playerId)
  const action = inputAction.type === 'FREE_ACTION' && !state.ending
    ? matchPlayerAction(world, state, inputAction.text) ?? await planPlayerAction(world, state, inputAction.text, history, llmOverride)
    : inputAction
  const result = resolveAction(world, state, action)
  if (!result.ok) {
    const entry = appendLog(world.id, state.turn, 'system', result.error!, undefined, undefined, playerId)
    return c.json({ state, logs: [entry], revision: revision(world.id, playerId) } satisfies TurnResponse)
  }
  state.turn += 1
  applyEffects(state, result.effects)
  const progress = advanceWorld(world, state)
  for (const event of progress.events) result.facts.push(`回合结尾将单独展示事件「${event.title}」：${event.text}。不要在本轮行动反馈中重复此事件。`)
  if (progress.timedOut) result.facts.push('氧气倒计时归零，触发既定结局，不可改变。')
  const ai = await narrate(world, state, inputAction, result, history, llmOverride)
  applySoftChanges(state, ai.state_changes, result.npcId, ai.npc_emotion)
  const hitBadEnding = checkBadEnding(state, world)
  if (ai.memory) state.storyMemory = [...new Set([...(state.storyMemory ?? []), ai.memory])].slice(-24)
  const entries: Omit<LogEntry, 'id' | 'turn'>[] = [{ kind: 'player', text: `你：${actionLabel(world, inputAction)}` }]
  if (result.dice) {
    const d = result.dice
    entries.push({ kind: 'dice', text: `🎲 ${d.label}检定：${d.roll} + ${d.mod} = ${d.total}（DC ${d.dc}，${d.success ? '成功 ✅' : '失败 ❌'}）` })
  }
  entries.push({ kind: 'narration', text: ai.narration })
  if (result.npcId && ai.npc_reply) entries.push({ kind: 'npc', text: ai.npc_reply, npcId: result.npcId, emotion: ai.npc_emotion })
  for (const event of progress.events) {
    entries.push({ kind: 'narration', text: `【${event.title}】${event.text}` })
    if (event.npcLine) entries.push({ kind: 'npc', npcId: event.npcLine.npcId, text: event.npcLine.text })
  }
  if (state.ending) {
    const ending = world.endings[state.ending]
    if (ending) entries.push({ kind: 'system', text: `${hitBadEnding ? '💀' : '🎉'} ${ending.title} —— ${ending.text}` })
  }
  const response = db.transaction(() => {
    const newLogs = commitTurn(world.id, state, entries, playerId)
    const value = { state, world: playerWorld(world, state), logs: newLogs, revision: revision(world.id, playerId), suggestedReplies: ai.suggested_replies, aiStatus: ai.aiStatus } satisfies TurnResponse
    rememberRequest(world.id, playerId, requestId, value)
    return value
  })()
  return c.json(response)

})

app.all('/api/*', (c) => c.json({ error: '接口不存在。' }, 404))

if (existsSync(path.resolve('dist'))) {
  app.use('/*', serveStatic({ root: './dist' }))
  app.get('/*', serveStatic({ path: './dist/index.html' }))
}

const port = Number(process.env.PORT || 8787)
if (production && !existsSync(path.resolve('dist/index.html'))) throw new Error('Run npm run build before production start')
if (process.env.GAME_TEST_MODE !== '1') {
const server = serve({ fetch: app.fetch, port, hostname: process.env.HOST || '127.0.0.1' }, () => {
  const status = getLlmConfigStatus()
  console.log(`[server] 后端已启动: http://localhost:${port}，剧本：${orderedWorlds.map((w) => w.title).join(' / ')}`)
  console.log(
    `[server] AI 默认兜底: ${isAiEnabled() ? `已启用（${status.model}）` : '未配置，支持玩家浏览器自带 Key'}`
  )
  console.log(
    `[server] 语音合成: ${isTtsEnabled() ? '已启用 BreezeBlue TTS' : '未配置 BREEZE_API_KEY（可在设置中填写）'}`
  )
})

  const shutdown = () => {
    server.close(() => { db.close(); process.exit(0) })
    setTimeout(() => process.exit(1), 55000).unref()
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}
