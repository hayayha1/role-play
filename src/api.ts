import type { Action, StateResponse, TurnResponse, WorldMeta } from '../server/types'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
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
  return request<TurnResponse>('/api/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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