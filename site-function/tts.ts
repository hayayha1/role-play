import type { TtsConfigStatus } from './types'
import { env } from './config'

export interface StoredTtsConfig {
  apiKey?: string
  defaultVoiceId?: string
  autoPlayNpc?: boolean
  npcVoices?: Record<string, string>
}

const DEFAULT_VOICE_ID = 'voc_u3nxkd5578wc'
const MAX_TTS_CHARS = 500
const MAX_CACHE_ITEMS = 80
const SERVER_TTS_KEY = env('BREEZE_API_KEY')
const SERVER_VOICE_ID = env('BREEZE_VOICE_ID') || DEFAULT_VOICE_ID

const audioCache = new Map<string, Uint8Array>()

function getEffectiveConfig(override: StoredTtsConfig = {}) {
  const apiKey = (override.apiKey?.trim() || SERVER_TTS_KEY).trim()
  const defaultVoiceId = override.defaultVoiceId || SERVER_VOICE_ID
  return { apiKey, defaultVoiceId, autoPlayNpc: override.autoPlayNpc ?? false, npcVoices: override.npcVoices ?? {} }
}

export function getTtsConfigStatus(override?: StoredTtsConfig): TtsConfigStatus {
  const { apiKey, defaultVoiceId, autoPlayNpc, npcVoices } = getEffectiveConfig(override)
  return { configured: Boolean(apiKey), maskedKey: apiKey ? '••••' : '', defaultVoiceId, autoPlayNpc, npcVoices }
}

export async function listBreezeVoices(override?: StoredTtsConfig): Promise<Array<{ voice_id: string; name: string }>> {
  const { apiKey } = getEffectiveConfig(override)
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const res = await fetch('https://api.breeze.blue/v1/voices', {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`拉取音色列表失败（${res.status}）`)
  const data = (await res.json()) as {
    voices?: Array<{ voice_id?: string; id?: string; name?: string }>
    items?: Array<{ voice_id?: string; id?: string; name?: string }>
  }
  const list = data.voices ?? data.items ?? []
  return list
    .map((v) => ({ voice_id: v.voice_id ?? v.id ?? '', name: v.name ?? v.voice_id ?? v.id ?? '未命名音色' }))
    .filter((v) => Boolean(v.voice_id))
}

async function cacheKey(apiKey: string, voiceId: string, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${apiKey}::${voiceId}::${text}`))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function synthesizeNpcSpeech(params: {
  text: string
  npcId?: string
  voiceId?: string
}, override?: StoredTtsConfig): Promise<Uint8Array> {
  const { apiKey, defaultVoiceId, npcVoices } = getEffectiveConfig(override)
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const cleanText = params.text.trim().slice(0, MAX_TTS_CHARS)
  if (!cleanText) throw new Error('文本不能为空')

  const targetVoiceId =
    (params.voiceId && params.voiceId.trim()) ||
    (params.npcId && npcVoices[params.npcId]?.trim()) ||
    defaultVoiceId
  if (!targetVoiceId) throw new Error('未设置 Voice ID')

  const key = await cacheKey(apiKey, targetVoiceId, cleanText)
  const cached = audioCache.get(key)
  if (cached) return cached

  const url = `https://api.breeze.blue/v1/text-to-speech/${encodeURIComponent(targetVoiceId)}?output_format=mp3`
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ text: cleanText, language_code: 'zh' }),
  })
  if (!res.ok) throw new Error(`语音服务调用失败（${res.status}）`)

  if (Number(res.headers.get('content-length')) > 5_000_000) throw new Error('语音响应过大')
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > 5_000_000) throw new Error('语音响应过大')
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const firstKey = audioCache.keys().next().value
    if (firstKey) audioCache.delete(firstKey)
  }
  audioCache.set(key, bytes)
  return bytes
}