import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { getCookie, setCookie } from 'hono/cookie'
import { sessionDays } from './config'
import type { GameDb } from './db'

export const cookieName = '__Host-roleplay_session'

const buckets = new Map<string, { count: number; expires: number }>()
export function rateLimit(key: string, limit: number, seconds: number): boolean {
  const now = Date.now()
  const bucket = buckets.get(key)
  if (!bucket || bucket.expires <= now) {
    buckets.set(key, { count: 1, expires: now + seconds * 1000 })
    if (buckets.size > 10000) {
      for (const [k, v] of buckets) if (v.expires <= now) buckets.delete(k)
    }
    return true
  }
  bucket.count += 1
  return bucket.count <= limit
}

export function setSessionCookie(c: Context, token: string) {
  setCookie(c, cookieName, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: token ? sessionDays * 86400 : 0 })
}

export function createSecurity(db: GameDb) {
  const auth = createMiddleware(async (c, next) => {
    const token = getCookie(c, cookieName)
    const player = await db.sessionPlayer(token)
    if (!player) return c.json({ error: '会话已过期，请刷新页面重新进入。' }, 401)
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('X-Roleplay-Session') !== await db.sessionContext(token!)) {
      return c.json({ error: '登录的存档已切换，请刷新页面后继续。' }, 409)
    }
    c.set('playerId', player)
    await next()
  })

  // The Sites Gateway enforces same-origin writes; these checks are defense in depth.
  const apiSecurity = createMiddleware(async (c, next) => {
    c.header('X-Request-Id', crypto.randomUUID())
    c.header('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      if (c.req.header('X-Roleplay-Client') !== '1' || c.req.header('Sec-Fetch-Site') === 'cross-site') {
        return c.json({ error: '请求来源无效，请从本站页面操作。' }, 403)
      }
    }
    const special = c.req.path === '/api/session' ? 'new-session' : c.req.path === '/api/session/recover' ? 'recovery' : 'api'
    const existing = await db.sessionPlayer(getCookie(c, cookieName))
    const key = existing ? `player:${existing}` : `anon:${special}`
    const limit = existing ? 240 : special === 'api' ? 1200 : 300
    const window = existing || special === 'api' ? 60 : 900
    if (!rateLimit(key, limit, window)) {
      c.header('Retry-After', String(window))
      return c.json({ error: '操作过于频繁，请稍后再试。' }, 429)
    }
    await next()
  })

  return { auth, apiSecurity }
}