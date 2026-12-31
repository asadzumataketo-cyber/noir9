// 「激アツ」版の演出を、卓につなぐ所。演出の中身(時間・色・音の合図)は hot.mjs、画面に重ねる文字と光は hotstage.mjs。
// table.js には table.fx(make) の1か所、client.js には allin / reach / win / skip の呼び出しだけがある。
//
// 守ること:
//   ・配る札・勝率・精算には触らない。見せ方だけ
//   ・色と予告は、開いている札だけから計算した見込みで決める。最後の1枚の表は、開く瞬間(REACH.open)まで絵を入れない
//   ・いつ止めてもよい(skip)。カメラ・明かり・札の位置は毎コマ元の値から計算し、書きかえたままにしない
import * as T from 'three'
import {asset} from '../mobile.mjs'
import {bus, sfxAt} from '../audio.mjs'
import {EffectDirector, effectDur} from './director.mjs'
import {HotStage} from './hotstage.mjs'
import {Synth} from './synth.mjs'
import {REACH, reachCard, TIER, WIN} from './hot.mjs'
import {planSqueeze} from './core/flip.mjs'
import {clamp, lerp, smooth} from './core/math.mjs'
import {CARD, CHIP} from './core/const.mjs'
import {cardPose} from './core/bend.mjs'
import {BendCard} from './three/card.mjs'
import {ChipField} from './three/chips.mjs'
import {dust, halo, ring} from './three/fx.mjs'
import {confetti, rainPlan} from './three/hotfx.mjs'
import {timeline} from './timeline.mjs'
export {REACH, TIER, timeline, WIN}
export const tierOf = role => TIER[role] ?? 0
// 音は3つ目の組(本人 Dec 25「この音がいい」)。中身は audio/geki-*.mp3、鳴らす時刻は hot.mjs の kit3
const KIT = 3, SOUNDS = ['bed0', 'bed1', 'charge', 'don3', 'zing', 'up0', 'up1', 'up2', 'up3', 'up4', 'puchun3', 'fall', 'roll', 'kyuins', 'fan0c', 'fan1c', 'fan2c', 'fan3c', 'fan4c']
const NEAR = 0.016                       // 手前を舞うチップの大きさ(1mm あたり)。どの物より目に近い所に置く
const FONTS = [['Noir A', 'noir-a', 600], ['Noir A2', 'noir-a2', 600]]   // 演出の英語の文字(type.mjs)
const min5 = u => { u = clamp(u); return u ** 3 * (10 - 15 * u + 6 * u * u) }

// 並べる順: 同じ数字の多いもの、大きいものから。ストレートは小さい順
const V = c => '23456789TJQKA'.indexOf(c[0])
export function order(five) { const n = c => five.filter(x => x[0] === c[0]).length, a = five.slice().sort((p, q) => n(q) - n(p) || V(q) - V(p)); return a.every(c => n(c) === 1) ? a.reverse() : a }

// 画面の上半分で、真ん中(見込みの表示の幅)にかかる名前の枠の、いちばん下の端
function under(main, w) {
  const o = main.getBoundingClientRect(), k = w / (o.width || 1); let y = 0
  for (const e of main.querySelectorAll('#seats .seat,#seats .seat>em,#seats .seat>.eq,#seats .seat>b')) { const r = e.getBoundingClientRect(), l = (r.left - o.left) * k; if (r.width && r.height && l < w / 2 + 150 && l + r.width * k > w / 2 - 150 && r.top - o.top < o.height * 0.3) y = Math.max(y, (r.bottom - o.top) * k + 8) }
  return y
}
export class Geki {
  // t: table.js が渡すもの {scene, cam, lights, blur, kick(), deck}。deck: {piece(札), list(), map(札), hide:Set, after}
  constructor(t, main, {soft = () => false, pan = 0.28} = {}) {
    Object.assign(this, {t, main, soft, at: 0, kind: null, five: [], wrap: {}})
    this.ui = new HotStage(main, {bottom: () => document.getElementById('bar')?.offsetHeight || 0, top: () => document.getElementById('top')?.offsetHeight || 0, clear: w => under(main, w)}); this.ui.root.style.zIndex = 7
    this.dir = new EffectDirector({camera: t.cam, lights: t.lights, sound: (n, v, rate, clip) => this.sound(n, v * (this.dir.level === 'soft' ? 0.6 : 1), rate, clip)}); this.pan = pan
    const wide = Math.tan(t.cam.fov * Math.PI / 360) / Math.tan(15 * Math.PI / 180)
    this.paper = confetti(240, 5, {size: wide, over: true}); this.rain = rainPlan(); this.gold = dust(150, [9, 5, 6], 2.6); this.wave = ring(6); this.halos = Array.from({length: 5}, () => halo(1, CARD.L / CARD.W, 0.3))
    t.cam.add(this.paper.mesh); if (!t.cam.parent) t.scene.add(t.cam); t.scene.add(this.gold.mesh, this.wave.mesh, ...this.halos.map(h => h.mesh)); this.gold.mesh.position.set(0, 0, -0.5)
    t.deck.after = list => this.cards(list)
    this.ready = this.load()
  }
  async load() {
    const img = u => new Promise((ok, ng) => { const m = new Image(); m.onload = () => ok(m); m.onerror = ng; m.src = asset(u) })
    await Promise.all(FONTS.map(([n, f, w]) => new FontFace(n, `url(${asset('art/geki/' + f + '.woff2')})`, {weight: w}).load().then(x => document.fonts.add(x)).catch(() => {})))
    // 字の絵は1つずつ、手の空いた時に作る(遊んでいる途中で引っかからないように)
    const words = [['勝負', 'red'], ['最後の一枚', 'gold'], ['奇跡', 'rainbow'], ...Object.keys(TIER).map(r => [r, TIER[r] === 4 ? 'rainbow' : 'gold'])], idle = f => new Promise(ok => (window.requestIdleCallback || (g => setTimeout(g, 60)))(() => { f(); ok() }))
    for (const w of words) await idle(() => this.ui.warm([w]))
    try { const V = [10, 50, 100, 500, 1000, 5000, 25000], [faces, rims] = await Promise.all(['top', 'rim'].map(k => Promise.all(V.map(v => img(`art/chip-${v}-${k}.webp`))))); await idle(() => {})
      this.chips = new ChipField({max: 54, unit: NEAR, faces, rims, size: 256, seg: 36, glow: 0.55}); this.chips.mesh.castShadow = this.chips.mesh.receiveShadow = false; this.chips.mesh.visible = false; this.t.cam.add(this.chips.mesh) } catch {}
    const d = this.t.deck, size = {roughness: 0.55, specularIntensity: 0.22, emissive: 0xffffff, emissiveIntensity: 0.48, envMapIntensity: 0.12}, back = d.map('?')
    this.blank = new T.DataTexture(new Uint8Array([246, 241, 231, 255]), 1, 1); this.blank.colorSpace = T.SRGBColorSpace; this.blank.needsUpdate = true
    this.river = new BendCard({back, face: this.blank, edge: 0xf3e6cc, finish: size}); this.river.mesh.material.forEach((m, i) => { m.emissiveMap = m.map; if (i === 2) m.emissiveIntensity = 0 }); this.slot = new T.Group(); this.slot.add(this.river.mesh); this.slot.visible = false; this.t.scene.add(this.slot); this.pose = cardPose()
    this.ok = true; this.t.compile?.()
    // 音は、最初のタップのあと、演出が始まる前に読んでおく(最初のオールインから全部の音が鳴るように)
    const early = () => { if (this.sounds()) for (const e of ['pointerdown', 'touchend', 'keydown']) document.removeEventListener(e, later) }, later = () => setTimeout(early, 0)
    for (const e of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(e, later, {passive: true}); early()
  }
  // 音は今の効果音と同じ通り道(音量・消音の設定がそのまま効く)。ファイルは最初に使う前に読んでおく
  sounds() {
    const b = bus(); if (!b || this.synth) return this.synth
    this.synth = new Synth(b.ctx, b.out, 51, ['step', 'coin', 'snap'])
    // 読めない時は1回だけ読み直す。待たせず、届いた音から使う(届かない音は計算で作った音か無音のまま。演出は止まらない)
    const get = n => fetch(asset(`audio/geki-${n}.mp3`)).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(a => new Promise((ok, ng) => b.ctx.decodeAudioData(a, ok, ng))).then(a => { this.synth.use(n, [a]); this.heard = (this.heard || 0) + 1 })
    for (const n of SOUNDS) get(n).catch(() => new Promise(ok => setTimeout(ok, 1500)).then(() => get(n))).catch(() => {})
    return this.synth
  }
  sound(n, v, rate = 1, clip) { if (clip) { sfxAt(n, 0, v); return } if (bus()?.ctx.state === 'running') this.sounds()?.play(n, {v, rate}) }
  get busy() { return this.dir.busy }
  play(kind, name, args) {
    args = {kit: KIT, ...args}
    this.sounds(); this.dir.level = this.soft() ? 'soft' : 'full'; this.kind = kind; this.role = args.role || ''; this.amount = args.amount || 0; this.five = order(args.five || []); this.args = args; this.last = 0; this.len = effectDur(name, args)
    this.main.classList.add('geki'); const p = this.dir.play(name, args).then(r => { if (this.args === args) this.clear(); return r }); this.t.kick(); return p
  }
  allin(o = {}) { return this.play('allin', 'hotAllin', {focus: {x: 0, y: 0.2, z: 0.2}, impact: 0.52, seed: 3, ...o}) }
  // river: 開く札。eq: 開いている札だけで計算した自分の見込み %。場の5枚目の置き場所 spot {x,z,w,tilt}
  reach(o) { this.spot = o.spot; this.open = false; this.t.deck.hide.add(o.river); return this.play('reach', 'hotReach', {focus: {x: o.spot.x * 0.35, y: 0.2, z: 0.6}, seed: 5, tier: 0, ...o}) }
  win(o) { return this.play('win', 'hotWin', {focus: {x: 0, y: 0.4, z: 0.4}, seed: 7, tier: 0, ...o}) }
  skip() { if (!this.busy) return; this.synth?.cut(); this.dir.skip(); this.clear(); this.t.kick() }
  clear() { const h = this.t.deck.hide; if (h.size) h.clear(); this.args = null; this.kind = null; this.five = []; if (this.slot) this.slot.visible = false; if (this.chips) this.chips.mesh.visible = false; this.paper.mesh.visible = this.gold.mesh.visible = this.wave.mesh.visible = false; this.halos.forEach(x => { x.mesh.visible = false }); this.main.classList.remove('geki', 'geki-up'); if (this.lit) { for (const [m, v] of this.lit) m.emissiveIntensity = v; this.lit = null } this.ui.set(this.dir.now, {}) }
  // table.js の描く輪から毎コマ。続けて描くなら true
  step(now) {
    if (!this.busy) { this.last = 0; return false }
    const dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0; this.last = now; this.dir.update(dt)
    const run = this.dir.run, n = this.dir.now; if (!run) return true
    this.dir.now.dolly *= this.pan                                        // 名前の枠は画面に固定なので、寄りは控えめに
    const t = run.t, on = n.since > 0
    this.paper.frame(this.t.cam); this.paper.set(on ? n.since : 0, n.paper, n.until, n.level === 4 ? 1 : 0); this.gold.set(t, n.dust * 0.8); this.wave.set(0, 0.4, n.ring || 0, 0.03)
    if (this.chips) { let m = 0; if (on && n.rain > 0.01) { const h = Math.tan(this.t.cam.fov * Math.PI / 360), half = [h * this.t.cam.aspect, h]; for (let i = 0; i < this.rain.count * n.rain; i++) { const p = this.rain.sample(i, n.since, n.until, half, this.p ||= {}); if (p) this.chips.set(m++, p, this.rain.layer(i)) } } this.chips.count = m; this.chips.commit(); this.chips.mesh.visible = m > 0 }
    this.ui.set(n, {role: this.role, amount: this.amount, t, big: this.args?.tier > 1}); return true
  }
  before() { if (this.busy) { this.dir.before(); const b = this.t.blur?.uniforms.amount; if (b) { this.b0 = b.value; b.value = 0 } } }
  after() { this.dir.after(); if (this.b0 !== undefined) { this.t.blur.uniforms.amount.value = this.b0; this.b0 = undefined } }
  // 札の位置を計算し終えた直後に呼ばれる。演出の札だけを動かす
  cards(list) {
    const run = this.dir.run; if (!run || !this.ok) return
    const t = run.t, a = this.args
    if (this.kind === 'reach' && this.t.deck.hide.has(a.river)) {
      const s = this.spot, k = s.w / CARD.W, half = CARD.L * k / 2, sq = this.sq ||= planSqueeze({to: {x: 0, z: 0}, seed: 5}), o = sq.sample(0, reachCard(t, sq.marks), this.pose), u = 1 - (1 - clamp(t / 0.42)) ** 3
      if (!this.open && t >= REACH.open) { this.open = true; const m = this.river.mesh.material[1]; m.map = m.emissiveMap = this.t.deck.map(a.river) }
      if (!this.open && this.river.mesh.material[1].map !== this.blank) { const m = this.river.mesh.material[1]; m.map = m.emissiveMap = this.blank }
      this.river.set(o, k); this.river.mesh.position.z -= half
      this.slot.visible = true; this.slot.rotation.set(s.tilt * u, (1 - u) * 5, 0); this.slot.position.set(lerp(0.67, s.x, u), lerp(0.59, 0.012, u) + Math.sin(u * Math.PI) * 0.06, lerp(-4.42, s.z + half, u))
      const p = list.find(p => p.id === 'board' && p.c === a.river); if (p && t > REACH.win) { p.start = -1e9; p.deal = p.peel = p.flip = false; if (p.seen) this.t.deck.hide.delete(a.river); p.seen = true }   // 卓の札に引き継ぐ(次のコマから卓の札が出る)
    }
    else if (this.slot.visible) this.slot.visible = false
    // 役の5枚: 目の前に横一列に集まって光る
    const w = this.kind === 'win' || this.kind === 'reach' && a.win ? WIN[a.tier] : null; if (!w || w.cards === undefined || !this.five.length) return
    const t0 = t - (this.kind === 'reach' ? REACH.win : 0), cam = this.t.cam, h = Math.tan(cam.fov * Math.PI / 360), D = 3.1, H = 2 * h * D, bar = this.ui.bottom() / this.main.clientHeight, size = Math.min(H * 0.3, H * cam.aspect * 0.125), cy = H * (0.17 + bar * 0.4)
    this.main.classList.toggle('geki-up', t0 > w.cards && t0 < w.dur - 0.5)
    this.five.forEach((c, i) => {
      const p = list.find(p => p.c === c && (p.id === 'board' || p.id === (a.from || 'hand')) && !this.t.deck.hide.has(c)); const g = this.halos[i]; if (!p) { g.mesh.visible = false; return }
      const u = min5((t0 - w.cards - i * 0.05) / 0.6) * (1 - min5((t0 - (w.dur - 0.75) - i * 0.03) / 0.5)), o = p.o, W = this.w ||= {q: new T.Quaternion(), v: new T.Vector3(), r: new T.Quaternion(), z: new T.Vector3(0, 0, 1)}
      if (u > 0) { const k = i - 2; W.v.set(k * size * 1.16, cy - Math.abs(k) ** 2 * size * 0.03 + Math.sin(t0 * 2.4 + i) * size * 0.02, -D).applyMatrix4(cam.matrixWorld); W.q.copy(cam.quaternion).multiply(W.r.setFromAxisAngle(W.z, -k * 0.055)); o.position.lerp(W.v, u); o.position.y += Math.sin(u * Math.PI) * 0.25; o.quaternion.slerp(W.q, u); o.scale.setScalar(lerp(o.scale.x, size, u)); o.visible = true; p.shadow.visible = p.shadow.visible && u < 0.3 }
      const m = o.material[1]; if (m.emissiveIntensity !== undefined) { this.lit ||= new Map(); if (!this.lit.has(m)) this.lit.set(m, m.emissiveIntensity); m.emissiveIntensity = lerp(this.lit.get(m), 0.86, Math.max(0, u)) }
      const q = o.quaternion; g.set({x: o.position.x, y: o.position.y, z: o.position.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w}, 1, this.dir.now.glow * smooth(u * 1.5), t); g.mesh.position.sub(W.v.set(0, 0, 0.7).applyQuaternion(q)).add(W.v.set(0, 0, -0.03 * o.scale.x).applyQuaternion(q)); g.mesh.scale.setScalar(o.scale.x)
    })
  }
}
