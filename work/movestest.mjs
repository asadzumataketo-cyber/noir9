// チップの投げ入れ・押し出し・回収、札を捨てる・のぞく動きの試験(描画なし)。node work/movestest.mjs
import assert from 'node:assert/strict'
import {chipKind, chipMove, muckMove, TOSS_MAX} from './geki/moves.mjs'
import {CARD, CHIP, UNIT_PER_MM as U} from './geki/core/const.mjs'
import {tableSpots} from './spots.mjs'
const spots = tableSpots({me: 0, seats: Array.from({length: 9}, (_, seat) => ({seat}))}), H = .046, R = CHIP.D / 2 * U
const low = o => { const s = Math.sqrt(Math.max(0, 1 - (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) ** 2)), c = 1 - 2 * (o.qx * o.qx + o.qz * o.qz); return o.y + Math.min(0, c * CHIP.H * U) - R * s }   // 底の面のいちばん低い所
let n = 0, worst = {in: 0, jump: 0, turn: 0, dur: 0, top: 0}
for (let k = 0; k < 9; k++) for (const [kind, A, B] of [['toss', 'stack', 'bet'], ['push', 'stack', 'bet'], ['push', 'bet', 'pot'], ['collect', 'pot', 'stack']]) for (let s = 0; s < 12; s++) {
  const g = q => q === 'pot' ? spots.pot : spots.seats[k][q], i = s % (kind === 'toss' ? TOSS_MAX : 12), from = {x: g(A).x, y: (s % 8) * H, z: g(A).z}, to = {x: g(B).x + s * .01, y: (i % 6) * H, z: g(B).z}, ry = s * .7, m = chipMove(kind, from, to, ry, s * 97 + k, i), o = {}, p = {}
  m.at(0, o); assert(Math.hypot(o.x - from.x, o.y - from.y, o.z - from.z) < .02, kind + ' 始点'); m.at(m.dur, o)
  assert(Math.hypot(o.x - to.x, o.y - to.y, o.z - to.z) < 1e-9, kind + ' 終点'); assert(Math.abs(Math.abs(o.qy * Math.sin(ry / 2) + o.qw * Math.cos(ry / 2)) - 1) < 1e-9, '向き')
  m.at(0, p); for (let t = 0; t <= m.dur + .05; t += 1 / 240) { m.at(t, o); worst.in = Math.max(worst.in, -low(o) / U); worst.jump = Math.max(worst.jump, Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z)); worst.turn = Math.max(worst.turn, 2 * Math.acos(Math.min(1, Math.abs(o.qx * p.qx + o.qy * p.qy + o.qz * p.qz + o.qw * p.qw)))); if (kind === 'toss') worst.top = Math.max(worst.top, o.y); Object.assign(p, o); n++ }
  worst.dur = Math.max(worst.dur, m.dur)
}
assert(worst.in < .6, '卓に入る ' + worst.in); assert(worst.jump < .14, '飛ぶ ' + worst.jump); assert(worst.turn < .35, '急に回る ' + worst.turn); assert(worst.dur < 1.8, '長い ' + worst.dur); assert(worst.top < 1.3, '高すぎる ' + worst.top)
assert.equal(['S1', 'B1', 'P'].map(k => chipKind(k, 3)).join(), 'collect,toss,push'); assert.equal(chipKind('B1', TOSS_MAX + 1), 'push')
// 捨てる札: 卓に入らず、捨て札置き場の近くで止まる
let far = 0
for (let k = 0; k < 9; k++) for (let s = 1; s < 20; s++) { const h = spots.seats[k].hand, m = muckMove([{x: h.x - .2, z: h.z, yaw: h.yaw}, {x: h.x + .2, z: h.z, yaw: h.yaw}], spots.muck, .78, s, s % 8), o = {}
  for (let t = 0; t <= m.dur; t += 1 / 120) for (const i of [0, 1]) { m.at(i, t, o); assert([o.x, o.y, o.z, o.qw].every(Number.isFinite)); assert(o.y > -.005, '札が卓に入る ' + o.y) }
  for (const i of [0, 1]) { m.at(i, m.dur, o); far = Math.max(far, Math.hypot(o.x - spots.muck.x, o.z - spots.muck.z)) }; assert(m.dur < 1.6, m.dur) }
assert(far < 1, '捨て札置き場から遠い ' + far)
console.log('合格:', n, 'コマ / 卓への入り込み', worst.in.toFixed(2), 'mm / 1コマの動き', worst.jump.toFixed(3), '/ いちばん高い所', worst.top.toFixed(2), '/ 最長', worst.dur.toFixed(2), '秒 / 捨て札のずれ', far.toFixed(2))
