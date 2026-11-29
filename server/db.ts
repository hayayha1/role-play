import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import path from 'node:path'
import type { Emotion, GameState, LogEntry, LogKind } from './types'
import { databasePath, sessionDays } from './config'

if (databasePath !== ':memory:') mkdirSync(path.dirname(databasePath), { recursive: true })
export const db = new Database(databasePath)
db.pragma('journal_mode = WAL')
db.pragma('busy_timeout = 5000')
db.pragma('foreign_keys = ON')

const existingCols = db.prepare('PRAGMA table_info(saves)').all() as { name: string }[]
const hasSavesTable = existingCols.length > 0
const needsPlayerMigration = hasSavesTable && !existingCols.some((c) => c.name === 'player_id')

if (needsPlayerMigration) {
  db.exec('ALTER TABLE saves RENAME TO saves_v1; ALTER TABLE logs RENAME TO logs_v1;')
}

db.exec(`
CREATE TABLE IF NOT EXISTS saves (
  player_id TEXT NOT NULL,
  world_id TEXT NOT NULL,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, world_id)
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  world_id TEXT NOT NULL,
  turn INTEGER NOT NULL,
  kind TEXT NOT NULL,
  npc_id TEXT,
  emotion TEXT,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS logs_player_world_idx ON logs (player_id, world_id, id);
CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, recovery_hash TEXT UNIQUE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS requests (player_id TEXT NOT NULL, world_id TEXT NOT NULL, request_id TEXT NOT NULL, response_json TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(player_id, world_id, request_id));
`)
if (!(db.prepare('PRAGMA table_info(saves)').all() as { name: string }[]).some((c) => c.name === 'revision')) db.exec('ALTER TABLE saves ADD COLUMN revision INTEGER NOT NULL DEFAULT 0')

if (needsPlayerMigration) {
  db.exec(`
INSERT INTO saves (player_id, world_id, state_json, updated_at)
  SELECT 'default', world_id, state_json, updated_at FROM saves_v1;
INSERT INTO logs (player_id, world_id, turn, kind, npc_id, emotion, text, created_at)
  SELECT 'default', world_id, turn, kind, npc_id, emotion, text, created_at FROM logs_v1;
DROP TABLE saves_v1;
DROP TABLE logs_v1;
`)
}

export function loadState(worldId: string, playerId = 'default'): GameState | null {
  const row = db
    .prepare('SELECT state_json FROM saves WHERE player_id = ? AND world_id = ?')
    .get(playerId, worldId) as { state_json: string } | undefined
  return row ? (JSON.parse(row.state_json) as GameState) : null
}

export function saveState(worldId: string, state: GameState, playerId = 'default'): void {
  db.prepare(
    `INSERT INTO saves (player_id, world_id, state_json, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(player_id, world_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
  ).run(playerId, worldId, JSON.stringify(state), new Date().toISOString())
}

export function appendLog(
  worldId: string,
  turn: number,
  kind: LogKind,
  text: string,
  npcId?: string,
  emotion?: Emotion,
  playerId = 'default'
): LogEntry {
  const info = db
    .prepare(
      'INSERT INTO logs (player_id, world_id, turn, kind, npc_id, emotion, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(playerId, worldId, turn, kind, npcId ?? null, emotion ?? null, text, new Date().toISOString())
  return { id: Number(info.lastInsertRowid), turn, kind, npcId, emotion, text }
}

export function getLogs(worldId: string, limit = 300, playerId = 'default'): LogEntry[] {
  const rows = db
    .prepare(
      'SELECT * FROM (SELECT * FROM logs WHERE player_id = ? AND world_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC'
    )
    .all(playerId, worldId, limit) as {
    id: number
    turn: number
    kind: LogKind
    npc_id: string | null
    emotion: Emotion | null
    text: string
  }[]
  return rows.map((r) => ({
    id: r.id,
    turn: r.turn,
    kind: r.kind,
    npcId: r.npc_id ?? undefined,
    emotion: r.emotion ?? undefined,
    text: r.text,
  }))
}

export function resetDb(worldId: string, playerId = 'default'): void {
  db.prepare('DELETE FROM logs WHERE player_id = ? AND world_id = ?').run(playerId, worldId)
  db.prepare('DELETE FROM saves WHERE player_id = ? AND world_id = ?').run(playerId, worldId)
}

export const commitTurn = db.transaction((worldId: string, state: GameState, entries: Omit<LogEntry, 'id' | 'turn'>[], playerId: string): LogEntry[] => {
  const logs = entries.map((entry) => appendLog(worldId, state.turn, entry.kind, entry.text, entry.npcId, entry.emotion, playerId))
  saveState(worldId, state, playerId)
  db.prepare('UPDATE saves SET revision = revision + 1 WHERE player_id = ? AND world_id = ?').run(playerId, worldId)
  db.prepare('DELETE FROM logs WHERE player_id = ? AND world_id = ? AND id NOT IN (SELECT id FROM logs WHERE player_id = ? AND world_id = ? ORDER BY id DESC LIMIT 2000)').run(playerId, worldId, playerId, worldId)
  return logs
})

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const sessionContext = (token: string) => hash(`context:${token}`)
export function newSession(playerId?: string) {
  const id = playerId ?? randomUUID()
  if (!playerId) db.prepare('INSERT INTO players(id, created_at) VALUES(?, ?)').run(id, Date.now())
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions VALUES(?, ?, ?)').run(hash(token), id, Date.now() + sessionDays * 86400000)
  return { token, playerId: id }
}
export function sessionPlayer(token: string | undefined): string | undefined {
  if (!token || token.length > 100) return
  return (db.prepare('SELECT player_id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash(token), Date.now()) as { player_id: string } | undefined)?.player_id
}
export function revokeSession(token: string) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token)) }
export function recoveryCode(playerId: string): string {
  const code = `rp_recover_${randomBytes(32).toString('base64url')}`
  db.prepare('UPDATE players SET recovery_hash = ? WHERE id = ?').run(hash(code), playerId)
  return code
}
export function recoverPlayer(code: string): string | undefined {
  if (!/^rp_recover_[A-Za-z0-9_-]{43}$/.test(code)) return
  return (db.prepare('SELECT id FROM players WHERE recovery_hash = ?').get(hash(code)) as { id: string } | undefined)?.id
}
export function revision(worldId: string, playerId: string): number {
  return (db.prepare('SELECT revision FROM saves WHERE player_id = ? AND world_id = ?').get(playerId, worldId) as { revision: number } | undefined)?.revision ?? 0
}
export const resetGameSave = db.transaction((worldId: string, playerId: string, state: GameState, entries: Omit<LogEntry, 'id' | 'turn'>[] = []) => {
  const next = revision(worldId, playerId) + 1
  resetDb(worldId, playerId)
  saveState(worldId, state, playerId)
  db.prepare('UPDATE saves SET revision = ? WHERE player_id = ? AND world_id = ?').run(next, playerId, worldId)
  for (const entry of entries) appendLog(worldId, state.turn, entry.kind, entry.text, entry.npcId, entry.emotion, playerId)
})
export function previousRequest(worldId: string, playerId: string, requestId: string): unknown | undefined {
  const row = db.prepare('SELECT response_json FROM requests WHERE player_id = ? AND world_id = ? AND request_id = ?').get(playerId, worldId, requestId) as { response_json: string } | undefined
  return row ? JSON.parse(row.response_json) : undefined
}
export function rememberRequest(worldId: string, playerId: string, requestId: string, response: unknown) {
  db.prepare('INSERT OR IGNORE INTO requests VALUES(?, ?, ?, ?, ?)').run(playerId, worldId, requestId, JSON.stringify(response), Date.now())
  db.prepare('DELETE FROM requests WHERE player_id = ? AND world_id = ? AND request_id NOT IN (SELECT request_id FROM requests WHERE player_id = ? AND world_id = ? ORDER BY created_at DESC LIMIT 100)').run(playerId, worldId, playerId, worldId)
}
export function allSaves(playerId: string) {
  return db.prepare('SELECT world_id, state_json, updated_at, revision FROM saves WHERE player_id = ?').all(playerId)
}
export const deletePlayer = db.transaction((playerId: string) => {
  db.prepare('DELETE FROM logs WHERE player_id = ?').run(playerId)
  db.prepare('DELETE FROM saves WHERE player_id = ?').run(playerId)
  db.prepare('DELETE FROM requests WHERE player_id = ?').run(playerId)
  db.prepare('DELETE FROM players WHERE id = ?').run(playerId)
})
