import { ChevronRight, MapPin, Play, RotateCcw, Sparkles, User } from 'lucide-react'
import type { GameState, World } from '../../../server/types'

interface Props {
  world: World
  state: GameState
  busy: boolean
  onEnterGame: () => void
  onResetAndEnter: () => void
}

export default function WorldDetailPanel({ world, state, busy, onEnterGame, onResetAndEnter }: Props) {
  const bgUrl = world.visual?.cover || world.visual?.background || '/manor-bg.jpg'

  return (
    <section className="hidden h-[81vh] flex-col overflow-hidden rounded-[22px] border border-white/15 bg-[#121216]/80 shadow-[0_20px_60px_rgba(0,0,0,0.45)] backdrop-blur-2xl lg:flex">
      {/* Top Cover Image (~35% of panel height) */}
      <div className="relative h-[35%] shrink-0 overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center brightness-110"
          style={{ backgroundImage: `url('${bgUrl}')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121216] via-[#121216]/25 to-transparent" />
      </div>

      {/* Bottom Details & CTA (~65% of panel height) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-5 pt-1 text-center">
        <h2 className="text-[clamp(1.25rem,1.65vw,1.6rem)] font-bold tracking-wide text-white">{world.title}</h2>
        <p className="mt-1 text-xs text-white/65">— 新的空间沙盒，正在等待你的探索 —</p>

        {/* Tags */}
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {(world.tags ?? []).slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-white/20 bg-white/15 px-2.5 py-0.5 text-[11px] text-white"
            >
              {tag}
            </span>
          ))}
        </div>

        {/* Intro */}
        <p className="mt-3.5 text-left text-xs leading-relaxed text-white/85">{world.intro}</p>

        <div className="my-3.5 h-px bg-white/15" />

        {/* World Features */}
        <div className="space-y-2 text-left">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#fde68a]">
            <Sparkles className="h-3.5 w-3.5" />
            世界特色
          </div>
          <div className="flex items-center gap-2 text-xs text-white/85">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-white/70" />
            <span>{world.rooms.length} 个互联探索区域（含迷雾与机关）</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/85">
            <User className="h-3.5 w-3.5 shrink-0 text-white/70" />
            <span className="truncate">角色：{world.npcs.map((n) => n.name).join('、')}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/85">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#fde68a]" />
              <span>自由行动、物品使用与 AI 实时推演</span>
          </div>
        </div>

        {/* Enter CTA */}
        <div className="mt-auto pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={onEnterGame}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#d4d4d8] via-[#f4f4f5] to-white text-sm font-semibold text-[#171923] shadow-[0_8px_28px_rgba(255,255,255,0.12)] transition hover:brightness-105 disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            {state.turn > 0 ? `继续冒险 · 第 ${state.turn} 回合` : '进入世界'}
            <ChevronRight className="h-4 w-4" />
          </button>

          {state.turn > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onResetAndEnter}
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-white/65 transition hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              清除进度重新开始
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
