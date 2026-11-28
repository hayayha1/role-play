import type { Action, LlmConfigStatus, StateResponse, TtsConfigStatus, TurnResponse, WorldMeta } from '../server/types'

const PLAYER_ID_KEY = 'roleplay_player_id'
const LLM_CONFIG_KEY = 'roleplay_llm_config'

export interface LocalLlmConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export function getPlayerId(): string {
  if (typeof window === 'undefined') return 'default'
  let id = window.localStorage.getItem(PLAYER_ID_KEY)?.trim() ?? ''
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    id = `rp_${Math.random().toString(36).slice(2, 10)}`
    window.localStorage.setItem(PLAYER_ID_KEY, id)
  }
  return id
}

export function setPlayerId(nextId: string): string {
  const cleaned = nextId.trim()
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(cleaned) && typeof window !== 'undefined') {
    window.localStorage.setItem(PLAYER_ID_KEY, cleaned)
  }
  return getPlayerId()
}

export function getLocalLlmConfig(): LocalLlmConfig {
  if (typeof window === 'undefined') return { apiKey: '', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
  try {
    const raw = window.localStorage.getItem(LLM_CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalLlmConfig>
      return {
        apiKey: parsed.apiKey ?? '',
        baseUrl: parsed.baseUrl || 'https://api.deepseek.com/v1',
        model: parsed.model || 'deepseek-chat',
      }
    }
  } catch {
    // ignore malformed storage
  }
  return { apiKey: '', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
}

export function setLocalLlmConfig(cfg: Partial<LocalLlmConfig>): LocalLlmConfig {
  const merged: LocalLlmConfig = { ...getLocalLlmConfig(), ...cfg }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(merged))
  }
  return merged
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('X-Player-Id', getPlayerId())
  const res = await fetch(url, { ...init, headers })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `请求失败（${res.status}）`)
  }
  return res.json() as Promise<T>
}

export function fetchWorlds(): Promise<WorldMeta[]> {
  return request<WorldMeta[]>('/api/worlds')
}

export function fetchState(worldId: string): Promise<StateResponse> {
  return request<StateResponse>(`/api/state?world=${encodeURIComponent(worldId)}`)
}

export function sendAction(worldId: string, action: Action): Promise<TurnResponse> {
  const cfg = getLocalLlmConfig()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cfg.apiKey.trim()) {
    headers['X-LLM-Key'] = cfg.apiKey.trim()
    if (cfg.baseUrl.trim()) headers['X-LLM-Base-URL'] = cfg.baseUrl.trim()
    if (cfg.model.trim()) headers['X-LLM-Model'] = cfg.model.trim()
  }
  return request<TurnResponse>('/api/action', {
    method: 'POST',
    headers,
    body: JSON.stringify({ worldId, action }),
  })
}

export function resetGame(worldId: string): Promise<StateResponse> {
  return request<StateResponse>('/api/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ worldId }),
  })
}

export function fetchServerLlmStatus(): Promise<LlmConfigStatus> {
  return request<LlmConfigStatus>('/api/config')
}

export function fetchTtsConfig(): Promise<TtsConfigStatus> {
  return request<TtsConfigStatus>('/api/tts/config')
}

export function saveTtsConfig(config: {
  apiKey?: string
  defaultVoiceId?: string
  autoPlayNpc?: boolean
  npcVoices?: Record<string, string>
}): Promise<TtsConfigStatus> {
  return request<TtsConfigStatus>('/api/tts/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  })
}

export function fetchBreezeVoices(): Promise<{ voices: Array<{ voice_id: string; name: string }> }> {
  return request<{ voices: Array<{ voice_id: string; name: string }> }>('/api/tts/voices')
}

export async function fetchNpcSpeechAudio(params: {
  text: string
  npcId?: string
  voiceId?: string
}): Promise<Blob> {
  const res = await fetch('/api/tts/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `语音合成失败（${res.status}）`)
  }
  return res.blob()
}
