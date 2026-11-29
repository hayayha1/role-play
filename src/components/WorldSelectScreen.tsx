import { useState } from 'react'
import { Play, User, X } from 'lucide-react'
import type { GameState, World, WorldMeta } from '../../server/types'
import LeftNavSidebar from './world-select/LeftNavSidebar'
import WorldCarousel from './world-select/WorldCarousel'
import WorldDetailPanel from './world-select/WorldDetailPanel'
import LlmSettingsForm from './LlmSettingsForm'
import TtsSettingsForm from './TtsSettingsForm'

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
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#09090c] text-white select-none">
      {/* Full-Bleed Atmospheric Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center brightness-75 saturate-75 transition-all duration-700"
        style={{ backgroundImage: `url('${bgUrl}')` }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-black/70" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090c]/90 via-black/10 to-black/40" />

      {/* Left Curved Navigation Region (~16%-18% viewport width) */}
      <LeftNavSidebar turn={state.turn} onEnterGame={onEnterGame} onOpenModal={setModal} />

      {/* Right Main Content Region (remaining width) */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col px-[clamp(1rem,2.4vw,2.5rem)] py-[clamp(0.75rem,2vh,1.25rem)]">
        {/* Top Row: User Level Pill */}
        <div className="mb-2 flex shrink-0 justify-end">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/55 py-1 pl-1.5 pr-3.5 text-xs backdrop-blur-xl">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#f4f4f5] to-[#a1a1aa] text-[#18181b]">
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
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#e4e4e7] to-white text-sm font-semibold text-[#171923] shadow-xl"
          >
            <Play className="h-4 w-4 fill-current" />
            进入《{world.title}》
          </button>
        </div>
      </main>

      {/* Help / Settings Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm">
          <div className="flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/20 bg-[#121216]/95 p-6 text-white shadow-2xl backdrop-blur-xl">
            <div className="mb-4 flex shrink-0 items-center justify-between">
              <h3 className="text-base font-bold">{modal === 'help' ? '游玩指南' : '系统设置'}</h3>
              <button type="button" onClick={() => setModal(null)} className="rounded p-1 text-white/60 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {modal === 'help' ? (
                <ul className="space-y-2 text-xs leading-relaxed text-white/85">
                  <li>• 进入世界后，点击推荐选项推进剧情，或打开「探索与背包」查看地点与物件。</li>
                  <li>• 点击当前场景中的调查、交谈或道具选项完成操作。</li>
                  <li>• 每回合自动保存；在设置中生成私密恢复码，可在其他设备找回进度。</li>
                  <li>• 也可以在右下角直接输入任意自由行动或对话。</li>
                </ul>
              ) : (
                <div className="space-y-3">
                  <LlmSettingsForm />
                  <TtsSettingsForm npcs={world.npcs} />
                  <p className="text-[11px] leading-relaxed text-white/65">
                    个人密钥由本站转发至所选服务商，不写入服务器存档。<a href="/privacy.html" target="_blank" rel="noreferrer" className="underline">隐私与存档说明</a>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
