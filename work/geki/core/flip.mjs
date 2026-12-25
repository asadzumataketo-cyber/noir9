// 札をめくる。片方の長い辺が先に持ち上がり、曲がりながら回って、置いた側から平らになる。
// 最後の1枚は、手前の辺をゆっくり丸め上げて(スクイーズ)少し止め、はじけるように開く。
import {CARD, DEG} from './const.mjs'
import {clamp, lerp, range, rng, smooth} from './math.mjs'
import {bendEdge, cardPose, RMIN, unbend, ZONE} from './bend.mjs'
import {lay, mul} from './muck.mjs'
const min5 = u => { u = clamp(u); return u ** 3 * (10 - 15 * u + 6 * u * u) }        // なめらかに始まりなめらかに終わる
const N = 24
// 札を横から見た形。hinge(支点の辺)から先端まで D、crease より先が曲がる。root は支点側の傾き
function profile(D, crease, root, tip) {
  let lo = Infinity, x0 = Infinity, x1 = -Infinity; const c = Math.cos(root), s = Math.sin(root)
  for (let i = 0; i <= N; i++) { const d = D * i / N, e = d <= crease ? {x: d, z: 0} : (e => ({x: crease + e.x, z: e.z}))(bendEdge(d - crease, D - crease, tip)), x = e.x * c - e.z * s, y = e.x * s + e.z * c; if (y < lo) lo = y; if (x < x0) x0 = x; if (x > x1) x1 = x }
  return {lo, mid: (x0 + x1) / 2}
}
// 支点の辺 → 先端 の向きを札の座標の ang で、卓の上の向きを (dx, dz) で渡す
function place(o, to, yaw, ang, D, crease, root, tip, lift, hold) {
  lay(o, yaw)
  // 札の中で支点から先端へ向かう向きが、卓の上でどちらか
  const cx = Math.cos(ang), cy = Math.sin(ang), dx = cx * Math.cos(yaw) - cy * Math.sin(yaw), dz = -cx * Math.sin(yaw) - cy * Math.cos(yaw)
  const pr = profile(D, crease, root, tip), h = Math.sin(root / 2), q = mul([-dz * h, 0, dx * h, Math.cos(root / 2)], [o.qx, o.qy, o.qz, o.qw])
  ;[o.qx, o.qy, o.qz, o.qw] = q
  // 支点の位置: hold=1 なら置いてあった所で押さえたまま、0 なら札の見た目の中心が置き場所の真上
  const hx = lerp(-pr.mid, -D / 2, hold), hy = CARD.T / 2 - Math.min(0, pr.lo) + lift
  // 中心 = 支点 + 回した (D/2)
  const cr = Math.cos(root), sr = Math.sin(root)
  o.x = to.x + dx * (hx + D / 2 * cr); o.z = to.z + dz * (hx + D / 2 * cr); o.y = hy + D / 2 * sr
  unbend(o); o.ox = o.oy = o.oz = o.or = 0
  if (Math.abs(tip) > 1e-4) { o.kind = 1; o.ax = cx * (crease - D / 2); o.ay = cy * (crease - D / 2); o.ang = ang; o.p = D - crease; o.q = tip }
  return o
}
export const FLIP = {T: 0.46, gap: 0.09}
// at は場の札の中心の並び [{x,z}]。1枚なら to だけでよい
export function planFlip({to = {x: 0, z: 0}, at, seed = 1}) {
  const r = rng(seed), list = (at || [to]).map((p, i) => ({p, t0: i * (FLIP.gap + range(r, 0, 0.02)), over: range(r, 11, 16) * DEG, T: FLIP.T * range(r, 0.96, 1.04)}))
  return {
    kind: 'flip', list, dur: Math.max(...list.map(k => k.t0 + k.T)), count: list.length,
    sample(i, t, o = cardPose()) {
      const k = list[i], u = clamp((t - k.t0) / k.T)
      if (u >= 1) return unbend(Object.assign(lay(o, 0, 0, 0, true), {x: k.p.x, y: CARD.T / 2, z: k.p.z}))
      const tip = Math.PI * min5(u / 0.86), root = Math.PI * min5((u - 0.16) / 0.62) + k.over * Math.sin(Math.PI * clamp((u - 0.55) / 0.45)) ** 2
      return place(o, k.p, 0, 0, CARD.W, 0, root, tip - root, 7 * Math.sin(Math.PI * u) ** 2, 0)
    },
  }
}
export const SQUEEZE = {peel: 1.5, hold: 0.32, snap: 0.30, len: [13, 50], tip: 112 * DEG}
export function planSqueeze({to = {x: 0, z: 0}, seed = 1}) {
  const r = rng(seed), D = CARD.L, A = range(r, 0.34, 0.42), B = range(r, 0.62, 0.7), S = SQUEEZE, over = range(r, 10, 14) * DEG
  // 2度ためらいながらめくる(止まり切らずに遅くなる)
  const prog = u => { const f = v => clamp(v), g = 0.42 * smooth(f(u / A)) + 0.28 * smooth(f((u - A * 0.92) / (B - A * 0.92))) + 0.30 * smooth(f((u - B * 0.96) / (1 - B * 0.96))); return g }
  const t1 = S.peel + S.hold
  return {
    kind: 'squeeze', dur: t1 + S.snap, count: 1, marks: {peel: S.peel, snap: t1},
    sample(i, t, o = cardPose()) {
      // 手前の辺を持ち上げる。札は上下を逆に置いてあり、開いたときに正しい向きになる
      const u = clamp((t - t1) / S.snap)
      if (u >= 1) return unbend(Object.assign(lay(o, 0, 0, 0, true), {x: to.x, y: CARD.T / 2, z: to.z}))
      const g = prog(clamp(t / S.peel)), breathe = t > S.peel ? Math.sin((t - S.peel) / S.hold * Math.PI) * 5 * DEG : 0, L = lerp(S.len[0], S.len[1], g)
      let tip = Math.min(S.tip * g ** 0.85, ZONE * L / RMIN) + breathe * (1 - u), root = 0, crease = D - L
      if (u > 0) { const v = min5(u), all = lerp(S.tip, Math.PI, min5(u / 0.8)); root = Math.PI * min5((u - 0.05) / 0.72) + over * Math.sin(Math.PI * clamp((u - 0.6) / 0.4)) ** 2; tip = all - root; crease = lerp(D - S.len[1], 0, smooth(u * 1.6)); return place(o, to, Math.PI, Math.PI / 2, D, crease, root, tip, 9 * Math.sin(Math.PI * u) ** 2, 1 - smooth(u / 0.7)) }
      return place(o, to, Math.PI, Math.PI / 2, D, crease, root, tip, 0, 1)
    },
  }
}
