import { Dices, Loader2, Sparkles, Square, User, Volume2 } from 'lucide-react'
import type { GameState, LogEntry, World } from '../../../server/types'
import { splitNpcMessage, type ChatEntry } from '../../services/chatMessages'

function NarrationText({ text }: { text: string }) {
  return (
    <div data-message-kind="narration" className="animate-msg-in my-4 flex justify-center px-3">
      <p className="max-w-[85%] whitespace-pre-wrap break-words text-center text-[11px] leading-relaxed text-white/60 sm:text-xs">{text}</p>
    </div>
  )
}

interface Props {
  playerProfile?: GameState['playerProfile']
  world: World
  log: ChatEntry
  displayText?: string
  portraitUrl?: string
  isPlayingVoice?: boolean
  isLoadingVoice?: boolean
  onToggleVoice?: (log: LogEntry) => void
  onRetryMessage?: (id: number) => void
  retryDisabled?: boolean
}

export default function ChatMessage({
  playerProfile,
  world,
  log,
  displayText,
  portraitUrl,
  isPlayingVoice,
  isLoadingVoice,
  onToggleVoice,
  onRetryMessage,
  retryDisabled,
}: Props) {
  const text = displayText ?? log.text

  if (log.kind === 'system') {
    return (
      <div className="animate-msg-in my-2.5 flex items-center gap-2 text-[11px] text-[#C3BDDF]/80">
        <span className="h-px flex-1 bg-white/10" />
        <span className="max-w-[85%] text-center italic">{text}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
    )
  }

  if (log.kind === 'dice') {
    const isFail = text.includes('失败')
    return (
      <div className="animate-msg-in my-2 flex justify-center">
        <span
          className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] ${
            isFail
              ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
              : 'border-white/25 bg-white/10 text-white/90'
          }`}
        >
          <Dices className="h-3 w-3" />
          {text.replace(/^🎲\s*/, '')}
        </span>
      </div>
    )
  }

  if (log.kind === 'player') {
    return (
      <div data-message-kind="player" aria-busy={log.deliveryState === 'sending'} className="animate-msg-in my-3 flex items-end justify-end gap-2.5">
        <div className="max-w-[78%] rounded-2xl rounded-br-sm border border-white/20 bg-white/18 px-4 py-2.5 text-[13.5px] leading-relaxed text-white shadow-md">
          {playerProfile && <div className="mb-1 text-[11px] text-white/65">{playerProfile.name}</div>}
          <p className="whitespace-pre-wrap break-words">{playerProfile ? text.replace(/^你：/, '') : text}</p>
          {log.deliveryState && <div role="status" className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/60">
            {log.deliveryState === 'sending' ? '发送中……' : log.deliveryState === 'rejected' ? '未执行' : '发送失败'}
            {log.deliveryState === 'failed' && onRetryMessage && <button type="button" onClick={() => onRetryMessage(log.id)} disabled={retryDisabled} className="underline hover:text-white disabled:opacity-40">重试</button>}
          </div>}
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-black/75 text-white/85">
          {playerProfile?.avatar.startsWith('data:') ? <img src={playerProfile.avatar} alt={`${playerProfile.name}的头像`} className="h-full w-full object-cover" /> : playerProfile ? <span className="text-xl" role="img" aria-label={`${playerProfile.name}的头像`}>{playerProfile.avatar}</span> : <User className="h-4 w-4" />}
        </div>
      </div>
    )
  }

  if (log.kind === 'narration') return <NarrationText text={text} />

  // Only spoken NPC lines use a character avatar and dialogue bubble.
  const npc = log.npcId ? world.npcs.find((n) => n.id === log.npcId) : world.npcs[0]

  return <>{splitNpcMessage(text).map((part, index) => part.kind === 'narration' ? <NarrationText key={index} text={part.text} /> : (
    <div key={index} data-message-kind="npc" className="animate-msg-in my-3 flex items-start gap-2.5">
      <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/25 bg-black/70 shadow-sm">
        {portraitUrl ? (
          <img src={portraitUrl} alt={npc?.name ?? '角色'} className="h-full w-full object-cover object-top" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#FDE68A]">
            <Sparkles className="h-4 w-4" />
          </div>
        )}
      </div>

      <div className="relative max-w-[82%] rounded-2xl rounded-tl-sm border border-white/15 bg-black/45 px-4 py-2.5 text-[13.5px] leading-relaxed text-white shadow-md backdrop-blur-md">
        {log.kind === 'npc' && onToggleVoice ? (
          <button
            type="button"
            onClick={() => onToggleVoice({ ...log, text: part.text })}
            title={isPlayingVoice ? '停止朗读' : '朗读台词'}
            className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border transition ${
              isPlayingVoice
                ? 'border-[#FDE68A]/70 bg-[#FDE68A]/20 text-[#FDE68A]'
                : 'border-white/10 bg-white/5 text-white/60 hover:border-white/30 hover:text-white'
            }`}
          >
            {isLoadingVoice ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : isPlayingVoice ? (
              <Square className="h-2.5 w-2.5 fill-current" />
            ) : (
              <Volume2 className="h-3 w-3" />
            )}
          </button>
        ) : (
          <Sparkles className="absolute right-2.5 top-2.5 h-3 w-3 text-[#FDE68A]/70" />
        )}
        {log.kind === 'npc' && npc && (
          <div className="mb-1 pr-6 text-[11px] font-semibold text-[#FDE68A]">{npc.name}</div>
        )}
        <p className="whitespace-pre-wrap break-words pr-5">{part.text}</p>
      </div>
    </div>
  ))}</>
}
