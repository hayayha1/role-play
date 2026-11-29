import type { Action, LogEntry } from '../../server/types'

/** Delivery metadata exists only in the current browser, never in a saved turn. */
export interface ChatEntry extends LogEntry {
  deliveryState?: 'sending' | 'failed' | 'rejected'
  requestId?: string
  expectedRevision?: number
  action?: Action
}

export function reconcilePlayerMessage(logs: ChatEntry[], localId: number, received: LogEntry[]): ChatEntry[] {
  const confirmed = received.some((log) => log.kind === 'player')
  return [
    ...logs.flatMap((log): ChatEntry[] => log.id !== localId ? [log] : confirmed ? [] : [{ ...log, deliveryState: 'rejected' }]),
    ...received,
  ]
}

/** Legacy quoted replies may contain stage directions between spoken lines. */
export function splitNpcMessage(text: string): { kind: 'speech' | 'narration'; text: string }[] {
  const trimmed = text.trim()
  if (!/^[「『“]/.test(trimmed)) return [{ kind: 'speech', text }]
  const quotes = [...trimmed.matchAll(/「[^」]*」|『[^』]*』|“[^”]*”/g)]
  if (!quotes.length || quotes[0].index !== 0) return [{ kind: 'speech', text }]
  const parts: { kind: 'speech' | 'narration'; text: string }[] = []
  let cursor = 0
  for (const quote of quotes) {
    const direction = trimmed.slice(cursor, quote.index).trim()
    if (direction) parts.push({ kind: 'narration', text: direction })
    parts.push({ kind: 'speech', text: quote[0] })
    cursor = quote.index! + quote[0].length
  }
  const rest = trimmed.slice(cursor).trim()
  if (rest) parts.push({ kind: 'narration', text: rest })
  // A quoted word at the start of a normal sentence is still spoken dialogue.
  const directions = parts.filter((part) => part.kind === 'narration')
  if (directions.length && !directions.some((part) => /(抬眼|抬眸|垂眸|低头|点头|摇头|微笑|轻笑|叹息|望向|看向|看着|转身|起身|停顿|端起|拿起|放下|烛影|烛火|雨声|目光|眼底|神情|声音|语气|唇角)/.test(part.text))) {
    return [{ kind: 'speech', text }]
  }
  return parts
}
