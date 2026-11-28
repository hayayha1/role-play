import 'dotenv/config'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Action, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from './types'
import { initialState } from './types'
import { appendLog, getLogs, loadState, resetDb, saveState } from './db'
import { applyEffects, applySoftChanges, checkBadEnding, resolveAction } from './engine'
import { aiEnabled, narrate } from './ai'

const WORLD_ORDER = ['tang', 'kowloon', 'catcafe', 'mobius', 'misty']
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

function ensureGame(world: World): StateResponse {
  let state = loadState(world.id)
  if (!state) {
    state = initialState(world)
    saveState(world.id, state)
    appendLog(world.id, 0, 'system', world.intro)
    appendLog(world.id, 0, 'narration', `你站在${world.rooms[0].name}里。${world.rooms[0].description}`)
  }
  return { world, state, logs: getLogs(world.id) }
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

app.get('/api/state', (c) => {
  const world = getWorld(c.req.query('world'))
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  return c.json(ensureGame(world))
})

app.post('/api/reset', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { worldId?: string } | null
  const world = getWorld(body?.worldId)
  if (!world) return c.json({ error: '未知的剧本' }, 400)
  resetDb(world.id)
  return c.json(ensureGame(world))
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

  const state = loadState(world.id) ?? initialState(world)
  const result = resolveAction(world, state, action)

  if (!result.ok) {
    const entry = appendLog(world.id, state.turn, 'system', result.error!)
    return c.json({ state, logs: [entry] } satisfies TurnResponse)
  }

  state.turn += 1
  applyEffects(state, result.effects)

  const history = getLogs(world.id, 20)
  const ai = await narrate(world, state, action, result, history)
  applySoftChanges(state, ai.state_changes, result.npcId, ai.npc_emotion)
  const hitBadEnding = checkBadEnding(state, world)

  const newLogs: LogEntry[] = []
  if (action.type === 'FREE_ACTION') {
    newLogs.push(appendLog(world.id, state.turn, 'player', `你：${action.text}`))
  }
  if (result.dice) {
    const d = result.dice
    newLogs.push(
      appendLog(
        world.id,
        state.turn,
        'dice',
        `🎲 ${d.label}检定：${d.roll} + ${d.mod} = ${d.total}（DC ${d.dc}，${d.success ? '成功 ✅' : '失败 ❌'}）`
      )
    )
  }
  newLogs.push(appendLog(world.id, state.turn, 'narration', ai.narration))
  if (result.npcId && ai.npc_reply) {
    newLogs.push(appendLog(world.id, state.turn, 'npc', ai.npc_reply, result.npcId, ai.npc_emotion))
  }
  if (state.ending) {
    const ending = world.endings[state.ending]
    if (ending) {
      newLogs.push(
        appendLog(world.id, state.turn, 'system', `${hitBadEnding ? '💀' : '🎉'} ${ending.title} —— ${ending.text}`)
      )
    }
  }

  saveState(world.id, state)
  return c.json({ state, logs: newLogs } satisfies TurnResponse)
})

if (existsSync(path.resolve('dist'))) {
  app.use('/*', serveStatic({ root: './dist' }))
  app.get('/*', serveStatic({ path: './dist/index.html' }))
}

const port = 8787
serve({ fetch: app.fetch, port }, () => {
  console.log(`[server] 后端已启动: http://localhost:${port}，剧本：${orderedWorlds.map((w) => w.title).join(' / ')}`)
  console.log(`[server] AI 叙事: ${aiEnabled ? `已启用（${process.env.LLM_MODEL}）` : '未配置 LLM_API_KEY，使用内置兜底文案'}`)
})