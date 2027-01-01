// 操作2の、卓の上での動き。触る・選ぶ・はじく・丸ごと投げる、と、待っている間に積んで遊ぶ所。
// 決まりは ../../flick.mjs。ここはチップの場所と指を結ぶだけで、何も送らない。賭けるかどうかは io.mine()(client.js)が決める。
//   over: チップの番号 → いま置いてある場所 {x, y, z, ry}。卓の並び(c.to)とは別に持つので、金額と枚数は変わらない
import * as T from 'three'
import {FLICK, Swipe, flicked, landing} from '../../flick.mjs'
import {DENOMS, take} from '../../chips.mjs'
import {settleMove} from './mygrab.mjs'
import {BEAT, planSet, planThrow} from '../heavy.mjs'

const UP = new T.Vector3(0, 1, 0), q0 = new T.Quaternion(), q1 = new T.Quaternion(), e0 = new T.Euler(), smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }
export const STAGE = {x: -2.1, z: 3.55, tall: 8}                                       // 選んだチップを寄せておく所(どの席から見ても、となりの物と重ならない)
export const BOX = {x0: -4, x1: -0.95, z0: 3.15, z1: 5.15}                              // 積んで遊べる範囲(自分の手札の左)
const FRONT = 3.5, RISE = 0.5, PUSH_ALL = 0.16, PINCH = BEAT.pinch * 1000, LIFT = BEAT.lift * 1000, SIGN = 3.42   // SIGN: ALL IN の印を立てておく所(手元の山の前)

export class FlickHand {
  // io: {grip, R, H, GAP, unit, mine(), chips() 番号→チップ, own() 手元の置き場所の名前, cash(), counts(), button() ALL IN の印, avoid(), label(文, 場所, 強く), sfx(種類), hand(), kick(), toss(置いた物, 決めた事, 手の今の様子), height(), rest() 並べ直しの後始末}
  constructor(io) { this.io = io; this.over = new Map(); this.sel = []; this.all = false; this.g = null; this.b = null; this.btn = null; this.ready = 0; this.key = ''; this.tip = '' }
  at(id) { return this.over.get(id) }
  // 手元の山(遊んで動かした分は、いまある場所で)
  cols(skip) {
    const by = new Map(), k = this.io.own() + ':'
    for (const c of this.io.chips().values()) { if (!c.id.startsWith(k) || skip?.has(c.id)) continue; const p = this.over.get(c.id) || c.to, g = p.x.toFixed(1) + p.z.toFixed(1); if (!by.has(g)) by.set(g, {k: this.io.own(), list: []}); by.get(g).list.push({id: c.id, d: c.d, x: p.x, y: p.y, z: p.z, ry: p.ry ?? c.ry}) }
    const out = [...by.values()]; for (const c of out) c.list.sort((a, b) => a.y - b.y); return out
  }
  get busy() { return !!this.g || !!this.b || !!this.btn && !this.btn.done }
  // ---- 場所を変える ----
  // チップ id を q へ滑らせる(q が null なら、卓の並びへ戻す)
  slide(id, q, from, wait = 0, mv = null) {
    const c = this.io.chips().get(id); if (!c) return
    const was = from || {...(c.cur || this.over.get(id) || c.to)}, to = q || {x: c.to.x, y: c.to.y, z: c.to.z}, ry = q?.ry ?? c.ry
    if (q) this.over.set(id, {...q, ry}); else this.over.delete(id)
    c.from = null; c.start = performance.now(); c.cur = new T.Vector3(was.x, was.y, was.z)
    c.mv = mv || settleMove({x: was.x, y: was.y, z: was.z, qx: was.qx || 0, qy: was.qy || 0, qz: was.qz || 0, qw: was.qw ?? 1}, to, ry, wait)
  }
  // 手で持って q へ置く(つまむ → 上げる → 運ぶ → 置く)。list は下から順、to は list と同じ順の置き場所(null なら卓の並びへ)。tp: つまみ終わるまでの残り(秒)
  carry(list, to, tp, now) {
    const chips = this.io.chips(), m = planSet({tp, items: list.map((p, i) => { const t = to?.[i] || chips.get(p.id).to; return {x: p.x, y: p.y, z: p.z, ry0: p.ry, ry: to?.[i]?.ry ?? (to ? p.ry : chips.get(p.id).ry), to: {x: t.x, y: t.y, z: t.z}} })})
    list.forEach((p, i) => this.slide(p.id, to?.[i] ? {ry: p.ry, ...to[i]} : null, p, 0, m.mv[i])); this.last = list.at(-1).id; this.until = now + m.release * 1000; this.io.sfx('set', m, tp); return m
  }
  // 全部、卓の並びへ
  clear(slide = true) { const list = [...this.over.keys()]; this.sel = []; this.all = false; this.say(''); if (slide) list.forEach((id, i) => this.slide(id, null, null, Math.min(0.12, i * 0.006))); else this.over.clear(); this.shade(); if (list.length) this.io.kick() }
  // 影のもと。遊んで動かしている間は、並びの影の代わりにこちらを使う
  shade() { const on = this.over.size > 0; this.io.rest(on); this.piles = on ? this.cols(this.b?.ids || this.io.grip.hold?.ids).map(c => ({at: new T.Vector3(c.list[0].x, c.list[0].y, c.list[0].z), h: c.list.length * this.io.H})) : null }
  say(text, p, on) { this.tip = text; this.io.label(text, p, on) }
  // ---- 選ぶ ----
  plan(sum, o) { return this.io.mine()?.plan?.(sum, o) || null }
  worth(ids) { return ids.reduce((t, id) => t + DENOMS[this.io.chips().get(id)?.d ?? 0] * (this.io.chips().has(id) ? 1 : 0), 0) }
  spot(i, n) { const col = Math.floor(i / STAGE.tall), cols = Math.ceil(n / STAGE.tall); return {x: STAGE.x + ((cols - 1) / 2 - col) * this.io.GAP, y: (i % STAGE.tall) * this.io.H * 1.004, z: STAGE.z} }
  restage(skip) {
    // 選んだ順に、上へ積む(手が運んでいる1枚 skip は、ここでは動かさない)
    const chips = this.io.chips(); this.sel = this.sel.filter(id => chips.has(id))
    this.sel.forEach((id, i) => { const q = this.spot(i, this.sel.length), o = this.over.get(id); if (id !== skip && (!o || Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z) > 0.004)) this.slide(id, q) }); this.shade(); this.tell(); this.io.kick()
  }
  tell() {
    if (this.all) { const d = this.plan(0, {all: true}); return this.say(d ? d.label + '　投げると決まります' : '', {x: this.home().x, y: 1.05, z: SIGN}, true) }
    if (!this.sel.length) return this.say('')
    const d = this.plan(this.worth(this.sel), {picked: true}); this.say(d ? d.label : '今は上乗せできません', {x: STAGE.x, y: Math.min(this.sel.length, STAGE.tall) * this.io.H + 0.35, z: STAGE.z}, !!d && !d.need)
  }
  home() { const l = this.cols().flatMap(c => c.list); return l.length ? {x: l.reduce((t, p) => t + p.x, 0) / l.length, z: l.reduce((t, p) => t + p.z, 0) / l.length} : {x: STAGE.x, z: STAGE.z + 1} }
  selectAll() {
    const g = this.g; if (!g || g.mode !== 'bet' || g.on || !g.sw.still || !this.io.mine()?.may()) return
    const d = this.plan(0, {all: true}); g.long = true; if (!d?.all) return this.io.mine()?.hint?.('いまは全部は賭けられません')
    for (const id of this.sel) this.slide(id, null); this.sel = []; this.all = true
    for (const c of this.cols()) for (const p of c.list) { const t = this.io.chips().get(p.id).to; this.slide(p.id, {x: t.x, y: t.y, z: t.z - PUSH_ALL}) }
    this.btn = {at: new T.Vector3(this.home().x, 0, SIGN), held: false, t0: performance.now(), done: false}; this.io.hand()?.drop(performance.now()); this.shade(); this.tell(); this.io.sfx('all'); this.io.kick()
  }
  // ---- 指 ----
  // 触った物が自分のチップ(か ALL IN の印)なら true。自分のチップでなければ、選んだ物を1回のタップで戻せるように覚えておく
  down(x, y, now) {
    const m = this.io.mine(), may = m?.may() && now >= this.ready, hit = this.io.grip.pick(x, y, this.cols())
    if (this.g) return false
    if (!may) {
      if (m?.may() || !m?.play?.() || !hit) return false
      const held = new Set(hit.col.list.slice(hit.i).map(p => p.id)), h = this.io.grip.start(hit, now + PINCH * 0.8, this.cols(held).filter(c => c.list[0].id !== hit.col.list[0].id)); h.toy = true; h.ids = h.ids || new Map(); this.g = {mode: 'toy', sw: new Swipe(x, y, now)}
      this.over.set(hit.col.list[0].id, this.over.get(hit.col.list[0].id) || {...this.io.chips().get(hit.col.list[0].id).to, ry: this.io.chips().get(hit.col.list[0].id).ry}); this.shade(); this.io.hand()?.hold(now, held.size); this.io.sfx('pick', BEAT.pinch * 0.8); return true
    }
    const near = this.all && this.nearButton(x, y); if (!hit && !near) { this.blank = this.sel.length || this.all ? new Swipe(x, y, now) : null; return false }
    this.g = {mode: 'bet', sw: new Swipe(x, y, now), hit, on: false, x, y}; this.reach(now); if (!this.all) this.g.timer = setTimeout(() => this.selectAll(), FLICK.hold)
    return true
  }
  nearButton(x, y) { const r = this.io.grip.ray(x, y), k = (this.btn.at.y / this.io.unit - r.oy) / r.dy; return Math.hypot((r.ox + r.dx * k) * this.io.unit - this.btn.at.x, (r.oz + r.dz * k) * this.io.unit - this.btn.at.z) < 0.9 }
  move(x, y, now) {
    const g = this.g; if (!g) return; g.sw.add(x, y, now); g.x = x; g.y = y
    if (g.mode === 'toy') return this.io.grip.move(x, y, now)
    if (!g.on && !g.sw.still) { clearTimeout(g.timer); g.on = true; this.lift(now) }
  }
  // 触った時: 投げる物を決めて、先に手を伸ばしておく(チップはまだ動かさない)。丸ごとなら印、選んであればその山、なければコールの分(ちょうど出せない時は触った1枚)
  reach(now) {
    const g = this.g, hand = this.io.hand(); g.t0 = now; if (this.all) { g.plan = this.plan(0, {all: true}); hand?.hold(now, 1); return }
    let ids = this.sel.slice(); const top = g.hit.col.list.at(-1), chips = this.io.chips(); g.picked = ids.length > 0
    g.plan = this.plan(g.picked ? this.worth(ids) : DENOMS[top.d], {picked: g.picked}); if (!g.picked) ids = g.plan && !g.plan.need && this.pickFor(g.plan.more, g.hit.col) || [top.id]
    const at = id => this.over.get(id) || chips.get(id).cur || chips.get(id).to, p = at(ids[0]); g.ids = ids
    // 選んであるのに、まだ選んでいないチップに触った時は、もう1枚選ぶつもりかもしれないので、手はそちらへ
    g.near = g.picked && !this.sel.includes(top.id) ? {n: 1, x: top.x, y: top.y, z: top.z} : {n: Math.min(ids.length, STAGE.tall), ...(g.picked ? {x: STAGE.x + (Math.ceil(ids.length / STAGE.tall) - 1) / 2 * this.io.GAP, y: 0, z: STAGE.z} : {x: p.x, y: p.y, z: p.z})}
    hand?.hold(now, g.near.n)
  }
  // 指が動き始めた: つまみ終わってから、持ち上げて付いてくる
  lift(now) {
    const g = this.g; g.p1 = Math.max(now + 60, g.t0 + PINCH); this.io.sfx('pick', (g.p1 - now) / 1000)
    if (this.all) { const m = this.btn; m.held = true; m.done = false; m.at.y = 0; m.base = m.at.clone(); return }
    if (g.picked && g.near.n === 1 && g.ids.length > 1 || g.picked && !this.sel.includes(g.hit.col.list.at(-1).id)) { this.io.hand()?.hold(now, Math.min(g.ids.length, STAGE.tall)); g.p1 = now + PINCH }
    const ids = g.ids, chips = this.io.chips(), n = ids.length, list = ids.map(id => { const c = chips.get(id), p = c.cur || this.over.get(id) || c.to; c.mv = c.from = null; return {id, d: c.d, x: p.x, y: p.y, z: p.z, ry: this.over.get(id)?.ry ?? c.ry} })
    const base = g.picked ? new T.Vector3(STAGE.x, 0, STAGE.z) : new T.Vector3(list[0].x, list[0].y, list[0].z)
    this.b = {t0: now, p1: g.p1, ids: new Map(ids.map((id, i) => [id, i])), list, base, top: base.y + BEAT.high, at: base.clone(), v: new T.Vector3(), n, cols: Math.ceil(n / STAGE.tall)}; this.shade()
  }
  pickFor(more, near) {
    const t = take(this.io.counts(), more); if (!t) return null
    const all = this.cols().sort((a, b) => b.list[0].id === near.list[0].id ? 1 : a.list[0].id === near.list[0].id ? -1 : 0), out = []
    for (const [d, n] of t.entries()) { let left = n; for (const c of all.filter(c => c.list[0]?.d === d).sort((a, b) => b.list.at(-1).id.split(':')[2] - a.list.at(-1).id.split(':')[2])) while (left && c.list.length) { out.push(c.list.pop().id); left-- } if (left) return null }
    // 触った山(使わない時は、いちばん多く出す山)を下に、ほかの山のチップをその上へ
    const pile = id => id.split(':')[1], by = new Map(); for (const id of out.reverse()) by.set(pile(id), [...(by.get(pile(id)) || []), id])
    const first = pile(near.list[0]?.id || ''); return out.length && out.length <= 24 ? [...by].sort(([a, x], [b, y]) => (b === first) - (a === first) || y.length - x.length).flatMap(e => e[1]) : null
  }
  // 指の先の、卓から少し上の点
  finger(h = RISE) { const g = this.g, r = this.io.grip.ray(g.x, g.y), k = (h / this.io.unit - r.oy) / r.dy, x = (r.ox + r.dx * k) * this.io.unit, z = (r.oz + r.dz * k) * this.io.unit; return new T.Vector3(Math.max(-4.2, Math.min(4.2, x)), h, Math.min(5.3, z > FRONT ? z : FRONT - 0.5 * Math.tanh((FRONT - z) / 1.5))) }   // 勢いよく払っても、チップは腕の届く所までしか付いてこない
  up(x, y, now, cancel) {
    const g = this.g; if (!g) return; clearTimeout(g.timer)
    if (g.mode === 'toy') { if (!cancel) this.io.grip.move(x, y, now); this.g = null; return this.putDown(now) }
    if (!cancel && !(x === g.x && y === g.y)) this.move(x, y, now); const was = this.b; this.g = null; this.until = now
    const may = !cancel && this.io.mine()?.may(), h = this.io.height()
    if (!g.on) { if (may && !g.long) this.tap(g, now); return }
    if (this.all) {
      const go = may && g.plan?.all !== undefined && flicked(g.sw, now, 'all', h); this.btn.held = false
      if (go && this.io.mine().toss(g.plan, null)) { this.fly(now, g); this.all = false; this.say(''); for (const id of [...this.over.keys()]) this.slide(id, null); this.shade() } else this.back(now)
      return this.io.kick()
    }
    if (!was) return
    const b = was, list = b.list.map(p => ({...p, ...this.pose(p.id, {}, now), slot: this.slot(b, b.ids.get(p.id))})), go = may && g.plan && !g.plan.need && flicked(g.sw, now, 'bet', h); this.b = null
    if (go) {
      const ids = new Set(list.map(p => p.id)); for (const id of ids) this.over.delete(id); const rest = this.sel.filter(id => !ids.has(id)); this.sel = []; this.say(''); for (const id of rest) this.slide(id, null); this.shade()
      const m = this.io.toss(list, g.plan, {at: {x: b.at.x, y: b.at.y, z: b.at.z}, base: b.base, ...this.left(g, now)}); if (m) { this.last = m.id; this.until = now + m.release * 1000; return this.io.kick() }
    }
    // 賭けにしない: 選んであった物は選んだ場所へ、そうでない物は元の山へ。ひと束なら、手で持って戻す
    if (now > b.p1 && (g.picked || b.n === 1)) this.carry(list, g.picked ? list.map(p => this.over.get(p.id)) : null, 0, now); else for (const p of list) this.slide(p.id, g.picked && this.sel.includes(p.id) ? this.over.get(p.id) : null, p)
    if (g.plan?.need) this.io.mine()?.hint?.(g.plan.label); else if (may) this.io.mine()?.hint?.('前へはじくと賭けます'); this.shade(); this.tell(); this.io.kick()
  }
  // つまむ・持ち上げるの残り(秒)。すばやく払った時は、離したあとにこの順で続きを見せる
  left(g, now) { return {tp: Math.max(0, (g.p1 - now) / 1000), tl: Math.max(0.001, Math.min(LIFT, g.p1 + LIFT - now) / 1000)} }
  back(now) { if (this.btn) { this.btn.home = {from: this.btn.at.clone(), t0: now}; this.btn.done = false } }
  tap(g, now) {
    if (this.all) return this.reset()
    const top = g.hit.col.list.at(-1), i = this.sel.indexOf(top.id), c = this.io.chips().get(top.id), p = {id: top.id, x: top.x, y: top.y, z: top.z, ry: this.over.get(top.id)?.ry ?? c.ry}
    if (i < 0 && this.sel.length >= 40) return
    if (i >= 0) this.sel.splice(i, 1); else this.sel.push(top.id)
    let tp = Math.max(0.02, (g.t0 + PINCH - now) / 1000); if (g.near.n !== 1 || Math.hypot(g.near.x - p.x, g.near.z - p.z) > 0.05) { this.io.hand()?.hold(now, 1); tp = BEAT.pinch }
    this.carry([p], i >= 0 ? null : [this.spot(this.sel.length - 1, this.sel.length)], tp, now); this.restage(top.id)
  }
  // 自分のチップ以外をタップした: 選んだ物を戻す
  blankUp(x, y, now) { const b = this.blank; this.blank = null; if (b && b.add(x, y, now).still) this.reset() }
  // ---- 積んで遊ぶ: 置く ----
  putDown(now = performance.now()) {
    const list = this.io.grip.drop(); if (!list?.length) return
    const ids = new Set(list.map(p => p.id)), {R, H} = this.io, others = this.cols(ids), piles = others.map(c => ({x: c.list[0].x, z: c.list[0].z, n: c.list.length, top: c.list.at(-1), y: c.list.at(-1).y + H})), low = list[0], eye = this.io.eye(), on = y => { const t = (eye.y - y) / Math.max(0.5, eye.y - low.y); return {x: eye.x + (low.x - eye.x) * t, z: eye.z + (low.z - eye.z) * t} }
    const at = landing(on, list.length, piles, this.io.avoid(), BOX, R, this.io.inside), base = at?.on >= 0 ? piles[at.on].top : null
    this.carry(list, list.map((p, i) => { const t = this.io.chips().get(p.id).to; return at ? {x: at.x + (i ? Math.sin(i * 7.3 + p.ry) * 0.012 : 0), y: (base ? base.y + H * 1.004 : 0) + i * H * 1.004, z: at.z + Math.cos(i * 5.1 + p.ry) * 0.012, ry: p.ry} : {x: t.x, y: t.y, z: t.z, ry: p.ry} }), 0, now); this.shade(); this.io.kick()
  }
  // ---- 終わり・やめる ----
  // 持っている物を離す(番が終わった・通信が切れた)。kind: 'bet' なら、遊んでいる指はそのまま
  drop(kind) {
    const g = this.g; if (!g || kind && g.mode !== kind) return; clearTimeout(g.timer); this.g = null
    if (g.mode === 'toy') { const l = this.io.grip.drop(); for (const p of l || []) this.slide(p.id, null, p) } else if (this.b) { const b = this.b, now = performance.now(), l = b.list.map(p => ({...p, ...this.pose(p.id, {}, now)})); this.b = null; for (const p of l) this.slide(p.id, null, p) }
    if (g.mode === 'bet') this.say(''); this.shade(); this.io.kick()
  }
  reset() { this.drop(); this.clear(); if (this.btn && !this.btn.thrown) { this.btn = null; this.io.button(null) } this.io.kick() }
  undo() { this.btn = null; this.io.button(null); this.reset() }
  // 卓の状態が届いた時(並べ直す前)。自分の番・持ち点・賭けが変わったら、きれいに並べ直す
  update(s, now) {
    const me = s.seats?.find(p => p.seat === s.me), turn = !!s.limits, key = [s.id, s.no, s.phase, me?.cash, me?.bet, me?.active, turn && s.seq].join()
    if (this.btn?.thrown && (s.no !== this.btn.no || s.phase !== 'play' && s.phase !== 'end')) { this.btn = null; this.io.button(null) }
    if (key === this.key) return; const mine = turn && !this.turn; this.key = key; this.turn = turn; if (mine) this.ready = now + FLICK.ready
    this.drop(); if (this.over.size) this.clear(); if (this.btn && !this.btn.thrown) { this.btn = null; this.io.button(null) }
  }
  get thrown() { return !!this.btn?.thrown }
  // ---- 1コマ ----
  fly(now, g) {
    const b = this.btn, to = this.io.land(); b.at.copy(this.sign(b, now)); b.p1 = null; b.home = null
    b.m = planThrow({items: [{x: b.at.x, y: b.at.y, z: b.at.z, slot: {x: 0, y: 0, z: 0}, ry: 0, to: {x: to.x, y: 0, z: to.z}}], at: b.at.clone(), base: b.base, ...this.left(g, now), ok: this.io.reach, high: 0.42, lean: 10}); b.t1 = now; b.thrown = true; b.done = false; b.no = this.io.no()
    this.io.sfx('slam', b.m, to); this.until = now + b.m.release * 1000
  }
  sign(m) { return m.at }
  // 持っている束や印が、つまみ終わったあと指に付いてくる。b は at と base、top(持ち上げた高さ)を持つ物
  follow(b, p1, top, n, now, dt) {
    const l = smooth((now - p1) / LIFT), w = smooth((now - p1 - LIFT * 0.35) / 130), f = this.finger(top), k = 1 - Math.exp(-Math.min(0.05, dt || 0.016) * 22 / (1 + 0.05 * n))      // 枚数が多いほど、指に遅れて付いてくる
    b.at.x += (b.base.x + (f.x - b.base.x) * w - b.at.x) * k; b.at.z += (b.base.z + (f.z - b.base.z) * w - b.at.z) * k; b.at.y = b.base.y + (top - b.base.y) * l
  }
  step(now, dt) {
    let live = false
    if (this.g?.mode === 'toy') { this.io.grip.step(now); live = true } else if (this.g) live = true
    if (this.b) { const b = this.b, x = b.at.x, z = b.at.z; this.follow(b, b.p1, b.top, b.n, now, dt); b.v.lerp(q0v.set((b.at.x - x) / (dt || 0.016), 0, (b.at.z - z) / (dt || 0.016)), 0.4); live = true; const g = this.g, h = this.io.height()
      if (g?.plan) this.io.label(g.plan.label, {x: b.at.x, y: b.at.y + 0.5 + Math.min(b.n, STAGE.tall) * this.io.H, z: b.at.z}, !g.plan.need && g.sw.end(now).up >= FLICK.bet.far * Math.max(0.6, h / 390)) }
    const m = this.btn; if (m) {
      const o = this.io.button(m); let y = 0; o.scale.setScalar(1); o.rotation.set(0, 0, 0)
      if (m.held) { this.follow(m, this.g.p1, 0.42, 4, now, dt); live = true; this.io.label(this.g?.plan?.label || '', {x: m.at.x, y: m.at.y + 1.05, z: m.at.z}, true) }
      else if (m.m) { const t = (now - m.t1) / 1000; m.m.mv[0].at(t, pz); m.at.set(pz.x, pz.y, pz.z); o.quaternion.set(pz.qx, pz.qy, pz.qz, pz.qw); if (t >= m.m.dur) m.done = true; else live = true }
      else if (m.home) { const h = m.home, u = (now - h.t0) / 240, e = smooth(u), t = this.home(); m.at.set(h.from.x + (t.x - h.from.x) * e, h.from.y * (1 - Math.min(1, u) ** 2), h.from.z + (SIGN - h.from.z) * e); if (u >= 1) { m.home = null; m.done = true; this.io.sfx('tap'); this.tell() } live = true }
      else if (!m.done) { const t = (now - m.t0) / 1000; y = Math.max(0, 0.6 - 64 * t * t); if (y > 0 || t < 0.12) live = true; else m.done = true }       // 上から、どすんと立つ
      o.visible = true; o.position.set(m.at.x, m.at.y + y, m.at.z) }
    return live
  }
  // 束の中で、i 枚目が収まる所(束の底から)
  slot(b, i) { const col = Math.floor(i / STAGE.tall); return {x: ((b.cols - 1) / 2 - col) * this.io.GAP, y: (i % STAGE.tall) * this.io.H * 1.004, z: 0} }
  // 指に付いてくるチップの姿勢。持っていなければ null。つまみ終わるまでは、投げる分が1つの束に集まる
  pose(id, o, now) {
    const b = this.b, i = b?.ids.get(id); if (i === undefined) return null
    const p = b.list[i], u = smooth((now - b.t0) / (b.p1 - b.t0)), q = this.slot(b, i), lag = 0.010 * q.y / this.io.H, vx = Math.max(-10, Math.min(10, b.v.x)), vz = Math.max(-10, Math.min(10, b.v.z)), far = Math.hypot(p.x - b.base.x - q.x, p.z - b.base.z) > 0.12
    o.x = p.x + (b.at.x + q.x - vx * lag - p.x) * u; o.z = p.z + (b.at.z - vz * lag - p.z) * u; o.y = p.y + (b.at.y + q.y - p.y) * u + (far ? 0.1 * Math.sin(Math.PI * u) : 0)
    q0.setFromEuler(e0.set(Math.max(-0.2, Math.min(0.2, vz * 0.02)) * u, 0, -Math.max(-0.2, Math.min(0.2, vx * 0.02)) * u)).multiply(q1.setFromAxisAngle(UP, p.ry)); o.qx = q0.x; o.qy = q0.y; o.qz = q0.z; o.qw = q0.w; return o
  }
  // 手を合わせる所: いちばん上のチップ(丸ごとなら印)。まだつまんでいない時は、これから触る所。無ければ null
  grasp(o, now) {
    const g = this.g, b = this.b, {H} = this.io; o.qx = o.qy = o.qz = 0; o.qw = 1
    if (b) { const i = Math.min(b.n, STAGE.tall) - 1, q = this.slot(b, i); if (now >= b.p1) return this.pose(b.list[i].id, o, now); o.x = b.base.x + q.x; o.y = b.base.y + q.y; o.z = b.base.z; return o }
    if (this.btn && (this.btn.held || this.btn.m && !this.btn.done || g && this.all)) return this.io.signGrip(this.btn, o)
    if (g?.mode === 'bet' && g.near) { o.x = g.near.x; o.y = g.near.y + (g.near.n - 1) * H; o.z = g.near.z; return o }
    return null
  }
}
const q0v = new T.Vector3(), pz = {}
