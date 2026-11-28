import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Dices, Eye, MessageSquare, Sparkles, User } from 'lucide-react'
import type { Action, Emotion, GameState, LogEntry, World } from '../../server/types'
import { EMOTION_LABEL } from '../../server/types'
import { npcsInRoom, visibleObjects } from './helpers'

interface Props {
  world: World
  state: GameState
  logs: LogEntry[]
  busy: boolean
  onAction: (action: Action) => void
}

const EMOTION_BADGE: Record<Emotion, string> = {
  neutral: 'bg-white/8 text-[var(--text-secondary)]',
  happy: 'bg-[#7ec699]/15 text-[#7ec699]',
  angry: 'bg-[#e06c75]/15 text-[#e06c75]',
  nervous: 'bg-[#e2b86b]/15 text-[#e2b86b]',
  surprised: 'bg-[#56b6c2]/15 text-[#56b6c2]',
}

function LogItem({ world, log }: { world: World; log: LogEntry }) {
  if (log.kind === 'system') {
    return (
      <div className="animate-fade-up my-4 flex items-center gap-3 text-xs text-[var(--text-muted)]">
        <span className="h-px flex-1 bg-[var(--border-hairline)]" />
        <span className="max-w-md text-center italic leading-relaxed">{log.text}</span>
        <span className="h-px flex-1 bg-[var(--border-hairline)]" />
      </div>
    )
  }

  if (log.kind === 'player') {
    return (
      <div className="animate-fade-up my-3.5 flex justify-end">
        <div className="max-w-[80%] rounded-xl rounded-br-sm border border-[var(--brass)]/30 bg-[var(--brass-soft)] px-3.5 py-2 text-sm text-[var(--brass)]">
          ▸ {log.text}
        </div>
      </div>
    )
  }

  if (log.kind === 'dice') {
    const isFail = log.text.includes('失败')
    const isSuccess = log.text.includes('成功')
    const toneClass = isFail
      ? 'border-[var(--crimson)]/30 bg-[var(--crimson)]/10 text-[var(--crimson)]'
      : isSuccess
        ? 'border-[var(--sage)]/30 bg-[var(--sage)]/10 text-[var(--sage)]'
        : 'border-[var(--brass)]/30 bg-[var(--brass-soft)] text-[var(--brass)]'
    return (
      <div className="animate-fade-up my-3">
        <div className={`font-mono-tech inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${toneClass}`}>
          <Dices className="h-3.5 w-3.5 shrink-0" />
          <span>{log.text.replace(/^🎲\s*/, '')}</span>
        </div>
      </div>
    )
  }

  if (log.kind === 'npc' && log.npcId) {
    const npc = world.npcs.find((n) => n.id === log.npcId)
    const emotion = log.emotion ?? 'neutral'
    return (
      <div className="animate-fade-up surface-card my-4 p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--teal)]/15 text-[var(--teal)]">
              <User className="h-3.5 w-3.5" />
            </div>
            <span className="text-xs font-semibold text-[var(--text-primary)]">{npc?.name ?? log.npcId}</span>
          </div>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${EMOTION_BADGE[emotion]}`}>
            {EMOTION_LABEL[emotion]}
          </span>
        </div>
        <p className="text-[15.5px] leading-[1.85] text-[var(--text-primary)]">{log.text}</p>
      </div>
    )
  }

  return (
    <p className="animate-fade-up my-3.5 text-[16px] leading-[1.9] text-[var(--text-primary)]/95">
      {log.text}
    </p>
  )
}

interface QuickAction {
  kind: 'inspect' | 'talk'
  label: string
  action: Action
}

export default function StoryPanel({ world, state, logs, busy, onAction }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [mode, setMode] = useState<'act' | 'say'>('act')
  const npcs = npcsInRoom(world, state)
  const objects = visibleObjects(world, state)

  const quickActions = useMemo<QuickAction[]>(() => {
    const list: QuickAction[] = [{ kind: 'inspect', label: '环顾四周', action: { type: 'INSPECT', targetId: 'room' } }]
    for (const npc of npcs) {
      list.push({ kind: 'talk', label: `与${npc.name}交谈`, action: { type: 'TALK', npcId: npc.id } })
    }
    if (list.length < 3 && objects.length > 0) {
      list.push({
        kind: 'inspect',
        label: `查看${objects[0].name}`,
        action: { type: 'INSPECT', targetId: objects[0].id },
      })
    }
    return list.slice(0, 3)
  }, [npcs, objects])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [logs.length, busy])

  function submitFree() {
    const t = text.trim()
    if (!t || busy || state.ending) return
    const payload = mode === 'say' ? `我说：“${t}”` : t
    onAction({ type: 'FREE_ACTION', text: payload })
    setText('')
  }

  return (
    <div className="flex h-full flex-col">
      {/* Scrollable Narrative Stream */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8">
        <div className="mx-auto w-full max-w-[44rem]">
          {logs.map((log) => (
            <LogItem key={log.id} world={world} log={log} />
          ))}

          {busy && (
            <div className="my-4 flex items-center gap-2 text-xs text-[var(--brass)]">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              <span className="font-mono-tech">正在推演剧情……</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Command Dock */}
      <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-panel)]/70 px-5 py-3.5 sm:px-8">
        <div className="mx-auto w-full max-w-[44rem] space-y-2.5">
          {/* Horizontal Action Pills */}
          <div className="flex flex-wrap gap-2">
            {quickActions.map((qa) => (
              <button
                key={qa.label}
                type="button"
                disabled={busy || !!state.ending}
                onClick={() => onAction(qa.action)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--brass)]/60 hover:text-[var(--brass)] disabled:opacity-40"
              >
                {qa.kind === 'talk' ? <MessageSquare className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {qa.label}
              </button>
            ))}
          </div>

          {/* Unified Command Bar */}
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-inset)] p-1.5 focus-within:border-[var(--brass)]">
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'act' ? 'say' : 'act'))}
              className="shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--brass)] transition hover:border-[var(--brass)]/50"
              title="点击切换 行动 / 对话 模式"
            >
              {mode === 'act' ? '行动' : '对话'}
            </button>

            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitFree()}
              disabled={busy || !!state.ending}
              placeholder={mode === 'say' ? '输入你想对在场角色说的话……' : '输入自由行动，如：贴着墙悄悄走向铁门……'}
              className="min-w-0 flex-1 bg-transparent px-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-50"
            />

            <button
              type="button"
              onClick={submitFree}
              disabled={busy || !!state.ending || !text.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--brass)] text-[#0b0d10] transition hover:brightness-110 disabled:bg-white/10 disabled:text-[var(--text-muted)]"
              aria-label="发送"
            >
              <ArrowUp className="h-4 w-4 stroke-[2.25]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
