import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  Compass,
  LayoutPanelLeft,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { Action, StateResponse, WorldMeta } from '../server/types'
import { fetchState, fetchWorlds, resetGame, sendAction } from './api'
import { isMuted, play, toggleMuted, type SfxName } from './sound'
import WorldSelectScreen from './components/WorldSelectScreen'
import MapView from './components/MapView'
import RoomPanel from './components/RoomPanel'
import StatusBar from './components/StatusBar'
import Inventory from './components/Inventory'
import StoryPanel from './components/StoryPanel'

type Screen = 'world' | 'game'
type LayoutMode = 'diorama' | 'focus'

const ACTION_SFX: Record<Action['type'], SfxName> = {
  MOVE: 'move',
  INSPECT: 'click',
  USE_ITEM: 'use',
  TALK: 'talk',
  FREE_ACTION: 'click',
}

function themeVars(accent: string): CSSProperties {
  return { '--brass': accent, '--brass-soft': `${accent}24` } as CSSProperties
}

export default function App() {
  const [worlds, setWorlds] = useState<WorldMeta[]>([])
  const [activeWorldId, setActiveWorldId] = useState<string>('')
  const [data, setData] = useState<StateResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draggingItem, setDraggingItem] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>('world')
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('diorama')
  const [muted, setMuted] = useState(isMuted)

  useEffect(() => {
    fetchWorlds()
      .then((list) => {
        setWorlds(list)
        if (list.length > 0) {
          const saved = localStorage.getItem('world.last')
          const id = list.some((w) => w.id === saved) ? saved! : list[0].id
          setActiveWorldId(id)
          return fetchState(id).then(setData)
        }
      })
      .catch((e) => setError((e as Error).message))
  }, [])

  const selectWorld = useCallback(async (worldId: string) => {
    setActiveWorldId(worldId)
    setError(null)
    play('click')
    try {
      const res = await fetchState(worldId)
      setData(res)
      localStorage.setItem('world.last', worldId)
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
        const res = await sendAction(activeWorldId, action)
        if (res.logs.some((l) => l.kind === 'dice')) play('dice')
        if (res.state.inventory.length > data.state.inventory.length) play('pickup')
        if (res.state.ending && !data.state.ending) play('ending')
        if (res.logs.length === 1 && res.logs[0].kind === 'system') play('deny')
        setData((prev) => (prev ? { ...prev, state: res.state, logs: [...prev.logs, ...res.logs] } : prev))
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
      setData(await resetGame(activeWorldId))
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
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--brass-soft)] text-[var(--brass)]">
          <Compass className="h-5 w-5 animate-pulse" />
        </div>
        <p className="font-serif-display text-base">正在展开空间沙盘……</p>
        {error && <p className="text-xs text-[var(--crimson)]">{error}</p>}
      </div>
    )
  }

  const { world, state, logs } = data
  const here = world.rooms.find((r) => r.id === state.roomId)
  const ending = state.ending ? world.endings[state.ending] : null
  const bgUrl = world.visual?.background || '/manor-bg.jpg'

  if (screen === 'world') {
    return (
      <div style={themeVars(world.theme.accent)}>
        <WorldSelectScreen
          worlds={worlds}
          activeWorldId={activeWorldId}
          world={world}
          state={state}
          busy={busy}
          onSelectWorld={selectWorld}
          onEnterGame={() => setScreen('game')}
          onResetAndEnter={() => handleReset(true)}
        />
      </div>
    )
  }

  return (
    <div
      style={themeVars(world.theme.accent)}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Subtle Full-Bleed Ambient Scene Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20"
        style={{ backgroundImage: `url('${bgUrl}')` }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b0d10]/80 via-[#0b0d10]/85 to-[#0b0d10]/95" />

      {/* Studio Topbar */}
      <header className="relative z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]/85 px-4 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setScreen('world')}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            档案库
          </button>

          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="font-serif-display truncate text-sm font-semibold text-[var(--text-primary)]">
              {world.title}
            </h1>
            <span className="font-mono-tech shrink-0 rounded bg-[var(--brass-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--brass)]">
              ROUND {String(state.turn).padStart(2, '0')}
            </span>
          </div>
        </div>

        {/* Center Ambience Pill */}
        <button
          type="button"
          onClick={() => setMuted(toggleMuted())}
          className="hidden items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] md:inline-flex"
          title={muted ? '点击开启音效' : '点击关闭音效'}
        >
          {muted ? (
            <VolumeX className="h-3 w-3 text-[var(--text-muted)]" />
          ) : (
            <>
              <Volume2 className="h-3 w-3 text-[var(--brass)]" />
              <span className="flex h-2.5 items-end gap-0.5">
                <span className="wave-bar h-full w-0.5 rounded-full bg-[var(--brass)]" style={{ animationDelay: '0ms' }} />
                <span className="wave-bar h-full w-0.5 rounded-full bg-[var(--brass)]" style={{ animationDelay: '240ms' }} />
                <span className="wave-bar h-full w-0.5 rounded-full bg-[var(--brass)]" style={{ animationDelay: '120ms' }} />
              </span>
            </>
          )}
          <span className="font-mono-tech">
            {here?.name ?? '未知区域'} · {world.tags[0] ?? '空间沙盒'}
          </span>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLayoutMode('diorama')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                layoutMode === 'diorama'
                  ? 'bg-[var(--bg-elevated)] font-medium text-[var(--brass)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <LayoutPanelLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">沙盘视图</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('focus')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                layoutMode === 'focus'
                  ? 'bg-[var(--bg-elevated)] font-medium text-[var(--brass)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">专注阅读</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleReset(false)}
            disabled={busy}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--crimson)]/60 hover:text-[var(--crimson)] disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">重置</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--crimson)]/15 px-4 py-1.5 text-xs text-[var(--crimson)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{error}</span>
          <button type="button" className="shrink-0 underline" onClick={() => setError(null)}>
            关闭
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Pane: Spatial Diorama & Tactile Inventory */}
        {layoutMode === 'diorama' && (
          <aside className="flex h-[45vh] shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]/80 backdrop-blur-md lg:h-auto lg:w-[42%] lg:min-w-[390px] lg:max-w-[540px] lg:border-b-0 lg:border-r">
            {/* Compact Scene Vignette Banner */}
            <div className="relative h-24 shrink-0 overflow-hidden border-b border-[var(--border-hairline)]">
              <div
                className="absolute inset-0 bg-cover bg-center opacity-55"
                style={{ backgroundImage: `url('${bgUrl}')` }}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-panel)] via-[var(--bg-panel)]/75 to-transparent" />
              <div className="relative flex h-full flex-col justify-center px-4">
                <span className="dossier-label text-[var(--brass)]">CURRENT LOCATION</span>
                <div className="mt-0.5 font-serif-display text-lg font-semibold text-[var(--text-primary)]">
                  {here?.name}
                </div>
                <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">{here?.description}</p>
              </div>
            </div>

            {/* Interactive Tactical Blueprint Map */}
            <div className="min-h-0 flex-1">
              <MapView
                world={world}
                state={state}
                draggingItem={draggingItem}
                onMove={(roomId) => dispatch({ type: 'MOVE', roomId })}
                onInspect={(targetId) => dispatch({ type: 'INSPECT', targetId })}
                onTalk={(npcId) => dispatch({ type: 'TALK', npcId })}
                onUseItem={(itemId, targetId) => dispatch({ type: 'USE_ITEM', itemId, targetId })}
              />
            </div>

            <RoomPanel
              world={world}
              state={state}
              draggingItem={draggingItem}
              busy={busy}
              onInspect={(targetId) => dispatch({ type: 'INSPECT', targetId })}
              onTalk={(npcId) => dispatch({ type: 'TALK', npcId })}
              onUseItem={(itemId, targetId) => dispatch({ type: 'USE_ITEM', itemId, targetId })}
            />
            <Inventory world={world} state={state} onDragStart={setDraggingItem} />
          </aside>
        )}

        {/* Right / Center Pane: Character Status Header + Narrative Field-Log */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]/70 backdrop-blur-sm">
          <StatusBar world={world} state={state} />
          <div className="min-h-0 flex-1">
            <StoryPanel world={world} state={state} logs={logs} busy={busy} onAction={dispatch} />
          </div>
        </section>
      </main>

      {/* Ending Modal */}
      {ending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm">
          <div className="surface-card w-full max-w-md border-[var(--brass)]/40 p-7 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--brass-soft)] text-[var(--brass)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <p className="dossier-label mb-1.5 text-[var(--brass)]">EXPEDITION COMPLETE</p>
            <h2 className="font-serif-display mb-3 text-2xl font-semibold text-[var(--text-primary)]">
              {ending.title}
            </h2>
            <p className="mb-6 text-sm leading-relaxed text-[var(--text-secondary)]">{ending.text}</p>
            <div className="font-mono-tech mb-6 inline-flex items-center gap-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-4 py-2 text-xs text-[var(--text-secondary)]">
              <span>ROUND {state.turn}</span>
              <span>·</span>
              <span>{world.stats?.hp?.label ?? 'HP'} {state.hp}</span>
              <span>·</span>
              <span>{world.stats?.san?.label ?? 'SAN'} {state.san}</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleReset(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--brass)] px-6 py-2.5 text-sm font-semibold text-[#0b0d10] transition hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" />
                重新体验
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
