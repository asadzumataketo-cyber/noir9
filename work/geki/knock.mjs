// チェックの時に机を2回叩く動き(本人の指示 Dec 26)。形を持たない、時間と量だけの部品。
// 相手(avatar/table-rigs.mjs)、自分の右手(geki/three/heroarms.mjs)、手の3Dがない時(波紋と音だけ)の3つで同じものを使う。
//
//   0.00 ふりかぶる → 0.16 1打目(軽く)→ 0.26 はね返る → 0.32 2打目(やや強く)→ 0.38 そのまま → 0.60 元の形
//
// 腕を上下させるより、手首のスナップを主にする。onTap は、経過時間が 0.16 / 0.32 秒を越えた瞬間に1回ずつだけ呼ぶ(コマが飛んでも、抜けも二重もない)。
// 毎回、置いてある形からの「足す量」を返す。だから途中でやり直しても、終わったら元の形へ完全に戻る
import {clamp} from './core/math.mjs'
export const KNOCK = {up: 0.10, tap1: 0.16, bounce: 0.26, tap2: 0.32, hold: 0.38, end: 0.60}
const outQuad = u => 1 - (1 - u) ** 2, inCubic = u => u ** 3, inOutCubic = u => u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2
const REST = {lift: 0, wrist: 0, pitch: 0, reach: 0}, HIGH = {lift: 0.035, wrist: 15, pitch: 4, reach: 1}, ONE = {lift: 0, wrist: -5, pitch: 0, reach: 1}, MID = {lift: 0.023, wrist: 10, pitch: 2.6, reach: 1}, TWO = {lift: 0, wrist: -5.75, pitch: 0, reach: 1}
const KEYS = [[0, KNOCK.up, REST, HIGH, outQuad], [KNOCK.up, KNOCK.tap1, HIGH, ONE, inCubic], [KNOCK.tap1, KNOCK.bounce, ONE, MID, outQuad], [KNOCK.bounce, KNOCK.tap2, MID, TWO, inCubic], [KNOCK.tap2, KNOCK.hold, TWO, TWO, inCubic], [KNOCK.hold, KNOCK.end, TWO, REST, inOutCubic]]

export class CheckMotionController {
  // isThirdPerson: 遠くの人は上下を1.7倍に見せる。wristSign: 手首の骨の軸が逆向きのモデルなら -1
  constructor({isThirdPerson = false, wristSign = 1, onTap = () => {}, onComplete = () => {}} = {}) { Object.assign(this, {big: isThirdPerson ? 1.7 : 1, wristSign, onTap, onComplete}); this.out = {...REST}; this.on = false; this.t = 0; this.done = 0 }
  // 途中で呼ばれても、置いてある形からやり直す
  play() { this.t = 0; this.done = 0; this.on = true; Object.assign(this.out, REST) }
  stop() { this.on = false; Object.assign(this.out, REST) }
  // dt 秒進める。返すのは {lift 手首を上げる量(m), wrist 手首を反らす角度(度), pitch 前腕の角度(度), reach 叩く形へ寄せる割合}。画面を離れて戻った時に飛ばないよう、1回に進めるのは 0.05 秒まで
  update(dt) {
    const o = this.out; if (!this.on) return o
    this.t += clamp(dt, 0, 0.05); const t = this.t, k = KEYS.find(k => t < k[1])
    if (k) { const u = k[4](clamp((t - k[0]) / (k[1] - k[0]))); for (const n in REST) o[n] = k[2][n] + (k[3][n] - k[2][n]) * u; o.lift *= this.big; o.wrist *= this.wristSign } else Object.assign(o, REST)
    if (this.done < 1 && t >= KNOCK.tap1) { this.done = 1; this.onTap(1, 'light') }
    if (this.done < 2 && t >= KNOCK.tap2) { this.done = 2; this.onTap(2, 'medium') }
    if (!k) { this.on = false; this.onComplete() }
    return o
  }
}
// 今の知らせで「チェック」した席。old・v は、みんなに見えている卓の状態(札は使わない)。
// 最後の人がチェックすると、サーバーは次の札をめくってから知らせるので、名札の CHECK は消えている。その時は「番だった人が、降りず、チップも動かずに、場が進んだ」ことで分かる
export function checked(old, v) {
  if (!old?.seats || !v?.seats || old.no !== v.no || old.id !== v.id || old.phase === 'end') return []
  const was = s => old.seats.find(p => p.seat === s), list = v.seats.filter(p => p.label === 'CHECK' && was(p.seat) && was(p.seat).label !== 'CHECK').map(p => p.seat)
  if (((v.board?.length || 0) > (old.board?.length || 0) || v.phase === 'end') && old.turn >= 0 && v.pot === old.pot && !list.includes(old.turn)) { const a = was(old.turn), b = v.seats.find(p => p.seat === old.turn); if (a && b && !a.fold && !b.fold && a.label !== 'CHECK' && b.label !== 'ALL IN' && (v.phase === 'end' || a.cash === b.cash)) list.push(old.turn) }
  return list
}
