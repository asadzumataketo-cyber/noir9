// チップ1枚の投げ入れ: 放物線 → 2回弾む → 縁で回りながら止まる。計算式だけで決まり、途中のどの時刻でも取り出せる。
import {CHIP, E_FELT, G, TOSS} from './const.mjs'
import {clamp, gapChips, pose, range, rest, rng, smooth, tilt} from './math.mjs'

const t1 = (TOSS.vy0 + Math.sqrt(TOSS.vy0 ** 2 + 2 * G * TOSS.y0)) / G      // 第1着地
const v0 = Math.sqrt(TOSS.vy0 ** 2 + 2 * G * TOSS.y0), v1 = E_FELT * v0, v2 = E_FELT * v1
const t2 = t1 + 2 * v1 / G, t3 = t2 + 2 * v2 / G                            // 第2着地、第2バウンドの終わり
export const TOSS_MARKS = {land1: t1, apex1: t1 + v1 / G, land2: t2, apex2: t2 + v2 / G, handoff: t3, end: t3 + TOSS.Ts}
// 弾むたびに横の速さが落ちる。10g クレイの慣性で 1 回目の着地までに約 85% 進み、2 回目で重く収束する
const KH = [1, 0.40, 0.14], span = t1 * KH[0] + (t2 - t1) * KH[1] + (t3 - t2) * KH[2]
const FLY_TILT = 0.36                                                       // 飛んでいる間の傾き(alpha0 に対する割合)

// いちばん低い縁の高さ。指示の数値(8cm、12.9mm、1.32mm)はこの高さで合わせる
export function tossHeight(t) {
  if (t < t1) return TOSS.y0 + TOSS.vy0 * t - G * t * t / 2
  if (t < t2) { t -= t1; return v1 * t - G * t * t / 2 }
  if (t < t3) { t -= t2; return v2 * t - G * t * t / 2 }
  return 0
}
export const rockAlpha = u => TOSS.alpha0 * (1 - clamp(u)) ** TOSS.pow
export const rockPhase = u => 2 * TOSS.omega0 * TOSS.Ts / TOSS.k * (1 - Math.sqrt(1 - TOSS.k * clamp(u)))

// from と to は {x,z}(mm)。floor は着地する面の高さ
// high は高さの倍率(卓ではチップを大きく見せているので、低くして釣り合わせる)
export function planToss({from, to, seed = 1, floor = 0, high = 1}) {
  const r = rng(seed), phi0 = r() * Math.PI * 2, dir = r() < 0.5 ? -1 : 1, yaw0 = r() * Math.PI * 2, spin = range(r, 9, 15) * dir
  function sample(t, o = pose()) {
    t = clamp(t, 0, TOSS_MARKS.end)
    const u = (t - t3) / TOSS.Ts
    const way = t < t1 ? t * KH[0] : t < t2 ? t1 + (t - t1) * KH[1] : t1 + (t2 - t1) * KH[1] + (Math.min(t, t3) - t2) * KH[2]
    const f = way / span
    // 傾きは着地のたびに大きくなり、受け渡しの時刻にちょうど alpha0 になる
    const alpha = t >= t3 ? rockAlpha(u) : TOSS.alpha0 * (t < t1 ? FLY_TILT : t < t2 ? FLY_TILT + (0.92 - FLY_TILT) * (t - t1) / (t2 - t1) : 0.92 + 0.08 * (t - t2) / (t3 - t2))
    // 傾きの向きが回る速さも、受け渡しの時刻で 6.0Hz につながる
    const phi = phi0 + dir * (t >= t3 ? rockPhase(u) : t < t1 ? -TOSS.omega0 * (t3 - t1) : TOSS.omega0 * (t - t3))
    const yaw = yaw0 + spin * (t < t1 ? t : t < t2 ? t1 + (t - t1) * 0.6 : t < t3 ? t1 + (t2 - t1) * 0.6 + (t - t2) * 0.4 : t1 + (t2 - t1) * 0.6 + (t3 - t2) * 0.4 + 0.4 * TOSS.Ts / 3 * (1 - (1 - u) ** 3))
    tilt(o, phi, alpha, yaw)
    o.x = from.x + (to.x - from.x) * f; o.z = from.z + (to.z - from.z) * f
    o.y = floor + high * tossHeight(t) + rest(alpha)
    return o
  }
  return {kind: 'toss', dur: TOSS_MARKS.end, count: 1, marks: TOSS_MARKS, sample: (i, t, o) => sample(t, o)}
}

// すでに置いてあるチップ(stacks: [{x,z,n}])に当たらない置き場所を、頼まれた場所の近くから探して投げる
export function planTossClear({from, to, seed = 1, stacks = []}) {
  const {D, H} = CHIP, a0 = Math.atan2(from.z - to.z, from.x - to.x), p = pose(), q = pose()
  for (let ring = 0; ring < 9; ring++) for (const da of ring ? [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6] : [0]) {
    const at = {x: to.x + Math.cos(a0 + da) * ring * D * 0.3, z: to.z + Math.sin(a0 + da) * ring * D * 0.3}
    if (stacks.some(s => Math.hypot(s.x - at.x, s.z - at.z) < D + 1.5)) continue
    const plan = planToss({from, to: at, seed})
    let ok = true
    for (let t = 0; ok && t <= plan.dur; t += 0.008) {
      plan.sample(0, t, p)
      for (const s of stacks) for (let j = 0; ok && j < s.n; j++) { q.x = s.x; q.z = s.z; q.y = H * (j + 0.5); if (gapChips(p, q, 1) < 0.5) ok = false }
    }
    if (ok) { plan.at = at; return plan }
  }
  return null                                                               // 空きがない。呼ぶ側は従来の低い滑りに切り替える
}
