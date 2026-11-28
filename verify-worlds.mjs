const BASE = 'http://localhost:8787'

async function api(path, body) {
  const res = await fetch(BASE + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
  if (!res.ok) throw new Error(`${path} -> ${res.status}`)
  return res.json()
}
const act = (worldId, action) => api('/api/action', { worldId, action })
const getState = (worldId) => api('/api/state?world=' + worldId)

let failures = 0
function check(cond, label) {
  if (cond) console.log('  ok  ' + label)
  else { failures++; console.log('  FAIL ' + label) }
}

const ROUTES = {
  tang: {
    light: { room: 'appraisal', obj: 'lamp_obj', item: 'horn_lamp', moves: ['appraisal'] },
    reveal: { room: 'hu_shop', obj: 'shelf', item: 'fish_tally', moves: ['west_market', 'hu_shop'] },
    gift: { npc: 'kang', item: 'fish_tally' },
    checkRoom: 'warehouse', checkObj: 'crate', key: 'gilt_key', moves: ['warehouse'],
    door: 'stone_door', finalRoom: 'vault', finalObj: 'casket', ending: 'truth',
    farRoom: 'vault',
  },
  kowloon: {
    light: { room: 'pawn_shop', obj: 'eye_lamp_obj', item: 'eye_lamp', moves: [] },
    reveal: { room: 'archive', obj: 'desk', item: 'ticket_000', moves: ['archive'] },
    gift: { npc: 'owl', item: 'ticket_000', backMoves: ['pawn_shop'] },
    checkRoom: 'clinic', checkObj: 'fridge', key: 'mag_key', moves: ['alley', 'clinic'],
    door: 'vault_door', finalRoom: 'vault', finalObj: 'core', ending: 'truth',
    farRoom: 'vault',
  },
  catcafe: {
    light: { room: 'baking', obj: 'star_lamp_obj', item: 'star_lamp', moves: [] },
    reveal: { room: 'greenhouse', obj: 'flower_bed', item: 'recipe_page', moves: ['lounge', 'greenhouse'] },
    gift: { npc: 'tuanzi', item: 'recipe_page', backMoves: ['lounge'] },
    checkRoom: 'pantry', checkObj: 'cat_bed', key: 'paw_key', moves: ['baking', 'pantry'],
    door: 'attic_door', finalRoom: 'attic', finalObj: 'recipe_box', ending: 'good',
    farRoom: 'attic',
  },
  mobius: {
    light: { room: 'cryo', obj: 'glow_obj', item: 'glow_rod', moves: [] },
    reveal: { room: 'control', obj: 'console', item: 'half_card', moves: ['corridor', 'control'] },
    gift: { npc: 'echo', item: 'half_card' },
    checkRoom: 'lab', checkObj: 'incubator', key: 'ring_key', moves: ['corridor', 'lab'],
    door: 'hatch', finalRoom: 'blackbox', finalObj: 'recorder', ending: 'truth',
    farRoom: 'blackbox',
  },
  xingye: {
    light: { room: 'moon_pavilion', obj: 'candle_lantern_obj', item: 'candle_lantern', moves: ['screen_hall', 'moon_pavilion'] },
    reveal: { room: 'screen_hall', obj: 'gold_screen', item: 'jade_spoon', moves: ['screen_hall'] },
    gift: { npc: 'xingye', item: 'jade_spoon', backMoves: ['teahouse'] },
    checkRoom: 'incense_nook', checkObj: 'incense_chest', key: 'star_key', moves: ['incense_nook'],
    door: 'secret_door', finalRoom: 'archive_room', finalObj: 'memory_scroll', ending: 'stay_with_xingye',
    farRoom: 'archive_room',
  },
}

async function moveChain(w, moves) {
  let s = null
  for (const roomId of moves) {
    const r = await act(w, { type: 'MOVE', roomId })
    s = r.state
    if (s.roomId !== roomId) throw new Error(`MOVE ${roomId} failed: ${JSON.stringify(r.logs)}`)
  }
  return s
}

async function run(w) {
  const R = ROUTES[w]
  console.log('=== ' + w)
  await api('/api/reset', { worldId: w })
  let { state } = await getState(w)
  check(state.turn === 0 && state.revealed.length === 1, 'reset: turn 0, fog covers all but start')

  const before = state.turn
  const bad = await act(w, { type: 'MOVE', roomId: R.farRoom })
  check(bad.state.turn === before && bad.logs[0].kind === 'system', 'non-adjacent/locked MOVE rejected')

  await moveChain(w, R.light.moves)
  let r = await act(w, { type: 'INSPECT', targetId: R.light.obj })
  check(r.state.inventory.includes(R.light.item), 'pickup light item ' + R.light.item)

  await moveChain(w, R.reveal.moves)
  r = await act(w, { type: 'INSPECT', targetId: R.reveal.obj })
  check(r.state.inventory.includes(R.reveal.item), 'reveal item ' + R.reveal.item)

  if (R.gift.backMoves) await moveChain(w, R.gift.backMoves)
  const affBefore = r.state.npcs[R.gift.npc].affinity
  r = await act(w, { type: 'USE_ITEM', itemId: R.gift.item, targetId: R.gift.npc })
  check(r.state.npcs[R.gift.npc].affinity - affBefore >= 5, 'gift bonus affinity +5')
  check(r.state.inventory.includes(R.gift.item), 'gift item kept in inventory')
  for (let i = 0; i < 4 && !r.state.flags['hint_' + R.gift.npc]; i++) {
    r = await act(w, { type: 'TALK', npcId: R.gift.npc })
  }
  check(!!r.state.flags['hint_' + R.gift.npc], 'NPC hint unlocked at affinity threshold')

  const arrived = await moveChain(w, R.moves)
  check(arrived.roomId === R.checkRoom, 'reached dark/check room ' + R.checkRoom)
  let diceSeen = 0
  for (let i = 0; i < 25; i++) {
    r = await act(w, { type: 'INSPECT', targetId: R.checkObj })
    if (r.logs.some((l) => l.kind === 'dice')) diceSeen++
    if (r.state.inventory.includes(R.key)) break
  }
  check(r.state.inventory.includes(R.key), 'check succeeded -> key ' + R.key + ` (${diceSeen} dice rolls)`)
  check(diceSeen >= 1, 'explicit dice log emitted')

  r = await act(w, { type: 'USE_ITEM', itemId: R.key, targetId: R.door })
  check(!r.state.inventory.includes(R.key) && r.state.flags['unlocked_' + R.finalRoom], 'key consumed, room unlocked')

  r = await act(w, { type: 'MOVE', roomId: R.finalRoom })
  check(r.state.roomId === R.finalRoom, 'entered final room')
  r = await act(w, { type: 'INSPECT', targetId: R.finalObj })
  check(r.state.ending === R.ending, 'ending triggered: ' + R.ending)

  const blocked = await act(w, { type: 'INSPECT', targetId: 'room' })
  check(blocked.state.turn === r.state.turn && blocked.logs[0].kind === 'system', 'actions blocked after ending')

  const persisted = await getState(w)
  check(persisted.state.ending === R.ending && persisted.state.turn === r.state.turn, 'state persisted in SQLite')
  check(persisted.logs.length > 10, 'log history persisted (' + persisted.logs.length + ' entries)')

  await api('/api/reset', { worldId: w })
  const fresh = await getState(w)
  check(fresh.state.turn === 0 && fresh.state.ending === null, 'reset clears save')
}

const worlds = await api('/api/worlds')
check(worlds.length === 5, '5 worlds served')
for (const w of ['tang', 'kowloon', 'catcafe', 'mobius', 'xingye']) await run(w)
console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)