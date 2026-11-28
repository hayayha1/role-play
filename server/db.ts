import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Emotion, GameState, LogEntry, LogKind } from './types'

mkdirSync(path.resolve('data'), { recursive: true })
const db = new Database(path.resolve('data/game.db'))
db.pragma('journal_mode = WAL')

const oldCols = db.prepare('PRAGMA table_info(saves)').all() as { name: string }[]
const isOldSchema = oldCols.some((c) => c.name === 'id') && !oldCols.some((c) => c.name === 'world_id')
if (isOldSchema) {
  db.exec('ALTER TABLE saves RENAME TO saves_old; ALTER TABLE logs RENAME TO logs_old;')
}

db.exec(`
CREATE TABLE IF NOT EXISTS saves (
  world_id TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  world_id TEXT NOT NULL,
  turn INTEGER NOT NULL,
  kind TEXT NOT NULL,
  npc_id TEXT,
  emotion TEXT,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS logs_world_idx ON logs (world_id, id);
`)

if (isOldSchema) {
  db.exec(`
INSERT INTO saves (world_id, state_json, updated_at) SELECT 'misty', state_json, updated_at FROM saves_old;
INSERT INTO logs (world_id, turn, kind, npc_id, emotion, text, created_at)
  SELECT 'misty', turn, kind, npc_id, emotion, text, created_at FROM logs_old;
DROP TABLE saves_old; DROP TABLE logs_old;
`)
}

export function loadState(worldId: string): GameState | null {
  const row = db.prepare('SELECT state_json FROM saves WHERE world_id = ?').get(worldId) as
    | { state_json: string }
    | undefined
  return row ? (JSON.parse(row.state_json) as GameState) : null
}

export function saveState(worldId: string, state: GameState): void {
  db.prepare(
    `INSERT INTO saves (world_id, state_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(world_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
  ).run(worldId, JSON.stringify(state), new Date().toISOString())
}

export function appendLog(
  worldId: string,
  turn: number,
  kind: LogKind,
  text: string,
  npcId?: string,
  emotion?: Emotion
): LogEntry {
  const info = db
    .prepare(
      'INSERT INTO logs (world_id, turn, kind, npc_id, emotion, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(worldId, turn, kind, npcId ?? null, emotion ?? null, text, new Date().toISOString())
  return { id: Number(info.lastInsertRowid), turn, kind, npcId, emotion, text }
}

export function getLogs(worldId: string, limit = 300): LogEntry[] {
  const rows = db
    .prepare(
      'SELECT * FROM (SELECT * FROM logs WHERE world_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC'
    )
    .all(worldId, limit) as {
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

export function resetDb(worldId: string): void {
  db.prepare('DELETE FROM logs WHERE world_id = ?').run(worldId)
  db.prepare('DELETE FROM saves WHERE world_id = ?').run(worldId)
}