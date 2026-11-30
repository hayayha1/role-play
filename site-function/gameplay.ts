import type { Action, GameState, ObjectDef, World } from './types'
import { questProgress } from './worldProgress'

export interface GameChoice {
  id: string
  text: string
  action: Action
}

export function actionLabel(world: World, action: Action): string {
  switch (action.type) {
    case 'MOVE': return `前往${world.rooms.find((r) => r.id === action.roomId)?.name ?? action.roomId}`
    case 'INSPECT': return action.targetId === 'room' ? '环顾四周' : `调查${world.objects.find((o) => o.id === action.targetId)?.name ?? action.targetId}`
    case 'TALK': return `与${world.npcs.find((n) => n.id === action.npcId)?.name ?? action.npcId}交谈`
    case 'USE_ITEM': return `将${world.items[action.itemId]?.name ?? action.itemId}用于${world.objects.find((o) => o.id === action.targetId)?.name ?? world.npcs.find((n) => n.id === action.targetId)?.name ?? action.targetId}`
    case 'FREE_ACTION': return action.text
  }
}

export function availableActions(world: World, state: GameState): GameChoice[] {
  if (state.ending) return []
  const actions: Action[] = [{ type: 'INSPECT', targetId: 'room' }]
  for (const roomId of world.rooms.find((r) => r.id === state.roomId)?.adjacent ?? []) {
    const room = world.rooms.find((r) => r.id === roomId)
    if (room && (!room.locked || state.flags[`unlocked_${roomId}`])) actions.push({ type: 'MOVE', roomId })
  }
  for (const object of world.objects.filter((o) => o.roomId === state.roomId)) {
    if (!(object.kind === 'item' && state.flags[`taken_${object.id}`])) actions.push({ type: 'INSPECT', targetId: object.id })
    if (object.unlockWith && state.inventory.includes(object.unlockWith) && !state.flags[`unlocked_${object.unlocksRoom}`]) {
      actions.push({ type: 'USE_ITEM', itemId: object.unlockWith, targetId: object.id })
    }
  }
  for (const npc of world.npcs.filter((n) => state.npcs[n.id]?.roomId === state.roomId)) {
    actions.push({ type: 'TALK', npcId: npc.id })
    for (const itemId of state.inventory) actions.push({ type: 'USE_ITEM', itemId, targetId: npc.id })
  }
  return actions.map((action) => ({ id: JSON.stringify(action), text: actionLabel(world, action), action }))
}

function pathTo(world: World, state: GameState, target: string): string[] | null {
  const queue: string[][] = [[state.roomId]]
  const seen = new Set([state.roomId])
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i]
    if (path.at(-1) === target) return path.slice(1)
    for (const roomId of world.rooms.find((r) => r.id === path.at(-1))?.adjacent ?? []) {
      const room = world.rooms.find((r) => r.id === roomId)
      if (seen.has(roomId) || !room || (room.locked && !state.flags[`unlocked_${roomId}`])) continue
      seen.add(roomId)
      queue.push([...path, roomId])
    }
  }
  return null
}

/** The next unfinished world interaction, including required travel and tools. */
export function nextObjective(world: World, state: GameState): GameChoice | undefined {
  if (state.ending) return undefined
  const pending = world.objects.filter((o) => {
    if (o.itemId) return !state.flags[`taken_${o.id}`] && !state.inventory.includes(o.itemId)
    if (o.revealsItem) return !state.flags[`found_${o.id}`]
    if (o.check) return !state.flags[`opened_${o.id}`]
    if (o.unlocksRoom) return !state.flags[`unlocked_${o.unlocksRoom}`]
    return Boolean(o.ending)
  })
  const focus = questProgress(world, state).find((quest) => quest.status === 'active')?.focusObjectId
  const focusObject = world.objects.find((object) => object.id === focus)
  if (focusObject && !pending.some((object) => object.id === focus)) pending.push(focusObject)
  pending.sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : rank(a) - rank(b)))
  function rank(o: ObjectDef) {
    return o.itemId ? 0 : o.revealsItem ? 1 : o.check ? 2 : o.unlocksRoom ? 3 : 4
  }
  for (const object of pending) {
    if (object.requiresItem && !state.inventory.includes(object.requiresItem)) continue
    if (object.unlockWith && !state.inventory.includes(object.unlockWith)) continue
    const path = pathTo(world, state, object.roomId)
    if (!path) continue
    const action: Action = path.length
      ? { type: 'MOVE', roomId: path[0] }
      : object.unlockWith
        ? { type: 'USE_ITEM', itemId: object.unlockWith, targetId: object.id }
        : { type: 'INSPECT', targetId: object.id }
    return { id: JSON.stringify(action), text: actionLabel(world, action), action }
  }
}

/** Only unambiguous commands are interpreted locally; questions remain dialogue. */
export function matchPlayerAction(world: World, state: GameState, text: string): Action | undefined {
  if (/(不要|别|不想|不去|如果|假如|能否|可不可以|能不能)/.test(text) || /[？?]/.test(text)) return
  const candidates = availableActions(world, state)
  if (/^(?:我)?(?:说|问|告诉|回答|聊|想知道)/.test(text.trim())) return
  const uses = candidates.filter((c) => c.action.type === 'USE_ITEM')
  if (/(用|拿|递|送|给|展示|交给)/.test(text)) {
    const found = uses.find(({ action }) => action.type === 'USE_ITEM' && text.includes(world.items[action.itemId]?.name) &&
      text.includes(world.objects.find((o) => o.id === action.targetId)?.name ?? world.npcs.find((n) => n.id === action.targetId)?.name ?? '\0'))
    if (found) return found.action
  }
  if (/(去|前往|走进|进入|走到|返回|回到)/.test(text)) {
    const room = [...world.rooms].sort((a, b) => b.name.length - a.name.length).find((r) => text.includes(r.name))
    if (room) return { type: 'MOVE', roomId: room.id }
  }
  if (/(调查|查看|检查|翻找|拿起|拾取|捡起|打开|解锁|搜查|寻找|观察)/.test(text)) {
    const object = [...world.objects].sort((a, b) => b.name.length - a.name.length).find((o) => text.includes(o.name))
    if (object) {
      if (/(打开|解锁)/.test(text) && object.unlockWith && state.inventory.includes(object.unlockWith)) {
        return { type: 'USE_ITEM', itemId: object.unlockWith, targetId: object.id }
      }
      return { type: 'INSPECT', targetId: object.id }
    }
  }
  if (/(交谈|搭话|谈谈|说话)/.test(text)) {
    const npc = world.npcs.find((n) => text.includes(n.name))
    if (npc) return { type: 'TALK', npcId: npc.id }
  }
  if (/(环顾|看看四周|观察四周)/.test(text)) return { type: 'INSPECT', targetId: 'room' }
}
