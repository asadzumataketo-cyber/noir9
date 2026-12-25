// 演出の進行役(EffectDirector)。ゲームの進行とは別に動き、勝敗・金額・配る札には触らない。
//   const d = new EffectDirector({camera, lights: [{light, part: 'dim'|'key'}], spot, sound})
//   await d.play('allin', {focus: {x,y,z}, impact: 0.52, seed})   終わるか飛ばされると {skipped} で解決する
//   d.skip()                                                     タップで呼ぶ
//   毎コマ: d.update(dt) → d.before() → 描く → d.after()
// カメラと明かりは before() で描く直前だけ変え、after() で必ず元の値に戻す。演出の途中で何が起きても、視点がずれたまま残ることはない。
import {clamp, lerp, rng, smooth} from './core/math.mjs'
import {HOT} from './hot.mjs'
const out3 = u => 1 - (1 - clamp(u)) ** 3, bell = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))
// どの演出も「t 秒のときの値」だけを返す計算。dolly 近づく割合、shake 揺れ 0〜1、dim 暗さ、spot 金の光、bloom 光のにじみ、dust 金粉、speed 動きの速さ
export const EFFECTS = {
  allin: {dur: 1.9, at: (t, {impact = 0.52}) => ({
    dim: bell(t, 0, 0.28, 1.3, 1.9), spot: 1.45 * bell(t, 0.05, 0.4, 1.35, 1.9), dolly: 0.17 * out3((t - 0.06) / 0.42) * (1 - smooth((t - 1.25) / 0.62)),
    shake: t < impact ? 0 : Math.exp(-(t - impact) * 8.5), bloom: 0.12 * bell(t, 0.1, 0.4, 1.3, 1.9) + 0.4 * bell(t, impact - 0.04, impact + 0.05, impact + 0.1, impact + 0.7), dust: 0.8 * bell(t, impact, impact + 0.15, 1.1, 1.8), ring: (t - impact) / 0.6, speed: 1, trail: bell(t, 0.03, 0.12, 0.34, 0.8)}),
    cues: ({impact = 0.52}) => [{t: impact, name: 'boom', v: 0.9}]},
  srank: {dur: 3.6, at: t => ({
    // はじめの 0.3 秒はほぼ止まる(ヒットストップ)
    dim: 0.68 * bell(t, 0.02, 0.4, 2.9, 3.6), spot: 0.45 * bell(t, 0.1, 0.7, 2.9, 3.6), glow: bell(t, 0.3, 0.9, 2.5, 3.3), dolly: 0.03 * bell(t, 0, 0.05, 0.12, 0.3) + 0.09 * bell(t, 0.3, 1.1, 2.7, 3.5),
    shake: 0.35 * Math.exp(-t * 14), bloom: 0.9 * bell(t, 0.25, 0.95, 2.4, 3.3) + 0.5 * bell(t, 0, 0.03, 0.06, 0.3), dust: bell(t, 0.35, 0.9, 2.5, 3.5), speed: t < 0.3 ? 0.06 : 1, trail: 0}),
    cues: () => [{t: 0, name: 'snap', v: 0.5}, {t: 0.32, name: 'shimmer', v: 0.9}]},
}
// 落ち着いた版の、普段の勝ち
EFFECTS.calm = {dur: 1.5, at: t => ({dolly: 0, shake: 0, dim: 0.35 * bell(t, 0, 0.3, 1, 1.5), spot: 0.4 * bell(t, 0, 0.3, 1, 1.5), glow: 0.8 * bell(t, 0.05, 0.35, 0.9, 1.4), bloom: 0.4 * bell(t, 0.05, 0.35, 0.9, 1.4), dust: 0, speed: 1, trail: 0}), cues: () => []}
Object.assign(EFFECTS, HOT)
export const effectDur = (name, args) => { const d = EFFECTS[name].dur; return typeof d === 'function' ? d(args) : d }
// 演出の強さ。soft は揺れなし・寄りは3割・止めない。off は何もせず、すぐ終わる
export const LEVELS = {full: {dolly: 1, shake: 1, dim: 1, spot: 1, bloom: 1, dust: 1, stop: 1}, soft: {dolly: 0.3, shake: 0, dim: 0.55, spot: 0.7, bloom: 0.45, dust: 0.4, stop: 0, flash: 0, black: 0.35, aura: 0.55, paper: 0.4, rain: 0.25}, off: null}
const REST = {dolly: 0, shake: 0, dim: 0, spot: 0, bloom: 0, dust: 0, glow: 0, speed: 1, trail: 0, ring: 0, flash: 0, black: 0, aura: 0, paper: 0, rain: 0, level: 3}
export class EffectDirector {
  constructor({camera, lights = [], spot = null, sound = null, level = 'full', dark = {dim: 0.22, key: 0.34}}) { Object.assign(this, {camera, lights, spot, sound, level, dark}); this.now = {...REST}; this.run = null; this.saved = null; this.clock = 0 }
  get busy() { return !!this.run }
  play(name, args = {}) {
    this.skip()
    const fx = EFFECTS[name], k = LEVELS[this.level]
    if (!fx || !k) return Promise.resolve({skipped: true})
    return new Promise(done => { this.run = {fx, args, k, dur: effectDur(name, args), t: 0, done, cues: fx.cues(args).sort((a, b) => a.t - b.t), r: rng(args.seed || 1), ph: (args.seed || 1) * 1.7}; this.clock = 0; this.step(0) })
  }
  // 進める。返すのは、そのコマで動き(札・チップ)を進める秒数
  update(dt) {
    const e = this.run; if (!e) return dt
    e.t += dt; if (e.t >= e.dur) { this.finish(false); return dt }
    return this.step(dt)
  }
  step(dt) {
    const e = this.run, v = e.fx.at(e.t, e.args)
    while (e.cues.length && e.cues[0].t <= e.t) { const c = e.cues.shift(); this.sound?.(c.name || c.clip, c.v, c.rate, !!c.clip) }
    for (const n of ['dolly', 'shake', 'dim', 'spot', 'bloom', 'dust', 'glow', 'flash', 'black', 'aura', 'paper', 'rain']) this.now[n] = v[n] * (e.k[n] ?? 1) || 0
    this.now.trail = v.trail; this.now.ring = v.ring ?? 0; for (const n of ['level', 'since', 'until', 'name', 'count', 'cut', 'gauge', 'lit', 'eq']) this.now[n] = v[n]; this.now.speed = e.k.stop ? v.speed : 1; return dt * this.now.speed
  }
  finish(skipped) { const e = this.run; if (!e) return; this.run = null; this.now = {...REST}; if (this.spot) this.spot.visible = false; e.done({skipped}) }
  skip() { this.finish(true) }
  before() {
    if (this.saved) this.after()
    const n = this.now, e = this.run; if (!e) return
    const c = this.camera, f = e.args.focus || {x: 0, y: 0, z: 0}
    this.saved = {p: c.position.clone(), q: c.quaternion.clone(), l: this.lights.map(l => l.light.intensity), s: this.spot?.intensity}
    c.position.x = lerp(c.position.x, f.x, n.dolly); c.position.y = lerp(c.position.y, f.y, n.dolly); c.position.z = lerp(c.position.z, f.z, n.dolly)
    if (n.shake > 0.004) { const t = e.t, d = Math.hypot(c.position.x - f.x, c.position.y - f.y, c.position.z - f.z) * 0.0085 * n.shake; c.position.y -= d * Math.cos(t * 78 + e.ph); c.position.x += d * 0.5 * Math.sin(t * 61 + e.ph); c.rotateZ(0.0045 * n.shake * Math.sin(t * 52 + e.ph)) }
    this.lights.forEach(l => { l.light.intensity *= lerp(1, this.dark[l.part || 'dim'], n.dim) }); if (this.spot) this.spot.intensity = this.saved.s * n.spot
    c.updateMatrixWorld()
  }
  after() {
    const s = this.saved; if (!s) { if (this.spot && !this.run) this.spot.visible = false; return }
    this.camera.position.copy(s.p); this.camera.quaternion.copy(s.q); this.camera.updateMatrixWorld()
    this.lights.forEach((l, i) => { l.light.intensity = s.l[i] }); if (this.spot) this.spot.intensity = s.s
    this.saved = null
  }
}
