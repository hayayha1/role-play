import type {
  Action,
  DiceResult,
  Emotion,
  EngineEffects,
  EngineResult,
  GameState,
  NpcDef,
  ObjectDef,
  World,
} from './types'
import { EMOTIONS, clamp } from './types'

function roomById(world: World, id: string) {
  return world.rooms.find((r) => r.id === id)
}

function objectById(world: World, id: string) {
  return world.objects.find((o) => o.id === id)
}

function npcById(world: World, id: string) {
  return world.npcs.find((n) => n.id === id)
}

export function visibleObjects(world: World, state: GameState): ObjectDef[] {
  return world.objects.filter(
    (o) => o.roomId === state.roomId && !(o.kind === 'item' && state.flags['taken_' + o.id])
  )
}

export function npcsInRoom(world: World, state: GameState): NpcDef[] {
  return world.npcs.filter((n) => state.npcs[n.id]?.roomId === state.roomId)
}

function rollD20(label: string, dc: number, mod: number): DiceResult {
  const roll = 1 + Math.floor(Math.random() * 20)
  const total = roll + mod
  return { label, roll, mod, dc, total, success: total >= dc }
}

function invalid(error: string): EngineResult {
  return { ok: false, error, effects: {}, facts: [], fallbackNarration: '' }
}

export function resolveAction(world: World, state: GameState, action: Action): EngineResult {
  if (state.ending) {
    return invalid('故事已经结束。点击右上角「重新开局」再来一次。')
  }

  const here = roomById(world, state.roomId)!

  switch (action.type) {
    case 'MOVE': {
      const target = roomById(world, action.roomId)
      if (!target) return invalid('那里并不存在。')
      if (!here.adjacent.includes(target.id)) return invalid('太远了，只能移动到相邻的房间。')
      if (target.locked && !state.flags['unlocked_' + target.id]) {
        return invalid(`${target.name}的门被牢牢锁住了。也许需要找到钥匙。`)
      }
      return {
        ok: true,
        effects: { move: target.id, flags: { ['visited_' + target.id]: true } },
        facts: [`玩家从「${here.name}」移动到「${target.name}」`, `房间景象：${target.description}`],
        fallbackNarration: `你走进${target.name}。${target.description}`,
      }
    }

    case 'INSPECT': {
      if (action.targetId === 'room') {
        const objs = visibleObjects(world, state).map((o) => o.name)
        const npcs = npcsInRoom(world, state).map((n) => n.name)
        const parts = [here.description]
        if (objs.length) parts.push(`你注意到：${objs.join('、')}。`)
        if (npcs.length) parts.push(`${npcs.join('、')}也在这里。`)
        return {
          ok: true,
          effects: {},
          facts: [`玩家环顾「${here.name}」`, ...parts],
          fallbackNarration: parts.join(' '),
        }
      }

      const npc = npcById(world, action.targetId)
      if (npc && state.npcs[npc.id].roomId === state.roomId) {
        return {
          ok: true,
          effects: {},
          facts: [`玩家打量「${npc.name}」`, `NPC 设定：${npc.personality}`],
          npcId: npc.id,
          fallbackNarration: `你仔细打量着${npc.name}。对方察觉到了你的目光。`,
        }
      }

      const obj = objectById(world, action.targetId)
      if (!obj || obj.roomId !== state.roomId) return invalid('这里没有那个东西。')
      if (obj.kind === 'item' && state.flags['taken_' + obj.id]) return invalid('已经拿走了。')
      if (here.dark && here.lightItem && !state.inventory.includes(here.lightItem)) {
        return invalid(`这里太暗，先带上${world.items[here.lightItem]?.name ?? '照明工具'}再调查。`)
      }

      if (obj.kind === 'item' && obj.itemId) {
        return {
          ok: true,
          effects: { addItems: [obj.itemId], flags: { ['taken_' + obj.id]: true } },
          facts: [`玩家调查「${obj.name}」并拾取了物品「${world.items[obj.itemId].name}」`, obj.inspectText],
          fallbackNarration: `${obj.inspectText} 你把它收进了背包。`,
        }
      }

      const effects: EngineEffects = {}
      const facts: string[] = [`玩家调查「${obj.name}」`]
      let narration = obj.inspectText

      if (obj.requiresItem && !state.inventory.includes(obj.requiresItem)) {
        return {
          ok: true,
          effects: {},
          facts: [...facts, '缺少光源，调查失败', obj.darkText ?? ''],
          fallbackNarration: obj.darkText ?? obj.inspectText,
        }
      }

      if (obj.check && !state.flags['opened_' + obj.id]) {
        const dice = rollD20(obj.check.label, obj.check.dc, obj.check.mod)
        if (dice.success) {
          effects.addItems = obj.successItem ? [obj.successItem] : []
          effects.flags = { ['opened_' + obj.id]: true }
          narration = obj.successText ?? obj.inspectText
          facts.push(`${dice.label}检定成功（${dice.roll}+${dice.mod}=${dice.total} ≥ ${dice.dc}）`)
          if (obj.successItem) facts.push(`获得物品「${world.items[obj.successItem].name}」`)
        } else {
          effects.san = -(obj.failSan ?? 0)
          narration = obj.failText ?? '你失败了。'
          facts.push(`${dice.label}检定失败（${dice.roll}+${dice.mod}=${dice.total} < ${dice.dc}）`)
          facts.push(`理智减少 ${obj.failSan ?? 0}，可以再次尝试`)
        }
        return { ok: true, dice, effects, facts, fallbackNarration: narration }
      }

      if (obj.check && state.flags['opened_' + obj.id]) {
        return {
          ok: true,
          effects: {},
          facts: [...facts, `${obj.name}已经被打开`],
          fallbackNarration: `${obj.name}已经调查过了，里面没有新的线索。`,
        }
      }

      if (obj.revealsItem && !state.flags['found_' + obj.id]) {
        effects.addItems = [obj.revealsItem]
        effects.flags = { ['found_' + obj.id]: true }
        facts.push(`发现物品「${world.items[obj.revealsItem].name}」`)
        narration = `${obj.inspectText} 你拿到了「${world.items[obj.revealsItem].name}」。`
      } else if (obj.revealsItem) {
        narration = `${obj.name}已经搜过了，没有新的发现。`
        facts.push('已经搜过了')
      }

      if (obj.hpGain) {
        if (!state.flags['used_' + obj.id]) {
          effects.hp = (effects.hp ?? 0) + obj.hpGain
          effects.flags = { ...(effects.flags ?? {}), ['used_' + obj.id]: true }
          facts.push(`恢复 ${obj.hpGain} 点${world.stats.hp.label}`)
        } else {
          narration = '这里已经空了，只剩一点余温。'
          facts.push('已经用过了')
        }
      }

      if (obj.sanCost) {
        effects.san = (effects.san ?? 0) - obj.sanCost
        facts.push(`理智减少 ${obj.sanCost}`)
      }

      if (obj.ending) {
        effects.ending = obj.ending
        facts.push(`触发结局「${world.endings[obj.ending].title}」`)
      }

      effects.flags = { ...effects.flags, ['inspected_' + obj.id]: true }
      return { ok: true, effects, facts, fallbackNarration: narration }
    }

    case 'USE_ITEM': {
      if (!state.inventory.includes(action.itemId)) return invalid('背包里没有这件物品。')
      const item = world.items[action.itemId]
      if (!item) return invalid('未知的物品。')

      const targetNpc = npcById(world, action.targetId)
      if (targetNpc && state.npcs[targetNpc.id].roomId === state.roomId) {
        const gift =
          targetNpc.giftBonus && targetNpc.giftBonus.itemId === action.itemId
            ? targetNpc.giftBonus
            : null
        const delta = gift ? gift.delta : 2
        const giftFlag = `gift_${targetNpc.id}_${action.itemId}`
        const alreadyShown = state.flags[giftFlag]
        return {
          ok: true,
          effects: alreadyShown ? {} : { affinity: [{ npcId: targetNpc.id, delta }], flags: { [giftFlag]: true } },
          facts: [`玩家把「${item.name}」展示给「${targetNpc.name}」`, alreadyShown ? '已展示过此物品，不重复增加好感' : `好感度 +${delta}（物品保留）`],
          npcId: targetNpc.id,
          fallbackNarration: `你把${item.name}递到${targetNpc.name}面前。对方的眼神起了变化。`,
          fallbackNpcReply:
            alreadyShown ? `这件${item.name}我们已经看过了，继续寻找其他线索吧。` : gift?.reply ?? `「${item.name}？」${targetNpc.name}端详了片刻，若有所思。`,
        }
      }

      const obj = objectById(world, action.targetId)
      if (!obj || obj.roomId !== state.roomId) return invalid('这里没有那个东西。')

      if (obj.unlockWith === action.itemId && obj.unlocksRoom) {
        const room = roomById(world, obj.unlocksRoom)!
        return {
          ok: true,
          effects: {
            removeItems: [action.itemId],
            unlockRoom: obj.unlocksRoom,
            flags: { ['unlocked_' + obj.unlocksRoom]: true },
          },
          facts: [
            `玩家用「${item.name}」打开了「${obj.name}」`,
            `钥匙被消耗，「${room.name}」已解锁`,
          ],
          fallbackNarration: `钥匙转动三圈，铁门发出沉闷的轰响，缓缓开启。${room.name}就在门后。`,
        }
      }

      return {
        ok: true,
        effects: {},
        facts: [`玩家尝试把「${item.name}」用在「${obj.name}」上`, '没有产生任何效果'],
        fallbackNarration: `你试了试，${item.name}和${obj.name}之间似乎毫无关系。什么也没有发生。`,
      }
    }

    case 'TALK': {
      const npc = npcById(world, action.npcId)
      if (!npc || state.npcs[npc.id].roomId !== state.roomId) return invalid('对方不在这里。')
      const st = state.npcs[npc.id]
      const newAffinity = st.affinity + 2
      const effects: EngineEffects = { affinity: [{ npcId: npc.id, delta: 2 }] }
      const facts = [`玩家与「${npc.name}」交谈`, `好感度 +2（当前 ${newAffinity}）`]
      let reply: string
      if (!state.flags['met_' + npc.id]) {
        effects.flags = { ['met_' + npc.id]: true }
        reply = npc.greeting
        facts.push('初次见面')
      } else if (newAffinity >= npc.hintAtAffinity && !state.flags['hint_' + npc.id]) {
        effects.flags = { ['hint_' + npc.id]: true }
        reply = npc.hint
        facts.push(`好感度达到 ${npc.hintAtAffinity}，NPC 透露关键线索`)
      } else {
        reply = state.flags['hint_' + npc.id] ? npc.hint : `先看看周围留下的线索吧。${here.description}`
        facts.push('NPC 结合当前线索继续交流')
      }
      return {
        ok: true,
        effects,
        facts,
        npcId: npc.id,
        fallbackNarration: `你向${npc.name}搭话。`,
        fallbackNpcReply: reply,
      }
    }

    case 'FREE_ACTION': {
      const text = action.text?.trim()
      if (!text) return invalid('你想做什么？')
      const npcsHere = world.npcs.filter((n) => state.npcs[n.id]?.roomId === state.roomId)
      const mentionedNpc = npcsHere.find((n) => text.includes(n.name)) ?? npcsHere[0]
      const isRiskyAction = /(强行|撬开|打破|破门|翻找|搜查|潜行|偷|攻击|躲避|跳跃|攀爬)/.test(text)

      if (mentionedNpc && !isRiskyAction) {
        const cleanSpeech = text.replace(/^我说：?[“"]?/, '').replace(/[”"]$/, '')
        const npcState = state.npcs[mentionedNpc.id]
        const firstMeeting = !state.flags['met_' + mentionedNpc.id]
        const knowsHint = npcState.affinity + 1 >= mentionedNpc.hintAtAffinity
        const revealsHint = knowsHint && !state.flags['hint_' + mentionedNpc.id]
        const asksIdentity = /(你是谁|怎么称呼|叫什么|自我介绍)/.test(cleanSpeech)
        const asksMeaning = /(什么意思|为什么|怎么回事|秘密|线索|怎么办|接下来)/.test(cleanSpeech)
        const reply = revealsHint ? mentionedNpc.hint : asksIdentity ? `我是${mentionedNpc.name}。${mentionedNpc.personality}`
          : asksMeaning ? (knowsHint ? mentionedNpc.hint : `${mentionedNpc.greeting} 先留意一下${here.name}里能调查的东西吧。`)
          : firstMeeting ? mentionedNpc.greeting
          : knowsHint ? mentionedNpc.hint
          : `不用急，我们还有时间说话。${here.description}`
        return {
          ok: true,
          effects: { affinity: [{ npcId: mentionedNpc.id, delta: 1 }], flags: { ['met_' + mentionedNpc.id]: true, ...(knowsHint ? { ['hint_' + mentionedNpc.id]: true } : {}) } },
          npcId: mentionedNpc.id,
          facts: [
            `玩家在「${world.rooms.find((r) => r.id === state.roomId)?.name ?? ''}」对 ${mentionedNpc.name} 表达或互动：「${cleanSpeech}」`,
            '请结合角色性格给出自然、沉浸的回应台词（npc_reply）',
            ...(revealsHint ? [`角色本轮主动透露关键信息，必须体现：${mentionedNpc.hint}`] : []),
          ],
          fallbackNarration: `你看向${mentionedNpc.name}，轻声开口。`,
          fallbackNpcReply: reply,
        }
      }

      const dice = rollD20('幸运', 10, 0)
      return {
        ok: true,
        dice,
        npcId: mentionedNpc?.id,
        effects: {},
        facts: [
          `玩家尝试自由行动：「${text}」`,
          `幸运检定${dice.success ? '成功' : '失败'}（${dice.roll} ≥/${dice.roll} < ${dice.dc}）`,
          '自由行动不改变物品、房间或剧情标记，只可能引起小幅数值波动',
        ],
        fallbackNarration: dice.success
          ? `你试着${text}——动作干脆利落，顺利完成了尝试。`
          : `你试着${text}，但周围的环境似乎有些阻碍，没能如愿。`,
        fallbackNpcReply: mentionedNpc
          ? `${mentionedNpc.name}在一旁注视着你的举动，神情微妙地变化了一下。`
          : undefined,
      }
    }
  }
}

export function applyEffects(state: GameState, effects: EngineEffects): void {
  if (effects.hp) state.hp = clamp(state.hp + effects.hp, 0, 100)
  if (effects.san) state.san = clamp(state.san + effects.san, 0, 100)
  if (effects.affinity) {
    for (const { npcId, delta } of effects.affinity) {
      const npc = state.npcs[npcId]
      if (npc) npc.affinity = clamp(npc.affinity + delta, -100, 100)
    }
  }
  if (effects.addItems) {
    for (const id of effects.addItems) {
      if (!state.inventory.includes(id)) state.inventory.push(id)
    }
  }
  if (effects.removeItems) {
    state.inventory = state.inventory.filter((id) => !effects.removeItems!.includes(id))
  }
  if (effects.flags) Object.assign(state.flags, effects.flags)
  if (effects.move) {
    state.roomId = effects.move
    if (!state.revealed.includes(effects.move)) state.revealed.push(effects.move)
  }
  if (effects.unlockRoom && !state.revealed.includes(effects.unlockRoom)) {
    // 解锁即可见（地图上显示为已解锁但未探索）
    state.revealed.push(effects.unlockRoom)
  }
  if (effects.ending) state.ending = effects.ending
}

export function applySoftChanges(
  state: GameState,
  changes: { hp?: number; san?: number; affinity?: Record<string, number> },
  npcId?: string,
  emotion?: string
): void {
  if (typeof changes.hp === 'number') state.hp = clamp(state.hp + clamp(changes.hp, -10, 10), 0, 100)
  if (typeof changes.san === 'number') state.san = clamp(state.san + clamp(changes.san, -10, 10), 0, 100)
  if (changes.affinity) {
    for (const [id, delta] of Object.entries(changes.affinity)) {
      const npc = state.npcs[id]
      if (npc && typeof delta === 'number') npc.affinity = clamp(npc.affinity + clamp(delta, -10, 10), -100, 100)
    }
  }
  if (npcId && emotion && state.npcs[npcId]) {
    if (EMOTIONS.includes(emotion as Emotion)) state.npcs[npcId].emotion = emotion as Emotion
  }
}

export function checkBadEnding(state: GameState, world: World): boolean {
  if (state.san <= 0 && !state.ending) {
    state.ending = world.badEnding
    return true
  }
  return false
}
