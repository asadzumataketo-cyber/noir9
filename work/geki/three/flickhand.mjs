// 操作2の、卓の上での動き。触る・選ぶ・はじく・丸ごと投げる、と、待っている間に積んで遊ぶ所。
// 決まりは ../../flick.mjs。ここはチップの場所と指を結ぶだけで、何も送らない。賭けるかどうかは io.mine()(client.js)が決める。
//   over: チップの番号 → いま置いてある場所 {x, y, z, ry}。卓の並び(c.to)とは別に持つので、金額と枚数は変わらない
import * as T from 'three'
import {FLICK, Swipe, flicked, landing} from '../../flick.mjs'
import {DENOMS, take} from '../../chips.mjs'
import {settleMove} from './mygrab.mjs'

const UP = new T.Vector3(0, 1, 0), q0 = new T.Quaternion(), q1 = new T.Quaternion(), e0 = new T.Euler(), smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }
export const STAGE = {x: -2.1, z: 3.55, tall: 8}                                       // 選んだチップを寄せておく所(どの席から見ても、となりの物と重ならない)
export const BOX = {x0: -4, x1: -0.95, z0: 3.15, z1: 5.15}                              // 積んで遊べる範囲(自分の手札の左)
const FRONT = 3.5, RISE = 0.34, LIFT_ALL = 0.13

export class FlickHand {
  // io: {grip, R, H, GAP, unit, mine(), chips() 番号→チップ, own() 手元の置き場所の名前, cash(), counts(), button() ALL IN の印, avoid(), label(文, 場所, 強く), sfx(種類), hand(), kick(), toss(置いた物, 決めた事), height(), rest() 並べ直しの後始末}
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
  slide(id, q, from, wait = 0) {
    const c = this.io.chips().get(id); if (!c) return
    const was = from || {...(c.cur || this.over.get(id) || c.to)}, to = q || {x: c.to.x, y: c.to.y, z: c.to.z}, ry = q?.ry ?? c.ry
    if (q) this.over.set(id, {...q, ry}); else this.over.delete(id)
    c.from = null; c.start = performance.now(); c.cur = new T.Vector3(was.x, was.y, was.z)
    c.mv = settleMove({x: was.x, y: was.y, z: was.z, qx: was.qx || 0, qy: was.qy || 0, qz: was.qz || 0, qw: was.qw ?? 1}, to, ry, wait)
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
  restage() {
    // 大きい額面を下に。高さの順に積み直す
    const chips = this.io.chips(); this.sel = this.sel.filter(id => chips.has(id)); this.sel.sort((a, b) => chips.get(b).d - chips.get(a).d)
    this.sel.forEach((id, i) => { const q = this.spot(i, this.sel.length), o = this.over.get(id); if (!o || Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z) > 0.004) this.slide(id, q) }); this.shade(); this.tell(); this.io.kick()
  }
  tell() {
    if (this.all) { const d = this.plan(0, {all: true}); return this.say(d ? d.label + '　投げると決まります' : '', {x: this.home().x, y: 1.5, z: this.home().z}, true) }
    if (!this.sel.length) return this.say('')
    const d = this.plan(this.worth(this.sel), {picked: true}); this.say(d ? d.label : '今は上乗せできません', {x: STAGE.x, y: Math.min(this.sel.length, STAGE.tall) * this.io.H + 0.35, z: STAGE.z}, !!d && !d.need)
  }
  home() { const l = this.cols().flatMap(c => c.list); return l.length ? {x: l.reduce((t, p) => t + p.x, 0) / l.length, z: l.reduce((t, p) => t + p.z, 0) / l.length} : {x: STAGE.x, z: STAGE.z + 1} }
  selectAll() {
    const g = this.g; if (!g || g.mode !== 'bet' || g.on || !g.sw.still || !this.io.mine()?.may()) return
    const d = this.plan(0, {all: true}); g.long = true; if (!d?.all) return this.io.mine()?.hint?.('いまは全部は賭けられません')
    for (const id of this.sel) this.slide(id, null); this.sel = []; this.all = true
    for (const c of this.cols()) for (const p of c.list) { const t = this.io.chips().get(p.id).to; this.slide(p.id, {x: t.x, y: t.y + LIFT_ALL, z: t.z}) }
    this.btn = {at: new T.Vector3(this.home().x, 1.0, this.home().z), v: new T.Vector3(), held: false, t0: performance.now(), done: true}; this.shade(); this.tell(); this.io.sfx('all'); this.io.kick()
  }
  // ---- 指 ----
  // 触った物が自分のチップ(か ALL IN の印)なら true。自分のチップでなければ、選んだ物を1回のタップで戻せるように覚えておく
  down(x, y, now) {
    const m = this.io.mine(), may = m?.may() && now >= this.ready, hit = this.io.grip.pick(x, y, this.cols())
    if (this.g) return false
    if (!may) {
      if (m?.may() || !m?.play?.() || !hit) return false
      const held = new Set(hit.col.list.slice(hit.i).map(p => p.id)), h = this.io.grip.start(hit, now, this.cols(held).filter(c => c.list[0].id !== hit.col.list[0].id)); h.toy = true; h.ids = h.ids || new Map(); this.g = {mode: 'toy', sw: new Swipe(x, y, now)}
      this.over.set(hit.col.list[0].id, this.over.get(hit.col.list[0].id) || {...this.io.chips().get(hit.col.list[0].id).to, ry: this.io.chips().get(hit.col.list[0].id).ry}); this.shade(); this.io.hand()?.hold(now, held.size); this.io.sfx('pick'); return true
    }
    const near = this.all && this.nearButton(x, y); if (!hit && !near) { this.blank = this.sel.length || this.all ? new Swipe(x, y, now) : null; return false }
    this.g = {mode: 'bet', sw: new Swipe(x, y, now), hit, on: false, x, y}; if (!this.all) this.g.timer = setTimeout(() => this.selectAll(), FLICK.hold)
    return true
  }
  nearButton(x, y) { const r = this.io.grip.ray(x, y), k = (this.btn.at.y / this.io.unit - r.oy) / r.dy; return Math.hypot((r.ox + r.dx * k) * this.io.unit - this.btn.at.x, (r.oz + r.dz * k) * this.io.unit - this.btn.at.z) < 0.9 }
  move(x, y, now) {
    const g = this.g; if (!g) return; g.sw.add(x, y, now); g.x = x; g.y = y
    if (g.mode === 'toy') return this.io.grip.move(x, y, now)
    if (!g.on && !g.sw.still) { clearTimeout(g.timer); g.on = true; this.lift(now) }
  }
  // 指に付いてくる物を決める: 丸ごとなら印、選んであればその山、なければコールの分(ちょうど出せない時は触った1枚)
  lift(now) {
    const g = this.g
    if (this.all) { g.plan = this.plan(0, {all: true}); this.btn.held = true; this.btn.done = false; return }
    let ids = this.sel.slice(); const top = g.hit?.col.list.at(-1), picked = ids.length > 0
    g.plan = this.plan(picked ? this.worth(ids) : DENOMS[top.d], {picked})
    if (!picked) ids = g.plan && !g.plan.need && this.pickFor(g.plan.more, g.hit.col) || [top.id]
    g.picked = picked; const chips = this.io.chips(), n = ids.length
    this.b = {t0: now, ids: new Map(ids.map((id, i) => [id, i])), list: ids.map(id => { const c = chips.get(id), p = this.over.get(id) || c.cur || c.to; c.mv = c.from = null; return {id, d: c.d, x: p.x, y: p.y, z: p.z, ry: this.over.get(id)?.ry ?? c.ry} }), at: new T.Vector3(), v: new T.Vector3(), n, cols: Math.ceil(n / STAGE.tall)}
    const f = this.finger(); this.b.at.copy(f); this.shade(); this.io.hand()?.hold(now, n); this.io.sfx('pick')
  }
  pickFor(more, near) {
    const t = take(this.io.counts(), more); if (!t) return null
    const all = this.cols().sort((a, b) => (b === near) - (a === near)), out = []
    for (const [d, n] of t.entries()) { let left = n; for (const c of all.filter(c => c.list[0].d === d).sort((a, b) => b.list.at(-1).id.split(':')[2] - a.list.at(-1).id.split(':')[2])) while (left && c.list.length) { out.push(c.list.pop().id); left-- } if (left) return null }
    return out.length && out.length <= 24 ? out.reverse() : null
  }
  // 指の先の、卓から少し上の点
  finger(h = RISE) { const g = this.g, r = this.io.grip.ray(g.x, g.y), k = (h / this.io.unit - r.oy) / r.dy, x = (r.ox + r.dx * k) * this.io.unit, z = (r.oz + r.dz * k) * this.io.unit; return new T.Vector3(Math.max(-4.2, Math.min(4.2, x)), h, Math.min(5.3, z > FRONT ? z : FRONT - 0.5 * Math.tanh((FRONT - z) / 1.5))) }   // 勢いよく払っても、チップは腕の届く所までしか付いてこない
  up(x, y, now, cancel) {
    const g = this.g; if (!g) return; clearTimeout(g.timer)
    if (g.mode === 'toy') { if (!cancel) this.io.grip.move(x, y, now); this.g = null; return this.putDown() }
    if (!cancel && !(x === g.x && y === g.y)) this.move(x, y, now); const was = this.b; this.g = null
    const may = !cancel && this.io.mine()?.may(), h = this.io.height()
    if (!g.on) { if (may && !g.long) this.tap(g); return }
    if (this.all) {
      const go = may && g.plan?.all !== undefined && flicked(g.sw, now, 'all', h); this.btn.held = false
      if (go && this.io.mine().toss(g.plan, null)) { this.fly(now); this.all = false; this.say(''); for (const id of [...this.over.keys()]) this.slide(id, null); this.shade() } else this.back(now)
      return this.io.kick()
    }
    if (!was) return
    const list = was.list.map(p => ({...p, ...this.pose(p.id, {}, now)})), go = may && g.plan && !g.plan.need && flicked(g.sw, now, 'bet', h); this.b = null
    if (go) { const ids = new Set(list.map(p => p.id)); for (const id of ids) this.over.delete(id); const rest = this.sel.filter(id => !ids.has(id)); this.sel = []; this.say(''); for (const id of rest) this.slide(id, null); this.shade(); this.io.sfx('throw'); if (this.io.toss(list, g.plan)) return this.io.kick() }
    // 賭けにしない: 選んであった物は選んだ場所へ、そうでない物は元の山へ
    for (const p of list) this.slide(p.id, g.picked && this.sel.includes(p.id) ? this.over.get(p.id) : null, p)
    if (g.plan?.need) this.io.mine()?.hint?.(g.plan.label); else if (may) this.io.mine()?.hint?.('前へはじくと賭けます'); this.shade(); this.tell(); this.io.kick()
  }
  back(now) { if (this.btn) { this.btn.home = {from: this.btn.at.clone(), t0: now}; this.btn.done = false } }
  tap(g) {
    if (this.all) return this.reset()
    const top = g.hit.col.list.at(-1), i = this.sel.indexOf(top.id)
    if (i >= 0) { this.sel.splice(i, 1); this.slide(top.id, null) } else { if (this.sel.length >= 40) return; this.sel.push(top.id) }
    this.io.sfx('pick'); this.restage()
  }
  // 自分のチップ以外をタップした: 選んだ物を戻す
  blankUp(x, y, now) { const b = this.blank; this.blank = null; if (b && b.add(x, y, now).still) this.reset() }
  // ---- 積んで遊ぶ: 置く ----
  putDown() {
    const list = this.io.grip.drop(); if (!list?.length) return
    const ids = new Set(list.map(p => p.id)), {R, H} = this.io, others = this.cols(ids), piles = others.map(c => ({x: c.list[0].x, z: c.list[0].z, n: c.list.length, top: c.list.at(-1), y: c.list.at(-1).y + H})), low = list[0], eye = this.io.eye(), on = y => { const t = (eye.y - y) / Math.max(0.5, eye.y - low.y); return {x: eye.x + (low.x - eye.x) * t, z: eye.z + (low.z - eye.z) * t} }
    const at = landing(on, list.length, piles, this.io.avoid(), BOX, R, this.io.inside), base = at?.on >= 0 ? piles[at.on].top : null
    list.forEach((p, i) => { const t = this.io.chips().get(p.id).to; this.slide(p.id, at ? {x: at.x + (i ? Math.sin(i * 7.3 + p.ry) * 0.012 : 0), y: (base ? base.y + H * 1.004 : 0) + i * H * 1.004, z: at.z + Math.cos(i * 5.1 + p.ry) * 0.012, ry: p.ry} : {x: t.x, y: t.y, z: t.z, ry: p.ry}, p) })
    this.last = list.at(-1).id; this.shade(); this.io.sfx(base ? 'stack' : 'felt'); this.io.kick()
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
  fly(now) { const b = this.btn, to = this.io.land(), d = Math.hypot(b.at.x - to.x, b.at.z - to.z); b.fly = {from: b.at.clone(), to, t0: now, dur: 430 + Math.min(200, d * 60)}; b.thrown = true; b.done = false; b.no = this.io.no(); this.io.sfx('land', b.fly.dur, to) }
  step(now, dt) {
    let live = false; const k = 1 - Math.exp(-Math.min(0.05, dt || 0.016) * 24)
    if (this.g?.mode === 'toy') { this.io.grip.step(now); live = true }
    if (this.b) { const b = this.b, f = this.finger(), x = b.at.x, z = b.at.z; b.at.lerp(f, k); b.v.lerp(q0v.set((b.at.x - x) / (dt || 0.016), 0, (b.at.z - z) / (dt || 0.016)), 0.4); live = true; const g = this.g, h = this.io.height()
      if (g?.plan) this.io.label(g.plan.label, {x: b.at.x, y: RISE + 0.45 + Math.min(b.n, STAGE.tall) * this.io.H, z: b.at.z}, !g.plan.need && g.sw.end(now).up >= FLICK.bet.far * Math.max(0.6, h / 390)) }
    const m = this.btn; if (m) {
      const o = this.io.button(m); let y = 0, spin = 0, flip = 0
      if (m.held) { const f = this.finger(0.75), x = m.at.x, z = m.at.z; m.at.lerp(f, k); spin = (m.at.x - x) * 1.5; flip = (m.at.z - z) * 1.5; live = true; this.io.label(this.g?.plan?.label || '', {x: m.at.x, y: m.at.y + 0.7, z: m.at.z}, true) }
      else if (m.fly) { const u = Math.min(1, (now - m.fly.t0) / m.fly.dur), e = 1 - (1 - u) ** 1.5; m.at.x = m.fly.from.x + (m.fly.to.x - m.fly.from.x) * e; m.at.z = m.fly.from.z + (m.fly.to.z - m.fly.from.z) * e; m.at.y = m.fly.from.y * (1 - u) + 1.25 * u * (1 - u) * 2
        const w = (now - m.fly.t0 - m.fly.dur) / 260; if (w > 0 && w < 1) y = Math.abs(Math.sin(w * Math.PI)) * 0.14 * (1 - w); spin = (1 - e) * 3.2; flip = -(1 - u) * Math.PI * 2; if (w >= 1) m.done = true; else live = true }
      else { const h = m.home; if (h) { const u = smooth((now - h.t0) / 260), t = this.home(); m.at.set(h.from.x + (t.x - h.from.x) * u, h.from.y + (1 - h.from.y) * u, h.from.z + (t.z - h.from.z) * u); if (u >= 1) { m.home = null; m.done = true; this.tell() } } const u = Math.min(1, (now - m.t0) / 320); o.scale.setScalar(0.2 + 0.8 * smooth(u) + Math.sin(u * Math.PI) * 0.15); y = 0.05 * Math.sin(now / 300); flip = 0.35; live = true }
      o.visible = true; o.position.set(m.at.x, m.at.y + y, m.at.z); o.rotation.set(flip, spin, 0) }
    return live
  }
  // 指に付いてくるチップの姿勢。持っていなければ null
  pose(id, o, now) {
    const b = this.b, i = b?.ids.get(id); if (i === undefined) return null
    const p = b.list[i], u = smooth((now - b.t0) / 150), col = Math.floor(i / STAGE.tall), j = i % STAGE.tall, lag = 0.010 * (Math.min(b.n, STAGE.tall) - 1 - j), vx = Math.max(-14, Math.min(14, b.v.x)), vz = Math.max(-14, Math.min(14, b.v.z))
    o.x = p.x + (b.at.x + ((b.cols - 1) / 2 - col) * this.io.GAP - vx * lag - p.x) * u; o.z = p.z + (b.at.z - vz * lag - p.z) * u; o.y = p.y + (b.at.y + j * this.io.H * 1.004 - p.y) * u
    q0.setFromEuler(e0.set(Math.max(-0.28, Math.min(0.28, vz * 0.03)) * u, 0, -Math.max(-0.28, Math.min(0.28, vx * 0.03)) * u)).multiply(q1.setFromAxisAngle(UP, p.ry)); o.qx = q0.x; o.qy = q0.y; o.qz = q0.z; o.qw = q0.w; return o
  }
  topId() { return this.b?.list.at(-1).id }
}
const q0v = new T.Vector3()
