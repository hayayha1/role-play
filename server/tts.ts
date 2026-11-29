import { createHash } from 'node:crypto'
import { production } from './config'
import type { TtsConfigStatus } from './types'

export interface StoredTtsConfig {
  apiKey?: string
  defaultVoiceId?: string
  autoPlayNpc?: boolean
  npcVoices?: Record<string, string>
}

const DEFAULT_VOICE_ID = 'voc_u3nxkd5578wc'
const MAX_TTS_CHARS = 500
const MAX_CACHE_ITEMS = 80

const audioCache = new Map<string, Buffer>()

function getEffectiveConfig(override: StoredTtsConfig = {}) {
  const apiKey = (override.apiKey ?? (production ? '' : process.env.BREEZE_API_KEY) ?? '').trim()
  const defaultVoiceId = override.defaultVoiceId || process.env.BREEZE_VOICE_ID || DEFAULT_VOICE_ID
  return { apiKey, defaultVoiceId, autoPlayNpc: override.autoPlayNpc ?? false, npcVoices: override.npcVoices ?? {} }
}

export function isTtsEnabled(): boolean {
  return Boolean(getEffectiveConfig().apiKey)
}

export function getTtsConfigStatus(override?: StoredTtsConfig): TtsConfigStatus {
  const { apiKey, defaultVoiceId, autoPlayNpc, npcVoices } = getEffectiveConfig(override)
  const maskedKey =
    apiKey ? '••••' : ''
  return {
    configured: Boolean(apiKey),
    maskedKey,
    defaultVoiceId,
    autoPlayNpc,
    npcVoices,
  }
}

export async function listBreezeVoices(override?: StoredTtsConfig): Promise<Array<{ voice_id: string; name: string }>> {
  const { apiKey } = getEffectiveConfig(override)
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const res = await fetch('https://api.breeze.blue/v1/voices', {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) {
    throw new Error(`拉取音色列表失败（${res.status}）`)
  }
  const data = (await res.json()) as {
    voices?: Array<{ voice_id?: string; id?: string; name?: string }>
    items?: Array<{ voice_id?: string; id?: string; name?: string }>
  }
  const list = data.voices ?? data.items ?? []
  return list
    .map((v) => ({
      voice_id: v.voice_id ?? v.id ?? '',
      name: v.name ?? v.voice_id ?? v.id ?? '未命名音色',
    }))
    .filter((v) => Boolean(v.voice_id))
}

export async function synthesizeNpcSpeech(params: {
  text: string
  npcId?: string
  voiceId?: string
}, override?: StoredTtsConfig): Promise<Buffer> {
  const { apiKey, defaultVoiceId, npcVoices } = getEffectiveConfig(override)
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const cleanText = params.text.trim().slice(0, MAX_TTS_CHARS)
  if (!cleanText) throw new Error('文本不能为空')

  const targetVoiceId =
    (params.voiceId && params.voiceId.trim()) ||
    (params.npcId && npcVoices[params.npcId]?.trim()) ||
    defaultVoiceId

  if (!targetVoiceId) throw new Error('未设置 Voice ID')

  const cacheKey = createHash('sha256').update(`${apiKey}::${targetVoiceId}::${cleanText}`).digest('hex')
  const cached = audioCache.get(cacheKey)
  if (cached) return cached

  const url = `https://api.breeze.blue/v1/text-to-speech/${encodeURIComponent(targetVoiceId)}?output_format=mp3`
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    headers: {
      'xi-api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      text: cleanText,
      language_code: 'zh',
    }),
  })

  if (!res.ok) {
    throw new Error(`语音服务调用失败（${res.status}）`)
  }

  if (Number(res.headers.get('content-length')) > 5_000_000) throw new Error('语音响应过大')
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > 5_000_000) throw new Error('语音响应过大')
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const firstKey = audioCache.keys().next().value
    if (firstKey) audioCache.delete(firstKey)
  }
  audioCache.set(cacheKey, buf)
  return buf
}
