import type { GameState, ProgressCondition, StoryEventDef, World } from './types'

export function elapsedMinutes(world: World, state: GameState): number {
  return state.worldTime?.elapsedMinutes ?? 0
}

export function meetsCondition(world: World, state: GameState, condition: ProgressCondition): boolean {
  if (condition.flags?.some((flag) => !state.flags[flag])) return false
  if (condition.items?.some((item) => !state.inventory.includes(item))) return false
  if (condition.minTurn !== undefined && state.turn < condition.minTurn) return false
  if (condition.minElapsedMinutes !== undefined && elapsedMinutes(world, state) < condition.minElapsedMinutes) return false
  if (condition.roomId && state.roomId !== condition.roomId) return false
  if (condition.ending && (condition.ending === 'any' ? !state.ending : state.ending !== condition.ending)) return false
  if (condition.minAffinity && (state.npcs[condition.minAffinity.npcId]?.affinity ?? -Infinity) < condition.minAffinity.value) return false
  return true
}

export function questProgress(world: World, state: GameState) {
  let activeFound = false
  return (world.quests ?? []).map((quest) => {
    const complete = meetsCondition(world, state, quest.completeWhen)
    const status = complete ? 'completed' : activeFound || state.ending ? 'locked' : 'active'
    if (!complete) activeFound = true
    return { ...quest, status: status as 'completed' | 'active' | 'locked' }
  })
}

export function knownClues(world: World, state: GameState) {
  return (world.clues ?? []).filter((clue) => meetsCondition(world, state, clue.when))
}

export function occurredEvents(world: World, state: GameState) {
  return (world.storyEvents ?? []).filter((event) => state.flags[`event_${event.id}`])
}

export function clockView(world: World, state: GameState) {
  const elapsed = elapsedMinutes(world, state)
  const totalSeconds = Math.round(((world.clock?.startMinutes ?? 0) + elapsed) * 60) % 86400
  const pad = (value: number) => String(value).padStart(2, '0')
  const time = `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}${totalSeconds % 60 ? ':' + pad(totalSeconds % 60) : ''}`
  const phase = [...(world.clock?.phases ?? [])].reverse().find((phase) => phase.fromMinute <= elapsed)?.label ?? '故事进行中'
  const remaining = world.clock?.deadlineMinutes === undefined ? undefined : Math.max(0, world.clock.deadlineMinutes - elapsed)
  return { elapsed, time, phase, remaining, remainingText: remaining === undefined ? undefined : `${Math.floor(remaining)}分${pad(Math.round((remaining % 1) * 60))}秒` }
}

/** Called exactly once after a successful action; flags and time persist with its turn. */
export function advanceWorld(world: World, state: GameState): { events: StoryEventDef[]; timedOut: boolean } {
  if (world.clock) {
    state.worldTime = { elapsedMinutes: (state.worldTime?.elapsedMinutes ?? 0) + world.clock.minutesPerTurn }
  }
  if (state.ending) return { events: [], timedOut: false }
  if (world.clock?.deadlineMinutes !== undefined && elapsedMinutes(world, state) >= world.clock.deadlineMinutes) {
    state.ending = world.badEnding
    return { events: [], timedOut: true }
  }
  const events: StoryEventDef[] = []
  // One event beat per turn avoids flooding an older save with overdue events.
  for (const event of world.storyEvents ?? []) {
    if (state.flags[`event_${event.id}`] || !meetsCondition(world, state, event.when)) continue
    state.flags[`event_${event.id}`] = true
    const speaker = event.npcLine?.npcId
    const wasPresent = speaker && state.npcs[speaker]?.roomId === state.roomId
    for (const move of event.moves ?? []) {
      if (state.npcs[move.npcId] && world.rooms.some((room) => room.id === move.roomId)) state.npcs[move.npcId].roomId = move.roomId
    }
    events.push({ ...event, npcLine: wasPresent || (speaker && state.npcs[speaker]?.roomId === state.roomId) ? event.npcLine : undefined })
    break
  }
  return { events, timedOut: false }
}
