import { useState, type DragEvent } from 'react'
import { Eye, Moon, Sparkles, User } from 'lucide-react'
import type { GameState, World } from '../../server/types'
import { npcsInRoom, visibleObjects } from './helpers'
import ItemIcon from './ItemIcon'

interface Props {
  world: World
  state: GameState
  draggingItem: string | null
  busy: boolean
  onInspect: (targetId: string) => void
  onTalk: (npcId: string) => void
  onUseItem: (itemId: string, targetId: string) => void
}

export default function RoomPanel({ world, state, draggingItem, busy, onInspect, onTalk, onUseItem }: Props) {
  const [hover, setHover] = useState<string | null>(null)
  const room = world.rooms.find((r) => r.id === state.roomId)!
  const objects = visibleObjects(world, state)
  const npcs = npcsInRoom(world, state)
  const dark = room.dark && !!room.lightItem && !state.inventory.includes(room.lightItem)

  function dropProps(targetId: string) {
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault()
        setHover(targetId)
      },
      onDragLeave: () => setHover((t) => (t === targetId ? null : t)),
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        setHover(null)
        const itemId = e.dataTransfer.getData('text/plain')
        if (itemId) onUseItem(itemId, targetId)
      },
    }
  }

  const chipClass = (id: string) =>
    `inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
      hover === id
        ? 'border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]'
        : draggingItem
          ? 'border-dashed border-[var(--brass)]/60 bg-[var(--bg-elevated)] text-[var(--text-primary)]'
          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
    } ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`

  return (
    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-panel)] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--brass)]" />
          <span className="dossier-label">SCENE INTERACTABLES · 场景交互</span>
          {dark && (
            <span className="inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
              <Moon className="h-2.5 w-2.5" />
              黑暗区域
            </span>
          )}
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] transition hover:text-[var(--brass)] disabled:opacity-40"
          disabled={busy}
          onClick={() => onInspect('room')}
        >
          <Eye className="h-3 w-3" />
          环顾四周
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {objects.map((obj) => (
          <button key={obj.id} type="button" className={chipClass(obj.id)} onClick={() => onInspect(obj.id)} {...dropProps(obj.id)}>
            <ItemIcon id={obj.id} className="h-3.5 w-3.5 text-[var(--brass)]" />
            <span>{obj.name}</span>
          </button>
        ))}

        {npcs.map((npc) => (
          <button key={npc.id} type="button" className={chipClass(npc.id)} onClick={() => onTalk(npc.id)} {...dropProps(npc.id)}>
            <User className="h-3.5 w-3.5 text-[var(--teal)]" />
            <span>{npc.name}</span>
          </button>
        ))}

        {objects.length === 0 && npcs.length === 0 && (
          <span className="text-xs text-[var(--text-muted)]">此处暂无可交互目标。</span>
        )}
      </div>

      {draggingItem && (
        <p className="mt-2 text-[11px] text-[var(--brass)]">
          将「{world.items[draggingItem]?.name}」拖放至上方目标以使用
        </p>
      )}
    </div>
  )
}
