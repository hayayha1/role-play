import type { Action, GameState, LlmConfigStatus, LogEntry, StateResponse, TurnResponse, World, WorldMeta } from '../../server/types'
import { fetchServerLlmStatus, fetchState, fetchWorlds, resetGame, sendAction } from '../api'
import { npcsInRoom, visibleObjects } from '../components/helpers'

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

  submitAction(worldId: string, action: Action): Promise<TurnResponse> {
    return sendAction(worldId, action)
  },

  resetSession(worldId: string): Promise<StateResponse> {
    return resetGame(worldId)
  },

  getServerConfig(): Promise<LlmConfigStatus> {
    return fetchServerLlmStatus()
  },
}

/**
 * Generates 3 contextual recommended dialogue/action choices after each turn.
 * Prefers LLM-generated suggestedReplies when available, falling back to local rules.
 */
export function generateDialogueChoices(
  world: World,
  state: GameState,
  logs: LogEntry[],
  aiSuggestions?: string[]
): RecommendedChoice[] {
  if (aiSuggestions && aiSuggestions.length >= 2) {
    const icons: ('star' | 'heart' | 'message')[] = ['star', 'heart', 'message']
    return aiSuggestions.slice(0, 3).map((text, idx) => ({
      id: `ai-${idx}`,
      icon: icons[idx] ?? 'message',
      text,
      action: { type: 'FREE_ACTION', text },
    }))
  }
  const npcs = npcsInRoom(world, state)
  const objects = visibleObjects(world, state)
  const activeNpc = npcs[0] ?? world.npcs[0]
  const lastNpcLog = [...logs].reverse().find((l) => l.kind === 'npc')

  if (world.id === 'xingye' && activeNpc) {
    if (state.turn === 0) {
      return [
        {
          id: 'c1',
          icon: 'star',
          text: '好啊，我也正想再尝一盏你亲手沏的茶',
          action: { type: 'FREE_ACTION', text: '我说：“好啊，我也正想再尝一盏你亲手沏的茶。”' },
        },
        {
          id: 'c2',
          icon: 'heart',
          text: '其实，你一个人守在这里很久了吧……',
          action: { type: 'FREE_ACTION', text: '我说：“其实，你一个人守在这里很久了吧……”' },
        },
        {
          id: 'c3',
          icon: 'message',
          text: '你今天看起来，好像在等什么特别的人',
          action: { type: 'TALK', npcId: activeNpc.id },
        },
      ]
    }

    const choices: RecommendedChoice[] = [
      {
        id: 'c1',
        icon: 'star',
        text: lastNpcLog?.text.includes('屏风')
          ? '那我去金箔屏风廊看看吧'
          : `轻声回应${activeNpc.name}，询问茶室里的秘密`,
        action: {
          type: 'FREE_ACTION',
          text: `我微笑着轻声回应${activeNpc.name}，并询问关于这间茶室与记忆的秘密。`,
        },
      },
      {
        id: 'c2',
        icon: 'heart',
        text: `观察${activeNpc.name}的神情，为她添上一盏热茶`,
        action: { type: 'TALK', npcId: activeNpc.id },
      },
      objects[0]
        ? {
            id: 'c3',
            icon: 'message',
            text: `查看旁边的「${objects[0].name}」`,
            action: { type: 'INSPECT', targetId: objects[0].id },
          }
        : {
            id: 'c3',
            icon: 'message',
            text: '环顾四周，留意屏风后的光影',
            action: { type: 'INSPECT', targetId: 'room' },
          },
    ]
    return choices
  }

  const generic: RecommendedChoice[] = [
    activeNpc
      ? {
          id: 'g1',
          icon: 'star',
          text: `与${activeNpc.name}继续深入交谈`,
          action: { type: 'TALK', npcId: activeNpc.id },
        }
      : {
          id: 'g1',
          icon: 'star',
          text: '仔细环顾四周环境',
          action: { type: 'INSPECT', targetId: 'room' },
        },
    {
      id: 'g2',
      icon: 'heart',
      text: '温柔地表达你的关心与信任',
      action: { type: 'FREE_ACTION', text: '我放缓语气，温和地向对方表达关心与信任。' },
    },
    objects[0]
      ? {
          id: 'g3',
          icon: 'message',
          text: `调查附近的「${objects[0].name}」`,
          action: { type: 'INSPECT', targetId: objects[0].id },
        }
      : {
          id: 'g3',
          icon: 'message',
          text: '留意周围隐藏的线索',
          action: { type: 'INSPECT', targetId: 'room' },
        },
  ]
  return generic
}
