import assert from 'node:assert/strict'
import { reconcilePlayerMessage, splitNpcMessage, type ChatEntry } from './src/services/chatMessages'

const pending: ChatEntry = {
  id: -1, turn: 1, kind: 'player', text: '你：你好', deliveryState: 'sending',
  requestId: 'same-request-on-retry', expectedRevision: 0, action: { type: 'FREE_ACTION', text: '你好' },
}
const earlier: ChatEntry = { id: 10, turn: 0, kind: 'narration', text: '雨夜初访。' }
const confirmed: ChatEntry[] = [
  { id: 11, turn: 1, kind: 'player', text: '你：你好' },
  { id: 12, turn: 1, kind: 'narration', text: '她抬起眼。' },
  { id: 13, turn: 1, kind: 'npc', text: '你来了。' },
]
const sent = reconcilePlayerMessage([earlier, pending], -1, confirmed)
assert.deepEqual(sent, [earlier, ...confirmed])
assert.equal(sent.filter((log) => log.kind === 'player').length, 1)
const retried = reconcilePlayerMessage([earlier, { ...pending, deliveryState: 'failed' }], -1, confirmed)
assert.deepEqual(retried, sent)
const rejected = reconcilePlayerMessage([earlier, pending], -1, [{ id: 14, turn: 0, kind: 'system', text: '这里没有这个物件。' }])
assert.equal(rejected[1].text, pending.text)
assert.equal(rejected[1].deliveryState, 'rejected')
assert.deepEqual(splitNpcMessage('「你好。」她抬眼，烛影轻轻一摇。「坐吧。」'), [
  { kind: 'speech', text: '「你好。」' },
  { kind: 'narration', text: '她抬眼，烛影轻轻一摇。' },
  { kind: 'speech', text: '「坐吧。」' },
])
assert.deepEqual(splitNpcMessage('“你好”是个常用的问候。'), [{ kind: 'speech', text: '“你好”是个常用的问候。' }])
assert.deepEqual(splitNpcMessage('欢迎回来。'), [{ kind: 'speech', text: '欢迎回来。' }])
console.log('PASS chat: one confirmed player message, retry reconciliation, rejected input retained, quoted stage directions separated without dropping text')
