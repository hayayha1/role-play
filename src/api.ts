import type { Action, LlmConfigStatus, StateResponse, TtsConfigStatus, TurnResponse, WorldMeta } from '../server/types'

const LLM_CONFIG_KEY = 'roleplay_llm_config'
const API_BASE = '/functions/v1/app'

export interface LocalLlmConfig {
  apiKey: string
  baseUrl: string
  model: string
}

let sessionReady: Promise<void> | undefined
let context = ''
const revisions = new Map<string, number>()
export function ensureSession(): Promise<void> {
  return sessionReady ??= fetch(`${API_BASE}/api/session`, { method: 'POST', credentials: 'same-origin', headers: { 'X-Roleplay-Client': '1' } }).then(async (res) => {
    if (!res.ok) throw new Error('无法建立游戏会话，请刷新重试。')
    context = (await res.json()).context || ''
  }).catch((error) => { sessionReady = undefined; throw error })
}
export function generateRecoveryCode(): Promise<{ code: string }> {
  return request('/api/session/recovery', { method: 'POST' })
}
export async function restoreSession(code: string): Promise<void> {
  await request('/api/session/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
  revisions.clear()
}
export function listSaves(): Promise<{ saves: { worldId: string; updatedAt: string; revision: number }[] }> {
  return request('/api/saves')
}
export function deleteMyAccount(): Promise<{ ok: boolean }> {
  return request('/api/account', { method: 'DELETE' })
}
export async function logoutMyDevice(): Promise<void> {
  await request('/api/session/logout', { method: 'POST' })
  clearPersonalKeys()
}
export function clearPersonalKeys(): void {
  localStorage.removeItem(LLM_CONFIG_KEY)
  sessionStorage.removeItem('roleplay_tts')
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
    window.dispatchEvent(new Event('roleplay-config-changed'))
  }
  return merged
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  await ensureSession()
  headers.set('X-Roleplay-Client', '1')
  headers.set('X-Roleplay-Session', context)
  const res = await fetch(API_BASE + url, { ...init, headers, credentials: 'same-origin' })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    if (res.status === 401) sessionReady = undefined
    throw new Error(body?.error ?? `请求失败（${res.status}）`)
  }
  return res.json() as Promise<T>
}

export function fetchWorlds(): Promise<WorldMeta[]> {
  return request<WorldMeta[]>('/api/worlds')
}

export async function fetchState(worldId: string): Promise<StateResponse> {
  const value = await request<StateResponse>(`/api/state?world=${encodeURIComponent(worldId)}`)
  revisions.set(worldId, value.revision)
  return value
}

export async function savePlayerProfile(worldId: string, profile: { name: string; avatar: string }): Promise<StateResponse> {
  const value = await request<StateResponse>('/api/profile', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ worldId, ...profile, expectedRevision: revisions.get(worldId) }),
  })
  revisions.set(worldId, value.revision)
  return value
}

export interface ActionRequest {
  requestId: string
  expectedRevision: number
}

export async function sendAction(worldId: string, action: Action, requestInfo?: ActionRequest): Promise<TurnResponse> {
  const cfg = getLocalLlmConfig()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cfg.apiKey.trim()) {
    headers['X-LLM-Key'] = cfg.apiKey.trim()
    if (cfg.baseUrl.trim()) headers['X-LLM-Base-URL'] = cfg.baseUrl.trim()
    if (cfg.model.trim()) headers['X-LLM-Model'] = cfg.model.trim()
  }
  const value = await request<TurnResponse>('/api/action', {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': requestInfo?.requestId ?? crypto.randomUUID() },
    body: JSON.stringify({ worldId, action, expectedRevision: requestInfo?.expectedRevision ?? revisions.get(worldId) }),
  })
  revisions.set(worldId, value.revision)
  return value
}

export async function resetGame(worldId: string): Promise<StateResponse> {
  const value = await request<StateResponse>('/api/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ worldId, expectedRevision: revisions.get(worldId) }),
  })
  revisions.set(worldId, value.revision)
  return value
}

export function fetchServerLlmStatus(): Promise<LlmConfigStatus> {
  return request<LlmConfigStatus>('/api/config')
}

export async function testLlmConfig(cfg: LocalLlmConfig): Promise<{ ok: boolean; message: string }> {
  const headers: Record<string, string> = {}
  if (cfg.apiKey.trim()) {
    headers['X-LLM-Key'] = cfg.apiKey.trim()
    headers['X-LLM-Base-URL'] = cfg.baseUrl.trim()
    headers['X-LLM-Model'] = cfg.model.trim()
  }
  await ensureSession()
  headers['X-Roleplay-Client'] = '1'
  headers['X-Roleplay-Session'] = context
  const res = await fetch(`${API_BASE}/api/config/test`, { method: 'POST', headers, credentials: 'same-origin' })
  return res.json()
}

interface LocalTtsConfig { apiKey: string; defaultVoiceId: string; autoPlayNpc: boolean; npcVoices: Record<string, string> }
function getLocalTtsConfig(): LocalTtsConfig {
  try { return { apiKey: '', defaultVoiceId: 'voc_u3nxkd5578wc', autoPlayNpc: true, npcVoices: {}, ...JSON.parse(sessionStorage.getItem('roleplay_tts') || '{}') } }
  catch { return { apiKey: '', defaultVoiceId: 'voc_u3nxkd5578wc', autoPlayNpc: true, npcVoices: {} } }
}
function ttsHeaders() {
  const cfg = getLocalTtsConfig()
  return { 'X-TTS-Key': cfg.apiKey, 'X-TTS-Voice': cfg.defaultVoiceId, 'X-Roleplay-Client': '1', 'X-Roleplay-Session': context }
}
export async function fetchTtsConfig(): Promise<TtsConfigStatus> {
  const cfg = getLocalTtsConfig()
  const status = await request<TtsConfigStatus>('/api/tts/config', { headers: ttsHeaders() })
  return { ...status, autoPlayNpc: cfg.autoPlayNpc, npcVoices: cfg.npcVoices, defaultVoiceId: cfg.defaultVoiceId }
}
export async function saveTtsConfig(config: Partial<LocalTtsConfig>): Promise<TtsConfigStatus> {
  const merged = { ...getLocalTtsConfig(), ...config }
  if (config.apiKey === undefined) merged.apiKey = getLocalTtsConfig().apiKey
  sessionStorage.setItem('roleplay_tts', JSON.stringify(merged))
  return fetchTtsConfig()
}
export function fetchBreezeVoices(): Promise<{ voices: Array<{ voice_id: string; name: string }> }> {
  return request('/api/tts/voices', { headers: ttsHeaders() })
}

export async function fetchNpcSpeechAudio(params: {
  text: string
  npcId?: string
  voiceId?: string
}): Promise<Blob> {
  await ensureSession()
  const cfg = getLocalTtsConfig()
  const res = await fetch(`${API_BASE}/api/tts/speak`, {
    credentials: 'same-origin',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...ttsHeaders() },
    body: JSON.stringify({ ...params, voiceId: params.voiceId || (params.npcId && cfg.npcVoices[params.npcId]) || cfg.defaultVoiceId }),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `语音合成失败（${res.status}）`)
  }
  return res.blob()
}
