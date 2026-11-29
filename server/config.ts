import path from 'node:path'

export const production = process.env.NODE_ENV === 'production'
export const dataDir = path.resolve(process.env.DATA_DIR || 'data')
export const databasePath = process.env.GAME_DB_PATH || path.join(dataDir, 'game.db')
export const publicOrigin = process.env.PUBLIC_ORIGIN?.replace(/\/$/, '')
if (production && (!publicOrigin || new URL(publicOrigin).protocol !== 'https:')) {
  throw new Error('Production requires PUBLIC_ORIGIN=https://your-domain')
}
export const sessionDays = 180
export const allowedAiOrigins = (process.env.ALLOWED_AI_ORIGINS || 'https://api.deepseek.com,https://api.openai.com,https://api.moonshot.cn,https://dashscope.aliyuncs.com,https://api.api2cn.com').split(',').map((value) => value.trim())

export function validateAiUrl(value: string): void {
  const url = new URL(value)
  if (url.username || url.password || url.search || url.hash) throw new Error('Invalid model endpoint')
  if (production && (url.protocol !== 'https:' || !allowedAiOrigins.includes(url.origin))) throw new Error('Model provider not allowed')
}
