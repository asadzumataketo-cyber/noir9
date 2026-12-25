// 崩れたチップがかかってはいけない所。置き場所はすべて spots.mjs の tableSpots(と板の並び)から取る(数字は持たない)
import {columnsAt, PUCK, MARK, R} from '../spots.mjs'
export function keepOut(s, sp, seat) {
  const near = seat === s.me ? 0.62 : 0   // 自分の山は手前から見るので、高い分だけ札の下の端に重なって見える。その分よけておく
  const keep = sp.board.map(b => ({x: b.x, z: b.z + near / 2, yaw: b.yaw, w: b.w, d: b.d + near})), line = [], box = (kind, f, n) => { for (const p of columnsAt(kind, f, n)) keep.push({x: p.x, z: p.z, r: R}) }
  box('P', sp.pot, 6); for (const p of s.seats) { const q = sp.seats[p.seat]; if (!q) continue; keep.push({x: q.hand.x, z: q.hand.z, yaw: q.hand.yaw, w: q.hand.w, d: q.hand.d}); if (p.seat === seat) continue; const g = goalOf(q); line.push({x: q.bet.x, z: q.bet.z}); if (Math.hypot(g.x - q.bet.x, g.z - q.bet.z) > 1) line.push(g); box('S', q.stack, 3); keep.push({x: q.allin.x, z: q.allin.z, r: MARK}) }
  const b = s.button !== seat && sp.seats[s.button]?.button; if (b) keep.push({x: b.x, z: b.z, r: PUCK}); return {keep, line}
}
// 押し出す先。普段の賭けの場所へまっすぐ行くと自分の手札にかかる席は、手札をよけた側へずらす
export function goalOf(q, from = q.stack, side = 0.36) {
  const {hand, bet} = q, l = Math.hypot(hand.x, hand.z), ax = hand.x / l, az = hand.z / l, off = (bet.x * az - bet.z * ax), at = bet.x * ax + bet.z * az, s = Math.sign(from.x * az - from.z * ax) || 1
  const c = Math.cos(hand.yaw), n = Math.sin(hand.yaw), gap = g => { let m = 9; for (let k = 0; k <= 12; k++) { const x = from.x + (g.x - from.x) * k / 12 - hand.x, z = from.z + (g.z - from.z) * k / 12 - hand.z, u = x * c - z * n, v = x * n + z * c; m = Math.min(m, Math.hypot(Math.max(0, Math.abs(u) - hand.w / 2), Math.max(0, Math.abs(v) - hand.d / 2))) } return m }
  let best = null; for (const o of [off, off + s * 0.15, off + s * 0.3, off + s * 0.45, s * Math.abs(off)]) { const g = {x: ax * at + az * o, z: az * at - ax * o}, m = gap(g); if (m > R + side) return g; if (!best || m > best.m) best = {...g, m} } return best
}
// 押し出す人の前にあるディーラーボタンは、空いた手元(ALL IN の印の外どなり)へよける
export const buttonAside = q => ({x: q.allin.x + q.stack.tan.x * (MARK + PUCK + 0.08), z: q.allin.z + q.stack.tan.z * (MARK + PUCK + 0.08)})
