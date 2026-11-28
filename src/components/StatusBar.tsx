import { Brain, Heart, User } from 'lucide-react'
import type { GameState, World } from '../../server/types'
import { EMOTION_LABEL } from '../../server/types'
import { npcsInRoom } from './helpers'

interface Props {
  world: World
  state: GameState
}

export default function StatusBar({ world, state }: Props) {
  const npcs = npcsInRoom(world, state)
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]/70 px-5 py-2.5">
      {/* Left: HP & SAN Gauges */}
      <div className="flex flex-wrap items-center gap-5">
        <div className="flex items-center gap-2">
          <Heart className="h-3.5 w-3.5 text-[var(--crimson)]" />
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
            {world.stats?.hp?.label ?? 'HP'}
          </span>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[var(--crimson)] transition-all duration-500"
              style={{ width: `${state.hp}%` }}
            />
          </div>
          <span className="font-mono-tech text-xs text-[var(--text-primary)]">{state.hp}</span>
        </div>

        <div className="flex items-center gap-2">
          <Brain className="h-3.5 w-3.5 text-[var(--teal)]" />
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
            {world.stats?.san?.label ?? 'SAN'}
          </span>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[var(--teal)] transition-all duration-500"
              style={{ width: `${state.san}%` }}
            />
          </div>
          <span className="font-mono-tech text-xs text-[var(--text-primary)]">{state.san}</span>
        </div>
      </div>

      {/* Right: Present NPCs */}
      <div className="flex flex-wrap items-center gap-2">
        {npcs.length === 0 ? (
          <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">SOLO · 当前无人</span>
        ) : (
          npcs.map((npc) => (
            <div
              key={npc.id}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs"
            >
              <User className="h-3 w-3 text-[var(--brass)]" />
              <span className="font-medium text-[var(--text-primary)]">{npc.name}</span>
              <span className="text-[11px] text-[var(--text-muted)]">{EMOTION_LABEL[state.npcs[npc.id].emotion]}</span>
              <span className="font-mono-tech text-[11px] text-[var(--brass)]">
                ♥ {state.npcs[npc.id].affinity}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
