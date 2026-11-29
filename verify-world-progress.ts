import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import type { Action, World } from './server/types'
import { initialState } from './server/types'
import { applyEffects, resolveAction } from './server/engine'
import { advanceWorld, clockView, knownClues, occurredEvents, questProgress } from './server/worldProgress'

const worlds = readdirSync('worlds').filter((file) => file.endsWith('.json')).map((file) => JSON.parse(readFileSync(`worlds/${file}`, 'utf8')) as World)
for (const world of worlds) {
  const state = initialState(world)
  assert.equal(questProgress(world, state).filter((quest) => quest.status === 'active').length, 1)
  assert.equal(knownClues(world, state).length, 0)
  assert.equal(clockView(world, state).elapsed, 0)
  assert.ok(world.playerRole?.background && world.playerRole.openingGoal)
  for (const quest of world.quests ?? []) assert.ok(world.objects.some((object) => object.id === quest.focusObjectId))
  for (const event of world.storyEvents ?? []) {
    for (const move of event.moves ?? []) {
      assert.ok(world.npcs.some((npc) => npc.id === move.npcId))
      assert.ok(world.rooms.some((room) => room.id === move.roomId))
    }
  }
}
const tea = worlds.find((world) => world.id === 'xingye')!
let state = initialState(tea)
const fire = (world: World, action: Action) => {
  const result = resolveAction(world, state, action)
  if (!result.ok) return []
  state.turn++
  applyEffects(state, result.effects)
  return advanceWorld(world, state).events
}
assert.equal(fire(tea, { type: 'MOVE', roomId: 'archive_room' }).length, 0)
assert.equal(state.turn, 0)
assert.equal(clockView(tea, state).elapsed, 0)
const emitted = []
for (let i = 0; i < 12; i++) emitted.push(...fire(tea, { type: 'FREE_ACTION', text: '你好' }))
assert.deepEqual(emitted.map((event) => event.id), ['screen_rustle', 'second_tea', 'hall_wait'])
assert.equal(state.npcs.xingye.roomId, 'screen_hall')
assert.equal(clockView(tea, state).elapsed, 24)
assert.equal(occurredEvents(tea, state).length, 3)
assert.ok(knownClues(tea, state).some((clue) => clue.id === 'hint_xingye'))
state = JSON.parse(JSON.stringify(state))
assert.equal(fire(tea, { type: 'INSPECT', targetId: 'room' }).length, 0)
console.log('PASS idle dialogue advances tea time, reveals a hint, triggers once-only chained events and moves the NPC; reload does not replay')

const space = worlds.find((world) => world.id === 'mobius')!
state = initialState(space)
for (let i = 0; i < 29; i++) fire(space, { type: 'INSPECT', targetId: 'room' })
assert.equal(state.ending, null)
assert.equal(clockView(space, state).remaining, 0.5)
fire(space, { type: 'INSPECT', targetId: 'room' })
assert.equal(state.ending, space.badEnding)
assert.equal(clockView(space, state).remaining, 0)
state = initialState(space)
state.roomId = 'blackbox'
state.turn = 29
state.worldTime = { elapsedMinutes: 14.5 }
fire(space, { type: 'INSPECT', targetId: 'recorder' })
assert.equal(state.ending, 'truth', 'a completed ending is never overwritten by the clock')
console.log('PASS oxygen warnings and expiry, with successful ending priority on the final available turn')

state = initialState(tea)
delete state.worldTime
state.turn = 100
assert.equal(clockView(tea, state).elapsed, 0)
assert.ok(fire(tea, { type: 'INSPECT', targetId: 'room' }).length <= 1)
assert.equal(clockView(tea, state).elapsed, 2)
assert.ok(occurredEvents(tea, state).length <= 1)
console.log('PASS legacy saves start the new clock without retroactive timeout or event floods')
