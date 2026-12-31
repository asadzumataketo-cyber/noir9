// 束の押し出し: 加速 → 等速 → 一定の減速。止まるときに上の段ほど前へずれ、高く速く押したときはたまに本物の剛体物理(Tumble)で崩れる。
import {CHIP, PUSH} from './const.mjs'
import {clamp, lerp, pose, range, rng, smooth, tilt} from './math.mjs'
import {CLAY, tower, Tumble} from './tumble.mjs'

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

// WSOP 10g クレイチップの押し出し崩れ用マテリアル (Tumble 480Hz 剛体シミュレーション)
const PUSH_MAT = {
  ...CLAY,
  chip: {s: 0.46, k: 0.36, e: 0.30},
  felt: {s: 0.48, k: 0.40, e: 0.14},
  roll: 0.022,
}
const REC_DT = 1 / 120
// 4 種類のリアルな崩れ方:
// - cascade: 前方滝崩れ (急停止で上半分が前縁からなだれ落ち、下の山に立て掛かる)
// - tilt:    横傾き崩れ (わずかな横ズレで斜め左右に扇状に倒れる)
// - splash:  スプラッシュ (勢いよく低く押し出し、上段が広く散って端の1〜2枚が縁で転がる)
// - slip:    上段すべり (下の山はほぼ維持しつつ、いちばん上の 2〜4 枚だけが滑り落ちる)
export const COLLAPSE_STYLES = ['cascade', 'tilt', 'splash', 'slip']

// n 枚の束を from から to へ。段 j(0 が一番下)の姿勢を返す
// collapse: 'auto'(枚数と減速度に応じてたまに崩れる) | true(必ず崩す) | false(崩さない)
// collapseStyle: 'auto' | 'cascade' | 'tilt' | 'splash' | 'slip'
export function planPush({from, to, n, seed = 1, T = PUSH.T, collapse = 'auto', collapseStyle = 'auto'}) {
  const r = rng(seed), dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, sx = -fz, sz = fx
  const decel = d * vm / (td * T)
  // WSOP 10g × 枚数 の総質量に応じた慣性せん断 (高い山ほど減速時に上段の慣性ずれが出る)
  const massFactor = clamp(0.88 + (n * CHIP.MASS) / 480, 0.88, 1.24)
  const decelNorm = clamp((decel - PUSH.decel[0]) / (PUSH.decel[1] - PUSH.decel[0]))
  const top = lerp(...PUSH.shear, decelNorm) * massFactor
  // 枚数と減速度から「たまに崩れる」確率を算出 (8枚未満は原則崩れない、12枚以上で急停止すると崩れやすい)
  const tall = clamp((n - (PUSH.collapseMin - 1)) / (PUSH.collapseFrom - PUSH.collapseMin + 3))
  const prob = n >= PUSH.collapseMin ? PUSH.collapseChance * (0.35 + 0.65 * tall) * (0.45 + 0.55 * decelNorm) : 0
  const collapsed = collapse === true ? n >= 4 : collapse === false ? false : r() < prob

  const layers = Array.from({length: n}, (_, j) => ({
    fwd: n > 1 ? top * (j / (n - 1)) ** 1.35 : 0,
    side: j ? range(r, -PUSH.jitter, PUSH.jitter) : 0,
    yaw: r() * Math.PI * 2, turn: range(r, -0.05, 0.05),
  }))

  if (!collapsed) {
    const t0 = (ta + tc) * T
    function sample(j, t, o = pose()) {
      const way = pushWay(t, T) * d, s = smooth((t - t0) / (T - t0)), l = layers[j]
      tilt(o, 0, 0, l.yaw + l.turn * s)
      o.x = from.x + fx * (way + l.fwd * s) - fz * l.side * s
      o.z = from.z + fz * (way + l.fwd * s) + fx * l.side * s
      o.y = CHIP.H * (j + 0.5)
      return o
    }
    return {kind: 'push', dur: T, count: n, decel, top, collapsed: false, collapseStyle: null, prob, layers, dir: [fx, fz], sample}
  }

  const style = COLLAPSE_STYLES.includes(collapseStyle)
    ? collapseStyle
    : COLLAPSE_STYLES[Math.floor(r() * COLLAPSE_STYLES.length)]
  const sideSign = r() < 0.5 ? -1 : 1

  // 崩れ方ごとの物理パラメータ (すべて 480Hz Tumble 剛体ソルバで実計算)
  const mat = style === 'splash'
    ? {...PUSH_MAT, chip: {s: 0.40, k: 0.30, e: 0.32}, felt: {s: 0.42, k: 0.34, e: 0.16}, roll: 0.016}
    : style === 'slip'
      ? {...PUSH_MAT, chip: {s: 0.52, k: 0.42, e: 0.28}, felt: {s: 0.52, k: 0.44, e: 0.12}, roll: 0.026}
      : PUSH_MAT

  const w = new Tumble({max: n, mat, rate: 480})
  const stackChips = tower({x: from.x, z: from.z, n, r, slack: style === 'slip' ? 0.28 : style === 'splash' ? 0.65 : 0.48})
  if (style === 'tilt') {
    // 上段にわずかな横バイアスを与えて斜め横倒しを誘発
    for (let j = Math.floor(n * 0.4); j < n; j++) {
      const k = (j - n * 0.4) / Math.max(1, n * 0.6)
      stackChips[j].x += sx * sideSign * k * 2.4
      stackChips[j].z += sz * sideSign * k * 2.4
    }
  }
  const ids = w.stack(stackChips)
  const wallTop = style === 'slip'
    ? CHIP.H * Math.max(2, n - 3)
    : style === 'splash'
      ? Math.min(CHIP.H * n * 0.42, 22)
      : style === 'tilt'
        ? Math.min(CHIP.H * n * 0.56, 30)
        : Math.min(CHIP.H * n * 0.60, 32)
  const wall = {
    kind: 'wall',
    x: from.x - fx * (CHIP.R + 2.5) + (style === 'tilt' ? sx * sideSign * 7 : 0),
    z: from.z - fz * (CHIP.R + 2.5) + (style === 'tilt' ? sz * sideSign * 7 : 0),
    nx: fx, nz: fz, vx: 0, vz: 0,
    w: CHIP.D * (style === 'tilt' ? 1.05 : 1.45), low: 0, top: wallTop,
  }
  w.pushers = [wall]
  const runDist = Math.max(60, d - (style === 'splash' ? 20 : 28))
  const vPeak = style === 'splash' ? Math.min(920, Math.max(760, runDist / 0.28))
    : style === 'slip' ? Math.min(680, Math.max(540, runDist / 0.36))
    : Math.min(820, Math.max(620, runDist / 0.32))
  const acc = style === 'splash' ? 0.13 : 0.16
  const stop = style === 'splash' ? 0.022 : style === 'slip' ? 0.036 : 0.030
  const t1 = acc + Math.max(0.05, (runDist - vPeak * (acc + stop) / 2) / vPeak), tPush = t1 + stop
  const spd = u => u < 0 || u >= tPush ? 0 : vPeak * (u < acc ? u / acc : u < t1 ? 1 : (tPush - u) / stop)

  const frames = [], hits = [], h = w.h, sub = Math.round(REC_DT / h), maxSteps = Math.round(2.4 / REC_DT)
  w.onHit = (v, type, x, z) => { if (v > 90) hits.push({t: w.t, v, type, x, z}) }
  const rec = () => {
    const f = new Float32Array(n * 7)
    for (let j = 0; j < n; j++) {
      const i = ids[j], k = j * 7
      f[k] = w.px[i]; f[k + 1] = w.py[i]; f[k + 2] = w.pz[i]
      f[k + 3] = w.qx[i]; f[k + 4] = w.qy[i]; f[k + 5] = w.qz[i]; f[k + 6] = w.qw[i]
    }
    frames.push(f)
  }
  rec()
  let t = 0, styled = false
  for (let step = 0; step < maxSteps; step++) {
    for (let s = 0; s < sub; s++) {
      const v = spd(t + h / 2)
      wall.vx = fx * v; wall.vz = fz * v
      w.advance(1)
      wall.x += wall.vx * h; wall.z += wall.vz * h
      t += h
      if (!styled && t >= tPush * 0.94) {
        styled = true
        if (style === 'splash' && n >= 6) {
          // 端の上 2 枚をはぐれさせて縁で転がす
          w.flick(ids[n - 1], fx * 110 + sx * sideSign * 210, 165, fz * 110 + sz * sideSign * 210, sideSign * sz * 6.5, 0, -sideSign * sx * 6.5)
          w.flick(ids[n - 2], fx * 150 - sx * sideSign * 140, 110, fz * 150 - sz * sideSign * 140, -sideSign * sz * 4.5, 0, sideSign * sx * 4.5)
        } else if (style === 'tilt' && n >= 6) {
          w.flick(ids[n - 1], fx * 45 + sx * sideSign * 135, 65, fz * 45 + sz * sideSign * 135, sideSign * sz * 5.2, 0, -sideSign * sx * 5.2)
        } else if (style === 'slip' && n >= 6) {
          // 最上段だけ軽く前方へ滑り落とす
          w.flick(ids[n - 1], fx * 155 + sx * sideSign * 35, 35, fz * 155 + sz * sideSign * 35, fz * 3.2, 0, -fx * 3.2)
        }
      }
      if (w.pushers.length && t > tPush + 0.08) w.pushers = []
      if (t > 1.5) for (let g = 0; g < n; g++) if (w.list[g]) for (const c of ['vx', 'vz', 'wx', 'wy', 'wz', 'Lx', 'Ly', 'Lz']) w[c][g] *= 0.992
    }
    rec()
    if (t > tPush + 0.25 && !w.busy) break
  }

  const dur = (frames.length - 1) * REC_DT
  function sample(j, ts, o = pose()) {
    const k = clamp(ts / REC_DT, 0, frames.length - 1), i = Math.min(frames.length - 1, k | 0), u = k - i
    const a = frames[i], b = frames[Math.min(frames.length - 1, i + 1)], p = j * 7
    o.x = lerp(a[p], b[p], u); o.y = Math.max(CHIP.H * 0.5, lerp(a[p + 1], b[p + 1], u)); o.z = lerp(a[p + 2], b[p + 2], u)
    const dot = a[p + 3] * b[p + 3] + a[p + 4] * b[p + 4] + a[p + 5] * b[p + 5] + a[p + 6] * b[p + 6] < 0 ? -1 : 1
    let qx = lerp(a[p + 3] * dot, b[p + 3], u), qy = lerp(a[p + 4] * dot, b[p + 4], u), qz = lerp(a[p + 5] * dot, b[p + 5], u), qw = lerp(a[p + 6] * dot, b[p + 6], u)
    const inv = 1 / (Math.hypot(qx, qy, qz, qw) || 1)
    o.qx = qx * inv; o.qy = qy * inv; o.qz = qz * inv; o.qw = qw * inv
    return o
  }
  return {kind: 'push', dur, count: n, decel, top, collapsed: true, collapseStyle: style, prob, hits, layers, dir: [fx, fz], sample}
}
