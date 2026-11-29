import { useCallback, useEffect, useRef, useState } from 'react'
import { Compass } from 'lucide-react'
import type { Action, AiStatus, StateResponse, WorldMeta } from '../server/types'
import { roleplayApi } from './services/roleplayApi'
import { play, type SfxName } from './sound'
import WorldSelectScreen from './components/WorldSelectScreen'
import AppLayout from './components/vn/AppLayout'
import { actionLabel } from '../server/gameplay'
import { reconcilePlayerMessage, type ChatEntry } from './services/chatMessages'
import CharacterSetupScreen from './components/CharacterSetupScreen'
import { savePlayerProfile } from './api'

type Screen = 'world' | 'character' | 'game'

const ACTION_SFX: Record<Action['type'], SfxName> = {
  MOVE: 'move',
  INSPECT: 'click',
  USE_ITEM: 'use',
  TALK: 'talk',
  FREE_ACTION: 'click',
}

export default function App() {
  const [worlds, setWorlds] = useState<WorldMeta[]>([])
  const [activeWorldId, setActiveWorldId] = useState<string>('')
  const [data, setData] = useState<StateResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>('world')
  const [aiSuggestions, setAiSuggestions] = useState<string[] | undefined>(undefined)
  const [aiStatus, setAiStatus] = useState<AiStatus | undefined>()
  const inFlightRef = useRef(false)
  const localMessageId = useRef(0)
  const activeWorldRef = useRef(activeWorldId)
  activeWorldRef.current = activeWorldId

  useEffect(() => {
    roleplayApi
      .listWorlds()
      .then((list) => {
        setWorlds(list)
        if (list.length > 0) {
          const preferred = list.find((w) => w.id === 'xingye') ?? list[0]
          setActiveWorldId(preferred.id)
          return roleplayApi.loadSession(preferred.id).then(setData)
        }
      })
      .catch((e) => setError((e as Error).message))
  }, [])

  const selectWorld = useCallback(async (worldId: string) => {
    setActiveWorldId(worldId)
    setAiSuggestions(undefined)
    setAiStatus(undefined)
    setError(null)
    try {
      const res = await roleplayApi.loadSession(worldId)
      setData(res)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  const dispatch = useCallback(
    async (action: Action, retry?: ChatEntry) => {
      if (inFlightRef.current || busy || !activeWorldId || !data || data.world.id !== activeWorldId) return
      inFlightRef.current = true
      const worldId = activeWorldId
      const message: ChatEntry = {
        id: retry?.id ?? --localMessageId.current,
        turn: data.state.turn + 1,
        kind: 'player',
        text: retry?.text ?? `你：${actionLabel(data.world, action)}`,
        deliveryState: 'sending',
        action,
        requestId: retry?.requestId ?? crypto.randomUUID(),
        expectedRevision: retry?.expectedRevision ?? data.revision,
      }
      setBusy(true)
      setError(null)
      setData((prev) => prev?.world.id === worldId ? {
        ...prev,
        logs: retry ? prev.logs.map((log) => log.id === message.id ? message : log) : [...prev.logs, message],
      } : prev)
      play(ACTION_SFX[action.type])
      try {
        const res = await roleplayApi.submitAction(worldId, action, { requestId: message.requestId!, expectedRevision: message.expectedRevision! })
        if (res.logs.some((l) => l.kind === 'dice')) play('dice')
        if (res.state.inventory.length > data.state.inventory.length) play('pickup')
        if (res.state.ending && !data.state.ending) play('ending')
        if (res.logs.length === 1 && res.logs[0].kind === 'system') play('deny')
        setData((prev) => (prev?.world.id === worldId ? { ...prev, world: res.world ?? prev.world, revision: res.revision, state: res.state, logs: reconcilePlayerMessage(prev.logs, message.id, res.logs) } : prev))
        if (activeWorldRef.current === worldId) {
          setAiSuggestions(res.suggestedReplies)
          setAiStatus(res.aiStatus)
        }
      } catch (e) {
        play('deny')
        setData((prev) => prev?.world.id === worldId ? {
          ...prev, logs: prev.logs.map((log) => log.id === message.id ? { ...message, deliveryState: 'failed' } : log),
        } : prev)
        if (activeWorldRef.current === worldId) setError((e as Error).message)
      } finally {
        inFlightRef.current = false
        setBusy(false)
      }
    },
    [busy, activeWorldId, data]
  )

  async function handleReset(enterGameAfter = false) {
    if (!activeWorldId) return
    if (!window.confirm('确定要抹去记忆，重新开局吗？')) return
    setBusy(true)
    try {
      setData(await roleplayApi.resetSession(activeWorldId))
      setAiSuggestions(undefined)
      setAiStatus(undefined)
      setError(null)
      if (enterGameAfter) setScreen('character')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!data) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#171D43] text-[#F4F0FF]">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#B8A4FF]/20 text-[#E4C9FF]">
          <Compass className="h-5 w-5 animate-pulse" />
        </div>
        <p className="font-serif-display text-base">正在推开幻想之门……</p>
        {error && <p className="text-xs text-rose-300">{error}</p>}
      </div>
    )
  }

  if (screen === 'world') {
    return (
      <WorldSelectScreen
        worlds={worlds}
        activeWorldId={activeWorldId}
        world={data.world}
        state={data.state}
        busy={busy}
        onSelectWorld={selectWorld}
        onEnterGame={() => setScreen('character')}
        onResetAndEnter={() => handleReset(true)}
      />
    )
  }

  if (screen === 'character') return <CharacterSetupScreen key={data.world.id} world={data.world} state={data.state} onBack={() => setScreen('world')} onStart={async (profile) => {
    if (profile.name !== data.state.playerProfile?.name || profile.avatar !== data.state.playerProfile?.avatar) {
      setData(await savePlayerProfile(data.world.id, profile))
    }
    setScreen('game')
  }} />

  return (
    <AppLayout
      key={data.world.id}
      aiStatus={aiStatus}
      world={data.world}
      state={data.state}
      logs={data.logs}
      aiSuggestions={aiSuggestions}
      busy={busy}
      error={error}
      onClearError={() => setError(null)}
      onAction={dispatch}
      onRetryMessage={(id) => {
        const message = data.logs.find((log) => log.id === id) as ChatEntry | undefined
        if (message?.deliveryState === 'failed' && message.action) void dispatch(message.action, message)
      }}
      onReset={() => handleReset(false)}
      onBackToWorlds={() => setScreen('world')}
    />
  )
}
