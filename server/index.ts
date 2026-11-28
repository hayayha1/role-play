import 'dotenv/config'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { Hono, type Context } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Action, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from './types'
import { initialState } from './types'
import { appendLog, getLogs, loadState, resetDb, saveState } from './db'
import { applyEffects, applySoftChanges, checkBadEnding, resolveAction } from './engine'
import { getLlmConfigStatus, isAiEnabled, narrate, type LlmOverride } from './ai'
import {
  getTtsConfigStatus,
  isTtsEnabled,
  listBreezeVoices,
  synthesizeNpcSpeech,
  updateTtsConfig,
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
  const raw = c.req.header('x-player-id')?.trim() ?? ''
  return /^[a-zA-Z0-9_-]{1,64}$/.test(raw) ? raw : 'default'
}

function getLlmOverride(c: Context): LlmOverride | undefined {
  const apiKey = c.req.header('x-llm-key')?.trim()
  if (!apiKey) return undefined
  return {
    apiKey,
    baseUrl: c.req.header('x-llm-base-url')?.trim(),
    model: c.req.header('x-llm-model')?.trim(),
  }
}

function ensureGame(world: World, playerId: string): StateResponse {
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
  return { world, state, logs: getLogs(world.id, 300, playerId) }
}

const app = new Hono()

app.get('/api/worlds', (c) =>
  c.json(
    orderedWorlds.map(
      (w): WorldMeta => ({
        id: w.id,
        title: w.title,
        tags: w.tags,
        intro: w.intro,
        theme: w.theme,
        background: w.visual.background,
      })
    )
  )
)

app.get('/api/config', (c) => c.json(getLlmConfigStatus()))

app.get('/api/tts/config', (c) => c.json(getTtsConfigStatus()))

app.post('/api/tts/config', async (c) => {
  const body = (await c.req.json().catch(() => null)) as
    | {
        apiKey?: string
        defaultVoiceId?: string
        autoPlayNpc?: boolean
        npcVoices?: Record<string, string>
      }
    | null
  if (!body || typeof body !== 'object') return c.json({ error: '无效的语音配置参数' }, 400)
  return c.json(updateTtsConfig(body))
})

app.get('/api/tts/voices', async (c) => {
  try {
    const voices = await listBreezeVoices()
    return c.json({ voices })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '获取音色列表失败' }, 400)
  }
})

app.post('/api/tts/speak', async (c) => {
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
    })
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
  const body = (await c.req.json().catch(() => null)) as { worldId?: string } | null
  const world = getWorld(body?.worldId)
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  const playerId = getPlayerId(c)
  resetDb(world.id, playerId)
  return c.json(ensureGame(world, playerId))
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
  const body = (await c.req.json().catch(() => null)) as { worldId?: string; action?: unknown } | null
  const world = getWorld(body?.worldId)
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  const action = validateAction(body?.action)
  if (!action) return c.json({ error: '无效的动作' }, 400)

  const playerId = getPlayerId(c)
  const llmOverride = getLlmOverride(c)
  const state = loadState(world.id, playerId) ?? initialState(world)
  const result = resolveAction(world, state, action)

  if (!result.ok) {
    const entry = appendLog(world.id, state.turn, 'system', result.error!, undefined, undefined, playerId)
    return c.json({ state, logs: [entry] } satisfies TurnResponse)
  }

  state.turn += 1
  applyEffects(state, result.effects)

  const history = getLogs(world.id, 20, playerId)
  const ai = await narrate(world, state, action, result, history, llmOverride)
  applySoftChanges(state, ai.state_changes, result.npcId, ai.npc_emotion)
  const hitBadEnding = checkBadEnding(state, world)

  const newLogs: LogEntry[] = []
  if (action.type === 'FREE_ACTION') {
    newLogs.push(appendLog(world.id, state.turn, 'player', `你：${action.text}`, undefined, undefined, playerId))
  }
  if (result.dice) {
    const d = result.dice
    newLogs.push(
      appendLog(
        world.id,
        state.turn,
        'dice',
        `🎲 ${d.label}检定：${d.roll} + ${d.mod} = ${d.total}（DC ${d.dc}，${d.success ? '成功 ✅' : '失败 ❌'}）`,
        undefined,
        undefined,
        playerId
      )
    )
  }
  newLogs.push(appendLog(world.id, state.turn, 'narration', ai.narration, undefined, undefined, playerId))
  if (result.npcId && ai.npc_reply) {
    newLogs.push(appendLog(world.id, state.turn, 'npc', ai.npc_reply, result.npcId, ai.npc_emotion, playerId))
  }
  if (state.ending) {
    const ending = world.endings[state.ending]
    if (ending) {
      newLogs.push(
        appendLog(
          world.id,
          state.turn,
          'system',
          `${hitBadEnding ? '💀' : '🎉'} ${ending.title} —— ${ending.text}`,
          undefined,
          undefined,
          playerId
        )
      )
    }
  }

  saveState(world.id, state, playerId)
  return c.json({ state, logs: newLogs, suggestedReplies: ai.suggested_replies } satisfies TurnResponse)
})

if (existsSync(path.resolve('dist'))) {
  app.use('/*', serveStatic({ root: './dist' }))
  app.get('/*', serveStatic({ path: './dist/index.html' }))
}

const port = 8787
serve({ fetch: app.fetch, port }, () => {
  const status = getLlmConfigStatus()
  console.log(`[server] 后端已启动: http://localhost:${port}，剧本：${orderedWorlds.map((w) => w.title).join(' / ')}`)
  console.log(
    `[server] AI 默认兜底: ${isAiEnabled() ? `已启用（${status.model}）` : '未配置，支持玩家浏览器自带 Key'}`
  )
  console.log(
    `[server] 语音合成: ${isTtsEnabled() ? '已启用 BreezeBlue TTS' : '未配置 BREEZE_API_KEY（可在设置中填写）'}`
  )
})
