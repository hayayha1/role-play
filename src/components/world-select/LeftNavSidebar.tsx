import { BookOpen, Cat, Compass, HelpCircle, Settings, Sparkles } from 'lucide-react'

interface Props {
  turn: number
  onEnterGame: () => void
  onOpenModal: (modal: 'help' | 'settings') => void
}

export default function LeftNavSidebar({ turn, onEnterGame, onOpenModal }: Props) {
  return (
    <aside className="relative z-10 hidden h-full w-[clamp(215px,17vw,275px)] shrink-0 md:block">
      {/* Adaptive SVG ClipPath in objectBoundingBox (0..1) so it scales to any screen height without distortion */}
      <svg width="0" height="0" className="absolute">
        <defs>
          <clipPath id="sidebar-bezier-clip" clipPathUnits="objectBoundingBox">
            <path d="M 0,0 L 1,0 C 0.84,0.22 0.80,0.48 0.85,0.72 C 0.88,0.85 0.94,0.94 1,1 L 0,1 Z" />
          </clipPath>
        </defs>
      </svg>

      {/* Frosted-Glass Clipped Surface */}
      <div
        className="relative flex h-full w-full flex-col bg-[#161a3d]/45 py-6 pl-5 pr-[18%] backdrop-blur-2xl"
        style={{ clipPath: 'url(#sidebar-bezier-clip)' }}
      >
        {/* Brand */}
        <div className="mb-10 flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#c7d2fe] to-[#818cf8] text-[#1e1b4b] shadow-[0_0_16px_rgba(165,180,252,0.5)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-wide text-white">AI Roleplay</div>
            <div className="truncate text-[10px] text-white/60">Step into another world</div>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex flex-col gap-2.5">
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-full border border-white/25 bg-gradient-to-r from-[#818cf8]/45 to-[#6366f1]/15 px-3 py-2.5 text-[13px] font-medium text-white shadow-[0_0_20px_rgba(129,140,248,0.3)]"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[#1e1b4b]">
              <Compass className="h-3.5 w-3.5" />
            </span>
            <span className="truncate">世界选择</span>
          </button>

          <button
            type="button"
            onClick={onEnterGame}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-white/65" />
            <span className="truncate">我的故事</span>
            {turn > 0 && (
              <span className="ml-auto rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] text-white">
                {turn}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('settings')}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            <Settings className="h-4 w-4 shrink-0 text-white/65" />
            <span className="truncate">设置</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('help')}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            <HelpCircle className="h-4 w-4 shrink-0 text-white/65" />
            <span className="truncate">帮助</span>
          </button>
        </nav>

        {/* Bottom Mascot Card (safely inside the curve) */}
        <div className="mt-auto pt-4">
          <div className="-rotate-2 rounded-2xl border border-white/20 bg-white/10 p-3.5 text-center shadow-lg backdrop-blur-md">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-gradient-to-b from-white/30 to-white/10 text-[#fde68a]">
              <Cat className="h-5 w-5" />
            </div>
            <p className="text-[11px] leading-relaxed text-white/90">
              准备好了吗？
              <br />
              开启你的新故事吧~
            </p>
          </div>
        </div>
      </div>

      {/* Adaptive Purple Curve Stroke Overlay */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <path
          d="M 100,0 C 84,22 80,48 85,72 C 88,85 94,94 100,100"
          fill="none"
          stroke="rgba(196, 181, 253, 0.38)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </aside>
  )
}
