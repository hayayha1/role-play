import { Heart, MessageCircle, Star } from 'lucide-react'
import type { RecommendedChoice } from '../../services/roleplayApi'

interface Props {
  choices: RecommendedChoice[]
  selectedId: string | null
  disabled: boolean
  onSelect: (choice: RecommendedChoice) => void
}

export default function DialogueChoices({ choices, selectedId, disabled, onSelect }: Props) {
  return (
    <div className="space-y-2">
      {choices.map((choice) => {
        const isSelected = selectedId === choice.id
        const Icon = choice.icon === 'star' ? Star : choice.icon === 'heart' ? Heart : MessageCircle
        return (
          <button
            key={choice.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(choice)}
            className={`group flex w-full items-center gap-3 rounded-full border px-4 py-2.5 text-left text-[13px] transition-all duration-200 ${
              isSelected
                ? 'border-white/75 bg-white/25 text-white shadow-[0_0_20px_rgba(255,255,255,0.22)]'
                : 'border-white/15 bg-black/40 text-white/90 hover:border-white/45 hover:bg-white/12'
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                isSelected ? 'bg-white text-black' : 'bg-white/12 text-[#FDE68A] group-hover:text-white'
              }`}
            >
              <Icon className="h-3 w-3 fill-current" />
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{choice.text}</span>
          </button>
        )
      })}
    </div>
  )
}
