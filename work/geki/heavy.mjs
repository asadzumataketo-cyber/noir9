// 操作2のチップの動き: つまむ → 持ち上げる → 投げる → どすんと着いて、少し滑って止まる。
// 重く見せる決まり: 落ちる速さは本物の重力のまま(高さだけ縮めると、ゆっくり落ちて軽く見える)。ほとんど跳ねない。着くと、布とのこすれで止まる。くるくる回らない。
// 描画に依存しない(heavytest.mjs で確かめる)。長さは卓の単位、時間は秒。どの動きも最後は置き場所にぴったり重なる。操作1・ほかの人のチップには使わない
import {CHIP, FELT, G, UNIT_PER_MM as U} from './core/const.mjs'
export const GRAV = G * U, MU = FELT.muChip, R = CHIP.R * U
export const BEAT = {pinch: 0.16, lift: 0.18, stay: 0.03, high: 0.5}        // つまむまで、持ち上げ、ひと呼吸、持ち上げる高さ
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = u => { u = clamp(u); return u * u * (3 - 2 * u) }, ease = u => { u = clamp(u); return u ** 3 * (10 - 15 * u + 6 * u * u) }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
// 進む向き d の前の縁を a だけ上げて、ry だけ回した向き
function turn(o, d, a, ry) { const s = Math.sin(a / 2), w = Math.cos(a / 2), x = -d.z * s, z = d.x * s, y2 = Math.sin(ry / 2), w2 = Math.cos(ry / 2); o.qx = x * w2 - z * y2; o.qy = w * y2; o.qz = z * w2 + x * y2; o.qw = w * w2; return o }
const rest = (o, p) => { o.x = p.to.x; o.y = p.to.y; o.z = p.to.z; o.qx = o.qz = 0; o.qy = Math.sin(p.ry / 2); o.qw = Math.cos(p.ry / 2); return o }

// items: [{x, y, z 今の場所, slot: {x, y, z} 束の中での場所, to: {x, y, z}, ry0 今の回り, ry 置いた時の回り}]
// at: 束の底のいまの場所、base: 持ち上げる前の場所、tp: つまみ終わるまで、tl: 持ち上げ終わるまで(どちらも残りの秒)
// short: 着く所にもうチップがある時など、滑らせずに落とす。ok(x, z): 腕が届くか
export function planThrow({items, at, base, tp = 0, tl = BEAT.lift, short = false, ok = () => true, high = BEAT.high, lean = null}) {
  const n = items.length, mid = k => items.reduce((t, p) => t + p.to[k], 0) / n, C = {x: mid('x'), z: mid('z')}, D0 = Math.hypot(C.x - at.x, C.z - at.z), d = D0 > 0.01 ? {x: (C.x - at.x) / D0, z: (C.z - at.z) / D0} : {x: 0, z: -1}
  const top = base.y + high, back = Math.min(0.1, D0 * 0.05), A = {x: at.x - d.x * back, z: at.z - d.z * back}
  let go = Math.min(0.95, D0 * 0.38); while (go > 0.15 && !ok(at.x + d.x * go, at.z + d.z * go)) go -= 0.08
  const P = {x: at.x + d.x * go, y: top + 0.04, z: at.z + d.z * go}, D = Math.max(0.05, D0 - go), slide = short ? Math.min(0.09, D * 0.1) : Math.min(0.6, D * 0.24), t1 = clamp(0.115 + 0.017 * D, 0.125, 0.19), v = (D - slide) / t1
  const ts = clamp(2 * (go + back) / v, 0.12, 0.2), tr = tp + tl + BEAT.stay + ts, land = tr + t1, tk = Math.sqrt(2 * slide / (MU * GRAV)), a0 = (lean ?? (n <= 2 ? 8 : 4.5)) * Math.PI / 180, dur = land + Math.max(tk, 0.17)
  // 束の底の道すじ。返すのは傾き
  const path = (t, o) => {
    const l = smooth((t - tp) / Math.max(tl, 1e-3)), s = clamp((t - tp - tl - BEAT.stay) / ts)
    o.x = at.x + (A.x - at.x) * l + (P.x - A.x) * s * s; o.z = at.z + (A.z - at.z) * l + (P.z - A.z) * s * s; o.y = at.y + (top - at.y) * l + (P.y - top) * s; return a0 * (-0.55 * l * (1 - s) + s * s) }
  const g0 = {}, e0 = path(0, g0), tb = Math.max(tp, 0.09)
  const mv = items.map((p, i) => {
    const q = p.slot, off = {x: p.to.x - C.x, z: p.to.z - C.z}, y1 = P.y + q.y, rise = R * Math.sin(a0), vy = (p.to.y + rise - y1 + GRAV * t1 * t1 / 2) / t1, spin = wrap(p.ry - (p.ry0 ?? p.ry)), g = {}
    const held = (t, o) => { const a = path(t, g); o.x = g.x + q.x - d.x * q.y * Math.sin(a); o.z = g.z + q.z - d.z * q.y * Math.sin(a); o.y = g.y + q.y * Math.cos(a); return a }
    const s0 = {}; held(0, s0); const far = {x: p.x - s0.x, y: p.y - s0.y, z: p.z - s0.z}, hop = Math.hypot(far.x, far.z) > 0.12 ? 0.1 : 0, r0 = {}; held(tr, r0); const fix = {x: r0.x - P.x - q.x, y: r0.y - y1, z: r0.z - P.z - q.z}
    return {dur, land, release: tr, at(t, o) {
      if (t >= dur) return rest(o, p); t = Math.max(0, t); let a; const ry = p.ry - spin * (1 - smooth((t - tp) / (dur - tp)))
      if (t <= tr) { a = held(t, o); const e = 1 - smooth(t / tb); if (e > 0) { o.x += far.x * e; o.y += far.y * e + hop * Math.sin(Math.PI * clamp(t / tb)); o.z += far.z * e } }
      else if (t < land) { const f = t - tr, u = f / t1, w = smooth(u); a = a0; o.x = P.x + d.x * v * f + q.x * (1 - w) + off.x * w + fix.x * (1 - w); o.z = P.z + d.z * v * f + q.z * (1 - w) + off.z * w + fix.z * (1 - w); o.y = y1 + vy * f - GRAV * f * f / 2 + fix.y * (1 - u) }
      else { const f = t - land, k = tk > 0 ? clamp(f / tk) : 1, s = slide * (1 - (1 - k) ** 2), j = Math.min(6, q.y / (CHIP.H * U))
        a = a0 * (1 - clamp(f / 0.05)) ** 2 + (f > 0.05 ? a0 * 0.16 * Math.abs(Math.sin((f - 0.05) / 0.045 * Math.PI)) * (1 - clamp((f - 0.05) / 0.11)) : 0)      // 前の縁がばたんと落ち、1、2回だけ小さく鳴る
        o.x = p.to.x - d.x * (slide - s); o.z = p.to.z - d.z * (slide - s); o.y = p.to.y + R * Math.sin(a) + j * 0.009 * Math.exp(-f / 0.05) * Math.abs(Math.sin(f / 0.045 * Math.PI)) * (1 - clamp(f / 0.17)) }
      return turn(o, d, a, ry)
    }} })
  return {mv, release: tr, land, dur, speed: v, n, x: C.x}
}

// 手で持って運び、置く(選ぶ・戻す・積む)。items は planThrow と同じで、slot は使わない。下のチップから順に渡す
// 先に上げて、運んで、置き場所のすぐ上で指を離すと、残りは落ちる
export function planSet({items, tp = 0, high = 0.2}) {
  const a = items[0], dist = Math.hypot(a.to.x - a.x, a.to.z - a.z), up = Math.max(a.y, a.to.y) + high, held = a.y > Math.min(a.to.y + 0.12, 0.3) && tp === 0, tu = held ? 0.02 : 0.11, tc = 0.11 + Math.min(0.14, dist * 0.06), gap = 0.05, td = 0.07, drop = Math.sqrt(2 * gap / GRAV), rel = tp + tu + tc + td, land = rel + drop, dur = land + 0.15, peak = held ? Math.max(a.y, a.to.y + 0.12) : up
  const d = dist > 0.01 ? {x: (a.to.x - a.x) / dist, z: (a.to.z - a.z) / dist} : {x: 0, z: -1}
  const mv = items.map((p, i) => { const spin = wrap(p.ry - (p.ry0 ?? p.ry)), dy = p.y - a.y, e = p.to.y - a.to.y
    return {dur, land, release: rel, at(t, o) {
      if (t >= dur) return rest(o, p); t = Math.max(0, t); const c = ease((t - tp - tu * 0.6) / (tu * 0.4 + tc)), ry = p.ry - spin * c; let tilt = 0
      o.x = p.x + (p.to.x - p.x) * c; o.z = p.z + (p.to.z - p.z) * c
      if (t < rel) { const l = smooth((t - tp) / tu), w = smooth((t - tp - tu - tc * 0.5) / (tc * 0.5 + td)); o.y = a.y + (peak - a.y) * l + (a.to.y + gap - peak) * w + dy + (e - dy) * l; tilt = -0.10 * Math.sin(Math.PI * c) }
      else if (t < land) o.y = p.to.y + gap - GRAV * (t - rel) ** 2 / 2
      else { const f = t - land; o.y = p.to.y + (0.004 + Math.min(6, i) * 0.007) * Math.exp(-f / 0.04) * Math.abs(Math.sin(f / 0.04 * Math.PI)) * (1 - f / 0.15) }
      return turn(o, d, tilt, ry) }} })
  return {mv, release: rel, land, dur, n: items.length, x: a.to.x, on: a.to.y > 0.01}
}
