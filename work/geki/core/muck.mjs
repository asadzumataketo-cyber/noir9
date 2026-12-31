// 札を捨てる動き。指ではじく → 低く飛ぶ(125ms)→ 一定の摩擦ですべって止まる(461ms)。
// 遠さが違っても時間は同じ。初速と摩擦を距離に比例させる(指示の 1.75m/s・摩擦0.35 は、飛び出してから 57.4cm のとき)
import {CARD, DEG, G} from './const.mjs'
import {range, rng, smooth} from './math.mjs'
import {cardPose, rotate, unbend} from './bend.mjs'
export const MUCK = {lead: 0.09, y0: 15, vy: 280, geff: 0.65 * G, air: 0.80, slide: 0.461, v0: 1750, mu: 0.35, delay: [0.015, 0.035], fan: [3, 8], tilt: 2.5 * DEG}
const base = CARD.T / 2, TF = (MUCK.vy + Math.sqrt(MUCK.vy ** 2 + 2 * MUCK.geff * (MUCK.y0 - base))) / MUCK.geff
const KF = (1 - Math.exp(-MUCK.air * TF)) / MUCK.air, KE = Math.exp(-MUCK.air * TF)       // 初速1あたりの飛ぶ距離と、着地の速さ
const REACH = MUCK.lead / 2 + KF + KE * MUCK.slide / 2                                      // 初速1あたりの全部の距離
export const MUCK_MARKS = {release: MUCK.lead, land: MUCK.lead + TF, end: MUCK.lead + TF + MUCK.slide, flight: TF, REACH, KF, KE}
// 初速1あたりの進んだ距離
const along = t => t <= 0 ? 0 : t < MUCK.lead ? t * t / MUCK.lead / 2
  : t < MUCK_MARKS.land ? MUCK.lead / 2 + (1 - Math.exp(-MUCK.air * (t - MUCK.lead))) / MUCK.air
  : (t = Math.min(t - MUCK_MARKS.land, MUCK.slide), MUCK.lead / 2 + KF + KE * (t - t * t / MUCK.slide / 2))
const height = t => {
  if (t <= 0) return base
  if (t < MUCK.lead) { const u = t / MUCK.lead, m = MUCK.vy * MUCK.lead; return base + (MUCK.y0 - base) * (3 * u * u - 2 * u ** 3) + m * (u ** 3 - u * u) }
  t -= MUCK.lead
  if (t >= TF) return base
  const raw = MUCK.y0 + MUCK.vy * t - MUCK.geff * t * t / 2
  // 着地直前の地面効果エアクッション: フェルトすれすれでわずかに減速し、ふわりと吸い付く
  const u = t / TF, flare = u > 0.65 ? Math.sin((u - 0.65) / 0.35 * Math.PI) * 1.15 : 0
  return Math.max(base, raw + flare)
}
// from は2枚の手札の中心、to は捨て札置き場。yaw は手札の向き
// floor は止まった所の高さ(捨て札の山の上に乗せるとき。mm)
export function planMuck({from, to, seed = 1, yaw = 0, floor = 0}) {
  const r = rng(seed), delay = range(r, ...MUCK.delay), fan = range(r, ...MUCK.fan) * DEG, spin = (r() < 0.5 ? -1 : 1) * range(r, 7, 10), dist = Math.hypot(to.x - from.x, to.z - from.z), dir = Math.atan2(to.x - from.x, -(to.z - from.z)) + range(r, -1, 1) * DEG
  const c = [0, 1].map(i => ({v: dist / REACH * (i ? range(r, 0.93, 0.98) : range(r, 0.99, 1.02)), a: dir + (i ? 0.5 : -0.5) * fan, w: spin * (i ? range(r, 0.8, 0.95) : 1), t0: i ? delay : 0, stop: range(r, 0.72, 0.9)}))
  const wob = [range(r, 14, 18), range(r, 0, 6), range(r, 12, 15), range(r, 0, 6)], bow = range(r, 14, 20) * DEG
  return {
    kind: 'muck', marks: MUCK_MARKS, dur: MUCK_MARKS.end + delay, count: 2, delay, fan, v0: c.map(k => k.v), mu: c.map(k => k.v * KE / MUCK.slide / G),
    speed(i, t) { const e = 1e-4; return c[i].v * (along(t - c[i].t0 + e) - along(t - c[i].t0 - e)) / 2 / e },
    sample(i, t, o = cardPose()) {
      const k = c[i], s = k.v * along(t - k.t0), side = i ? -7 : 7
      const cy = Math.cos(yaw), sy = Math.sin(yaw)
      o.x = from.x + side * cy + Math.sin(k.a) * s; o.z = from.z - side * sy - Math.cos(k.a) * s
      const y0 = height(t)
      const tt = t - k.t0, rot = tt <= 0 ? 0 : tt < MUCK.lead ? tt * tt / MUCK.lead / 2 : tt < MUCK_MARKS.land ? tt - MUCK.lead / 2 : (() => { const T = MUCK.slide * k.stop, q = Math.min(tt - MUCK_MARKS.land, T); return MUCK.lead / 2 + TF + q - q * q / T / 2 })()
      const th = yaw + (i ? 0.05 : -0.04) + k.w * rot
      // ゆれは2枚とも同じ向き。卓に近いほど小さくして、角が卓に入らず、表も見えないようにする
      const env = MUCK.tilt * smooth((y0 - base) / 7), px = env * Math.cos(wob[0] * t + wob[1]) * 0.8, pz = env * Math.sin(wob[2] * t + wob[3]) * 0.6
      lay(o, th, px, pz)
      // 上の札(1)は下の札(0)の面に持ち上げられる。先に行かれてもめり込まない
      if (!i) o.y = y0; else {
        const s0 = c[0].v * along(t), x0 = from.x + 7 * cy + Math.sin(c[0].a) * s0, z0 = from.z - 7 * sy - Math.cos(c[0].a) * s0, n = rotate(o, 0, 0, 1)
        const a = height(t - k.t0), b = y0 - (n[0] * (o.x - x0) + n[2] * (o.z - z0)) / n[1] + CARD.T + 0.05; o.y = (a + b + Math.sqrt((a - b) ** 2 + 0.04)) / 2
      }
      o.y += floor * smooth((t - MUCK.lead) / TF)
      unbend(o); o.ox = o.oy = o.oz = o.or = 0
      // はじいた指の分だけ、上の札の手前側が反って戻る
      if (i) { const u = t / MUCK.lead, b = u < 1 ? smooth(u) : Math.exp(-(t - MUCK.lead) * 22) * Math.cos((t - MUCK.lead) * 95); if (Math.abs(b) > 0.004 && t < MUCK_MARKS.land + delay) { o.kind = 1; o.ay = -4; o.ang = -Math.PI / 2; o.p = CARD.L / 2 - 4; o.q = Math.max(0, bow * b) } }
      return o
    },
  }
}
// 伏せて置いた札の向き: 卓に寝かせ、上から見て yaw だけ回し、最後に卓の軸で少し傾ける
export function lay(o, yaw, px = 0, pz = 0, up = false) {
  // Rx(-90°) のあとに Ry(yaw)。表を上にするときは札の縦の軸で半回転を先に入れる
  const h = Math.SQRT1_2, s = Math.sin(yaw / 2), c = Math.cos(yaw / 2)
  let q = [-h * c, s * h, h * s, c * h]
  if (up) q = mul(q, [0, 1, 0, 0])
  if (px || pz) { const a = Math.hypot(px, pz), k = Math.sin(a / 2) / a; q = mul([px * k, 0, pz * k, Math.cos(a / 2)], q) }
  ;[o.qx, o.qy, o.qz, o.qw] = q
  return o
}
export const mul = ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g]
