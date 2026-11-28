import { Cat } from 'lucide-react'

export default function MascotWidget() {
  return (
    <div className="mt-auto pt-3">
      <div className="-rotate-2 rounded-2xl border border-[#E4C9FF]/25 bg-white/[0.08] p-3.5 text-center shadow-[0_8px_28px_rgba(12,15,40,0.3)] backdrop-blur-md">
        <div className="relative mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full border border-white/35 bg-gradient-to-b from-white/40 to-white/10 text-white shadow-[0_0_18px_rgba(228,201,255,0.45)]">
          <Cat className="h-6 w-6" />
          <span className="absolute -bottom-1 inset-x-1 h-1.5 rounded-full bg-[#B8A4FF]/50 blur-[2px]" />
        </div>
        <p className="text-[11px] leading-relaxed text-[#F4F0FF]/90">
          和她，一起
          <br />
          书写新的故事吧~ ♡
        </p>
      </div>
    </div>
  )
}
