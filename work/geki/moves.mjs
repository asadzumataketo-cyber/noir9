// チップの投げ入れ・押し出し・回収と、札を捨てる・のぞく動きを、卓の単位に直して使う所。
// 動きの式は core/(本人の指示の数値)。どの動きも、最後は必ず置き場所(to)にぴったり重なる。描画に依存しない(movestest.mjs で確かめる)
import {CARD, CHIP, UNIT_PER_MM as U} from './core/const.mjs'
import {clamp, lerp, pose, rng, smooth, tilt} from './core/math.mjs'
import {planToss} from './core/toss.mjs'
import {pushWay} from './core/push.mjs'
import {planMuck} from './core/muck.mjs'
const min5 = u => { u = clamp(u); return u ** 3 * (10 - 15 * u + 6 * u * u) }
export const LIFT = 0.13, TOSS_GAP = 0.1, TOSS_MAX = 6, HIGH = 0.5
const mm = p => ({x: p.x / U, y: p.y / U, z: p.z / U})
// チップ1枚。from, to は {x,y,z}(卓の単位、y はチップの底)。ry は置いたときの向き。返すのは {dur, at(秒, 入れ物)}。入れ物は {x,y,z,qx,qy,qz,qw}
// high は放る高さ(手から放るときは、手を離した高さに合わせる)
export function chipMove(kind, from, to, ry, seed, i = 0, high = HIGH) {
  const a = mm(from), b = mm(to), r = rng(seed), h = CHIP.H / 2, out = o => { o.x *= U; o.y = o.y * U - h * U; o.z *= U; return o }
  const rest = o => { tilt(o, 0, 0, ry); o.x = to.x; o.y = to.y; o.z = to.z; return o }
  if (kind === 'toss') {                                      // つまみ上げて、放る。1枚ずつ少し遅れて出る
    const t0 = i * TOSS_GAP, p = planToss({from: a, to: b, seed, floor: b.y, high}), s = p.sample(0, 0, pose()), e = p.sample(0, p.dur, pose()), yaw0 = 2 * Math.atan2(e.qy, e.qw), fix = ((ry - yaw0 + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI
    return {kind, dur: t0 + LIFT + p.dur, land: t0 + LIFT + p.marks.land1, at(t, o) {
      t -= t0; if (t >= LIFT + p.dur) return rest(o)
      if (t < LIFT) { const u = smooth(t / LIFT), l = Math.hypot(s.qy, s.qw) || 1, w = lerp(s.qw / l, s.qw, u), y = lerp(s.qy / l, s.qy, u), x = s.qx * u, z = s.qz * u, n = Math.hypot(x, y, z, w); o.qx = x / n; o.qy = y / n; o.qz = z / n; o.qw = w / n; o.x = a.x;   // 平らな向きから、放る瞬間の傾きへ
         o.z = a.z; o.y = lerp(a.y + h, s.y, u); return out(o) }
      p.sample(0, t - LIFT, o); const q = fix * smooth((t - LIFT) / p.dur), sy = Math.sin(q / 2), cy = Math.cos(q / 2), {qx: x, qy: y, qz: z, qw: w} = o   // 着いたとき、置く向きにそろう
      o.qx = x * cy - z * sy; o.qy = y * cy + w * sy; o.qz = z * cy + x * sy; o.qw = w * cy - y * sy; return out(o)
    }}
  }
  if (kind === 'push') {                                      // 山ごと押す: 加速、等速、一定の減速。上の段ほど少し前へずれて、最後にそろう
    const d = Math.hypot(b.x - a.x, b.z - a.z), T = 0.5 + 0.12 * clamp(d / 500), fx = (b.x - a.x) / (d || 1), fz = (b.z - a.z) / (d || 1), top = Math.min(3.5, d / 60) * clamp(b.y / 26) ** 1.3
    return {kind, dur: T + 0.16, land: T * 0.6, at(t, o) { if (t >= T + 0.16) return rest(o); const w = pushWay(t, T), s = top * smooth((t / T - 0.55) / 0.4) * (1 - smooth((t - T) / 0.16)); tilt(o, 0, 0, ry + 0.25 * (1 - w)); o.x = lerp(a.x, b.x, w) + fx * s; o.z = lerp(a.z, b.z, w) + fz * s; o.y = lerp(a.y, b.y, min5(t / T)) + h; return out(o) }}
  }
  // 回収: 1枚ずつ弧を描いて、勝った人の前に積まれる
  const t0 = i * 0.026, dd = Math.hypot(b.x - a.x, b.z - a.z), F = 0.46 + 0.18 * clamp(dd / 600) + 0.16 * clamp((dd - 600) / 250),   // 遠い席ほど少し長く。卓の端から端ほど遠い時は、1コマで飛びすぎないようさらに少し長く
     up = 55 + 24 * (i % 3) + r() * 8, roll = 0.15 + r() * 0.25, dir = r() * 6.28, turn = (r() - 0.5) * 5
  return {kind: 'collect', dur: t0 + F, land: t0 + F, at(t, o) { const u = clamp((t - t0) / F); if (u >= 1) return rest(o); const f = min5((u - 0.06) / 0.78)
    tilt(o, dir, roll * Math.sin(Math.PI * clamp(u / 0.86)) ** 2, ry + turn * (min5(u) - 1)); o.x = lerp(a.x, b.x, f); o.z = lerp(a.z, b.z, f); o.y = lerp(a.y, b.y, smooth(u)) + h + up * (u < 0.45 ? smooth(u / 0.45) : 1 - smooth((u - 0.45) / 0.55) ** 1.2); return out(o) }}
}
// どの動きにするか。k は置き場所('B3' 賭け、'S3' 持ち、'P' ポット)、n は一度に動く枚数
export const chipKind = (k, n) => k[0] === 'S' ? 'collect' : k[0] === 'B' && n <= TOSS_MAX ? 'toss' : 'push'

// 手札2枚を捨て札置き場へ。from は今の2枚の {x,z,yaw}、to は {x,z}、w は札の幅(卓の単位)、pile は何組目か
export function muckMove(from, to, w, seed, pile = 0) {
  const k = w / CARD.W, r = rng(seed), c = {x: (from[0].x + (from[1] || from[0]).x) / 2 / k, z: (from[0].z + (from[1] || from[0]).z) / 2 / k}
  const p = planMuck({from: c, to: {x: to.x / k + (r() - 0.5) * 26, z: to.z / k + (r() - 0.5) * 16}, seed, yaw: from[0].yaw || 0, floor: pile * 0.7})
  return {k, dur: p.dur, at(i, t, o) { p.sample(i, t, o); o.x *= k; o.y *= k; o.z *= k; return o }}
}
