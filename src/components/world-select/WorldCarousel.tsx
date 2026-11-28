import { Check, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import type { WorldMeta } from '../../../server/types'

interface Props {
  worlds: WorldMeta[]
  activeWorldId: string
  offset: number
  onSelectWorld: (worldId: string) => void
  onStep: (dir: -1 | 1) => void
}

export default function WorldCarousel({ worlds, activeWorldId, offset, onSelectWorld, onStep }: Props) {
  const visibleCount = 3
  const visibleWorlds = worlds.slice(offset, offset + visibleCount)

  return (
    <section className="flex min-w-0 flex-col justify-center">
      {/* Header */}
      <div className="mb-[clamp(1rem,2.2vh,1.75rem)] pl-11 pr-6">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-5 w-5 shrink-0 text-[#fde68a] drop-shadow" />
          <h1 className="text-[clamp(1.35rem,2vw,1.95rem)] font-bold tracking-wide text-white drop-shadow-sm">
            选择你的世界
          </h1>
          <div className="ml-3 hidden h-px flex-1 bg-gradient-to-r from-[#fde68a]/60 via-white/20 to-transparent sm:block" />
        </div>
        <p className="mt-1 pl-7 text-xs text-white/75 sm:text-sm">每个世界，都是一段全新的冒险</p>
      </div>

      {/* 3-Card Row with Side Arrows */}
      <div className="flex items-center gap-[clamp(0.5rem,1vw,1rem)]">
        <button
          type="button"
          onClick={() => onStep(-1)}
          aria-label="上一个世界"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#1b2048]/45 text-white/85 backdrop-blur-md transition hover:border-white/50 hover:bg-[#1b2048]/75 hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="grid flex-1 grid-cols-1 gap-[clamp(0.75rem,1.4vw,1.25rem)] sm:grid-cols-3">
          {visibleWorlds.map((item) => {
            const selected = item.id === activeWorldId
            const thumbBg = item.background || '/manor-bg.jpg'
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWorld(item.id)}
                className={`group relative flex aspect-[3/5] w-full flex-col justify-end overflow-hidden rounded-[18px] text-left transition-all duration-300 ${
                  selected
                    ? 'scale-[1.03] border-2 border-[#e0e7ff] shadow-[0_0_32px_rgba(199,210,254,0.58)]'
                    : 'border border-white/20 opacity-90 hover:scale-[1.01] hover:border-white/45 hover:opacity-100'
                }`}
              >
                <div
                  className="absolute inset-0 bg-cover bg-center brightness-110 transition-transform duration-500 group-hover:scale-105"
                  style={{ backgroundImage: `url('${thumbBg}')` }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0f26]/95 via-[#0c0f26]/35 to-transparent" />

                {selected && (
                  <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#fef3c7] text-[#1e1b4b] shadow-md">
                    <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                  </span>
                )}

                <div className="relative p-3.5 text-center xl:p-4">
                  <h2 className="text-[clamp(1rem,1.2vw,1.25rem)] font-bold tracking-wide text-white drop-shadow">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-[11px] font-medium text-[#c7d2fe]">
                    {item.tags.slice(0, 3).join(' · ')}
                  </p>
                  <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-white/80">{item.intro}</p>
                </div>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => onStep(1)}
          aria-label="下一个世界"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#1b2048]/45 text-white/85 backdrop-blur-md transition hover:border-white/50 hover:bg-[#1b2048]/75 hover:text-white"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  )
}
