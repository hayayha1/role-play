import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { selectSceneDialogue } from './src/services/sceneDialogue.ts'
import { initialState } from './server/types.ts'

for (const file of readdirSync('worlds').filter((file) => file.endsWith('.json'))) {
  const world = JSON.parse(readFileSync(`worlds/${file}`, 'utf8'))
  const state = initialState(world)
  assert.equal(selectSceneDialogue(world, state).id, 'opening')
  assert.equal(new Set(world.sceneDialogues.map((scene) => scene.id)).size, world.sceneDialogues.length)

  for (const stage of world.sceneDialogues.slice(1)) {
    const { flags = [], minAffinity } = stage.when
    if (minAffinity) {
      assert.ok(world.npcs.some((npc) => npc.id === minAffinity.npcId))
      state.npcs[minAffinity.npcId].affinity = minAffinity.value - 1
      assert.notEqual(selectSceneDialogue(world, state).id, stage.id)
      state.npcs[minAffinity.npcId].affinity = minAffinity.value
    }
    for (const flag of flags) {
      const valid = world.objects.some((object) =>
        (object.revealsItem && flag === `found_${object.id}`) ||
        (object.check && flag === `opened_${object.id}`) ||
        (object.unlocksRoom && flag === `unlocked_${object.unlocksRoom}`)
      )
      assert.ok(valid, `${world.id}: unknown progress flag ${flag}`)
      state.flags[flag] = true
    }
    assert.equal(selectSceneDialogue(world, state).id, stage.id)
    assert.equal(selectSceneDialogue(world, JSON.parse(JSON.stringify(state))).id, stage.id)
  }

  // Spending the key or later dialogue must not erase a completed story milestone.
  state.inventory = []
  for (const npc of Object.values(state.npcs)) npc.affinity = 100
  state.turn += 20
  assert.equal(selectSceneDialogue(world, state).id, 'threshold')
  for (const [id, ending] of Object.entries(world.endings)) {
    state.ending = id
    assert.equal(selectSceneDialogue(world, state).text, ending.text)
  }
  assert.equal(selectSceneDialogue(world, initialState(world)).id, 'opening')
  const { sceneDialogues, ...legacyWorld } = world
  assert.equal(selectSceneDialogue(legacyWorld, initialState(world)).text, world.rooms[0].description)
  console.log(`ok ${world.id}: stages, priority, save restoration, endings, reset, fallback`)
}
