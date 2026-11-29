export type Emotion = 'neutral' | 'happy' | 'angry' | 'nervous' | 'surprised'

export const EMOTIONS: Emotion[] = ['neutral', 'happy', 'angry', 'nervous', 'surprised']

export const EMOTION_LABEL: Record<Emotion, string> = {
  neutral: '平静',
  happy: '愉悦',
  angry: '愤怒',
  nervous: '紧张',
  surprised: '惊讶',
}

export interface StatDef {
  label: string
  icon: string
}

export interface WorldTheme {
  accent: string
  bg: string
}

export interface WorldVisual {
  /** World picker artwork; also used by dialogue avatars. */
  cover?: string
  background?: string
  artStyle: string
  portraitStyle: string
}

export interface WorldSound {
  bgm: string
  sfx: Record<string, string>
}

export interface GiftBonus {
  itemId: string
  delta: number
  reply: string
}

export interface RoomDef {
  id: string
  name: string
  x: number
  y: number
  adjacent: string[]
  description: string
  dark?: boolean
  lightItem?: string
  locked?: boolean
}

export interface ObjectDef {
  id: string
  roomId: string
  name: string
  kind: 'item' | 'fixture'
  icon: string
  inspectText: string
  itemId?: string
  sanCost?: number
  hpGain?: number
  revealsItem?: string
  unlockWith?: string
  unlocksRoom?: string
  requiresItem?: string
  darkText?: string
  check?: { label: string; dc: number; mod: number }
  successItem?: string
  successText?: string
  failText?: string
  failSan?: number
  ending?: string
}

export interface ItemDef {
  name: string
  icon: string
  description: string
}

export interface NpcDef {
  id: string
  name: string
  roomId: string
  avatar: string
  personality: string
  greeting: string
  hintAtAffinity: number
  hint: string
  giftBonus?: GiftBonus
}

export interface EndingDef {
  title: string
  text: string
}

export interface SceneDialogue {
  id: string
  title: string
  text: string
  /** All conditions must match; later matching entries take priority. */
  when?: {
    flags?: string[]
    minAffinity?: { npcId: string; value: number }
  }
}

export interface ProgressCondition {
  flags?: string[]
  items?: string[]
  minTurn?: number
  minElapsedMinutes?: number
  roomId?: string
  minAffinity?: { npcId: string; value: number }
  ending?: string
}

export interface QuestDef {
  id: string
  title: string
  description: string
  completeWhen: ProgressCondition
  focusObjectId?: string
}

export interface ClueDef {
  id: string
  title: string
  text: string
  source: string
  when: ProgressCondition
}

export interface StoryEventDef {
  id: string
  title: string
  text: string
  when: ProgressCondition
  moves?: { npcId: string; roomId: string }[]
  npcLine?: { npcId: string; text: string }
}

export interface WorldClockDef {
  startMinutes: number
  minutesPerTurn: number
  phases: { fromMinute: number; label: string }[]
  deadlineMinutes?: number
}

export interface World {
  playerRole?: { title: string; background: string; openingGoal: string; suggestedName: string }
  id: string
  title: string
  tags: string[]
  intro: string
  sceneDialogues?: SceneDialogue[]
  quests?: QuestDef[]
  clues?: ClueDef[]
  storyEvents?: StoryEventDef[]
  clock?: WorldClockDef
  stats: { hp: StatDef; san: StatDef }
  badEnding: string
  theme: WorldTheme
  visual: WorldVisual
  sound: WorldSound
  rooms: RoomDef[]
  objects: ObjectDef[]
  items: Record<string, ItemDef>
  npcs: NpcDef[]
  endings: Record<string, EndingDef>
}

export interface WorldMeta {
  id: string
  title: string
  tags: string[]
  intro: string
  theme: WorldTheme
  background?: string
}

export interface NpcState {
  roomId: string
  affinity: number
  emotion: Emotion
}

export interface GameState {
  playerProfile?: { name: string; avatar: string }
  worldTime?: { elapsedMinutes: number }
  storyMemory?: string[]
  turn: number
  hp: number
  san: number
  roomId: string
  inventory: string[]
  revealed: string[]
  flags: Record<string, boolean>
  npcs: Record<string, NpcState>
  ending: string | null
}

export type LogKind = 'narration' | 'npc' | 'dice' | 'system' | 'player'

export interface LogEntry {
  id: number
  turn: number
  kind: LogKind
  npcId?: string
  emotion?: Emotion
  text: string
}

export type Action =
  | { type: 'MOVE'; roomId: string }
  | { type: 'INSPECT'; targetId: string }
  | { type: 'USE_ITEM'; itemId: string; targetId: string }
  | { type: 'TALK'; npcId: string }
  | { type: 'FREE_ACTION'; text: string }

export interface DiceResult {
  label: string
  roll: number
  mod: number
  dc: number
  total: number
  success: boolean
}

export interface EngineEffects {
  hp?: number
  san?: number
  affinity?: { npcId: string; delta: number }[]
  addItems?: string[]
  removeItems?: string[]
  unlockRoom?: string
  move?: string
  flags?: Record<string, boolean>
  ending?: string
}

export interface EngineResult {
  ok: boolean
  error?: string
  dice?: DiceResult
  effects: EngineEffects
  facts: string[]
  npcId?: string
  fallbackNarration: string
  fallbackNpcReply?: string
}

export interface AiOutput {
  aiStatus?: AiStatus
  memory?: string
  narration: string
  npc_reply: string
  npc_emotion: Emotion
  state_changes: {
    hp?: number
    san?: number
    affinity?: Record<string, number>
  }
  suggested_replies?: string[]
}

export interface TurnResponse {
  world?: World
  revision: number
  aiStatus?: AiStatus
  state: GameState
  logs: LogEntry[]
  suggestedReplies?: string[]
}

export interface AiStatus {
  mode: 'ai' | 'offline' | 'unavailable'
  message: string
}

export interface LlmConfigStatus {
  configured: boolean
  maskedKey: string
  baseUrl: string
  model: string
}

export interface TtsConfigStatus {
  configured: boolean
  maskedKey: string
  defaultVoiceId: string
  autoPlayNpc: boolean
  npcVoices: Record<string, string>
}

export interface StateResponse {
  revision: number
  world: World
  state: GameState
  logs: LogEntry[]
}

export function initialState(world: World): GameState {
  const npcs: Record<string, NpcState> = {}
  for (const npc of world.npcs) {
    npcs[npc.id] = { roomId: npc.roomId, affinity: 0, emotion: 'neutral' }
  }
  return {
    turn: 0,
    hp: 100,
    san: 100,
    roomId: world.rooms[0].id,
    inventory: [],
    revealed: [world.rooms[0].id],
    flags: { ['visited_' + world.rooms[0].id]: true },
    ...(world.clock ? { worldTime: { elapsedMinutes: 0 } } : {}),
    npcs,
    ending: null,
  }
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}
