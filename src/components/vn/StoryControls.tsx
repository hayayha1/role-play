import type { GameState, World } from '../../../server/types'
import { Map, Backpack, ScrollText, BookOpen, Clock3 } from 'lucide-react'
import { nextObjective } from '../../../server/gameplay'
import { clockView, knownClues, occurredEvents, questProgress } from '../../../server/worldProgress'
import type { AdventureTab } from './AdventurePanel'

export default function StoryControls({ world, state, onOpen }: {
  world: World
  state: GameState
  onOpen: (tab: AdventureTab) => void
}) {
  const room = world.rooms.find((room) => room.id === state.roomId)
  const clock = clockView(world, state)
  const quests = questProgress(world, state)
  const active = quests.find((quest) => quest.status === 'active')
  const recent = occurredEvents(world, state).at(-1)
  const objective = nextObjective(world, state)
  const buttons = [
    { id: 'map', label: '地图', count: `${state.revealed.length}/${world.rooms.length}`, Icon: Map },
    { id: 'inventory', label: '背包', count: state.inventory.length, Icon: Backpack },
    { id: 'quests', label: '任务', count: `${quests.filter((quest) => quest.status === 'completed').length}/${quests.length}`, Icon: ScrollText },
    { id: 'clues', label: '线索', count: knownClues(world, state).length, Icon: BookOpen },
  ] as const
  return (
    <section aria-label="旅程状态" className="shrink-0 space-y-2 rounded-2xl border border-white/15 bg-black/50 px-3 py-3 text-xs backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-white/75"><span className="font-medium">{room?.name}</span><span className={`flex items-center gap-1.5 text-[10px] ${clock.remaining !== undefined && clock.remaining <= 5 ? 'text-amber-200' : 'text-white/55'}`}><Clock3 className="h-3 w-3" />{clock.time} · {clock.phase}{clock.remainingText ? ` · 氧气 ${clock.remainingText}` : ''}</span></div>
      <button type="button" onClick={() => onOpen('quests')} className="block w-full truncate text-left text-[11px] text-[#FDE68A]/85">{state.ending ? `故事已结束 · ${world.endings[state.ending]?.title ?? ''}` : `当前目标：${active?.title ?? objective?.text ?? '继续探索'}${active?.description ? ` · ${active.description}` : ''}`}</button>
      <div className="grid grid-cols-4 gap-1.5">{buttons.map(({ id, label, count, Icon }) => <button key={id} type="button" aria-label={`打开${label}`} onClick={() => onOpen(id)} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-[11px] text-white/80 hover:border-white/30 hover:bg-white/10"><Icon className="h-3.5 w-3.5" />{label}<span className="text-[10px] text-white/40">{count}</span></button>)}</div>
      {recent && <button type="button" onClick={() => onOpen('clues')} className="block w-full truncate text-left text-[10px] text-white/45">旅途动态 · {recent.title}</button>}
    </section>
  )
}
