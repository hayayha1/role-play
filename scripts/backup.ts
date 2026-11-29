import 'dotenv/config'
import Database from 'better-sqlite3'
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { databasePath, dataDir } from '../server/config'

const directory = path.resolve(process.env.BACKUP_DIR || path.join(dataDir, 'backups'))
const source = new Database(databasePath, { readonly: true, fileMustExist: true })
async function backup() {
  mkdirSync(directory, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const target = path.join(directory, `game-${stamp}.db`)
  await source.backup(target)
  const verify = new Database(target, { readonly: true })
  const integrity = verify.pragma('integrity_check', { simple: true })
  verify.close()
  if (integrity !== 'ok') throw new Error('Backup integrity check failed')
  const older = readdirSync(directory).filter((file) => /^game-\d{4}-\d{2}-\d{2}T[\d-]+Z\.db$/.test(file)).sort().reverse().slice(7)
  for (const file of older) {
    const resolved = path.resolve(directory, file)
    if (path.dirname(resolved) !== directory || resolved === path.resolve(databasePath)) throw new Error('Invalid backup path')
    unlinkSync(resolved)
  }
  console.log(`Backup verified: ${target}`)
}
await backup()
if (process.argv.includes('--daily')) {
  setInterval(() => { void backup().catch(() => { console.error('Scheduled backup failed'); process.exit(1) }) }, 86400000)
} else source.close()
