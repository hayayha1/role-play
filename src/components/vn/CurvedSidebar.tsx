import { HelpCircle, Home, Map, BookOpen, MessageCircleHeart, Settings, Sparkles } from 'lucide-react'
import MascotWidget from './MascotWidget'

export type SidebarTab = 'home' | 'chat' | 'explore' | 'journal' | 'settings' | 'help'

interface Props {
  activeTab: SidebarTab
  onSelectTab: (tab: SidebarTab) => void
}

const NAV_ITEMS: { id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'chat', label: '与她对话', icon: MessageCircleHeart },
  { id: 'explore', label: '世界探索', icon: Map },
  { id: 'journal', label: '任务与线索', icon: BookOpen },
  { id: 'settings', label: '设置', icon: Settings },
  { id: 'help', label: '帮助', icon: HelpCircle },
]

export default function CurvedSidebar({ activeTab, onSelectTab }: Props) {
  return (
    <aside className="relative z-20 hidden h-full w-[clamp(195px,14.5vw,235px)] shrink-0 md:block">
      {/* Adaptive SVG Bezier ClipPath */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <clipPath id="vn-sidebar-curve" clipPathUnits="objectBoundingBox">
            <path d="M 0,0 L 1,0 C 0.84,0.22 0.80,0.48 0.85,0.72 C 0.88,0.85 0.94,0.94 1,1 L 0,1 Z" />
          </clipPath>
        </defs>
      </svg>

      {/* Translucent Black Frosted Surface */}
      <div
        className="relative flex h-full w-full flex-col bg-black/55 py-5 pl-4 pr-[18%] backdrop-blur-2xl"
        style={{ clipPath: 'url(#vn-sidebar-curve)' }}
      >
        {/* Brand Logo */}
        <div className="mb-8 flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-[#FDE68A] shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-wide text-white">AI Roleplay</div>
            <div className="truncate text-[10px] text-white/55">Step into another world</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-col gap-1.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex items-center gap-2.5 rounded-full px-3 py-2.5 text-[13px] font-medium transition-all ${
                  active
                    ? 'vn-glow-pill text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                {active ? (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
                    <Icon className="h-3 w-3" />
                  </span>
                ) : (
                  <Icon className="h-4 w-4 shrink-0 text-white/60" />
                )}
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </nav>

        <MascotWidget />
      </div>

      {/* Subtle White/Neutral Edge Stroke */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <path
          d="M 100,0 C 84,22 80,48 85,72 C 88,85 94,94 100,100"
          fill="none"
          stroke="rgba(255, 255, 255, 0.22)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </aside>
  )
}
