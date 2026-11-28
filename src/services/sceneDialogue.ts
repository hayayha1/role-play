import type { GameState, SceneDialogue, World } from '../../server/types'

/** Derive the scene caption from saved progress, independently of chat logs. */
export function selectSceneDialogue(world: World, state: GameState): SceneDialogue {
  const ending = state.ending ? world.endings[state.ending] : undefined
  if (ending) return { id: `ending-${state.ending}`, title: ending.title, text: ending.text }

  const scene = world.sceneDialogues && [...world.sceneDialogues].reverse().find(({ when }) => {
    if (when?.flags?.some((flag) => !state.flags[flag])) return false
    const affinity = when?.minAffinity
    return !affinity || (state.npcs[affinity.npcId]?.affinity ?? -Infinity) >= affinity.value
  })
  return scene ?? {
    id: `room-${state.roomId}`,
    title: world.rooms.find((room) => room.id === state.roomId)?.name ?? world.title,
    text: world.rooms.find((room) => room.id === state.roomId)?.description ?? world.intro,
  }
}
