import type { GameState, NpcDef, ObjectDef, World } from '../../server/types'

export function visibleObjects(world: World, state: GameState): ObjectDef[] {
  return world.objects.filter(
    (o) => o.roomId === state.roomId && !(o.kind === 'item' && state.flags['taken_' + o.id])
  )
}

export function npcsInRoom(world: World, state: GameState): NpcDef[] {
  return world.npcs.filter((n) => state.npcs[n.id]?.roomId === state.roomId)
}

export function iconKindForId(id: string): 'flashlight' | 'key' | 'book' | 'door' | 'coat' | 'chest' | 'sparkles' | 'package' {
  const k = id.toLowerCase()
  if (k.includes('flash') || k.includes('torch') || k.includes('light')) return 'flashlight'
  if (k.includes('key')) return 'key'
  if (k.includes('diary') || k.includes('note') || k.includes('book') || k.includes('page')) return 'book'
  if (k.includes('door') || k.includes('gate')) return 'door'
  if (k.includes('coat') || k.includes('rack')) return 'coat'
  if (k.includes('chest') || k.includes('box') || k.includes('desk') || k.includes('safe')) return 'chest'
  if (k.includes('altar') || k.includes('mirror') || k.includes('crystal')) return 'sparkles'
  return 'package'
}
