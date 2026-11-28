import OpenAI from 'openai'
import type { Action, AiOutput, EngineResult, GameState, LlmConfigStatus, LogEntry, World } from './types'
import { EMOTIONS, clamp } from './types'
import type { Emotion } from './types'

export interface LlmOverride {
  apiKey?: string
  baseUrl?: string
  model?: string
}

function getServerDefaults() {
  const apiKey = (process.env.LLM_API_KEY ?? '').trim()
  const baseUrl = (process.env.LLM_BASE_URL ?? 'https://api.deepseek.com/v1').trim()
  const model = (process.env.LLM_MODEL ?? 'deepseek-chat').trim()
  return { apiKey, baseUrl, model }
}

function createClient(apiKey: string, baseUrl: string): OpenAI | null {
  if (!apiKey.trim()) return null
  return new OpenAI({
    apiKey: apiKey.trim(),
    baseURL: baseUrl.trim() || undefined,
    timeout: 25000,
    maxRetries: 0,
  })
}

const serverDefaults = getServerDefaults()
const serverClient = createClient(serverDefaults.apiKey, serverDefaults.baseUrl)

export function isAiEnabled(): boolean {
  return serverClient !== null
}

export function getLlmConfigStatus(): LlmConfigStatus {
  const { apiKey, baseUrl, model } = getServerDefaults()
  const maskedKey =
    apiKey.length > 8 ? `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}` : apiKey ? '••••' : ''
  return {
    configured: Boolean(apiKey),
    maskedKey,
    baseUrl,
    model,
  }
}

const SYSTEM_PROMPT = `你是沉浸式视觉小说与空间沙盒游戏的旁白兼角色导演。规则引擎已经算出了本回合的确定结果（见 facts），你负责把它们写成有画面感、符合当前剧本题材与角色性格的剧情，绝不能改变结果、编造物品/房间/骰子结果或剧情进展。

输出严格的 JSON（不要 markdown 代码块），字段如下：
{
  "narration": "本回合旁白描写，中文，50~110字，贴合剧本题材氛围、有感官细节",
  "npc_reply": "NPC 的回应台词（当本回合涉及 NPC 时必填，符合其性格与说话习惯；无 NPC 时为空字符串）",
  "npc_emotion": "neutral | happy | angry | nervous | surprised 之一（无 NPC 时填 neutral）",
  "state_changes": { "hp": 0, "san": 0, "affinity": { "npc的id": 0 } },
  "suggested_replies": ["推荐玩家下一句自然回复或行动1（8~22字）", "推荐2", "推荐3"]
}

state_changes 只允许小幅氛围性调整：hp/san 每项 -10~10，affinity 每位 NPC -10~10。没有合适调整就填 0 或省略。严禁通过 state_changes 给予物品、解锁房间或触发结局。`

function buildUserPrompt(
  world: World,
  state: GameState,
  action: Action,
  result: EngineResult,
  history: LogEntry[]
): string {
  const npcInfo = world.npcs
    .map((n) => `- ${n.id}（${n.name}）：${n.personality}`)
    .join('\n')
  const recent = history
    .slice(-12)
    .map((l) => `[${l.kind}] ${l.text}`)
    .join('\n')
  const room = world.rooms.find((r) => r.id === state.roomId)!
  const roomList = world.rooms
    .map((r) => `${r.name}${r.locked && !state.flags['unlocked_' + r.id] ? '（上锁）' : ''}${r.dark ? '（漆黑）' : ''}`)
    .join('、')
  return `## 世界
剧本：《${world.title}》（${world.tags.join(' / ')}）
房间：${roomList}
NPC：
${npcInfo}

## 当前状态
位置：${room.name}（${room.description}）
HP ${state.hp} / SAN ${state.san} / 回合 ${state.turn}
背包：${state.inventory.map((i) => world.items[i]?.name ?? i).join('、') || '空'}
NPC 好感：${Object.entries(state.npcs)
    .map(([id, n]) => `${id}=${n.affinity}`)
    .join('，')}

## 最近剧情
${recent || '（刚开始）'}

## 本回合行动
${JSON.stringify(action)}

## 引擎已算出的确定结果（必须忠实描写，不得更改）
${result.facts.map((f) => `- ${f}`).join('\n')}
${result.dice ? `骰子：${result.dice.label}检定 d20=${result.dice.roll} + ${result.dice.mod} = ${result.dice.total}，DC ${result.dice.dc}，${result.dice.success ? '成功' : '失败'}` : ''}
${result.npcId ? `本回合涉及的 NPC：${result.npcId}（请务必用符合其性格的口吻填写 npc_reply）` : '本回合没有 NPC 对话，npc_reply 必须为空字符串'}`
}

function fallbackOutput(result: EngineResult): AiOutput {
  return {
    narration: result.fallbackNarration,
    npc_reply: result.fallbackNpcReply ?? '',
    npc_emotion: 'neutral',
    state_changes: {},
  }
}

function parseOutput(raw: string, result: EngineResult): AiOutput {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const obj = JSON.parse(cleaned) as Record<string, unknown>
  const narration = typeof obj.narration === 'string' && obj.narration.trim() ? obj.narration.trim() : result.fallbackNarration
  const npcReply = typeof obj.npc_reply === 'string' ? obj.npc_reply.trim() : ''
  const emotion = EMOTIONS.includes(obj.npc_emotion as Emotion) ? (obj.npc_emotion as Emotion) : 'neutral'
  const sc = (obj.state_changes ?? {}) as Record<string, unknown>
  const changes: AiOutput['state_changes'] = {}
  if (typeof sc.hp === 'number') changes.hp = clamp(sc.hp, -10, 10)
  if (typeof sc.san === 'number') changes.san = clamp(sc.san, -10, 10)
  if (sc.affinity && typeof sc.affinity === 'object') {
    changes.affinity = {}
    for (const [id, delta] of Object.entries(sc.affinity as Record<string, unknown>)) {
      if (typeof delta === 'number') changes.affinity[id] = clamp(delta, -10, 10)
    }
  }
  const suggested_replies = Array.isArray(obj.suggested_replies)
    ? obj.suggested_replies.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 3)
    : undefined
  return { narration, npc_reply: npcReply, npc_emotion: emotion, state_changes: changes, suggested_replies }
}

export async function narrate(
  world: World,
  state: GameState,
  action: Action,
  result: EngineResult,
  history: LogEntry[],
  override?: LlmOverride
): Promise<AiOutput> {
  const customKey = override?.apiKey?.trim()
  const activeClient = customKey
    ? createClient(customKey, override?.baseUrl || serverDefaults.baseUrl)
    : serverClient
  if (!activeClient) return fallbackOutput(result)

  const model = (customKey ? override?.model : undefined) || serverDefaults.model || 'deepseek-chat'
  try {
    const completion = await activeClient.chat.completions.create({
      model,
      temperature: 0.8,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(world, state, action, result, history) },
      ],
    })
    const raw = completion.choices[0]?.message?.content
    if (!raw) return fallbackOutput(result)
    return parseOutput(raw, result)
  } catch (err) {
    console.warn('[ai] 调用失败，回退内置文案:', (err as Error).message)
    return fallbackOutput(result)
  }
}
