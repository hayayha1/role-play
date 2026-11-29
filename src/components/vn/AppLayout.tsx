import { useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import type { Action, AiStatus, GameState, LogEntry, TtsConfigStatus, World } from '../../../server/types'
import { fetchNpcSpeechAudio, fetchTtsConfig } from '../../api'
import { generateDialogueChoices, type RecommendedChoice } from '../../services/roleplayApi'
import { selectSceneDialogue } from '../../services/sceneDialogue'
import { isMuted, toggleMuted } from '../../sound'
import LlmSettingsForm from '../LlmSettingsForm'
import TtsSettingsForm from '../TtsSettingsForm'
import CurvedSidebar, { type SidebarTab } from './CurvedSidebar'
import GameHeader from './GameHeader'
import CharacterScene from './CharacterScene'
import ChatPanel from './ChatPanel'
import AdventurePanel, { type AdventureTab } from './AdventurePanel'

interface Props {
  aiStatus?: AiStatus
  world: World
  state: GameState
  logs: LogEntry[]
  aiSuggestions?: string[]
  busy: boolean
  error: string | null
  onClearError: () => void
  onAction: (action: Action) => Promise<void>
  onRetryMessage: (id: number) => void
  onReset: () => void
  onBackToWorlds: () => void
}

const PETALS = [
  { left: '18%', delay: '0s', duration: '13s', size: 8 },
  { left: '34%', delay: '3.5s', duration: '15s', size: 7 },
  { left: '52%', delay: '1.2s', duration: '12s', size: 9 },
  { left: '68%', delay: '5s', duration: '16s', size: 6 },
  { left: '82%', delay: '2.4s', duration: '14s', size: 8 },
]

const SPARKLES = [
  { left: '24%', top: '22%', delay: '0s' },
  { left: '46%', top: '16%', delay: '1.4s' },
  { left: '61%', top: '34%', delay: '2.8s' },
  { left: '38%', top: '52%', delay: '0.9s' },
]

export default function AppLayout({
  aiStatus,
  world,
  state,
  logs,
  aiSuggestions,
  busy,
  error,
  onClearError,
  onAction,
  onRetryMessage,
  onReset,
  onBackToWorlds,
}: Props) {
  const [activeTab, setActiveTab] = useState<SidebarTab>('chat')
  const [adventureTab, setAdventureTab] = useState<AdventureTab | null>(null)
  const [dismissedEnding, setDismissedEnding] = useState<string | null>(null)
  useEffect(() => { if (!state.ending) setDismissedEnding(null) }, [state.ending])
  function openAdventure(tab: AdventureTab) {
    setAdventureTab(tab)
    setActiveTab(tab === 'map' || tab === 'inventory' ? 'explore' : 'journal')
  }
  const [muted, setMuted] = useState(isMuted)
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null)

  // Typewriter streaming state for latest AI / narration log
  const [typingLogId, setTypingLogId] = useState<number | null>(null)
  const [typedText, setTypedText] = useState('')
  const prevLogCountRef = useRef(logs.length)
  const timerRef = useRef<number | null>(null)

  // BreezeBlue NPC TTS playback state
  const [ttsConfig, setTtsConfig] = useState<TtsConfigStatus | null>(null)
  const [playingLogId, setPlayingLogId] = useState<number | null>(null)
  const [loadingVoiceLogId, setLoadingVoiceLogId] = useState<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  useEffect(() => {
    fetchTtsConfig().then(setTtsConfig).catch(() => {})
  }, [])

  function stopVoicePlayback() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    setPlayingLogId(null)
  }

  async function handleToggleVoice(log: LogEntry) {
    if (log.kind !== 'npc') return
    if (playingLogId === log.id) {
      stopVoicePlayback()
      return
    }
    if (!ttsConfig?.configured) {
      setActiveTab('settings')
      return
    }
    stopVoicePlayback()
    setLoadingVoiceLogId(log.id)
    try {
      const blob = await fetchNpcSpeechAudio({ text: log.text, npcId: log.npcId })
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioUrlRef.current = url
      audioRef.current = audio
      setPlayingLogId(log.id)
      audio.onended = () => stopVoicePlayback()
      audio.onerror = () => stopVoicePlayback()
      await audio.play()
    } catch {
      stopVoicePlayback()
    } finally {
      setLoadingVoiceLogId((curr) => (curr === log.id ? null : curr))
    }
  }

  const here = world.rooms.find((r) => r.id === state.roomId)
  const activeNpc = world.npcs.find((n) => state.npcs[n.id]?.roomId === state.roomId) ?? world.npcs[0]
  const npcState = activeNpc ? state.npcs[activeNpc.id] : undefined
  const bgUrl = world.visual?.background || '/backgrounds/teahouse.png'
  const portraitUrl = world.visual?.cover || world.visual?.background

  const choices = useMemo(
    () => generateDialogueChoices(world, state, logs, aiSuggestions),
    [world, state, logs, aiSuggestions]
  )

  const sceneDialogue = selectSceneDialogue(world, state)

  useEffect(() => {
    if (logs.length > prevLogCountRef.current) {
      const added = logs.slice(prevLogCountRef.current)
      const newest = [...added]
        .reverse()
        .find((l) => l.kind === 'npc' || l.kind === 'narration')
      if (newest) {
        if (timerRef.current) window.clearInterval(timerRef.current)
        setTypingLogId(newest.id)
        setTypedText('')
        let idx = 0
        timerRef.current = window.setInterval(() => {
          idx += 2
          if (idx >= newest.text.length) {
            setTypedText(newest.text)
            setTypingLogId(null)
            if (timerRef.current) window.clearInterval(timerRef.current)
          } else {
            setTypedText(newest.text.slice(0, idx))
          }
        }, 24)
      }
      const newestNpc = [...added].reverse().find((l) => l.kind === 'npc')
      if (newestNpc && ttsConfig?.configured && ttsConfig.autoPlayNpc && !muted) {
        void handleToggleVoice(newestNpc)
      }
    }
    prevLogCountRef.current = logs.length
  }, [logs])

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      stopVoicePlayback()
    }
  }, [])

  async function handleSelectChoice(choice: RecommendedChoice) {
    setSelectedChoiceId(choice.id)
    await onAction(choice.action)
    setSelectedChoiceId(null)
  }

  async function handleSendText(text: string) {
    await onAction({ type: 'FREE_ACTION', text })
  }

  function handleSidebarTab(tab: SidebarTab) {
    if (tab === 'explore' || tab === 'journal') {
      openAdventure(tab === 'explore' ? 'map' : 'quests')
      return
    }
    if (tab === 'home') {
      onBackToWorlds()
      return
    }
    setActiveTab(tab)
  }

  const ending = state.ending ? world.endings[state.ending] : null

  return (
    <div className="animate-vn-enter relative flex h-screen w-screen overflow-hidden bg-[#09090c] text-[#f5f5f7]">
      {/* Full-Bleed Scene Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center transition-all duration-700"
        style={{ backgroundImage: `url('${bgUrl}')` }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/45 via-transparent to-black/45" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/25" />

      {/* Subtle Floating Petals & Light Particles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {PETALS.map((p, i) => (
          <span
            key={i}
            className="animate-petal absolute top-0 rounded-full bg-gradient-to-br from-[#F4F0FF]/80 to-[#E4C9FF]/50 blur-[0.5px]"
            style={{
              left: p.left,
              width: `${p.size}px`,
              height: `${p.size * 0.65}px`,
              animationDelay: p.delay,
              animationDuration: p.duration,
            }}
          />
        ))}
        {SPARKLES.map((s, i) => (
          <span
            key={i}
            className="animate-sparkle absolute h-1.5 w-1.5 rounded-full bg-[#FDE68A] shadow-[0_0_10px_#FDE68A]"
            style={{ left: s.left, top: s.top, animationDelay: s.delay }}
          />
        ))}
      </div>

      {/* Left Curved Navigation Sidebar */}
      <CurvedSidebar activeTab={activeTab} onSelectTab={handleSidebarTab} />

      {/* Main Content: Left Column (Header + CharacterScene) + Right Full-Height ChatPanel */}
      <main className="vn-main-stage relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[minmax(0,54fr)_minmax(0,46fr)] lg:px-6">
        <div className="flex h-full min-h-0 flex-col">
          <GameHeader
            world={world}
            locationName={here?.name ?? '主厅'}
            chapterLabel={sceneDialogue.title}
            onBackToWorlds={onBackToWorlds}
          />

          {error && (
            <div className="mx-2 mt-2 flex items-center justify-between rounded-xl border border-rose-400/40 bg-rose-950/70 px-4 py-1.5 text-xs text-rose-100 backdrop-blur-md">
              <span>{error}</span>
              <button type="button" onClick={onClearError} className="underline">
                关闭
              </button>
            </div>
          )}

          <CharacterScene
            worldId={world.id}
            npc={activeNpc}
            emotion={npcState?.emotion ?? 'neutral'}
            affinity={npcState?.affinity ?? 0}
            spokenText={sceneDialogue.text}
            sceneLabel={sceneDialogue.title}
          />
        </div>

        <ChatPanel
          onOpenAdventure={openAdventure}
          onRetryMessage={onRetryMessage}
          aiStatus={aiStatus}
          onOpenSettings={() => setActiveTab('settings')}
          world={world}
          state={state}
          logs={logs}
          typingLogId={typingLogId}
          typedText={typedText}
          busy={busy}
          choices={choices}
          selectedChoiceId={selectedChoiceId}
          portraitUrl={portraitUrl}
          playingLogId={playingLogId}
          loadingVoiceLogId={loadingVoiceLogId}
          onToggleVoice={handleToggleVoice}
          onSelectChoice={handleSelectChoice}
          onSendText={handleSendText}
        />
      </main>

      {adventureTab && <AdventurePanel world={world} state={state} initialTab={adventureTab} disabled={busy} onAction={onAction} onClose={() => { setAdventureTab(null); setActiveTab('chat') }} />}

      {/* Settings / Help Modal */}
      {(activeTab === 'settings' || activeTab === 'help') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="vn-glass-panel flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
            <div className="flex items-center justify-between border-b border-white/15 px-6 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FDE68A]" />
                <h2 className="text-base font-bold text-white">
                  {activeTab === 'settings' ? '系统设置' : '游玩指南'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className="rounded-full p-1.5 text-white/65 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {activeTab === 'settings' && (
                <div className="space-y-4 text-xs text-white/80">
                  <LlmSettingsForm />
                  <TtsSettingsForm npcs={world.npcs} onConfigChange={setTtsConfig} />
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 p-4">
                    <span>动作音效</span>
                    <button
                      type="button"
                      onClick={() => setMuted(toggleMuted())}
                      className="rounded-full bg-white px-3 py-1 font-semibold text-black"
                    >
                      {muted ? '已关闭' : '已开启'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 p-4">
                    <span>重置当前世界进度</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('chat')
                        onReset()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-rose-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      重新开局
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'help' && (
                <ul className="space-y-2.5 text-xs leading-relaxed text-white/85">
                  <li>• 在右侧输入框直接输入文字，或点击 3 个推荐剧情选项与角色互动。</li>
                  <li>• 每位玩家使用独立会话与服务器存档，模型和语音密钥由本人配置。</li>
                  <li>• 在「设置 → 我的存档」生成并保存私密恢复码，可在其他设备找回进度。请勿分享恢复码。</li>
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ending Modal */}
      {ending && dismissedEnding !== state.ending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md">
          <div className="vn-glass-panel w-full max-w-md rounded-3xl p-7 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-[#FDE68A]">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="dossier-label mb-1 text-white/70">STORY COMPLETE</p>
            <h2 className="font-serif-display mb-3 text-2xl font-bold text-white">{ending.title}</h2>
            <p className="mb-6 text-sm leading-relaxed text-white/80">{ending.text}</p>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black shadow-lg transition hover:bg-white/90"
            >
              <RotateCcw className="h-4 w-4" />
              重新体验
            </button>
            <button type="button" onClick={() => setDismissedEnding(state.ending)} className="mt-4 block w-full text-xs text-white/65 underline">查看旅程记录</button>
          </div>
        </div>
      )}
    </div>
  )
}
