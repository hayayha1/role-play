// Local-only fixture: runs the real bundled Function handler with an
// in-memory fake database. Never deployed; keep outside functions/.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { createApp } from '../functions/app.mjs'

function fakeDb() {
  const tables = { players: [], sessions: [], saves: [], logs: [], requests: [] }
  let logSeq = 0
  const match = (row, filters) => filters.every(([op, col, val]) => (op === 'eq' ? row[col] === val : row[col] < val))
  function exec(s) {
    const rows = tables[s.table]
    if (s.op === 'select') {
      let found = rows.filter((r) => match(r, s.filters))
      if (s.orderCol) found = [...found].sort((a, b) => (s.asc ? a[s.orderCol] - b[s.orderCol] : b[s.orderCol] - a[s.orderCol]))
      return { data: found.slice(0, s.limitN).map((r) => ({ ...r })), error: null }
    }
    if (s.op === 'insert') {
      const inserted = []
      for (const r of s.insertRows) {
        if (s.absent && rows.some((existing) => s.conflict.every((c) => existing[c] === r[c]))) continue
        const row = { ...r }
        if (s.table === 'logs' && row.id === undefined) row.id = ++logSeq
        rows.push(row)
        inserted.push({ ...row })
      }
      return { data: inserted, error: null }
    }
    if (s.op === 'update') {
      const updated = []
      for (const r of rows) if (match(r, s.filters)) { Object.assign(r, s.patch); updated.push({ ...r }) }
      return { data: updated, error: null }
    }
    const kept = rows.filter((r) => !match(r, s.filters))
    const deleted = rows.length - kept.length
    tables[s.table] = kept
    return { data: Array.from({ length: deleted }, () => ({})), error: null }
  }
  return {
    from(table) {
      const s = { table, op: 'select', cols: '*', filters: [], orderCol: null, asc: true, limitN: Infinity, patch: null, insertRows: null, conflict: null, absent: false }
      const builder = {
        select(cols) { s.cols = cols; return builder },
        eq(col, val) { s.filters.push(['eq', col, val]); return builder },
        lt(col, val) { s.filters.push(['lt', col, val]); return builder },
        order(col, opts) { s.orderCol = col; s.asc = opts.ascending; return builder },
        limit(n) { s.limitN = n; return builder },
        insert(rows) { s.op = 'insert'; s.insertRows = Array.isArray(rows) ? rows : [rows]; return builder },
        insertIfAbsent(rows, opts) { s.op = 'insert'; s.absent = true; s.insertRows = Array.isArray(rows) ? rows : [rows]; s.conflict = opts.onConflict.split(','); return builder },
        update(patch) { s.op = 'update'; s.patch = patch; return builder },
        delete() { s.op = 'delete'; return builder },
        then(resolve, reject) { try { resolve(exec(s)) } catch (e) { reject(e) } },
      }
      return builder
    },
  }
}

const app = createApp({ db: fakeDb() })
const port = Number(process.env.PORT || 8000)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' }
function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = path.join('dist', pathname)
  if (!existsSync(file) || statSync(file).isDirectory()) file = path.join('dist', 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
}
createServer(async (req, res) => {
  if (!req.url.startsWith('/functions/v1/')) return serveStatic(req, res)
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks)
  const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
  })
  const response = await app.fetch(request)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port, '127.0.0.1', () => console.log(`local function fixture: http://127.0.0.1:${port}/functions/v1/app`))