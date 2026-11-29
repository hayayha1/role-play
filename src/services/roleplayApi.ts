import type { Action, GameState, LlmConfigStatus, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from '../../server/types'
import { fetchServerLlmStatus, fetchState, fetchWorlds, resetGame, sendAction } from '../api'
import type { ActionRequest } from '../api'
import { availableActions, nextObjective } from '../../server/gameplay'

export interface RecommendedChoice {
  id: string
  icon: 'star' | 'heart' | 'message'
  text: string
  action: Action
}

export const roleplayApi = {
  listWorlds(): Promise<WorldMeta[]> {
    return fetchWorlds()
  },

  loadSession(worldId: string): Promise<StateResponse> {
    return fetchState(worldId)
  },

  submitAction(worldId: string, action: Action, request?: ActionRequest): Promise<TurnResponse> {
    return sendAction(worldId, action, request)
  },

  resetSession(worldId: string): Promise<StateResponse> {
    return resetGame(worldId)
  },

  getServerConfig(): Promise<LlmConfigStatus> {
    return fetchServerLlmStatus()
  },
}

/** Keep real exploration actions reachable alongside contextual AI conversation. */
export function generateDialogueChoices(
  world: World,
  state: GameState,
  _logs: LogEntry[],
  aiSuggestions?: string[]
): RecommendedChoice[] {
  if (state.ending) return []
  const available = availableActions(world, state)
  const objective = nextObjective(world, state)
  const result: RecommendedChoice[] = []
  const add = (choice: { id: string; text: string; action: Action } | undefined, icon: RecommendedChoice['icon']) => {
    if (choice && !result.some((c) => c.id === choice.id)) result.push({ ...choice, icon })
  }
  add(objective, 'star')
  const suggestion = aiSuggestions?.find((text) => text.trim())
  if (suggestion) add({ id: 'ai-reply', text: suggestion, action: { type: 'FREE_ACTION', text: suggestion } }, 'heart')
  else add(available.find((c) => c.action.type === 'TALK'), 'heart')
  for (const choice of available.filter((c) => c.action.type === 'INSPECT' && c.action.targetId !== 'room' && !state.flags[`inspected_${c.action.targetId}`])) {
    if (result.length >= 3) break
    add(choice, 'message')
  }
  for (const choice of available) {
    if (result.length >= 3) break
    add(choice, 'message')
  }
  return result
}
