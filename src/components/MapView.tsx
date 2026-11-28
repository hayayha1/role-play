import { useState, type DragEvent } from 'react'
import { Lock, User } from 'lucide-react'
import type { GameState, World } from '../../server/types'
import { visibleObjects } from './helpers'
import ItemIcon from './ItemIcon'

interface Props {
  world: World
  state: GameState
  draggingItem: string | null
  onMove: (roomId: string) => void
  onInspect: (targetId: string) => void
  onTalk: (npcId: string) => void
  onUseItem: (itemId: string, targetId: string) => void
}

export default function MapView({ world, state, draggingItem, onMove, onInspect, onTalk, onUseItem }: Props) {
  const [hoverTarget, setHoverTarget] = useState<string | null>(null)
  const here = world.rooms.find((r) => r.id === state.roomId)!
  const accent = world.theme.accent
  const objects = visibleObjects(world, state)

  const edges: { a: string; b: string }[] = []
  for (const room of world.rooms) {
    for (const adj of room.adjacent) {
      if (room.id < adj) edges.push({ a: room.id, b: adj })
    }
  }

  function dropProps(targetId: string) {
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault()
        setHoverTarget(targetId)
      },
      onDragLeave: () => setHoverTarget((t) => (t === targetId ? null : t)),
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        setHoverTarget(null)
        const itemId = e.dataTransfer.getData('text/plain')
        if (itemId) onUseItem(itemId, targetId)
      },
    }
  }

  return (
    <div className="bg-dot-matrix relative h-full w-full overflow-hidden bg-[var(--bg-inset)]">
      <div className="pointer-events-none absolute left-3.5 top-2.5 z-10 flex items-center gap-2">
        <span className="dossier-label">TACTICAL FLOORPLAN</span>
      </div>

      <div className="pointer-events-none absolute right-3.5 top-2.5 z-10 flex items-center gap-3 text-[10px] text-[var(--text-muted)]">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[var(--brass)]" />
          当前
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm border border-[var(--teal)]" />
          可达
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm border border-dashed border-white/20" />
          迷雾
        </span>
      </div>

      <svg viewBox="0 0 700 340" className="h-full w-full select-none" role="img" aria-label="空间沙盒平面图">
        {edges.map(({ a, b }) => {
          const ra = world.rooms.find((r) => r.id === a)!
          const rb = world.rooms.find((r) => r.id === b)!
          const lit = state.revealed.includes(a) && state.revealed.includes(b)
          const lockedEdge =
            (ra.locked && !state.flags['unlocked_' + ra.id]) ||
            (rb.locked && !state.flags['unlocked_' + rb.id])
          const mx = (ra.x + rb.x) / 2
          const my = (ra.y + rb.y) / 2

          return (
            <g key={`${a}-${b}`}>
              <line
                x1={ra.x}
                y1={ra.y}
                x2={rb.x}
                y2={rb.y}
                stroke={lit ? `${accent}59` : 'rgba(255, 255, 255, 0.08)'}
                strokeWidth={lit ? 1.8 : 1.2}
                strokeDasharray={lit ? undefined : '4 4'}
              />
              {lockedEdge && (
                <g transform={`translate(${mx},${my})`}>
                  <circle r={11} fill="#0d1014" stroke="#e06c75" strokeWidth={1.2} />
                  <foreignObject x={-6} y={-6} width={12} height={12}>
                    <div className="flex h-full w-full items-center justify-center text-[#e06c75]">
                      <Lock className="h-2.5 w-2.5" />
                    </div>
                  </foreignObject>
                </g>
              )}
            </g>
          )
        })}

        {world.rooms.map((room) => {
          const revealed = state.revealed.includes(room.id)
          const current = room.id === state.roomId
          const locked = room.locked && !state.flags['unlocked_' + room.id]
          const movable = revealed && !current && here.adjacent.includes(room.id)
          const npcs = world.npcs.filter((n) => state.npcs[n.id]?.roomId === room.id)

          return (
            <g
              key={room.id}
              transform={`translate(${room.x},${room.y})`}
              className={movable ? 'cursor-pointer' : undefined}
              onClick={movable ? () => onMove(room.id) : undefined}
            >
              <title>
                {revealed ? `${room.name}${locked ? '（上锁）' : ''}${movable ? ' · 点击移动' : ''}` : '未探索区域'}
              </title>

              {current && (
                <rect
                  x={-55}
                  y={-31}
                  width={110}
                  height={62}
                  rx={11}
                  fill="none"
                  stroke={accent}
                  strokeWidth={1}
                  opacity={0.4}
                />
              )}

              <rect
                x={-50}
                y={-26}
                width={100}
                height={52}
                rx={7}
                fill={current ? '#1f1b14' : revealed ? '#141820' : '#0f1217'}
                stroke={current ? accent : locked ? '#e06c75' : movable ? '#56b6c2' : revealed ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.08)'}
                strokeWidth={current ? 1.75 : 1.1}
                strokeDasharray={!revealed ? '4 3' : undefined}
              />

              {revealed ? (
                <>
                  <text
                    textAnchor="middle"
                    y={npcs.length > 0 || locked ? -4 : 4}
                    fill={current ? accent : '#ece9e2'}
                    fontSize={12.5}
                    fontWeight={current ? 600 : 500}
                  >
                    {room.name}
                  </text>

                  {current && <circle cx={-38} cy={-14} r={3.5} fill={accent} />}

                  <g transform="translate(0, 13)">
                    {locked && (
                      <foreignObject x={-7} y={-7} width={14} height={14}>
                        <div className="flex h-full w-full items-center justify-center text-[#e06c75]">
                          <Lock className="h-3 w-3" />
                        </div>
                      </foreignObject>
                    )}
                    {!locked &&
                      npcs.map((n, i) => (
                        <g
                          key={n.id}
                          transform={`translate(${(i - (npcs.length - 1) / 2) * 24}, 0)`}
                          className={current ? 'cursor-pointer' : undefined}
                          onClick={
                            current
                              ? (e) => {
                                  e.stopPropagation()
                                  onTalk(n.id)
                                }
                              : undefined
                          }
                          {...(current ? dropProps(n.id) : {})}
                        >
                          <title>{n.name}（点击对话）</title>
                          <circle
                            r={9}
                            fill="#0d1014"
                            stroke={hoverTarget === n.id ? accent : '#56b6c2'}
                            strokeWidth={1.2}
                          />
                          <foreignObject x={-6} y={-6} width={12} height={12}>
                            <div className="flex h-full w-full items-center justify-center text-[#56b6c2]">
                              <User className="h-2.5 w-2.5" />
                            </div>
                          </foreignObject>
                        </g>
                      ))}
                  </g>
                </>
              ) : (
                <text
                  textAnchor="middle"
                  y={4}
                  fill="rgba(255,255,255,0.22)"
                  fontSize={11}
                  fontFamily="JetBrains Mono, monospace"
                  letterSpacing={2}
                >
                  ???
                </text>
              )}
            </g>
          )
        })}

        {objects.map((obj, i) => {
          const x = here.x + (i - (objects.length - 1) / 2) * 34
          const y = here.y + 44
          const hovered = hoverTarget === obj.id
          return (
            <g
              key={obj.id}
              transform={`translate(${x},${y})`}
              className="cursor-pointer"
              onClick={() => onInspect(obj.id)}
              {...dropProps(obj.id)}
            >
              <title>{obj.name}（点击调查{draggingItem ? '，或拖物品到此使用' : ''}）</title>
              <circle
                r={13}
                fill="#111419"
                stroke={hovered || draggingItem ? accent : 'rgba(255,255,255,0.25)'}
                strokeWidth={hovered ? 2 : 1.2}
                strokeDasharray={draggingItem && !hovered ? '3 2' : undefined}
              />
              <foreignObject x={-8} y={-8} width={16} height={16}>
                <div className="flex h-full w-full items-center justify-center text-[#ece9e2]">
                  <ItemIcon id={obj.id} className="h-3.5 w-3.5" />
                </div>
              </foreignObject>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
