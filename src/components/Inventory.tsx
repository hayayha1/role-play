import { useState } from 'react'
import { Backpack, GripVertical } from 'lucide-react'
import type { GameState, World } from '../../server/types'
import ItemIcon from './ItemIcon'

interface Props {
  world: World
  state: GameState
  onDragStart: (itemId: string | null) => void
}

export default function Inventory({ world, state, onDragStart }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const selectedItem = selected ? world.items[selected] : null

  return (
    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-panel)] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Backpack className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="dossier-label">FIELD PACK · 随身行囊</span>
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">拖拽至地图或物件使用</span>
      </div>

      <div className="flex min-h-8 flex-wrap gap-1.5">
        {state.inventory.length === 0 && <span className="text-xs text-[var(--text-muted)]">行囊空空如也……</span>}
        {state.inventory.map((id) => {
          const item = world.items[id]
          if (!item) return null
          const isSelected = selected === id
          return (
            <div
              key={id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', id)
                e.dataTransfer.effectAllowed = 'move'
                onDragStart(id)
              }}
              onDragEnd={() => onDragStart(null)}
              onClick={() => setSelected(isSelected ? null : id)}
              className={`inline-flex cursor-grab items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors active:cursor-grabbing ${
                isSelected
                  ? 'border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-inset)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
              title="拖拽使用 / 点击查看"
            >
              <GripVertical className="h-3 w-3 text-[var(--text-muted)]" />
              <ItemIcon id={id} className="h-3.5 w-3.5 text-[var(--brass)]" />
              <span>{item.name}</span>
            </div>
          )
        })}
      </div>

      {selectedItem && selected && (
        <div className="surface-inset mt-2.5 flex items-start gap-2 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          <ItemIcon id={selected} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brass)]" />
          <div>
            <span className="font-semibold text-[var(--text-primary)]">{selectedItem.name}：</span>
            {selectedItem.description}
          </div>
        </div>
      )}
    </div>
  )
}
