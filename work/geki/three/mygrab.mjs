// 自分のチップを指で掴んで、前に置く(卓用)。掴む重さ・持ち上げ・傾きは、試すページで「ちょうどいい」と決まった core/grab.mjs のまま。
// ここは「どのチップに触れたか」と「画面の指を、卓の上の線に直す」だけ。金額と賭けの決まりは place.mjs、並べ直しは table.js。
import * as T from 'three'
import {GrabTable} from '../core/grab.mjs'
import {CHIP} from '../core/const.mjs'
import {cardPose} from '../core/bend.mjs'
export class MyGrab {
  // unit: 1mm が卓の何単位か。h: 卓でのチップ1枚の厚み。area(x, z): 動かせる範囲に丸める(卓の単位)
  constructor({cam, el, unit, h, area}) { Object.assign(this, {cam, el, unit, h, area}); this.rc = new T.Raycaster(); this.v = new T.Vector2(); this.o = cardPose(); this.q = new T.Quaternion(); this.up = new T.Vector3(); this.hold = null }
  ray(x, y) { const r = this.el.getBoundingClientRect(), k = 1 / this.unit; this.rc.setFromCamera(this.v.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.cam); const {origin: o, direction: d} = this.rc.ray; return {ox: o.x * k, oy: o.y * k, oz: o.z * k, dx: d.x, dy: Math.min(d.y, -0.02), dz: d.z} }
  // cols: [{list: [{id, x, y, z, ry}] 下から順}]。触れた枚から上を全部返す。指は太いので少し外でもよい
  pick(x, y, cols) {
    const ray = this.ray(x, y); let best = null
    for (const c of cols) { let near = 1e9, at = 0, hy = 0
      for (let i = c.list.length - 1; i >= 0; i--) for (const e of [1, 0]) { const p = c.list[i], Y = (p.y + this.h * e) / this.unit, k = (Y - ray.oy) / ray.dy, d = Math.hypot(ray.ox + ray.dx * k - p.x / this.unit, ray.oz + ray.dz * k - p.z / this.unit); if (d < near - 0.01 && near > CHIP.R) { near = d; at = i; hy = Y } }
      if (near < CHIP.R + 11 && (!best || Math.max(near, CHIP.R) < best.d - 0.01 || Math.max(near, CHIP.R) <= best.d + 0.01 && c.list[0].z > best.col.list[0].z)) best = {col: c, d: Math.max(near, CHIP.R), i: at, y: hy, ray} }
    return best
  }
  // others: 持って動かす間に、ぶつからないように上をよけるほかの山(操作2で積んで遊ぶ時だけ渡す)
  start(hit, now, others = []) {
    const list = hit.col.list.slice(hit.i), u = 1 / this.unit, n = list.length, top = list[n - 1]
    const g = new GrabTable({items: [{type: 'chip', x: top.x * u, z: top.z * u, n}, ...others.map(c => ({type: 'chip', x: c.list[0].x * u, z: c.list[0].z * u, n: c.list.length}))], area: (x, z) => { const p = this.area(x * this.unit, z * this.unit); return [p[0] * u, p[1] * u] }}), it = g.items[0]
    list.forEach((p, i) => { const q = list[Math.min(i + 1, n - 1)]; it.s.x[i] = p.x * u; it.s.z[i] = p.z * u; it.s.y[i] = p.y * u + CHIP.H / 2; it.jit[i] = [(p.x - q.x) * u, (p.z - q.z) * u]; it.face[i] = p.ry }); g.keep(it)
    // 山の途中から掴んだ時も、今ある高さから持ち上がる(core の grab は卓の上からの高さで数えるので、差を渡して消していく)
    g.grab(1, {item: it, y: hit.y}, hit.ray, 0); this.hold = {g, it, t0: now, ids: new Map(list.map((p, i) => [p.id, i])), list, y: hit.y, z0: this.depth(hit.ray, hit.y), dz: 0}
    return this.hold
  }
  // 指が、触れた高さの面のどこを指しているか(z、卓の単位)
  depth(ray, y) { return (ray.oz + ray.dz * (y - ray.oy) / ray.dy) * this.unit }
  // dz: 掴んだ所から、指がどれだけ前(卓の中央側)へ動いたか
  move(x, y, now) { const h = this.hold; if (h) { const ray = this.ray(x, y); h.dz = h.z0 - this.depth(ray, h.y); h.g.move(1, ray, Math.max(0, now - h.t0) / 1000) } }
  step(now) { this.hold?.g.advance(Math.max(0, now - this.hold.t0) / 1000) }   // t0 が先の時は、つまむまで動かない(操作2)
  // id のチップの姿勢 {x, y, z, qx, qy, qz, qw}(卓の単位、y はチップの下の面)
  pose(id, o) {
    const h = this.hold, i = h?.ids.get(id); if (i === undefined) return null
    const p = h.g.pose(h.it, i, this.o), n = this.up.set(0, CHIP.H / 2, 0).applyQuaternion(this.q.set(p.qx, p.qy, p.qz, p.qw))
    o.x = (p.x - n.x) * this.unit; o.y = Math.max(0, (p.y - n.y) * this.unit); o.z = (p.z - n.z) * this.unit; o.qx = p.qx; o.qy = p.qy; o.qz = p.qz; o.qw = p.qw; return o
  }
  // 指を離す: 今の姿勢の一覧(下から順)
  drop() { const h = this.hold; if (!h) return null; const out = h.list.map(p => ({...p, ...this.pose(p.id, {})})); this.hold = null; return out }
}
// 離した所から置き場所へ、低く滑って落ち着く
const A = new T.Quaternion(), B = new T.Quaternion(), Y = new T.Vector3(0, 1, 0)
export function settleMove(from, to, ry, wait = 0) {
  const d = Math.hypot(to.x - from.x, to.z - from.z), dur = 0.2 + Math.min(0.16, d * 0.07), a = {...from}
  return {dur: wait + dur, at(t, o) { const u = Math.max(0, Math.min(1, (t - wait) / dur)), k = 1 - (1 - u) ** 3; o.x = a.x + (to.x - a.x) * k; o.z = a.z + (to.z - a.z) * k; o.y = a.y + (to.y - a.y) * Math.min(1, u * 1.25) ** 2; A.set(a.qx, a.qy, a.qz, a.qw).slerp(B.setFromAxisAngle(Y, ry), k); o.qx = A.x; o.qy = A.y; o.qz = A.z; o.qw = A.w; return o }}
}
