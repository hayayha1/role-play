import { randomUUID } from 'node:crypto'
import { createMiddleware } from 'hono/factory'
import { getCookie, setCookie } from 'hono/cookie'
import { getConnInfo } from '@hono/node-server/conninfo'
import { production, publicOrigin, sessionDays } from './config'
import { db, sessionPlayer, sessionContext } from './db'

export const cookieName = production ? '__Host-roleplay_session' : 'roleplay_session'
export const auth = createMiddleware(async (c, next) => {
  const player = sessionPlayer(getCookie(c, cookieName))
  if (!player) return c.json({ error: '会话已过期，请刷新页面重新进入。' }, 401)
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('X-Roleplay-Session') !== sessionContext(getCookie(c, cookieName)!)) {
    return c.json({ error: '登录的存档已切换，请刷新页面后继续。' }, 409)
  }
  c.set('playerId', player)
  await next()
})
export function setSessionCookie(c: Parameters<typeof getCookie>[0], token: string) {
  setCookie(c, cookieName, token, { httpOnly: true, secure: production, sameSite: 'Lax', path: '/', maxAge: sessionDays * 86400 })
}

db.exec('CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)')
export function rateLimit(key: string, limit: number, seconds: number): boolean {
  const now = Date.now()
  const result = db.prepare(`INSERT INTO rate_limits VALUES(?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN expires_at <= ? THEN 1 ELSE count + 1 END,
    expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END RETURNING count`).get(key, now + seconds * 1000, now, now) as { count: number }
  return result.count <= limit
}

export const apiSecurity = createMiddleware(async (c, next) => {
  const id = randomUUID()
  c.header('X-Request-Id', id)
  c.header('Cache-Control', 'no-store')
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)
  if (write) {
    const origin = c.req.header('Origin')
    const allowed = production ? publicOrigin : (origin === 'http://localhost:5173' ? origin : new URL(c.req.url).origin)
    if (c.req.header('X-Roleplay-Client') !== '1' || (origin && origin !== allowed) || c.req.header('Sec-Fetch-Site') === 'cross-site') {
      return c.json({ error: '请求来源无效，请从本站页面操作。' }, 403)
    }
  }
  let ip = 'unknown'
  try { ip = getConnInfo(c).remote.address ?? ip } catch { /* In-process test client. */ }
  if (process.env.TRUST_PROXY === '1') ip = c.req.header('X-Real-IP') || ip
  const special = c.req.path === '/api/session' ? 'new-session' : c.req.path === '/api/session/recover' ? 'recovery' : 'api'
  // A valid session bootstrap is cheap and must not consume the account-creation limit.
  const existing = sessionPlayer(getCookie(c, cookieName))
  const limit = special === 'api' || (special === 'new-session' && existing) ? 240 : 15
  const window = special === 'api' || (special === 'new-session' && existing) ? 60 : 900
  if (!rateLimit(`${special}:${ip}`, limit, window)) {
    c.header('Retry-After', String(window))
    return c.json({ error: '操作过于频繁，请稍后再试。' }, 429)
  }
  await next()
  if (c.res.status >= 500) console.error(JSON.stringify({ requestId: id, method: c.req.method, path: c.req.path, status: c.res.status }))
})

const cleanup = setInterval(() => {
  db.prepare('DELETE FROM rate_limits WHERE expires_at < ?').run(Date.now())
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
}, 3600000)
cleanup.unref()
