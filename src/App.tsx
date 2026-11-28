import { useCallback, useEffect, useState } from 'react'
import { Compass } from 'lucide-react'
import type { Action, StateResponse, WorldMeta } from '../server/types'
import { roleplayApi } from './services/roleplayApi'
import { play, type SfxName } from './sound'
import WorldSelectScreen from './components/WorldSelectScreen'
import AppLayout from './components/vn/AppLayout'

type Screen = 'world' | 'game'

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
    setError(null)
    try {
      const res = await roleplayApi.loadSession(worldId)
      setData(res)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  const dispatch = useCallback(
    async (action: Action) => {
      if (busy || !activeWorldId || !data) return
      setBusy(true)
      setError(null)
      play(ACTION_SFX[action.type])
      try {
        const res = await roleplayApi.submitAction(activeWorldId, action)
        if (res.logs.some((l) => l.kind === 'dice')) play('dice')
        if (res.state.inventory.length > data.state.inventory.length) play('pickup')
        if (res.state.ending && !data.state.ending) play('ending')
        if (res.logs.length === 1 && res.logs[0].kind === 'system') play('deny')
        setData((prev) => (prev ? { ...prev, state: res.state, logs: [...prev.logs, ...res.logs] } : prev))
        setAiSuggestions(res.suggestedReplies)
      } catch (e) {
        play('deny')
        setError((e as Error).message)
      } finally {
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
      setError(null)
      if (enterGameAfter) setScreen('game')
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
        onEnterGame={() => setScreen('game')}
        onResetAndEnter={() => handleReset(true)}
      />
    )
  }

  return (
    <AppLayout
      world={data.world}
      state={data.state}
      logs={data.logs}
      aiSuggestions={aiSuggestions}
      busy={busy}
      error={error}
      onClearError={() => setError(null)}
      onAction={dispatch}
      onReset={() => handleReset(false)}
      onBackToWorlds={() => setScreen('world')}
    />
  )
}
