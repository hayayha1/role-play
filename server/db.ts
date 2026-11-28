import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Emotion, GameState, LogEntry, LogKind } from './types'

mkdirSync(path.resolve('data'), { recursive: true })
const db = new Database(path.resolve('data/game.db'))
db.pragma('journal_mode = WAL')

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
`)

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
