// 手から離れた札とチップの飛び方。長さ mm、時間 秒。1/240 秒きざみで先に全部計算するので、予測線と本番の道すじは同じになる。
// ThrowProfile(本人のUnity版)と同じ項目を持つ。数字は、体育館ほど広い所へ投げる値(12m/秒)ではなく、卓の上の 50〜90cm に合わせた値。
import {CARD, CHIP, DEG, G, TOSS} from './const.mjs'
import {clamp, pose, rest, rng, tilt} from './math.mjs'
import {cardPose, unbend} from './bend.mjs'
import {lay} from './muck.mjs'
export const PROFILES = {
  card: {kind: 'card', throwSpeed: 2.9, speed: [0.3, 5.2], upwardAngleDeg: 4, spinSpeedRad: 42, liftCoefficient: 0.8, bankTorque: 0.08, linearDrag: 0.8, angularDrag: 0.25, gravityScale: 1, attack: 6, friction: 0.48, bounce: 0.12},
  card_slide: {kind: 'card', throwSpeed: 2.5, speed: [0.3, 4.6], upwardAngleDeg: 1.5, spinSpeedRad: 18, liftCoefficient: 0.35, bankTorque: 0.03, linearDrag: 0.65, angularDrag: 0.3, gravityScale: 1, attack: 3, friction: 0.42, bounce: 0.06},
  card_muck2: {kind: 'card', throwSpeed: 3.1, speed: [0.3, 5.4], upwardAngleDeg: 5.5, spinSpeedRad: 32, liftCoefficient: 0.55, bankTorque: 0.06, linearDrag: 0.72, angularDrag: 0.22, gravityScale: 1, attack: 5, friction: 0.5, bounce: 0.14},
  chip: {kind: 'chip', throwSpeed: 1.7, speed: [0.2, 3.4], upwardAngleDeg: 20, spinSpeedRad: 9, liftCoefficient: 0, bankTorque: 0, linearDrag: 0.05, angularDrag: 0.1, gravityScale: 1, attack: 4, friction: 0.42, bounce: 0.32},
  chip_flick: {kind: 'chip', throwSpeed: 1.9, speed: [0.25, 3.6], upwardAngleDeg: 28, spinSpeedRad: 22, liftCoefficient: 0, bankTorque: 0, linearDrag: 0.05, angularDrag: 0.08, gravityScale: 1, attack: 5, friction: 0.4, bounce: 0.36},
  chip_drop: {kind: 'chip', throwSpeed: 1.55, speed: [0.2, 3.1], upwardAngleDeg: 14, spinSpeedRad: 6, liftCoefficient: 0, bankTorque: 0, linearDrag: 0.06, angularDrag: 0.12, gravityScale: 1, attack: 3, friction: 0.46, bounce: 0.22},
}
export const profileOf = (profiles, kind, style) => (style && profiles[kind + '_' + style]) || profiles[kind]
export const STEP = 1 / 240
const half = Math.hypot(CARD.W, CARD.L) * 0.42
// start = {x, y, z, yaw 札の向き, tx, tz 傾き}。heading は飛ぶ向き(0 で +z、正で +x)、speed は m/秒、hand は手の速さ mm/秒
export function fly(p, start, heading, speed, hand = [0, 0, 0], seed = 1, floor = 0) {
  const r = rng(seed), up = p.upwardAngleDeg * DEG, s = Math.sin(heading), c = Math.cos(heading), V = speed * 1000
  let x = start.x, y = start.y, z = start.z, yaw = start.yaw || 0, tx = start.tx || 0, tz = start.tz || 0, w = -p.spinSpeedRad
  let vx = V * Math.cos(up) * s + hand[0] * 0.25, vy = V * Math.sin(up) + hand[1] * 0.25, vz = V * Math.cos(up) * c + hand[2] * 0.25
  const card = p.kind === 'card', P = [], hits = []; let down = false, settle = -1, a0 = 0, phi = heading + Math.PI / 2, still = 0
  const push = () => P.push([x, y, z, yaw, tx, tz])
  push()
  for (let n = 1; n < 240 * 4; n++) {
    const h = STEP, v = Math.hypot(vx, vy, vz)
    vy -= G * p.gravityScale * h; const k = Math.exp(-p.linearDrag * h); vx *= k; vy *= k; vz *= k
    if (card && v > 400 && y > floor + 1.5) {
      // 揚力: 札の面に下から当たる風の分だけ、進む向きと直角に持ち上げる
      const N = [-Math.sin(tz), Math.cos(tx) * Math.cos(tz), Math.sin(tx)], dot = (vx * N[0] + vy * N[1] + vz * N[2]) / v, L = [N[0] - vx / v * dot, N[1] - vy / v * dot, N[2] - vz / v * dot], l = Math.hypot(...L) || 1
      const a = p.liftCoefficient * (v / 1000) ** 2 * clamp(-dot / Math.sin(6 * DEG), -1, 1.7) * 1000 * h; vx += L[0] / l * a; vy += L[1] / l * a; vz += L[2] / l * a
      // 回転で姿勢は保たれ、風に押された分だけ、ゆっくり横へ傾く(バンク)
      const b = p.bankTorque * (v / 1000) * h, f = Math.hypot(vx, vz) || 1, roll = b * Math.sign(-w); tx += roll * vx / f; tz += roll * vz / f
    }
    w *= Math.exp(-p.angularDrag * h); x += vx * h; y += vy * h; z += vz * h; yaw += w * h
    if (card) {
      const lean = Math.hypot(tx, tz), low = CARD.T / 2 + half * Math.sin(lean)
      if (y <= floor + low) {
        if (vy < -60) hits.push({t: n * h, speed: Math.hypot(vy, Math.hypot(vx, vz) * 0.35) / 1000, x, z})
        if (vy < 0) { const q = Math.hypot(vx, vz), j = Math.max(0, 1 - p.friction * -vy / (q + 1)); vx *= j; vz *= j }        // 当たった強さの分だけ、こすれて遅くなる
        y = floor + low; vy = vy < -250 ? -vy * p.bounce : 0
        const e = Math.exp(-34 * h); tx *= e; tz *= e; y = floor + CARD.T / 2 + half * Math.sin(Math.hypot(tx, tz))
        const f = Math.hypot(vx, vz), d = Math.min(f, p.friction * G * h); if (f) { vx -= vx / f * d; vz -= vz / f * d } w -= Math.sign(w) * Math.min(Math.abs(w), 95 * h); down = true
      }
    } else if (settle < 0) {
      const a = Math.hypot(tx, tz); if (y <= floor + rest(a)) {
        hits.push({t: n * h, speed: Math.hypot(vy, Math.hypot(vx, vz) * 0.35) / 1000, x, z}); y = floor + rest(a); down = true; vx *= 0.62; vz *= 0.62
        if (vy < -420) { vy = -vy * p.bounce; const t = 5 * DEG + r() * 4 * DEG; tx = Math.cos(heading) * t; tz = -Math.sin(heading) * t } else { settle = n * h; a0 = Math.max(a, 6 * DEG); phi = Math.atan2(tz, tx); vy = 0 }
      }
    } else { // 縁で回りながら止まる
      const u = Math.min(1, (n * h - settle) / TOSS.Ts), a = a0 * (1 - u) ** TOSS.pow; phi += TOSS.omega0 / Math.max(0.25, 1 - u * TOSS.k) * h; tx = Math.cos(phi) * a; tz = Math.sin(phi) * a; y = floor + rest(a)
      const f = Math.hypot(vx, vz), d = Math.min(f, p.friction * G * h); if (f) { vx -= vx / f * d; vz -= vz / f * d } w *= Math.exp(-9 * h)
    }
    push()
    if (down && Math.hypot(vx, vz) < 1 && Math.abs(w) < 0.05 && Math.hypot(tx, tz) < 0.002 && y < floor + 3) { if (++still > 3) break } else still = 0
  }
  return {kind: p.kind, P, hits, dur: (P.length - 1) * STEP, end: [x, z], heading, speed, at(t, o) { return sample(P, p.kind, t, o) }}
}
function sample(P, kind, t, o = kind === 'card' ? cardPose() : pose()) {
  const k = clamp(t / STEP, 0, P.length - 1), i = Math.min(P.length - 1, k | 0), u = k - i, a = P[i], b = P[Math.min(P.length - 1, i + 1)], m = a.map((v, j) => v + (b[j] - v) * u)
  return place(kind, m, o)
}
export function place(kind, [x, y, z, yaw, tx, tz], o) {
  if (kind === 'card') { lay(o, yaw, tx, tz, true); unbend(o); o.ox = o.oy = o.oz = o.or = 0 } else tilt(o, Math.atan2(tz, tx), Math.hypot(tx, tz), yaw)
  o.x = x; o.y = y; o.z = z; return o
}
// 狙った所で止まるように、向きと強さを合わせる(手首の狙い補正)
export function aimAt(p, start, target, hand, seed, floor) {
  const D = Math.hypot(target[0] - start.x, target[1] - start.z), B = Math.atan2(target[0] - start.x, target[1] - start.z); let a = B, v = p.throwSpeed, best = null, err = 1e9
  for (let i = 0; i < 14; i++) {
    const f = fly(p, start, a, v, hand, seed, floor), d = Math.hypot(f.end[0] - start.x, f.end[1] - start.z), b = Math.atan2(f.end[0] - start.x, f.end[1] - start.z), e = Math.hypot(f.end[0] - target[0], f.end[1] - target[1])
    if (e < err) { err = e; best = f } if (e < 1.5) break
    a += (B - b) * 0.9; v = clamp(v * clamp((D / Math.max(d, 1)) ** 0.62, 0.6, 1.6), ...p.speed)
  }
  best.miss = err; return best
}
