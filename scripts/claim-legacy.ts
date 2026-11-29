import 'dotenv/config'
import { writeFileSync } from 'node:fs'
import { db, recoveryCode } from '../server/db'

// Local administrator action only. Never expose legacy-ID claiming as an API.
const [playerId, output] = process.argv.slice(2)
if (!playerId || !output || !db.prepare('SELECT 1 FROM saves WHERE player_id = ?').get(playerId)) {
  throw new Error('Usage: claim-legacy <verified-old-player-id> <private-output-file>; verify ownership offline first')
}
db.transaction(() => {
  db.prepare('INSERT OR IGNORE INTO players(id, created_at) VALUES(?, ?)').run(playerId, Date.now())
  writeFileSync(output, recoveryCode(playerId) + '\n', { mode: 0o600, flag: 'wx' })
})()
console.log('Private recovery file created. Existing saves were retained; do not commit or share this file.')
db.close()
