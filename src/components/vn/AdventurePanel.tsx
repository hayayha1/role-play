import { useEffect, useRef, useState } from 'react'
import { X, Map, Backpack, ScrollText, BookOpen, LockKeyhole } from 'lucide-react'
import type { Action, GameState, World } from '../../../server/types'
import { EMOTION_LABEL } from '../../../server/types'
import { availableActions, nextObjective } from '../../../server/gameplay'
import { clockView, knownClues, occurredEvents, questProgress } from '../../../server/worldProgress'

export type AdventureTab = 'map' | 'inventory' | 'quests' | 'clues'
const TABS = [{ id: 'map', label: '世界地图', Icon: Map }, { id: 'inventory', label: '随身背包', Icon: Backpack }, { id: 'quests', label: '主线任务', Icon: ScrollText }, { id: 'clues', label: '线索本', Icon: BookOpen }] as const

function RoomMap({ world, state, disabled, onAction }: { world: World; state: GameState; disabled: boolean; onAction: (action: Action) => Promise<void> }) {
  const here = world.rooms.find((room) => room.id === state.roomId)!
  const xs = world.rooms.map((room) => room.x), ys = world.rooms.map((room) => room.y)
  const point = (room: World['rooms'][number]) => ({ x: 14 + 72 * (room.x - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs) || 1), y: 16 + 68 * (room.y - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys) || 1) })
  const explored = world.rooms.filter((room) => state.flags[`visited_${room.id}`] || room.id === state.roomId || (state.revealed.includes(room.id) && !room.locked))
  const known = (id: string) => state.revealed.includes(id) || explored.some((room) => room.adjacent.includes(id))
  return (
    <div role="group" aria-label="可探索的房间地图" className="relative min-h-[260px] w-full rounded-2xl border border-white/10 bg-black/25 sm:aspect-[16/9]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full">
        {world.rooms.flatMap((room) => room.adjacent.filter((id) => room.id < id && known(room.id) && known(id)).map((id) => {
          const target = world.rooms.find((candidate) => candidate.id === id)!, a = point(room), b = point(target)
          return <line key={`${room.id}-${id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,255,255,.22)" strokeWidth=".35" strokeDasharray={!state.revealed.includes(id) ? '1 1' : undefined} />
        }))}
      </svg>
      {world.rooms.map((room) => {
        const p = point(room), current = state.roomId === room.id, discovered = state.revealed.includes(room.id), visible = known(room.id)
        const locked = room.locked && !state.flags[`unlocked_${room.id}`]
        const canMove = here.adjacent.includes(room.id) && !locked
        const present = world.npcs.filter((npc) => state.npcs[npc.id]?.roomId === room.id)
        return <button key={room.id} type="button" disabled={disabled || !canMove || current || !!state.ending} onClick={() => void onAction({ type: 'MOVE', roomId: room.id })} aria-label={`${visible ? room.name : '未知区域'}，${current ? '当前位置' : locked ? '尚未解锁' : canMove ? '可前往' : '不相邻'}`} title={current ? '你在这里' : locked ? '先找到钥匙并打开入口' : canMove ? '点击前往此处' : '只能移动到相邻地点'} style={{ left: `${p.x}%`, top: `${p.y}%` }} className={`absolute flex w-[84px] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-xl border px-2 py-2 text-[11px] shadow-lg sm:w-[104px] sm:text-xs ${current ? 'border-[#FDE68A]/70 bg-[#413826] text-[#FDE68A]' : !visible ? 'border-white/5 bg-[#151519] text-white/25' : discovered ? 'border-white/25 bg-[#25252b] text-white/80' : 'border-dashed border-white/35 bg-[#19191f] text-white/65'} disabled:cursor-default enabled:hover:border-[#FDE68A]/70 enabled:hover:bg-white/15`}>
          <span className="font-medium">{visible ? room.name : '？'}</span>
          <span className="mt-1 text-[10px] opacity-65">{current ? '你在这里' : locked ? '上锁' : discovered ? '已发现' : visible ? '待探索' : '迷雾中'}</span>
          {visible && discovered && !!present.length && <span className="mt-1 truncate text-[10px] text-[#FDE68A]/75">{present.map((npc) => npc.name).join('、')}</span>}
        </button>
      })}
    </div>
  )
}

export default function AdventurePanel({ world, state, initialTab, disabled, onAction, onClose }: { world: World; state: GameState; initialTab: AdventureTab; disabled: boolean; onAction: (action: Action) => Promise<void>; onClose: () => void }) {
  const [tab, setTab] = useState<AdventureTab>(initialTab)
  const [selectedItem, setSelectedItem] = useState<string>()
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    container.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab') return
      const buttons = [...(container.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled)') ?? [])]
      const first = buttons[0], last = buttons.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => { document.removeEventListener('keydown', keydown); previous?.focus() }
  }, [])
  const room = world.rooms.find((room) => room.id === state.roomId)!
  const dark = room.dark && room.lightItem && !state.inventory.includes(room.lightItem)
  const actions = availableActions(world, state)
  const objective = nextObjective(world, state)
  const quests = questProgress(world, state), clues = knownClues(world, state), events = occurredEvents(world, state), clock = clockView(world, state)
  const selected = selectedItem && state.inventory.includes(selectedItem) ? selectedItem : undefined
  const buttonClass = 'rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-left text-xs transition hover:border-white/40 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md sm:p-6" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={container} role="dialog" aria-modal="true" aria-labelledby="adventure-title" className="vn-glass-panel flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl">
        <header className="flex items-center justify-between gap-3 border-b border-white/15 p-4 sm:px-6">
          <div><h2 id="adventure-title" className="text-base font-bold">我的旅程 · {world.title}</h2><p className="mt-1 text-[11px] text-white/60">{room.name} · {clock.time} · {clock.phase}{clock.remainingText ? ` · 剩余氧气 ${clock.remainingText}` : ''}</p></div>
          <button type="button" aria-label="返回对话" onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10"><X className="h-5 w-5" /></button>
        </header>
        <nav aria-label="旅程面板" className="grid shrink-0 grid-cols-4 gap-1 border-b border-white/10 px-3 py-2">{TABS.map(({ id, label, Icon }) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)} className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs ${tab === id ? 'bg-white/15 text-[#FDE68A]' : 'text-white/60 hover:bg-white/5'}`}><Icon className="h-4 w-4" />{label}{id === 'inventory' ? ` ${state.inventory.length}` : id === 'clues' ? ` ${clues.length}` : ''}</button>)}</nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === 'map' && <div className="grid gap-5 md:grid-cols-[1.3fr_1fr]">
            <section><RoomMap world={world} state={state} disabled={disabled} onAction={onAction} /><p className="mt-3 text-[11px] leading-6 text-white/50">实线为已发现路径，虚线通向待探索区域。只能前往相邻且已解锁的地点。携带对应灯具会自动照明。</p></section>
            <section className="space-y-4"><div><h3 className="text-sm font-semibold">{room.name}</h3><p className="mt-2 text-xs leading-6 text-white/65">{room.description}</p>{room.dark && <p className={`mt-2 text-xs ${dark ? 'text-amber-200' : 'text-emerald-200'}`}>{dark ? `此处昏暗 · 需要${world.items[room.lightItem!]?.name ?? '照明工具'}` : '照明已生效'}</p>}</div>
              <div><h3 className="mb-2 text-xs font-semibold text-white/80">可调查的物件</h3><div className="grid gap-2">{world.objects.filter((object) => object.roomId === state.roomId && !(object.kind === 'item' && state.flags[`taken_${object.id}`])).map((object) => {
                const unlock = actions.find((choice) => choice.action.type === 'USE_ITEM' && choice.action.targetId === object.id)
                return <button key={object.id} type="button" disabled={disabled || !!state.ending || !!dark} onClick={() => void onAction(unlock?.action ?? { type: 'INSPECT', targetId: object.id })} className={buttonClass}><span className="mr-2">{object.icon}</span>{object.name}<span className="float-right text-white/45">{unlock ? '使用钥匙打开' : state.flags[`opened_${object.id}`] || state.flags[`found_${object.id}`] || state.flags[`inspected_${object.id}`] ? '已调查 · 再查看' : '调查'}</span></button>
              })}</div></div>
              <div><h3 className="mb-2 text-xs font-semibold text-white/80">在场角色</h3>{world.npcs.filter((npc) => state.npcs[npc.id]?.roomId === state.roomId).map((npc) => <button key={npc.id} type="button" disabled={disabled || !!state.ending} onClick={() => void onAction({ type: 'TALK', npcId: npc.id })} className={`${buttonClass} mb-2 block w-full`}>{npc.avatar} {npc.name}<span className="float-right text-white/50">♥ {state.npcs[npc.id].affinity} · {EMOTION_LABEL[state.npcs[npc.id].emotion]}</span></button>)}{!world.npcs.some((npc) => state.npcs[npc.id]?.roomId === state.roomId) && <p className="text-xs text-white/40">这里暂时没有其他人。</p>}</div>
            </section>
          </div>}
          {tab === 'inventory' && <div className="grid gap-5 sm:grid-cols-2"><section><h3 className="mb-3 text-sm font-semibold">随身物品</h3>{!state.inventory.length && <p className="rounded-2xl border border-dashed border-white/15 p-5 text-xs leading-6 text-white/50">背包还是空的。到地图中调查物件，找到的道具会自动放到这里。</p>}<div className="grid gap-2">{state.inventory.map((id) => <button key={id} type="button" aria-pressed={selected === id} onClick={() => setSelectedItem(id)} className={`${buttonClass} ${selected === id ? 'border-[#FDE68A]/60 bg-white/10' : ''}`}><span className="mr-2 text-xl">{world.items[id]?.icon}</span>{world.items[id]?.name ?? id}</button>)}</div></section><section className="rounded-2xl border border-white/10 bg-black/20 p-5">{selected ? <><h3 className="text-sm font-semibold">{world.items[selected]?.name}</h3><p className="my-3 text-xs leading-6 text-white/65">{world.items[selected]?.description}</p><p className="mb-3 text-[11px] text-white/45">选择当前场景中的使用或展示对象。开锁会消耗钥匙，展示给角色会保留道具。</p><div className="grid gap-2">{actions.filter((choice) => choice.action.type === 'USE_ITEM' && choice.action.itemId === selected).map((choice) => <button key={choice.id} type="button" disabled={disabled || !!state.ending} onClick={() => void onAction(choice.action)} className={buttonClass}>{choice.text}</button>)}</div>{!actions.some((choice) => choice.action.type === 'USE_ITEM' && choice.action.itemId === selected) && <p className="text-xs text-white/50">当前地点没有对应的使用对象。照明工具随身携带即可生效。</p>}</> : <p className="text-xs leading-6 text-white/50">点击一件物品，查看用途并选择使用对象。</p>}</section></div>}
          {tab === 'quests' && <section><div className="mb-5 flex items-center justify-between"><h3 className="text-sm font-semibold">主线进度 · {quests.filter((quest) => quest.status === 'completed').length}/{quests.length}</h3>{objective && <button type="button" disabled={disabled} className={buttonClass} onClick={() => void onAction(objective.action)}>继续主线：{objective.text}</button>}</div><ol className="space-y-3">{quests.map((quest, index) => <li key={quest.id} className={`rounded-2xl border p-4 ${quest.status === 'active' ? 'border-[#FDE68A]/35 bg-white/5' : 'border-white/10 bg-black/20'}`}><div className="flex gap-3"><span className={quest.status === 'completed' ? 'text-emerald-300' : 'text-white/50'}>{quest.status === 'completed' ? '✓' : quest.status === 'locked' ? <LockKeyhole className="h-4 w-4" /> : `${index + 1}.`}</span><div><h4 className="text-sm text-white/85">{quest.status === 'locked' ? '后续目标 · 继续探索后开启' : quest.title}</h4>{quest.status !== 'locked' && <p className="mt-2 text-xs leading-6 text-white/60">{quest.description}</p>}<p className="mt-2 text-[10px] text-white/40">{quest.status === 'completed' ? '已完成' : quest.status === 'active' ? '当前目标' : '尚未开启'}</p></div></div></li>)}</ol></section>}
          {tab === 'clues' && <div className="space-y-6"><section><h3 className="mb-3 text-sm font-semibold">已发现线索 · {clues.length}</h3>{!clues.length && <p className="text-xs leading-6 text-white/50">还没有收集到关键线索。调查场景物件，或提高好感后向角色打听，线索会自动记入这里。</p>}<div className="grid gap-3 sm:grid-cols-2">{clues.map((clue) => <article key={clue.id} className="rounded-2xl border border-white/10 bg-black/20 p-4"><h4 className="text-sm font-semibold text-[#FDE68A]/90">{clue.title}</h4><p className="mt-2 text-xs leading-6 text-white/70">{clue.text}</p><p className="mt-3 text-[10px] text-white/40">来源：{clue.source}</p></article>)}</div></section><section><h3 className="mb-3 text-sm font-semibold">旅途动态</h3>{!events.length && <p className="text-xs text-white/45">每次有效行动都会推进时间，新的动静也会留在这里。</p>}<div className="space-y-3">{events.map((event) => <article key={event.id} className="border-l border-white/20 pl-4"><h4 className="text-xs font-semibold text-white/80">{event.title}</h4><p className="mt-1 text-xs leading-6 text-white/55">{event.text}</p></article>)}</div></section></div>}
        </div>
        <footer role="status" className="shrink-0 border-t border-white/10 px-5 py-3 text-[11px] text-white/45">{disabled ? '行动进行中，完成后会自动保存并更新面板。' : `回合 ${state.turn} · 进度已自动保存 · 查看面板不会消耗时间`}</footer>
      </div>
    </div>
  )
}
