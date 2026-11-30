export const production = true
export const sessionDays = 180

export function env(name: string): string {
  return (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env?.get(name)?.trim() ?? ''
}
export const allowedAiOrigins = [
  'https://api.deepseek.com',
  'https://api.openai.com',
  'https://api.moonshot.cn',
  'https://dashscope.aliyuncs.com',
  'https://api.api2cn.com',
]

export function validateAiUrl(value: string): void {
  const url = new URL(value)
  if (url.username || url.password || url.search || url.hash) throw new Error('Invalid model endpoint')
  if (url.protocol !== 'https:' || !allowedAiOrigins.includes(url.origin)) throw new Error('Model provider not allowed')
}