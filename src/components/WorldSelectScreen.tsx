import { useState } from 'react'
import { Play, User, X } from 'lucide-react'
import type { GameState, World, WorldMeta } from '../../server/types'
import LeftNavSidebar from './world-select/LeftNavSidebar'
import WorldCarousel from './world-select/WorldCarousel'
import WorldDetailPanel from './world-select/WorldDetailPanel'

interface Props {
  worlds: WorldMeta[]
  activeWorldId: string
  world: World
  state: GameState
  busy: boolean
  onSelectWorld: (worldId: string) => void
  onEnterGame: () => void
  onResetAndEnter: () => void
}

export default function WorldSelectScreen({
  worlds,
  activeWorldId,
  world,
  state,
  busy,
  onSelectWorld,
  onEnterGame,
  onResetAndEnter,
}: Props) {
  const [modal, setModal] = useState<'help' | 'settings' | null>(null)
  const [offset, setOffset] = useState(0)

  const bgUrl = world.visual?.background || '/manor-bg.jpg'
  const visibleCount = 3
  const maxOffset = Math.max(0, worlds.length - visibleCount)

  function stepCarousel(dir: -1 | 1) {
    if (worlds.length === 0) return
    const idx = worlds.findIndex((w) => w.id === activeWorldId)
    const nextIdx = (idx + dir + worlds.length) % worlds.length
    onSelectWorld(worlds[nextIdx].id)
    if (nextIdx < offset) setOffset(nextIdx)
    else if (nextIdx >= offset + visibleCount) setOffset(Math.min(maxOffset, nextIdx - visibleCount + 1))
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#161a36] text-white select-none">
      {/* Full-Bleed Atmospheric Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center brightness-125 contrast-95 saturate-110 transition-all duration-700"
        style={{ backgroundImage: `url('${bgUrl}')` }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#181d42]/65 via-[#252b5c]/25 to-[#181d42]/50" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#131736]/60 via-transparent to-[#181d42]/30" />

      {/* Left Curved Navigation Region (~16%-18% viewport width) */}
      <LeftNavSidebar turn={state.turn} onEnterGame={onEnterGame} onOpenModal={setModal} />

      {/* Right Main Content Region (remaining width) */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col px-[clamp(1rem,2.4vw,2.5rem)] py-[clamp(0.75rem,2vh,1.25rem)]">
        {/* Top Row: User Level Pill */}
        <div className="mb-2 flex shrink-0 justify-end">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1e2452]/45 py-1 pl-1.5 pr-3.5 text-xs backdrop-blur-xl">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#e0e7ff] to-[#a5b4fc] text-[#1e1b4b]">
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="font-medium text-white">Lv.{Math.max(1, Math.floor(state.turn / 3) + 1)}</span>
          </div>
        </div>

        {/* Main 60% Carousel + 35% Detail Panel Grid */}
        <div className="grid min-h-0 flex-1 grid-cols-1 items-center gap-6 overflow-y-auto lg:grid-cols-[minmax(0,60%)_minmax(0,35%)] lg:justify-between lg:gap-0 lg:overflow-hidden">
          <WorldCarousel
            worlds={worlds}
            activeWorldId={activeWorldId}
            offset={offset}
            onSelectWorld={onSelectWorld}
            onStep={stepCarousel}
          />

          <WorldDetailPanel
            world={world}
            state={state}
            busy={busy}
            onEnterGame={onEnterGame}
            onResetAndEnter={onResetAndEnter}
          />
        </div>

        {/* Mobile Bottom Enter Button */}
        <div className="mt-3 shrink-0 lg:hidden">
          <button
            type="button"
            disabled={busy}
            onClick={onEnterGame}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#b4c0ff] to-[#fde6c4] text-sm font-semibold text-[#171923] shadow-xl"
          >
            <Play className="h-4 w-4 fill-current" />
            进入《{world.title}》
          </button>
        </div>
      </main>

      {/* Help / Settings Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/20 bg-[#1e234a]/90 p-6 text-white shadow-2xl backdrop-blur-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">{modal === 'help' ? '游玩指南' : '系统设置'}</h3>
              <button type="button" onClick={() => setModal(null)} className="rounded p-1 text-white/60 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            {modal === 'help' ? (
              <ul className="space-y-2 text-xs leading-relaxed text-white/85">
                <li>• 点击沙盒地图上的相邻房间即可移动并点亮迷雾。</li>
                <li>• 点击当前房间的物件或角色进行调查与对话。</li>
                <li>• 将随身行囊里的道具拖拽到地图物件或角色身上即可使用。</li>
                <li>• 也可以在右下角直接输入任意自由行动或对话。</li>
              </ul>
            ) : (
              <p className="text-xs leading-relaxed text-white/80">
                当前为空间沙盒第一阶段（MVP），游戏进度自动保存至本地 SQLite 数据库。第二阶段将在此接入实时语音与动态立绘。
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
