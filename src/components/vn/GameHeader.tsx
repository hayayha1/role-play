import { ChevronDown } from 'lucide-react'
import type { World } from '../../../server/types'

interface Props {
  world: World
  locationName: string
  turn: number
  onBackToWorlds: () => void
}

export default function GameHeader({ world, locationName, turn, onBackToWorlds }: Props) {
  const thumb = world.visual?.background || '/backgrounds/teahouse.png'
  const chapter = Math.max(1, Math.floor(turn / 2) + 1)

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center px-2 pt-2 sm:px-4">
      <button
        type="button"
        onClick={onBackToWorlds}
        className="group flex min-w-0 items-center gap-3 text-left"
        title="点击返回世界选择"
      >
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/30 shadow-md">
          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${thumb}')` }} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold tracking-wide text-white group-hover:text-[#FDE68A]">
              {world.title}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/60" />
          </div>
          <div className="truncate text-[11px] text-white/65">
            与她的故事 · 第 {chapter} 章 · {locationName}
          </div>
        </div>
      </button>
    </header>
  )
}
