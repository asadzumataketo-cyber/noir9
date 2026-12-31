// 束の押し出し: 加速 → 等速 → 一定の減速。止まるときに上の段ほど前へずれる。倒れない。
import {CHIP, PUSH} from './const.mjs'
import {clamp, lerp, pose, range, rng, smooth, tilt} from './math.mjs'

// 0〜1 の距離の割合と、速さの割合(1/秒)
const ta = PUSH.accel, tc = PUSH.coast, td = 1 - ta - tc, vm = 1 / (ta / 2 + tc + td / 2)
export function pushWay(t, T = PUSH.T) {
  const u = clamp(t / T)
  if (u < ta) return vm * u * u / ta / 2
  if (u < ta + tc) return vm * (ta / 2 + u - ta)
  const w = 1 - u
  return 1 - vm * w * w / td / 2
}
export function pushSpeed(t, T = PUSH.T) {
  const u = t / T
  return u <= 0 || u >= 1 ? 0 : vm / T * (u < ta ? u / ta : u < ta + tc ? 1 : (1 - u) / td)
}
export const PUSH_STOP = {from: (ta + tc) * PUSH.T, to: PUSH.T}             // 減速している間

// n 枚の束を from から to へ。段 j(0 が一番下)の姿勢を返す
export function planPush({from, to, n, seed = 1, T = PUSH.T}) {
  const r = rng(seed), dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d
  const decel = d * vm / (td * T), top = lerp(...PUSH.shear, clamp((decel - PUSH.decel[0]) / (PUSH.decel[1] - PUSH.decel[0])))
  const layers = Array.from({length: n}, (_, j) => ({
    fwd: n > 1 ? top * (j / (n - 1)) ** 1.35 : 0,
    side: j ? range(r, -PUSH.jitter, PUSH.jitter) : 0,
    yaw: r() * Math.PI * 2, turn: range(r, -0.05, 0.05),
  }))
  const t0 = (ta + tc) * T
  function sample(j, t, o = pose()) {
    const way = pushWay(t, T) * d, s = smooth((t - t0) / (T - t0)), l = layers[j]
    tilt(o, 0, 0, l.yaw + l.turn * s)
    o.x = from.x + fx * (way + l.fwd * s) - fz * l.side * s
    o.z = from.z + fz * (way + l.fwd * s) + fx * l.side * s
    o.y = CHIP.H * (j + 0.5)
    return o
  }
  return {kind: 'push', dur: T, count: n, decel, top, layers, dir: [fx, fz], sample}
}
