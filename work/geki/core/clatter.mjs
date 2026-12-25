// 崩れる音: ぶつかった速さを集めて、鳴らす数と大きさを決める(資料の「集約」)。音を出す所は持たない。
//   const c = new Clatter((音の名前, 大きさ 0〜1, x, 高さ) => …); w.onHit = (速さ, 種類, x) => c.add(速さ, 種類, x); 毎コマ c.play(dt)
// 小さすぎる当たりは鳴らさない。弱い・ふつう・強いの3つに分け、続けて鳴らす間をあける。0.1 秒に12回を超えたら、同時に鳴らす数を減らす
const GATE = 80, KIND = [{to: 350, name: 'tick', cool: 0.035, max: 2}, {to: 1000, name: 'chip', cool: 0.022, max: 2}, {to: Infinity, name: 'chip', cool: 0.03, max: 2, low: true}]
export class Clatter {
  constructor(hear) { this.hear = hear; this.clear() }
  clear() { this.q = []; this.t = 0; this.last = [-1, -1, -1]; this.recent = []; this.rim = -1; this.turn = 0; this.made = 0; this.got = 0 }
  add(v, type, x) { this.got++; if (v < GATE) return; this.q.push([v, type, x]) }
  play(dt) {
    this.t += dt; const t = this.t; while (this.recent.length && t - this.recent[0] > 0.1) this.recent.shift(); if (!this.q.length) return
    this.q.sort((a, b) => b[0] - a[0]); const used = [0, 0, 0], busy = this.recent.length > 12
    for (const [v, type, x] of this.q) {
      this.recent.push(t); this.turn = (this.turn * 16807 + 7) % 2147483647; const vary = 0.94 + this.turn % 1000 / 1000 * 0.12
      if (type === 'rim') { if (t - this.rim > 0.03) { this.rim = t; this.made++; this.hear('tick', Math.min(0.5, v / 700), x, 1.15 * vary) } continue }
      const k = v < KIND[0].to ? 0 : v < KIND[1].to ? 1 : 2, K = KIND[k]; if (t - this.last[k] < K.cool && used[k] === 0 || used[k] >= (busy ? 1 : K.max)) continue
      used[k]++; this.last[k] = t; this.made++; const a = Math.min(1, 0.12 + (v / 1500) ** 0.8 * 0.85); this.hear(type === 'felt' ? 'felt' : K.name, a, x, vary); if (K.low && type === 'chip') this.hear('felt', a * 0.5, x, vary)
    }
    this.q.length = 0
  }
}
