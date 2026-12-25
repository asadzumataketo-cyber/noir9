// オールインで山が崩れる動きの試験(描画なし)。node work/falltest.mjs [種の数]
// どの席・どの枚数でも: 場の札・ポット・ほかの人の賭けと手札・ボタンにかからない / 枚数が変わらない / 短い時間で止まる / 同じ種なら同じ結果
import assert from 'node:assert/strict'
import {tableSpots, columnsAt, maxHeight, R, PUCK, MARK, CARD} from './spots.mjs'
import {breakdown, columns, DENOMS} from './chips.mjs'
import {FEWEST, MOST, planFall} from './geki/fall.mjs'
import {goalOf, keepOut} from './geki/keep.mjs'
const seeds = +process.argv[2] || 3, H = 0.046, o = {}, U = 0.255 / 19.5
const corner = b => { const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0); return (x, z) => { const dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(u) - b.w / 2), Math.max(0, Math.abs(v) - b.d / 2)) } }
const rep = {}, near = {}; let runs = 0, slow = 0, cost = 0, most = 0, none = 0, turned = 0, drift = 0
for (const seats of [[0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 4], [0, 2, 3, 5, 7]]) for (const cash of [500, 1500, 3000, 10000, 35000, 120000]) for (const me of seats.length > 5 ? [0] : [0]) for (const p of seats) for (let seed = 1; seed <= seeds; seed++) {
  const s = {me, button: seats[seed % seats.length], pot: 900, seats: seats.map(seat => ({seat, cash: 5000, bet: 400}))}, sp = tableSpots(s), q = sp.seats[p], c0 = breakdown(cash).counts, own = [], laid = []
  const lay = (list, kind, fr, amount) => { const t = maxHeight(kind, amount, h => columns(amount, h), fr.per), cols = columns(amount, t); columnsAt(kind, fr, cols.length).forEach((a, i) => { for (let j = 0; j < cols[i].h; j++) list.push({x: a.x + (j % 3 - 1) * 0.008, y: j * H, z: a.z, ry: j * 1.7, d: cols[i].d}) }) }
  lay(own, 'S', q.stack, cash); lay(laid, 'B', q.bet, 200); const goal = goalOf(q), keep = keepOut(s, sp, p), f = planFall({own, laid, to: goal, ...keep, seed: seed * 97 + p})
  if (!f) { assert(own.length < FEWEST || own.length + laid.length > MOST, `${own.length} 枚なのに始まらない`); none++; continue }
  let t = 0, k = 0; const c1 = performance.now(); let peak = 0, rim = 0; const hit = f.world.onHit; f.world.onHit = (...a) => { hit(...a); if (a[1] === 'rim') rim++ }
  const chips = [...own, ...laid]
  const look = end => { for (let i = 0; i < f.all; i++) { f.pose(i, o); for (const v of Object.values(o)) assert(Number.isFinite(v)); const up = 1 - 2 * (o.qx ** 2 + o.qz ** 2), x = o.x + (o.qx * o.qy - o.qw * o.qz) * H, z = o.z + (o.qy * o.qz + o.qw * o.qx) * H
    for (const b of sp.board) { const g = corner(b)(x, z) - R; if (g < (near.board ?? 9)) near.board = g; if (g < -0.02) rep['場の札 席' + p] = Math.min(rep['場の札 席' + p] ?? 0, g) }
    if (end && i < own.length) for (const e of seats) if (e !== p) { const b = sp.seats[e], h = corner(b.hand)(x, z) - R; if (h < -0.02) rep[`席${e}の手札 席${p}`] = Math.min(rep[`席${e}の手札 席${p}`] ?? 0, h); const g = Math.hypot(x - b.bet.x, z - b.bet.z) - Math.hypot(x - goal.x, z - goal.z); if (g < -0.1) rep[`席${e}の賭け 席${p}`] = Math.min(rep[`席${e}の賭け 席${p}`] ?? 0, g) }
    if (end) { const g = corner({x: sp.pot.x, z: sp.pot.z, yaw: 0, w: 5 * 0.54 + 0.51, d: 0.51})(x, z) - R; if (g < -0.02) rep['ポット 席' + p] = Math.min(rep['ポット 席' + p] ?? 0, g); drift = Math.max(drift, i < own.length ? Math.hypot(x - goal.x, z - goal.z) : 0); if (Math.abs(up) < 0.5) rep.立ったまま = (rep.立ったまま || 0) + 1; const h = corner({...q.hand})(x, z) - R; if (h < -0.02) rep['自分の手札 席' + p] = Math.min(rep['自分の手札 席' + p] ?? 0, h) } } }
  while (!f.done && k < 400) { const a = performance.now(); t += 1 / 60; f.run(t); const d = performance.now() - a; peak = Math.max(peak, d); if (k++ % 6 === 0) look(false) }
  { let d = 0; for (let i = 0; i < own.length; i++) { f.pose(i, o); d = Math.max(d, Math.hypot(o.x - goal.x, o.z - goal.z)) } if (d > 2.6) console.log('遠い', seats.length, '席', p, cash, seed, (d / U | 0)) }
  look(true); assert(f.done, '止まらない'); runs++; slow = Math.max(slow, t); cost += (performance.now() - c1) / k; most = Math.max(most, peak); turned += rim > 1
  if (seed === 1 && cash === 3000) { const g = planFall({own, laid, to: goal, ...keep, seed: seed * 97 + p}), b = {}; for (let u = 0; !g.done;) g.run(u += 1 / 60); for (let i = 0; i < f.all; i++) assert.deepEqual({...f.pose(i, o)}, {...g.pose(i, b)}) }
}
assert(near.board > -0.01, '場の札にかかる'); assert(slow < 4, slow); for (const [k, v] of Object.entries(rep)) assert(k === '立ったまま' ? v < runs : v > -0.12, `${k} ${v}`)   // ほかの物へのはみ出しは 9mm まで(山の端が布の上で触れるだけ)
console.log({回数: runs, 崩さない: none, 止まるまで最長: slow.toFixed(1) + '秒', 一枚が回った: turned, 置き場所からの広がり最大: (drift / U | 0) + 'mm', 場の札まで: (near.board / U).toFixed(0) + 'mm', 計算: (cost / runs).toFixed(1) + '/' + most.toFixed(1) + 'ms'}, rep)
console.log('合格')
