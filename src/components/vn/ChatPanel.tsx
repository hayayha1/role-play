import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { AiStatus, GameState, LogEntry, World } from '../../../server/types'
import { fetchServerLlmStatus, getLocalLlmConfig } from '../../api'
import StoryControls from './StoryControls'
import type { RecommendedChoice } from '../../services/roleplayApi'
import ChatMessage from './ChatMessage'
import DialogueChoices from './DialogueChoices'
import ChatInput from './ChatInput'
import type { AdventureTab } from './AdventurePanel'

interface Props {
  onOpenAdventure: (tab: AdventureTab) => void
  aiStatus?: AiStatus
  onOpenSettings: () => void
  onRetryMessage: (id: number) => void
  world: World
  state: GameState
  logs: LogEntry[]
  typingLogId: number | null
  typedText: string
  busy: boolean
  choices: RecommendedChoice[]
  selectedChoiceId: string | null
  portraitUrl?: string
  playingLogId: number | null
  loadingVoiceLogId: number | null
  onToggleVoice: (log: LogEntry) => void
  onSelectChoice: (choice: RecommendedChoice) => void
  onSendText: (text: string) => void
}

export default function ChatPanel({
  onOpenAdventure,
  aiStatus,
  onOpenSettings,
  onRetryMessage,
  world,
  state,
  logs,
  typingLogId,
  typedText,
  busy,
  choices,
  selectedChoiceId,
  portraitUrl,
  playingLogId,
  loadingVoiceLogId,
  onToggleVoice,
  onSelectChoice,
  onSendText,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [configured, setConfigured] = useState(Boolean(getLocalLlmConfig().apiKey.trim()))
  useEffect(() => {
    const refresh = () => {
      fetchServerLlmStatus().then((status) => setConfigured(status.configured || Boolean(getLocalLlmConfig().apiKey.trim()))).catch(() => setConfigured(false))
    }
    refresh()
    window.addEventListener('roleplay-config-changed', refresh)
    return () => window.removeEventListener('roleplay-config-changed', refresh)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [logs.length, typedText, busy])

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      <button type="button" onClick={onOpenSettings} className="shrink-0 rounded-xl border border-white/15 bg-black/45 px-4 py-2 text-left text-[11px] text-white/75" aria-label="配置 AI 剧情">
        {aiStatus?.message ?? (configured ? 'AI 已配置 · 点击可测试连接' : '离线剧情模式 · 配置 AI 后开启自由对话')}
      </button>
      <StoryControls world={world} state={state} onOpen={onOpenAdventure} />
      {/* Main Glass Dialogue Panel (expands to fill full height) */}
      <div className="vn-glass-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-[20px]">
        {/* Scrollable Chat History */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {logs.map((log) => (
            <ChatMessage
              key={log.id}
              world={world}
              playerProfile={state.playerProfile}
              log={log}
              displayText={log.id === typingLogId ? typedText : undefined}
              portraitUrl={portraitUrl}
              isPlayingVoice={log.id === playingLogId}
              isLoadingVoice={log.id === loadingVoiceLogId}
              onToggleVoice={onToggleVoice}
              onRetryMessage={onRetryMessage}
              retryDisabled={busy}
            />
          ))}

          {busy && (
            <div className="animate-msg-in my-3 flex items-center gap-2 text-xs text-white/75">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#FDE68A]" />
              <span>对方正在倾听并思索回应……</span>
            </div>
          )}
        </div>

        {/* Recommended Dialogue Choices */}
        <div className="shrink-0 border-t border-white/10 bg-black/30 px-4 py-3">
          <DialogueChoices
            choices={choices}
            selectedId={selectedChoiceId}
            disabled={busy || !!state.ending}
            onSelect={onSelectChoice}
          />
        </div>
      </div>

      {/* Bottom Full-Width Input Bar */}
      <div className="vn-glass-panel flex shrink-0 items-center rounded-full px-2 py-2">
        <ChatInput disabled={busy || !!state.ending} onSend={onSendText} />
      </div>
    </section>
  )
}
