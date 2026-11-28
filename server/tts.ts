import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { TtsConfigStatus } from './types'

interface StoredTtsConfig {
  apiKey?: string
  defaultVoiceId?: string
  autoPlayNpc?: boolean
  npcVoices?: Record<string, string>
}

const CONFIG_PATH = path.resolve('data', 'tts-config.json')
const DEFAULT_VOICE_ID = 'voc_u3nxkd5578wc'
const MAX_TTS_CHARS = 500
const MAX_CACHE_ITEMS = 80

const audioCache = new Map<string, Buffer>()

function loadStoredConfig(): StoredTtsConfig {
  try {
    if (existsSync(CONFIG_PATH)) {
      return JSON.parse(readFileSync(CONFIG_PATH, 'utf-8')) as StoredTtsConfig
    }
  } catch {
    // ignore corrupted config
  }
  return {}
}

let runtimeConfig: StoredTtsConfig = loadStoredConfig()

function getEffectiveConfig() {
  const apiKey = (runtimeConfig.apiKey ?? process.env.BREEZE_API_KEY ?? '').trim()
  const defaultVoiceId = (
    runtimeConfig.defaultVoiceId ??
    process.env.BREEZE_VOICE_ID ??
    DEFAULT_VOICE_ID
  ).trim()
  const autoPlayNpc = runtimeConfig.autoPlayNpc ?? true
  const npcVoices = runtimeConfig.npcVoices ?? {}
  return { apiKey, defaultVoiceId, autoPlayNpc, npcVoices }
}

export function isTtsEnabled(): boolean {
  return Boolean(getEffectiveConfig().apiKey)
}

export function getTtsConfigStatus(): TtsConfigStatus {
  const { apiKey, defaultVoiceId, autoPlayNpc, npcVoices } = getEffectiveConfig()
  const maskedKey =
    apiKey.length > 8 ? `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}` : apiKey ? '••••' : ''
  return {
    configured: Boolean(apiKey),
    maskedKey,
    defaultVoiceId,
    autoPlayNpc,
    npcVoices,
  }
}

export function updateTtsConfig(next: {
  apiKey?: string
  defaultVoiceId?: string
  autoPlayNpc?: boolean
  npcVoices?: Record<string, string>
}): TtsConfigStatus {
  const merged: StoredTtsConfig = { ...runtimeConfig }
  if (typeof next.apiKey === 'string') merged.apiKey = next.apiKey.trim()
  if (typeof next.defaultVoiceId === 'string' && next.defaultVoiceId.trim()) {
    merged.defaultVoiceId = next.defaultVoiceId.trim()
  }
  if (typeof next.autoPlayNpc === 'boolean') merged.autoPlayNpc = next.autoPlayNpc
  if (next.npcVoices && typeof next.npcVoices === 'object') {
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(next.npcVoices)) {
      if (typeof v === 'string' && v.trim()) clean[k] = v.trim()
    }
    merged.npcVoices = clean
  }
  runtimeConfig = merged
  mkdirSync(path.dirname(CONFIG_PATH), { recursive: true })
  writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf-8')
  return getTtsConfigStatus()
}

export async function listBreezeVoices(): Promise<Array<{ voice_id: string; name: string }>> {
  const { apiKey } = getEffectiveConfig()
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const res = await fetch('https://api.breeze.blue/v1/voices', {
    headers: { 'xi-api-key': apiKey },
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`拉取音色列表失败（${res.status}）：${errText.slice(0, 120)}`)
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
}): Promise<Buffer> {
  const { apiKey, defaultVoiceId, npcVoices } = getEffectiveConfig()
  if (!apiKey) throw new Error('尚未配置 BreezeBlue API Key')

  const cleanText = params.text.trim().slice(0, MAX_TTS_CHARS)
  if (!cleanText) throw new Error('文本不能为空')

  const targetVoiceId =
    (params.voiceId && params.voiceId.trim()) ||
    (params.npcId && npcVoices[params.npcId]?.trim()) ||
    defaultVoiceId

  if (!targetVoiceId) throw new Error('未设置 Voice ID')

  const cacheKey = createHash('sha256').update(`${targetVoiceId}::${cleanText}`).digest('hex')
  const cached = audioCache.get(cacheKey)
  if (cached) return cached

  const url = `https://api.breeze.blue/v1/text-to-speech/${encodeURIComponent(targetVoiceId)}?output_format=mp3`
  const res = await fetch(url, {
    method: 'POST',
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
    const body = (await res.json().catch(() => null)) as { detail?: string; error?: string } | null
    const msg = body?.detail || body?.error || `HTTP ${res.status}`
    throw new Error(`BreezeBlue 合成失败：${msg}`)
  }

  const buf = Buffer.from(await res.arrayBuffer())
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const firstKey = audioCache.keys().next().value
    if (firstKey) audioCache.delete(firstKey)
  }
  audioCache.set(cacheKey, buf)
  return buf
}
