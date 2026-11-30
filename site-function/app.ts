import { Hono, type Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import type { Action, GameState, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from './types'
import { initialState } from './types'
import { createDb, type DbClient } from './db'
import { cookieName, createSecurity, rateLimit, setSessionCookie } from './security'
import { validateAiUrl } from './config'
import { applyEffects, applySoftChanges, checkBadEnding, resolveAction } from './engine'
import { connectionError, getLlmConfigStatus, narrate, planPlayerAction, testLlmConnection, type LlmOverride } from './ai'
import { actionLabel, matchPlayerAction } from './gameplay'
import { advanceWorld, knownClues, occurredEvents } from './worldProgress'
import { getTtsConfigStatus, listBreezeVoices, synthesizeNpcSpeech } from './tts'
import { worlds } from './worlds-data'

export function createApp({ db: dbClient }: { db: DbClient }) {
  const db = createDb(dbClient)
  const { auth, apiSecurity } = createSecurity(db)
  const worldMap = new Map(worlds.map((w) => [w.id, w]))

  function getWorld(id: string | undefined): World | null {
    return (id && worldMap.get(id)) || null
  }

  function getPlayerId(c: Context): string {
    return c.get('playerId') as string
  }

  function getLlmOverride(c: Context): LlmOverride | undefined {
    const apiKey = c.req.header('x-llm-key')?.trim()
    if (!apiKey) return undefined
    if (apiKey.length > 512) throw new Error('Invalid API key')
    validateAiUrl(c.req.header('x-llm-base-url') || 'https://api.deepseek.com/v1')
    return {
      apiKey,
      baseUrl: c.req.header('x-llm-base-url')?.trim(),
      model: c.req.header('x-llm-model')?.trim(),
    }
  }

  async function ensureGame(world: World, playerId: string): Promise<StateResponse> {
    let state = await db.loadState(world.id, playerId)
    if (!state) {
      state = initialState(world)
      const created = await db.insertInitialSave(world.id, state, playerId)
      if (created) {
        await db.appendLogs(world.id, playerId, [
          { turn: 0, kind: 'system', text: world.intro },
          { turn: 0, kind: 'narration', text: `你站在${world.rooms[0].name}里。${world.rooms[0].description}` },
        ])
      } else {
        state = (await db.loadState(world.id, playerId)) ?? state
      }
    }
    return {
      world: playerWorld(world, state),
      state,
      logs: await db.getLogs(world.id, 300, playerId),
      revision: await db.revision(world.id, playerId),
    }
  }

  function playerWorld(world: World, state: GameState): World {
    return { ...world, storyEvents: occurredEvents(world, state), clues: knownClues(world, state) }
  }

  const app = new Hono()
  app.use('/api/*', bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: '请求内容过大。' }, 413) }))
  app.use('/api/*', apiSecurity)
  app.onError(() => new Response(JSON.stringify({ error: '请求未能完成，请稍后重试。' }), { status: 500, headers: { 'content-type': 'application/json' } }))

  app.post('/api/session', async (c) => {
    const existingToken = getCookie(c, cookieName)
    const existing = existingToken && await db.sessionPlayer(existingToken)
    const token = existing ? existingToken! : (await db.newSession()).token
    if (!existing) setSessionCookie(c, token)
    return c.json({ ok: true, context: await db.sessionContext(token) })
  })
  app.post('/api/session/recover', async (c) => {
    const body = await c.req.json().catch(() => null) as { code?: unknown } | null
    const playerId = typeof body?.code === 'string' ? await db.recoverPlayer(body.code.trim()) : undefined
    if (!playerId) return c.json({ error: '恢复码无效。' }, 400)
    setSessionCookie(c, (await db.newSession(playerId)).token)
    return c.json({ ok: true })
  })
  app.use('/api/*', async (c, next) => {
    if (['/api/worlds', '/api/config'].includes(c.req.path)) return next()
    return auth(c, next)
  })
  app.post('/api/session/recovery', async (c) => c.json({ code: await db.recoveryCode(getPlayerId(c)) }))
  app.post('/api/session/logout', async (c) => {
    await db.revokeSession(getCookie(c, cookieName) || '')
    setSessionCookie(c, '')
    return c.json({ ok: true })
  })
  app.get('/api/saves', async (c) => c.json({
    saves: (await db.allSaves(getPlayerId(c))).map((row) => ({
      worldId: row.world_id as string,
      updatedAt: row.updated_at as string,
      revision: Number(row.revision),
    })),
  }))
  app.get('/api/saves/export', async (c) => {
    const player = getPlayerId(c)
    const saves = await db.allSaves(player)
    const exported = []
    for (const save of saves) {
      exported.push({
        worldId: save.world_id as string,
        state: JSON.parse(save.state_json as string),
        updatedAt: save.updated_at as string,
        logs: await db.getLogs(save.world_id as string, 2000, player),
      })
    }
    c.header('Content-Disposition', 'attachment; filename="roleplay-saves.json"')
    return c.json({ version: 1, exportedAt: new Date().toISOString(), saves: exported })
  })
  const activeTurns = new Set<string>()
  app.delete('/api/account', async (c) => {
    if ([...activeTurns].some((key) => JSON.parse(key)[0] === getPlayerId(c))) return c.json({ error: '请等待当前回合结束后再删除。' }, 409)
    await db.deletePlayer(getPlayerId(c))
    setSessionCookie(c, '')
    return c.json({ ok: true })
  })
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
      worlds.map(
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
      return c.json({ voices: await listBreezeVoices(ttsOverride(c)) })
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : '获取音色列表失败' }, 400)
    }
  })
  app.post('/api/tts/speak', async (c) => {
    if (!rateLimit(`tts:${getPlayerId(c)}`, 15, 60)) return c.json({ error: '朗读过于频繁，请稍后再试。' }, 429)
    const body = (await c.req.json().catch(() => null)) as { text?: string; npcId?: string; voiceId?: string } | null
    if (!body || typeof body.text !== 'string' || !body.text.trim()) return c.json({ error: '缺少朗读文本' }, 400)
    try {
      const audio = await synthesizeNpcSpeech({
        text: body.text,
        npcId: typeof body.npcId === 'string' ? body.npcId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
      }, ttsOverride(c))
      return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } })
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : '语音合成失败' }, 400)
    }
  })

  app.get('/api/state', async (c) => {
    const world = getWorld(c.req.query('world'))
    if (!world) return c.json({ error: '未知的剧本' }, 400)
    return c.json(await ensureGame(world, getPlayerId(c)))
  })

  app.post('/api/reset', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { worldId?: string; expectedRevision?: number } | null
    const world = getWorld(body?.worldId)
    if (!world) return c.json({ error: '未知的剧本' }, 400)
    const playerId = getPlayerId(c)
    if (body?.expectedRevision !== await db.revision(world.id, playerId)) return c.json({ error: '存档已在其他页面更新，请刷新后重试。' }, 409)
    const fresh = initialState(world)
    fresh.playerProfile = (await db.loadState(world.id, playerId))?.playerProfile
    await db.resetGameSave(world.id, playerId, fresh, [
      { kind: 'system', text: world.intro },
      { kind: 'narration', text: `你站在${world.rooms[0].name}里。${world.rooms[0].description}` },
    ])
    return c.json(await ensureGame(world, playerId))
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
      const bytes = Uint8Array.from(atob(image[2]), (ch) => ch.charCodeAt(0))
      const valid = image[1] === 'png'
        ? bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
        : image[1] === 'jpeg'
          ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
      if (!valid) return c.json({ error: '头像图片格式无效。' }, 400)
    }
    const player = getPlayerId(c)
    if (body.expectedRevision !== await db.revision(world.id, player)) return c.json({ error: '存档已更新，请刷新后配置角色。' }, 409)
    const state = (await ensureGame(world, player)).state
    state.playerProfile = { name, avatar }
    const logs = await db.commitTurn(world.id, state, [], player, body.expectedRevision!)
    if (!logs) return c.json({ error: '存档已更新，请刷新后配置角色。' }, 409)
    return c.json(await ensureGame(world, player))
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
    const previous = await db.previousRequest(world.id, playerId, requestId)
    if (previous) {
      if ((previous as TurnResponse).revision !== await db.revision(world.id, playerId)) return c.json({ error: '存档已更新，请刷新后继续。' }, 409)
      return c.json(previous)
    }
    if (body?.expectedRevision !== await db.revision(world.id, playerId)) return c.json({ error: '存档已在其他页面更新，请刷新后重试。' }, 409)
    const llmOverride = getLlmOverride(c)
    const state = (await db.loadState(world.id, playerId)) ?? initialState(world)
    const history = await db.getLogs(world.id, 40, playerId)
    const action = inputAction.type === 'FREE_ACTION' && !state.ending
      ? matchPlayerAction(world, state, inputAction.text) ?? await planPlayerAction(world, state, inputAction.text, history, llmOverride)
      : inputAction
    const result = resolveAction(world, state, action)
    if (!result.ok) {
      const [entry] = await db.appendLogs(world.id, playerId, [{ turn: state.turn, kind: 'system', text: result.error! }])
      return c.json({ state, logs: [entry], revision: await db.revision(world.id, playerId) } satisfies TurnResponse)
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
    const newLogs = await db.commitTurn(world.id, state, entries, playerId, body.expectedRevision!)
    if (!newLogs) return c.json({ error: '存档已在其他页面更新，请刷新后重试。' }, 409)
    const value = {
      state,
      world: playerWorld(world, state),
      logs: newLogs,
      revision: await db.revision(world.id, playerId),
      suggestedReplies: ai.suggested_replies,
      aiStatus: ai.aiStatus,
    } satisfies TurnResponse
    await db.rememberRequest(world.id, playerId, requestId, value)
    return c.json(value)
  })

  app.all('*', (c) => c.json({ error: '接口不存在。' }, 404))

  return {
    fetch(request: Request): Promise<Response> {
      // Gateway keeps the route suffix but replaces the logical function-name
      // segment with a physical name; normalize back to /api/*.
      const url = new URL(request.url)
      const idx = url.pathname.indexOf('/api/')
      if (idx > 0) {
        url.pathname = url.pathname.slice(idx)
        request = new Request(url.toString(), {
          method: request.method,
          headers: request.headers,
          body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
          duplex: 'half',
        } as RequestInit)
      }
      return app.fetch(request)
    },
  }
}