// 操作2「チップをはじいて賭ける」の決まりだけを置く(描画なし、flicktest.mjs で確かめる)。
//   ・触って、はじく            → コール(コールがいらない番は、触ったチップ1枚ぶんのベット)
//   ・タップで選んで、はじく     → 選んだ分のレイズ / ベット(足りない時の合わせ方は操作1と同じ place.mjs)
//   ・長押しで丸ごと選んで、投げる → オールイン。オールインになるのは、この形だけ
//   ・手札をはじく              → フォールド(手札を見たあとで、チェックできない番だけ)
// 指の動きが足りない時、途中で止まった時、横や手前へ動いた時は、賭けにしない。
import {decide} from './place.mjs'

// px は画面の高さ 390(スマホ横向き)での長さ。ほかの大きさの画面では高さに合わせて変える。時間はミリ秒
export const FLICK = {
  slop: 8,        // これより動いたら、タップでも長押しでもない
  hold: 480,      // 丸ごと選ぶ長押し
  window: 90,     // 離す前の、この時間の動きで速さを決める(止めてから離したら速さは0に近い)
  bet: {v: 0.5, far: 36}, all: {v: 0.5, far: 48}, fold: {v: 0.7, far: 56},   // v: 前(画面の上)への速さ px/ms、far: 前へ動いた長さ
  side: 1.2,      // 横の速さが、前の速さのこの倍をこえたら、はじいたことにしない
  ready: 350,     // 自分の番になってから、この間に触った指では賭けない(積んで遊んでいた指のまま賭けないように)
  undo: {call: 900, raise: 1100, all: 1600, fold: 1200}, rush: 500,           // 取り消せる時間。残り時間が少ない時は、rush だけ残して早める
}

export class Swipe {
  constructor(x, y, t) { this.x = x; this.y = y; this.t = t; this.list = [{x, y, t}]; this.far = 0 }
  add(x, y, t) { this.list.push({x, y, t}); this.far = Math.max(this.far, Math.hypot(x - this.x, y - this.y)); while (this.list.length > 2 && t - this.list[1].t >= FLICK.window) this.list.shift(); return this }
  get still() { return this.far <= FLICK.slop }
  // 離した時の {up 前への長さ, vy 前への速さ, vx 横の速さ}
  end(t) { const b = this.list.at(-1), a = this.list.find(p => t - p.t <= FLICK.window) || b, dt = Math.max(16, t - a.t); return {up: this.y - b.y, vy: (a.y - b.y) / dt, vx: (b.x - a.x) / dt} }
}
export function flicked(sw, t, kind = 'bet', height = 390) { const k = Math.max(0.6, height / 390), {up, vy, vx} = sw.end(t), c = FLICK[kind]; return up >= c.far * k && vy >= c.v * k && Math.abs(vx) <= vy * FLICK.side }

const n = v => Number(v).toLocaleString('en-US')
// 今はじいたら何になるか。sum: 触った・選んだチップの合計、picked: タップで選んだ物か、all: 丸ごと選んだか
// 返り値 {cmd, amount 合計, more 今から出す分, all, label} / {need: 'all', label} 丸ごと選ばないと出せない / null 賭けられない
export function plan(limits, posted, cash, sum, {picked = false, all = false} = {}) {
  if (!limits || !(cash > 0)) return null
  const {call, max, can} = limits, out = (cmd, amount) => {
    const more = amount - posted, every = more >= cash
    if (every && !all) return {need: 'all', label: '長押しで丸ごと選ぶと ALL IN'}
    return {cmd, amount, more, all: every, label: (every ? 'ALL IN' : cmd === 'call' ? 'コール' : call ? 'レイズ' : 'ベット') + '　' + n(cmd === 'raise' ? amount : more)}
  }
  if (all) return can ? out('raise', max) : call ? out('call', posted + Math.min(call, cash)) : null
  if (!picked && call) return out('call', posted + Math.min(call, cash))
  const d = decide(limits, posted, posted + sum)
  return d && out(d.cmd, d.cmd === 'call' ? posted + Math.min(call, cash) : d.amount)
}
// 手札をはじいた時。'fold' 降りる、'check' チェックできるので降りない、'look' まだ手札を見ていない、null 自分の番でない
export const foldPlan = (limits, seen) => !limits ? null : !seen ? 'look' : limits.call ? 'fold' : 'check'
// 取り消せる時間。left: 番の残り(ミリ秒)
export const undoTime = (kind, left) => Math.max(0, Math.min(FLICK.undo[kind], left - FLICK.rush))

// ---- 積んで遊ぶ(見た目だけ) ----
export const TOWER = 20                              // 1つの山に積める枚数
// 離した所から、どこに置くか。p(y): 離した物が、画面で見て高さ y のどこの上にあるか、n: 持っている枚数、piles: ほかの山 [{x, z, n, y てっぺんの高さ}]、avoid: 置けない丸 [{x, z, r}]、box: 置ける範囲 {x0, x1, z0, z1}、R: チップの半径、ok(点): 卓の上か
// 返り値 {on: 乗せる山の番号, x, z} か {on: -1, x, z}
export function landing(p, n, piles, avoid, box, R, ok = () => true) {
  let best = -1, near = R * 1.7
  piles.forEach((c, i) => { const q = p(c.y || 0), d = Math.hypot(c.x - q.x, c.z - q.z); if (d < near && c.n + n <= TOWER) { near = d; best = i } })
  if (best >= 0) return {on: best, x: piles[best].x, z: piles[best].z}
  const inside = q => ({x: Math.min(box.x1, Math.max(box.x0, q.x)), z: Math.min(box.z1, Math.max(box.z0, q.z))}), rounds = [...piles.map(c => ({x: c.x, z: c.z, r: R})), ...avoid]
  const clear = q => ok(q) && rounds.every(c => Math.hypot(c.x - q.x, c.z - q.z) >= c.r + R + 0.005), q0 = inside(p(0)); if (clear(q0)) return {on: -1, ...q0}
  for (let d = 0.06; d < 4; d += 0.06) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, q = inside({x: q0.x + Math.cos(a) * d, z: q0.z + Math.sin(a) * d}); if (clear(q)) return {on: -1, ...q} }
  return null
}
// 投げた ALL IN の印が止まる所: 自分の前(x 0、z 3 のあたり)で、ほかの物 [{x, z, r}] から離れた、いちばん近い所
export function markSpot(things, r, ok = () => true) {
  let best = null, top = -1e9
  for (let x = -1.8; x <= 1.81; x += 0.15) for (let z = 1.6; z <= 3.41; z += 0.15) { if (!ok({x, z})) continue; const gap = things.reduce((m, c) => Math.min(m, Math.hypot(c.x - x, c.z - z) - c.r - r), 0.3), v = gap * 4 - Math.hypot(x, z - 2.9) * 0.35; if (v > top) { top = v; best = {x, z, gap} } }
  return best
}
