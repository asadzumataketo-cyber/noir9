// 手札をのぞく(角をしぼる)。2枚を少しずらして重ね、同じ折り線で一緒に曲げるので、数字が2つ並んで見える。
// めくる角は手前の左。今の札は数字が表の左上と右下にあり、伏せると手前にくる数字の角が左になるため。
import {CARD, DEG} from './const.mjs'
import {clamp, lerp, smooth} from './math.mjs'
import {cardPose, RMIN, unbend} from './bend.mjs'
import {lay} from './muck.mjs'
export const PEEK = {shift: 15.5, under: 1.6 * DEG, over: -1.4 * DEG, tau: 33, bias: 13, crease: [9, 54], apex: 130, slope: 132 * DEG}
const HALF = Math.PI / 2, cx = -CARD.W / 2 - PEEK.shift, cy = -CARD.L / 2 - 1        // 上の札の、手前左の角
// めくり具合 peel(0〜1)と、引く向き bias(-1 縦に引く 〜 +1 横に引く)から曲げを決める
export function peekBend(o, peel, bias = 0) {
  unbend(o)
  peel = clamp(peel, 0, 1.06); if (peel < 1e-3) return o
  const tau = (PEEK.tau + PEEK.bias * bias * Math.min(1, peel * 1.5)) * DEG, dx = -Math.sin(tau), dy = -Math.cos(tau), c = lerp(PEEK.crease[0], PEEK.crease[1], peel ** 0.8)
  // 角の傾きを決めてから、それに合う円錐の開き具合を解く
  const h = PEEK.apex, S = Math.min(PEEK.slope * peel ** 0.75, c / RMIN * 0.8)
  let a = 0.05, b = HALF; for (let i = 0; i < 26; i++) { const m = (a + b) / 2, al = Math.atan2(c, h), be = Math.min(al / Math.sin(m), Math.PI), k = Math.sin(m) ** 2 + Math.cos(m) ** 2 * Math.cos(be); Math.acos(clamp(k, -1, 1)) > S ? a = m : b = m }
  const th = (a + b) / 2, ang = Math.atan2(dy, dx)
  o.kind = 2; o.ang = ang; o.p = h; o.q = th
  // 折り線は角から c だけ内側。角が折り線の軸の 0 に来るように置く(頂点は手前の右、札の外)
  o.ax = cx - dx * c; o.ay = cy - dy * c
  return o
}
export function peekPose(i, peel, bias, at, yaw, o = cardPose()) {
  lay(o, yaw); o.x = at.x; o.z = at.z; o.y = CARD.T / 2
  peekBend(o, peel, bias)
  o.ox = i ? -PEEK.shift : 0; o.oy = i ? -1 : 0; o.oz = i ? CARD.T + 0.08 : 0; o.or = i ? PEEK.over : PEEK.under
  return o
}
// 指で引いている間はすぐ追いつき、離すと短く強く戻る(少しだけ行きすぎて、ぱちんと平らになる)
export class PeekSpring {
  constructor(k = {drag: [420, 38], free: [900, 42]}) { this.k = k; this.peel = this.v = this.bias = 0; this.target = this.tbias = 0; this.held = false }
  update(dt) {
    for (let n = Math.ceil(dt / 0.004), h = dt / n; n--;) { const [s, d] = this.held ? this.k.drag : this.k.free; this.v += ((this.held ? this.target : 0) - this.peel) * s * h; this.v *= Math.exp(-d * h); this.peel += this.v * h; if (this.peel < 0) { this.peel = 0; this.v *= -0.18 } }
    this.bias += ((this.held ? this.tbias : 0) - this.bias) * Math.min(1, dt * 10)
    if (!this.held && this.peel < 1e-3 && Math.abs(this.v) < 0.02) this.peel = this.v = this.bias = 0
    return this
  }
}
// 見本: ひとりでにのぞいて、離す。ドラッグのときは core.held を立てて同じばねを使う
function planPeekWith(pose, spring, kind) {
  return ({to = {x: 0, z: 0}, yaw = 0}) => {
    let sp = spring(), now = 0
    const goal = t => t < 0.25 ? 0 : t < 1.0 ? 0.55 * smooth((t - 0.25) / 0.75) : t < 1.25 ? 0.55 : lerp(0.55, 1, smooth((t - 1.25) / 0.7))
    return {
      kind, dur: 3.5, count: 2, get core() { return sp }, release: 2.85,
      sample(i, t, o = cardPose()) {
        if (t < now - 1e-9) { sp = spring(); now = 0 }
        while (now < t - 1e-9) { const d = Math.min(1 / 120, t - now); sp.held = now > 0.2 && now < 2.85; sp.target = goal(now); sp.tbias = 0; sp.update(d); now += d }
        return pose(i, sp.peel, sp.bias, to, yaw, o)
      },
      live(i, o = cardPose()) { return pose(i, sp.peel, sp.bias, to, yaw, o) },
    }
  }
}
export const planPeek = planPeekWith(peekPose, () => new PeekSpring(), 'peek')

// 本人が Gemini で作ったしぼり方(メッセージ …CfRWRBnNSejxivyLcRXj79)の値。
// 元は右下の角をしぼるが、今の札の数字がある角に合わせて左右を入れかえた。
// 円錐の頂点は、元のままだと折り線でちぎれ、札の中にも入るので、縦を裏返して計算し、18mm 外へずらした
export function peekPoseGemini(i, peel, bias, at, yaw, o = cardPose()) {
  lay(o, yaw); o.x = at.x; o.z = at.z; o.y = 0.5; peel = clamp(peel)
  unbend(o)
  o.ox = i ? -8 : 8; o.oy = i ? -1 : 1; o.oz = i ? 0.55 : 0; o.or = (i ? 4 : -3.5) * DEG
  const th = lerp(HALF, 0.38, peel ** 0.78)
  if (HALF - th > 1e-3) { o.kind = 2; o.q = th; o.p = 93 - 18 * peel + 15 * bias * peel; o.ax = -lerp(42, -6, peel); o.ay = lerp(-42, -4, peel); const a = (-42 + bias * 16 * peel) * DEG; o.ang = Math.PI - a; o.p = -o.p }
  return o
}
export const planPeekGemini = planPeekWith(peekPoseGemini, () => new PeekSpring({drag: [180, 22], free: [260, 18]}), 'peek')
