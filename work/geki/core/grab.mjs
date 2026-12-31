// 指で掴んで、持ち上げて、置く。札・手札2枚・チップの山。長さ mm、時間 秒、角度 ラジアン。Three.js には頼らない。
// 数字は本人のサンプル(メッセージ …QNaJRHdf…)が元。画面の px は PX で mm に直した(サンプルのチップ74px = 本物39mm)。
//
//   const g = new GrabTable({items: [{type: 'card', x, z}, {type: 'hand', …}, {type: 'chip', x, z, n: 5}], area, onGrab, onDrop, onTap})
//   const hit = g.pick(ray, t)                … 触れた物 {item, peek}。peek は手札の左下の角(のぞく操作に渡す)
//   g.grab(id, hit, ray, t) / g.move(id, ray, t) / g.drop(id, t)   id は指ごと。2本の指で別々の物を持てる
//   g.advance(t)                              … t 秒まで進める。いつも 1/240 秒きざみなので、画面の更新の速さで動きは変わらない
//   g.pose(item, k, o)                        … k 枚目の姿勢
// ray = {ox, oy, oz, dx, dy, dz} は目から指先への線。持ち上げても、触れた点がずっと指の下にいるように、線の上で行き先を決める。
import {CARD, CHIP, DEG, G} from './const.mjs'
import {clamp, rng, smooth} from './math.mjs'
import {cardPose, rotate, unbend, worldPoint} from './bend.mjs'
import {lay} from './muck.mjs'
import {PEEK, peekPose, PeekSpring} from './peek.mjs'

export const PX = CHIP.D / 74, STEP = 1 / 240
export const FEEL = {
  card: {held: [260, 18], free: [180, 16], lift: 20, high: 32, tilt: 0.03 / PX * DEG, tiltMax: 24 * DEG, yaw: 0.012 / PX * DEG, torque: 0.008 / PX * DEG, yawMax: 16 * DEG, slide: 0.055, slideMax: 50 * PX, sag: 0.16},
  chip: {held: [210, 19], chain: [280, 22], lift: 16, high: 27, tilt: 0.018 / PX * DEG, tiltMax: 14 * DEG, lag: 4, bounce: [6, 1.4], sink: [260, 14], knock: 0.3, felt: 0.2},
}
export const PEEK_ZONE = 27                     // 手札の左下の角から、この長さの中は「のぞく」
const PAIR = PEEK.shift / 2, soft = (v, m) => m * Math.tanh(v / m), ease = (k, h = STEP) => 1 - Math.exp(-k * h)
const half = {card: [CARD.W / 2, CARD.L / 2], hand: [CARD.W / 2 + PAIR, CARD.L / 2 + 1]}
const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
const tiltQ = (rx, rz) => { const a = Math.hypot(rx, rz); if (a < 1e-9) return [0, 0, 0, 1]; const k = Math.sin(a / 2) / a; return [rx * k, 0, rz * k, Math.cos(a / 2)] }
const turn = (q, x, y, z) => rotate({qx: q[0], qy: q[1], qz: q[2], qw: q[3]}, x, y, z)
const spin = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]     // y 軸まわり
const spring = (s, x, v, to, [k, c]) => { s[v] = (s[v] + (to - s[x]) * k * STEP) * Math.exp(-c * STEP); s[x] += s[v] * STEP }

export class GrabTable {
  constructor({items = [], area = null, seed = 1, onGrab = () => {}, onDrop = () => {}, onTap = () => {}} = {}) {
    Object.assign(this, {area, onGrab, onDrop, onTap}); this.t = 0; this.n = 0; this.part = 0; this.order = 0; this.holds = new Map(); this.items = []
    const r = rng(seed)
    for (const d of items) {
      const chip = d.type === 'chip', it = {...d, chip, n: d.n || (d.type === 'hand' ? 2 : 1), yaw0: d.yaw || 0, order: this.order++, hold: null, air: false, F: chip ? FEEL.chip : FEEL.card, g: [0, 0, 0], bg: [0, 0, 0]}
      if (chip) {
        it.jit = Array.from({length: it.n}, () => [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9]); it.face = Array.from({length: it.n}, () => r() * 6.283)
        it.s = {px: d.x, pz: d.z, vx: 0, vz: 0, lift: 0, rx: 0, rz: 0, off: 0, sink: 0, sv: 0, x: [], z: [], u: [], w: [], y: [], v: []}
        for (let i = it.n - 1, x = d.x, z = d.z; i >= 0; i--) { it.s.x[i] = x; it.s.z[i] = z; x += it.jit[i][0]; z += it.jit[i][1]; it.s.y[i] = CHIP.H * (i + 0.5); it.s.u[i] = it.s.w[i] = it.s.v[i] = 0 }
      } else it.s = {px: d.x, pz: d.z, vx: 0, vz: 0, lift: 0, yaw: it.yaw0, turn: 0, off: 0, y: 0, a: 0, rx: 0, rz: 0, sag: 0}
      if (d.type === 'hand') it.peek = new PeekSpring()
      it.to = [d.x, d.z]; this.items.push(it); if (!chip) this.place(it); this.keep(it)
    }
  }
  keep(it) { const s = it.s; it.was = it.chip ? {...s, x: [...s.x], z: [...s.z], y: [...s.y]} : {...s}; it.wasG = [...it.g] }
  rest(it) { let k = 0; for (const o of this.items) if (!o.chip && o !== it && o.order < it.order) k += o.n; return CARD.T / 2 + 0.02 + k * 0.36 }
  // 物の中心(卓の上)。チップの山はいちばん上のチップ
  center(it) { if (it.chip) return [it.s.x[it.n - 1], it.s.z[it.n - 1]]; const [x, , z] = this.arm(it, it.s, it.g); return [it.s.px - x, it.s.pz - z] }
  arm(it, s, g) { const [x, z] = spin(g[0], g[2], s.yaw + s.turn + s.a); return turn(tiltQ(s.rx, s.rz), x, 0, z) }
  // 2つの物のすき間(札どうしは重ねてよいので調べない)
  gap(a, ca, b, cb) {
    if (a.chip && b.chip) return Math.hypot(ca[0] - cb[0], ca[1] - cb[1]) - CHIP.D
    const c = a.chip ? b : a, cc = a.chip ? cb : ca, p = a.chip ? ca : cb, [x, z] = spin(p[0] - cc[0], p[1] - cc[1], -c.s.yaw), [w, l] = half[c.type], dx = Math.abs(x) - w, dz = Math.abs(z) - l
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - CHIP.R
  }
  // 下にチップの山があるときに、ぶつからない高さ
  under(it, c) {
    let y = 0; const reach = 1 + 16 * it.s.lift
    for (const o of this.items) if (o !== it && !o.hold && o.order < it.order && (o.chip || it.chip)) { const k = smooth(1 - this.gap(it, c, o, this.center(o)) / reach); y = Math.max(y, k * (o.chip ? o.n * CHIP.H + 1.5 : 2)) }
    return y
  }
  // 置く場所: 卓の中におさめ、チップの山と札が重なるときは、すぐ横へずらす
  settle(it, c) {
    let p = [...c]; const box = this.area || ((x, z) => [x, z])
    for (let n = 0; n < 12; n++) {
      p = box(p[0], p[1], it); let moved = false
      for (const o of this.items) if (o !== it && !o.hold && (o.chip || it.chip)) {
        const at = o.to, gap = this.gap(it, p, o, at) - 2; if (gap >= 0) continue
        moved = true
        if (it.chip && o.chip) { const dx = p[0] - at[0], dz = p[1] - at[1], l = Math.hypot(dx, dz); const u = l > 0.5 ? [dx / l, dz / l] : [Math.cos(n + 1), Math.sin(n + 1)]; p[0] -= u[0] * (gap - 0.1); p[1] -= u[1] * (gap - 0.1) }
        else { // 札の辺のうち、いちばん近い辺の外へ
          const card = it.chip ? o : it, cc = it.chip ? at : p, q = it.chip ? p : at, [x, z] = spin(q[0] - cc[0], q[1] - cc[1], -card.s.yaw), [w, l] = half[card.type], m = CHIP.R + 2.2, ex = w + m - Math.abs(x), ez = l + m - Math.abs(z), inside = Math.abs(x) < w + m && Math.abs(z) < l + m
          if (!inside) break
          const lx = ex < ez ? ex * (x < 0 ? -1 : 1) : 0, lz = ex < ez ? 0 : ez * (z < 0 ? -1 : 1), [dx, dz] = spin(lx, lz, card.s.yaw), k = it.chip ? 1 : -1; p[0] += dx * k; p[1] += dz * k
        }
      }
      if (!moved) return p
    }
    // 混んでいて押し出せないときは、近い所から空きを探す
    for (let d = 8; d < 400; d += 8) for (let k = 0; k < 20; k++) { const q = box(c[0] + Math.cos(k * Math.PI / 10) * d, c[1] + Math.sin(k * Math.PI / 10) * d, it); if (this.items.every(o => o === it || o.hold || !(o.chip || it.chip) || this.gap(it, q, o, o.to) > 2)) return q }
    return p
  }
  // ---- 指 ----
  pick(ray) {
    let best = null
    const at = y => { const k = (y - ray.oy) / ray.dy; return [ray.ox + ray.dx * k, ray.oz + ray.dz * k] }
    for (const it of this.items) {
      if (it.hold) continue
      if (it.chip) { // 山は上から下へ、線が通る高さを調べる。指は太いので少し外でもよい
        let near = 1e9, hy = 0
        for (let i = it.n - 1; i >= 0; i--) for (const e of [0.5, 0]) { const y = it.s.y[i] + CHIP.H * e, [x, z] = at(y), d = Math.hypot(x - it.s.x[i], z - it.s.z[i]); if (d < near - 0.01 && near > CHIP.R) { near = d; hy = y } }
        if (near < CHIP.R + 9 && (!best || best.z < 5 || near < best.d)) best = {item: it, y: hy, d: near, z: 9, peek: false}
      } else {
        const p = at(it.s.y), c = this.center(it), [x, z] = spin(p[0] - c[0], p[1] - c[1], -(it.s.yaw + it.s.turn + it.s.a)), [w, l] = half[it.type]
        if (Math.abs(x) < w + 3 && Math.abs(z) < l + 3 && (!best || best.z < 5 && best.order < it.order)) best = {item: it, y: it.s.y, d: 0, z: 1, order: it.order, peek: !!it.peek && it.s.lift < 0.1 && x < -w + PEEK_ZONE && z > l - PEEK_ZONE}
      }
    }
    return best
  }
  grab(id, hit, ray, t = this.t) {
    const it = hit.item, k = (hit.y - ray.oy) / ray.dy, p = [ray.ox + ray.dx * k, ray.oz + ray.dz * k], s = it.s
    this.advance(t)
    it.order = ++this.order; it.hold = {id, q: [{t, ray}]}; it.air = false; this.holds.set(id, it)
    if (it.chip) {
      const i = it.n - 1; it.g = [p[0] - s.x[i], hit.y - s.y[i], p[1] - s.z[i]]; s.px = p[0]; s.pz = p[1]; s.vx = s.u[i]; s.vz = s.w[i]; it.base = hit.y - s.y[i] + CHIP.H * (i + 0.5)
      s.off = 0; const y = s.y[i]; this.stack(it); s.off = y - s.y[i]; this.stack(it)
    } else {
      const c = this.center(it), a = s.yaw + s.turn + s.a, [x, z] = spin(p[0] - c[0], p[1] - c[1], -a), [w, l] = half[it.type], y = s.y
      it.g = [clamp(x, -w, w), 0, clamp(z, -l, l)]; it.bg = it.g; const [ax, ay, az] = this.arm(it, s, it.g); s.px = c[0] + ax; s.pz = c[1] + az
      s.off = 0; s.turn = 0; this.lean(it); s.turn = a - s.yaw - s.a; this.place(it); s.off = y + ay - s.y; this.place(it)
      if (it.peek) it.peek.held = false
    }
    this.keep(it); this.onGrab(it.type === 'chip' ? 'chip' : 'card', s.px)
  }
  move(id, ray, t = this.t) { const it = this.holds.get(id); if (!it) return; const q = it.hold.q; if (t <= q.at(-1).t) q[q.length - 1] = {t: q.at(-1).t, ray}; else q.push({t, ray}) }
  drop(id, t = this.t) {
    const it = this.holds.get(id); if (!it) return
    this.advance(t); this.holds.delete(id); it.hold = null; it.air = true; const s = it.s
    if (it.chip) {
      const i = it.n - 1, speed = Math.hypot(s.vx, s.vz), q = tiltQ(s.rx, s.rz), [ax, , az] = turn(q, ...it.g), dx = s.px - ax - s.x[i], dz = s.pz - az - s.z[i]
      for (let k = 0; k < it.n; k++) { s.x[k] += dx; s.z[k] += dz; s.v[k] = clamp(s.v[k], -300, 60) }
      s.u[i] = s.vx; s.w[i] = s.vz; s.px = s.x[i]; s.pz = s.z[i]; it.g = [0, 0, 0]; it.speed = speed
      it.to = this.settle(it, [s.x[i], s.z[i]])
    } else {
      const speed = Math.hypot(s.vx, s.vz), a = s.yaw + s.turn + s.a, [ax, ay, az] = this.arm(it, s, it.g), y = s.y - ay
      s.px -= ax; s.pz -= az; it.g = [0, 0, 0]; it.speed = speed
      s.yaw = it.yaw0 + clamp(a - it.yaw0 - s.a * 0.4, -12 * DEG, 12 * DEG); s.turn = 0; s.off = 0; this.lean(it); s.turn = a - s.yaw - s.a; this.place(it); s.off = y - s.y; this.place(it)
      const m = it.F.slideMax, k = Math.min(it.F.slide, m / (speed + 1e-9)); it.to = this.settle(it, [s.px + s.vx * k, s.pz + s.vz * k])
    }
    this.keep(it)
  }
  // ---- 計算 ----
  advance(t) {
    while ((this.n + 1) * STEP <= t + 1e-9) { this.n++; this.t = this.n * STEP; for (const it of this.items) { this.keep(it); it.chip ? this.stepChip(it) : this.stepCard(it) } }
    this.part = clamp((t - this.t) / STEP)
  }
  // 今の時刻に、触れた点が行くべき場所(高さ y の面の上)
  goal(it, y) {
    const q = it.hold.q; while (q.length > 1 && q[1].t <= this.t) q.shift()
    let a = q[0].ray; if (q.length > 1 && this.t > q[0].t) { const b = q[1].ray, u = (this.t - q[0].t) / (q[1].t - q[0].t); a = {ox: a.ox, oy: a.oy, oz: a.oz, dx: a.dx + (b.dx - a.dx) * u, dy: a.dy + (b.dy - a.dy) * u, dz: a.dz + (b.dz - a.dz) * u} }
    const dy = Math.min(a.dy, -0.05), k = (y - a.oy) / dy, p = [a.ox + a.dx * k, a.oz + a.dz * k]
    return this.area ? this.area(p[0], p[1], it, true) : p
  }
  lean(it) {
    const s = it.s, F = it.F, k = 0.25 + 0.75 * s.lift, [w, l] = half[it.type], a = s.yaw + s.turn, [gx, gz] = spin(it.g[0], it.g[2], a), rx = clamp(gx / w, -1, 1), rz = clamp(gz / l, -1, 1)
    s.rx = soft(s.vz * F.tilt, F.tiltMax) * k; s.rz = -soft(s.vx * F.tilt, F.tiltMax) * k
    // 重心から離れた所を掴むほど、札が遅れて回る(右端を掴んで手前へ引けば、左側が後ろに残る)
    s.a = -soft(s.vx * F.yaw + (rx * s.vz - rz * s.vx) * F.torque, F.yawMax) * s.lift
  }
  place(it) { const s = it.s, F = it.F, r = this.rest(it), o = this.pose(it, 0, cardPose(), s, 0); let low = 0; for (const u of [-1, 1]) for (const v of [-1, 1]) low = Math.min(low, worldPoint(o, u * CARD.W / 2, v * CARD.L / 2)[1] - o.y0); const c = this.center(it); s.y = Math.max(r + s.lift * F.high, r + this.under(it, c) - low + s.lift * 2) + s.off }
  stepCard(it) {
    const s = it.s, F = it.F, held = !!it.hold
    s.lift += ((held ? 1 : 0) - s.lift) * ease(F.lift); s.off *= Math.exp(-20 * STEP); s.turn *= Math.exp(-9 * STEP)
    const [tx, tz] = held ? this.goal(it, s.y) : it.to
    spring(s, 'px', 'vx', tx, held ? F.held : F.free); spring(s, 'pz', 'vz', tz, held ? F.held : F.free)
    this.lean(it); s.sag = s.lift * (F.sag + soft(Math.hypot(s.vx, s.vz) * 0.00035, 0.22)); this.place(it)
    if (it.peek) it.peek.update(STEP)
    if (it.air && s.lift < 0.12) { it.air = false; this.onDrop('card', it.speed, s.px) }
  }
  // 持っている間: いちばん上が指を追い、下は1枚上を追う。高さは傾きに沿って重なる
  stack(it) {
    const s = it.s, n = it.n, q = tiltQ(s.rx, s.rz), N = turn(q, 0, 1, 0), [ax, ay, az] = turn(q, ...it.g)
    s.y[n - 1] = 0; let low = 0; const X = this.lay(it, s, N)
    for (let i = n - 2; i >= 0; i--) s.y[i] = s.y[i + 1] - (CHIP.H - (X[i + 1][0] - X[i][0]) * -N[0] - (X[i + 1][1] - X[i][1]) * -N[2]) / N[1]
    low = s.y[0] - this.edge(N)
    const top = Math.max(it.base + s.lift * it.F.high - ay, this.under(it, [s.x[n - 1], s.z[n - 1]]) - low + s.lift * 2 - 1e-3) + s.off
    for (let i = 0; i < n; i++) s.y[i] += top
    s.gy = top + ay
  }
  edge(N) { return CHIP.H / 2 * N[1] + CHIP.R * Math.sqrt(Math.max(0, 1 - N[1] * N[1])) }
  // 傾いた山の、1枚ずつの場所(上から順に、面の向きに沿ってずれる)
  lay(it, s, N) { const n = it.n; return s.x.map((x, i) => [x - N[0] * CHIP.H * (n - 1 - i), s.z[i] - N[2] * CHIP.H * (n - 1 - i)]) }
  stepChip(it) {
    const s = it.s, F = it.F, held = !!it.hold, top = it.n - 1
    s.lift += ((held ? 1 : 0) - s.lift) * ease(F.lift); s.off *= Math.exp(-20 * STEP)
    const [tx, tz] = held ? this.goal(it, s.gy ?? it.base) : it.to
    spring(s, 'px', 'vx', tx, F.held); spring(s, 'pz', 'vz', tz, F.held)
    if (held) { s.rx = soft(s.vz * F.tilt, F.tiltMax) * s.lift; s.rz = -soft(s.vx * F.tilt, F.tiltMax) * s.lift } else { s.rx *= Math.exp(-40 * STEP); s.rz *= Math.exp(-40 * STEP) }
    s.x[top] = s.px - it.g[0]; s.z[top] = s.pz - it.g[2]; s.u[top] = s.vx; s.w[top] = s.vz
    for (let i = top - 1; i >= 0; i--) {
      const k = i + 1, tx = s.x[k] + it.jit[i][0], tz = s.z[k] + it.jit[i][1], [K, C] = F.chain, d = Math.exp(-C * STEP)
      s.u[i] = (s.u[i] + (tx - s.x[i]) * K * STEP) * d; s.w[i] = (s.w[i] + (tz - s.z[i]) * K * STEP) * d; s.x[i] += s.u[i] * STEP; s.z[i] += s.w[i] * STEP
      // 山が崩れてばらけないように、1枚ごとのずれは lag まで(紙一枚ぶんの遊びで、やわらかく止める)
      const dx = s.x[i] - s.x[k], dz = s.z[i] - s.z[k], l = Math.hypot(dx, dz)
      if (l > F.lag) { const ux = dx / l, uz = dz / l, out = (s.u[i] - s.u[k]) * ux + (s.w[i] - s.w[k]) * uz; s.x[i] = s.x[k] + ux * F.lag; s.z[i] = s.z[k] + uz * F.lag; if (out > 0) { s.u[i] -= ux * out; s.w[i] -= uz * out } }
    }
    if (held) { const y = [...s.y]; this.stack(it); for (let i = 0; i <= top; i++) s.v[i] = (s.y[i] - y[i]) / STEP; return }
    // 落ちて、当たって、小さくはずむ。下から順に重なる
    s.sv += -F.sink[0] * s.sink * STEP; s.sv *= Math.exp(-F.sink[1] * STEP); s.sink += s.sv * STEP
    const N = turn(tiltQ(s.rx, s.rz), 0, 1, 0), X = this.lay(it, s, N), floor = this.under(it, [s.x[top], s.z[top]])
    for (let i = 0; i <= top; i++) {
      s.v[i] -= G * STEP; s.y[i] += s.v[i] * STEP
      const y = i ? s.y[i - 1] + (CHIP.H + (X[i][0] - X[i - 1][0]) * -N[0] + (X[i][1] - X[i - 1][1]) * -N[2]) / N[1] : floor + this.edge(N) - Math.max(0, s.sink)
      if (s.y[i] <= y) {
        const base = i ? Math.max(s.v[i - 1], -1e3) : 0, hit = base - s.v[i]; s.y[i] = y
        if (hit > 90) { s.v[i] = base + hit * (i ? F.knock : F.felt); if (!i && it.air) { it.air = false; s.sv += F.bounce[0] + F.bounce[1] * top; this.onDrop('chip', Math.hypot(it.speed, hit), s.x[i]) } else if (hit > 220) this.onTap(hit, s.x[i]) } else s.v[i] = base
      }
    }
  }
  // ---- 描くとき ----
  // 刻みと刻みの間は、前後の値をつないで見せる
  now(it) { const a = it.was, b = it.s, u = this.part, o = {}; for (const k in b) if (typeof b[k] === 'number') o[k] = (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * u; else o[k] = b[k].map((v, i) => (a[k]?.[i] ?? v) + (v - (a[k]?.[i] ?? v)) * u); return o }
  pose(it, k = 0, o = cardPose(), s = this.now(it)) {
    if (it.chip) { const q = tiltQ(s.rx, s.rz), N = turn(q, 0, 1, 0), [ax, , az] = it.hold ? turn(q, ...it.g) : [0, 0, 0], sx = it.hold ? it.g[0] - ax : 0, sz = it.hold ? it.g[2] - az : 0, d = it.n - 1 - k, f = it.face[k], Q = mulQ(q, [0, Math.sin(f / 2), 0, Math.cos(f / 2)])
      o.x = s.x[k] + sx - N[0] * CHIP.H * d; o.z = s.z[k] + sz - N[2] * CHIP.H * d; o.y = s.y[k]; [o.qx, o.qy, o.qz, o.qw] = Q; return o }
    const a = s.yaw + s.turn + s.a, q = tiltQ(s.rx, s.rz), up = it.type === 'card', hand = it.type === 'hand', peel = hand ? it.peek.peel : 0
    if (hand) peekPose(k, peel, it.peek.bias, {x: 0, z: 0}, a, o); else { lay(o, a, 0, 0, up); unbend(o); o.ox = o.oy = o.oz = o.or = 0 }
    // 持っている所から先が、風と重さで少しだけしなる
    const mir = up ? -1 : 1, gx = it.bg[0] * mir + (hand ? -PAIR : 0), gy = -it.bg[2]
    if (peel < 1e-3 && s.sag > 1e-3) { const far = Math.atan2(-gy, -(it.bg[0] * mir)); o.kind = 1; o.ax = gx; o.ay = gy; o.ang = Math.hypot(it.bg[0], it.bg[2]) > 4 ? far : Math.PI / 2; o.p = Math.hypot(CARD.W, CARD.L) / 2 + Math.hypot(it.bg[0], it.bg[2]); o.q = s.sag * mir * -1 }
    const Q = mulQ(q, [o.qx, o.qy, o.qz, o.qw]); [o.qx, o.qy, o.qz, o.qw] = Q
    const [ax, ay, az] = turn(q, ...(([x, z]) => [x, 0, z])(spin(it.g[0] - (hand ? PAIR : 0), it.g[2], a))); o.x = s.px - ax; o.z = s.pz - az; o.y = s.y - ay; o.y0 = s.y
    return o
  }
  // 影のもと: {x, z, y 高さ, w, l 半分の大きさ, r 角の丸み, yaw, lift, id}
  casters() {
    const out = []
    this.items.forEach((it, id) => { const s = this.now(it), o = cardPose()
      if (it.chip) for (let k = 0; k < it.n; k++) { this.pose(it, k, o, s); out.push({x: o.x, z: o.z, y: o.y - CHIP.H / 2, w: 0, l: 0, r: CHIP.R, yaw: 0, lift: s.lift, id, chip: true}) }
      else { const [x, , z] = this.arm(it, s, it.g), [w, l] = half[it.type]; out.push({x: s.px - x, z: s.pz - z, y: s.y, w: w - 3.4, l: l - 3.4, r: 3.4, yaw: s.yaw + s.turn + s.a, lift: s.lift, id, chip: false}) } })
    return out
  }
}
