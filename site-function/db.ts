import type { Emotion, GameState, LogEntry, LogKind } from './types'
import { sessionDays } from './config'

export interface QueryResult {
  data: Record<string, unknown>[] | null
  error: { code?: string; message?: string } | null
}
export interface QueryBuilder extends PromiseLike<QueryResult> {
  select(cols: string): QueryBuilder
  eq(col: string, value: unknown): QueryBuilder
  lt(col: string, value: unknown): QueryBuilder
  order(col: string, opts: { ascending: boolean }): QueryBuilder
  limit(n: number): QueryBuilder
  insert(rows: unknown): QueryBuilder
  insertIfAbsent(rows: unknown, opts: { onConflict: string }): QueryBuilder
  update(patch: Record<string, unknown>): QueryBuilder
  delete(): QueryBuilder
}
export interface DbClient {
  from(table: string): QueryBuilder
}

function rows(result: QueryResult): Record<string, unknown>[] {
  if (result.error) throw new Error('database_unavailable')
  return result.data ?? []
}

const encoder = new TextEncoder()
async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export interface LogInput {
  turn: number
  kind: LogKind
  text: string
  npcId?: string
  emotion?: Emotion
}

export function createDb(db: DbClient) {
  async function loadState(worldId: string, playerId: string): Promise<GameState | null> {
    const found = rows(await db.from('saves').select('state_json').eq('player_id', playerId).eq('world_id', worldId).limit(1))
    return found.length ? (JSON.parse(found[0].state_json as string) as GameState) : null
  }

  async function insertInitialSave(worldId: string, state: GameState, playerId: string): Promise<boolean> {
    const inserted = rows(await db.from('saves').insertIfAbsent(
      { player_id: playerId, world_id: worldId, state_json: JSON.stringify(state), updated_at: new Date().toISOString(), revision: 0 },
      { onConflict: 'player_id,world_id' }
    ).select('player_id'))
    return inserted.length > 0
  }

  let lastLogId = 0
  function nextLogIds(count: number): number[] {
    const base = Math.max(Date.now() * 1000 + Math.floor(Math.random() * 1000), lastLogId + 1)
    lastLogId = base + count - 1
    return Array.from({ length: count }, (_, i) => base + i)
  }

  async function appendLogs(worldId: string, playerId: string, entries: LogInput[]): Promise<LogEntry[]> {
    if (!entries.length) return []
    const createdAt = new Date().toISOString()
    const ids = nextLogIds(entries.length)
    const inserted = rows(await db.from('logs').insert(
      entries.map((e, i) => ({ id: ids[i], player_id: playerId, world_id: worldId, turn: e.turn, kind: e.kind, npc_id: e.npcId ?? null, emotion: e.emotion ?? null, text: e.text, created_at: createdAt }))
    ).select('id,turn,kind,npc_id,emotion,text'))
    return inserted.map((r) => ({
      id: Number(r.id),
      turn: Number(r.turn),
      kind: r.kind as LogKind,
      npcId: (r.npc_id as string | null) ?? undefined,
      emotion: (r.emotion as Emotion | null) ?? undefined,
      text: r.text as string,
    }))
  }

  async function getLogs(worldId: string, limit: number, playerId: string): Promise<LogEntry[]> {
    const found = rows(await db.from('logs').select('id,turn,kind,npc_id,emotion,text')
      .eq('player_id', playerId).eq('world_id', worldId).order('id', { ascending: false }).limit(limit))
    return found.reverse().map((r) => ({
      id: Number(r.id),
      turn: Number(r.turn),
      kind: r.kind as LogKind,
      npcId: (r.npc_id as string | null) ?? undefined,
      emotion: (r.emotion as Emotion | null) ?? undefined,
      text: r.text as string,
    }))
  }

  async function revision(worldId: string, playerId: string): Promise<number> {
    const found = rows(await db.from('saves').select('revision').eq('player_id', playerId).eq('world_id', worldId).limit(1))
    return found.length ? Number(found[0].revision) : 0
  }

  /** Compare-and-set: the revision guard makes concurrent turns lose safely. */
  async function casSave(worldId: string, state: GameState, playerId: string, expectedRevision: number): Promise<boolean> {
    const updated = rows(await db.from('saves')
      .update({ state_json: JSON.stringify(state), updated_at: new Date().toISOString(), revision: expectedRevision + 1 })
      .eq('player_id', playerId).eq('world_id', worldId).eq('revision', expectedRevision).select('revision'))
    return updated.length > 0
  }

  async function trimLogs(worldId: string, playerId: string): Promise<void> {
    try {
      const kept = rows(await db.from('logs').select('id').eq('player_id', playerId).eq('world_id', worldId).order('id', { ascending: false }).limit(2000))
      if (kept.length < 2000) return
      const cutoff = Number(kept[kept.length - 1].id)
      await db.from('logs').delete().eq('player_id', playerId).eq('world_id', worldId).lt('id', cutoff)
    } catch { /* trimming is best-effort */ }
  }

  async function commitTurn(worldId: string, state: GameState, entries: Omit<LogEntry, 'id' | 'turn'>[], playerId: string, expectedRevision: number): Promise<LogEntry[] | null> {
    if (!(await casSave(worldId, state, playerId, expectedRevision))) return null
    const logs = await appendLogs(worldId, playerId, entries.map((e) => ({ ...e, turn: state.turn })))
    await trimLogs(worldId, playerId)
    return logs
  }

  async function resetGameSave(worldId: string, playerId: string, state: GameState, entries: Omit<LogEntry, 'id' | 'turn'>[]): Promise<void> {
    const next = (await revision(worldId, playerId)) + 1
    await db.from('logs').delete().eq('player_id', playerId).eq('world_id', worldId)
    await db.from('saves').delete().eq('player_id', playerId).eq('world_id', worldId)
    rows(await db.from('saves').insert({ player_id: playerId, world_id: worldId, state_json: JSON.stringify(state), updated_at: new Date().toISOString(), revision: next }).select('player_id'))
    await appendLogs(worldId, playerId, entries.map((e) => ({ ...e, turn: state.turn })))
  }

  async function previousRequest(worldId: string, playerId: string, requestId: string): Promise<unknown | undefined> {
    const found = rows(await db.from('requests').select('response_json').eq('player_id', playerId).eq('world_id', worldId).eq('request_id', requestId).limit(1))
    return found.length ? JSON.parse(found[0].response_json as string) : undefined
  }

  async function rememberRequest(worldId: string, playerId: string, requestId: string, response: unknown): Promise<void> {
    await db.from('requests').insertIfAbsent(
      { player_id: playerId, world_id: worldId, request_id: requestId, response_json: JSON.stringify(response), created_at: Date.now() },
      { onConflict: 'player_id,world_id,request_id' }
    ).select('player_id')
    try {
      const kept = rows(await db.from('requests').select('created_at').eq('player_id', playerId).eq('world_id', worldId).order('created_at', { ascending: false }).limit(100))
      if (kept.length < 100) return
      const cutoff = Number(kept[kept.length - 1].created_at)
      await db.from('requests').delete().eq('player_id', playerId).eq('world_id', worldId).lt('created_at', cutoff)
    } catch { /* trimming is best-effort */ }
  }

  async function allSaves(playerId: string) {
    return rows(await db.from('saves').select('world_id,state_json,updated_at,revision').eq('player_id', playerId))
  }

  async function newSession(playerId?: string): Promise<{ token: string; playerId: string }> {
    const id = playerId ?? crypto.randomUUID()
    if (!playerId) rows(await db.from('players').insert({ id, created_at: Date.now() }).select('id'))
    const token = randomToken()
    rows(await db.from('sessions').insert({ token_hash: await hash(token), player_id: id, expires_at: Date.now() + sessionDays * 86400000 }).select('token_hash'))
    return { token, playerId: id }
  }

  async function sessionPlayer(token: string | undefined): Promise<string | undefined> {
    if (!token || token.length > 100) return undefined
    const found = rows(await db.from('sessions').select('player_id,expires_at').eq('token_hash', await hash(token)).limit(1))
    if (!found.length || Number(found[0].expires_at) <= Date.now()) return undefined
    return found[0].player_id as string
  }

  async function revokeSession(token: string): Promise<void> {
    if (!token || token.length > 100) return
    await db.from('sessions').delete().eq('token_hash', await hash(token))
  }

  const sessionContext = (token: string) => hash(`context:${token}`)

  async function recoveryCode(playerId: string): Promise<string> {
    const code = `rp_recover_${randomToken()}`
    rows(await db.from('players').update({ recovery_hash: await hash(code) }).eq('id', playerId).select('id'))
    return code
  }

  async function recoverPlayer(code: string): Promise<string | undefined> {
    if (!/^rp_recover_[A-Za-z0-9_-]{43}$/.test(code)) return undefined
    const found = rows(await db.from('players').select('id').eq('recovery_hash', await hash(code)).limit(1))
    return found.length ? (found[0].id as string) : undefined
  }

  async function deletePlayer(playerId: string): Promise<void> {
    await db.from('logs').delete().eq('player_id', playerId)
    await db.from('saves').delete().eq('player_id', playerId)
    await db.from('requests').delete().eq('player_id', playerId)
    await db.from('sessions').delete().eq('player_id', playerId)
    await db.from('players').delete().eq('id', playerId)
  }

  return {
    loadState, insertInitialSave, appendLogs, getLogs, revision, casSave, commitTurn,
    resetGameSave, previousRequest, rememberRequest, allSaves,
    newSession, sessionPlayer, revokeSession, sessionContext, recoveryCode, recoverPlayer, deletePlayer,
  }
}

export type GameDb = ReturnType<typeof createDb>