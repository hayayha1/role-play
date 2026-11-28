import { Bookmark, RotateCcw } from 'lucide-react'

interface Props {
  disabled: boolean
  savedToast: boolean
  onRegenerate: () => void
  onSave: () => void
}

export default function GameControls({ disabled, savedToast, onRegenerate, onSave }: Props) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={onRegenerate}
        title="重新生成回复"
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-medium text-[#F4F0FF] transition hover:border-[#E4C9FF]/60 hover:bg-white/20 disabled:opacity-40"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">重播</span>
      </button>

      <button
        type="button"
        onClick={onSave}
        title="保存当前故事进度"
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-medium text-[#F4F0FF] transition hover:border-[#E4C9FF]/60 hover:bg-white/20"
      >
        <Bookmark className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{savedToast ? '已保存 ✓' : '保存'}</span>
      </button>
    </div>
  )
}
