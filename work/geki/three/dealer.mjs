// ディーラーの右手: 1枚ごとに、手のひらを山の一番上の札に当てて引き出し、配る相手の方へはじいて離す。
// 人物の形は変えない。もとの腕(骨のない1つの形)に、肩と手首の2つの骨を足して、手だけが動くようにする。
// 札を離す時刻は今までと同じ(cards.js の p.start)。その少し前から、札が手に付いて動く。
import * as T from 'three'
import {clamp, lerp, smooth} from '../core/math.mjs'
export const DECK = {x: 0.67, y: 0.585, z: -4.42}     // 山の一番上
export const LEAD = 85                                // 手が札を引き出している時間(ミリ秒)
const SLIDE = 0.4, WRIST = [-0.48, -2.2, 3.82]        // 引き出す長さ(卓の単位)、手首の場所(腕の形の座標)
const REACH = 2.6, LOW = -0.43                          // チップを寄せる時に手が届く長さと、手のひらの高さ(山の上から布のすぐ上まで)

export class DealerHand {
  constructor(arm) {
    this.list = []; this.arm = arm; const meshes = []; arm.updateWorldMatrix(true, true); arm.traverse(o => { if (o.isMesh) meshes.push(o) }); if (!meshes.length) throw new Error('腕がない')
    const geo = meshes[0].parent === arm ? meshes[0] : meshes[0].parent, root = new T.Bone(), hand = this.hand = new T.Bone(), host = meshes[0].parent; hand.position.set(...WRIST); root.add(hand)
    const holder = new T.Group(); if (meshes[0].parent === arm) { holder.position.copy(geo.position); holder.quaternion.copy(geo.quaternion); holder.scale.copy(geo.scale); arm.add(holder) } else host.add(holder)
    holder.add(root); holder.updateWorldMatrix(true, true); const skel = new T.Skeleton([root, hand]); this.holder = holder
    for (const m of meshes) {
      const g = m.geometry, p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4)
      // 肩は動かず、手首に近いほど手に付いていく
      for (let i = 0; i < n; i++) { const w = smooth((p.getZ(i) - 0.1) / 3.3); si[i * 4 + 1] = 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w }
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4))
      const s = new T.SkinnedMesh(g, m.material); s.name = m.name; s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.frustumCulled = false; holder.add(s); s.updateMatrixWorld(true); s.bind(skel, s.matrixWorld.clone()); m.removeFromParent()
    }
    this.home = hand.position.clone(); this.world = new T.Matrix3().setFromMatrix4(holder.matrixWorld).invert(); this.q = new T.Quaternion(); holder.matrixWorld.decompose(new T.Vector3(), this.q, new T.Vector3()); this.off = new T.Vector3(); this.pose(0, 0, 0, 0)
  }
  // at: 札を離す時刻(performance.now)、to: 配る相手 {x,z}、gap: 次の1枚までの間(ミリ秒)。返すのは、札が手を離れる場所
  add(at, to, gap = 150) {
    const l = Math.hypot(to.x - DECK.x, to.z - DECK.z) || 1, f = {at, dx: (to.x - DECK.x) / l, dz: (to.z - DECK.z) / l, lead: Math.min(LEAD, gap * 0.56), back: gap * 0.44}
    this.list.push(f); this.list.sort((a, b) => a.at - b.at); return {x: DECK.x + f.dx * SLIDE, y: DECK.y, z: DECK.z + f.dz * SLIDE, lead: f.lead}
  }
  way(f, s) { const u = clamp((s + f.lead) / f.lead); return u * u * (1.6 - 0.6 * u) }                                         // 離す瞬間がいちばん速い
  // 札が手に付いている間の場所。まだなら null
  palm(at, now, out) { const f = this.list.find(x => x.at === at); if (!f || now < at - f.lead || now >= at) return null; const w = this.way(f, now - at) * SLIDE; out.x = DECK.x + f.dx * w; out.y = DECK.y; out.z = DECK.z + f.dz * w; return out }
  // チップを手で寄せる: from から to へ、手のひらを布の少し上にすべらせて、山へ戻る。from, to は {x,z}(配る時と同じ卓の単位)
  sweep(at, from, to, dur = 620) { const off = p => { let x = p.x - DECK.x, z = p.z - DECK.z, l = Math.hypot(x, z); if (l > REACH) { x *= REACH / l; z *= REACH / l } return {x, z} }; this.sw = {at, dur, a: off(from), b: off(to)} }
  busy(now) { return !!this.sw && now < this.sw.at + this.sw.dur }
  // 1コマ。動いていれば true
  step(now) {
    this.list = this.list.filter(f => now < f.at + 420); let x = 0, y = 0, z = 0, yaw = 0, live = this.list.length > 0
    let cur = null, next = null; for (const f of this.list) if (now >= f.at - f.lead) cur = f; else { next = f; break }
    if (cur) {
      const s = now - cur.at, turn = clamp(-Math.atan2(cur.dx, cur.dz) * 0.42, -0.6, 0.6)
      if (s <= 0) { const w = this.way(cur, s); x = cur.dx * SLIDE * w; z = cur.dz * SLIDE * w; y = -0.02 * Math.sin(w * Math.PI); yaw = -turn * w }
      else { const T1 = next ? Math.max(20, next.at - next.lead - cur.at) : 340, u = clamp(s / T1), w = 1 - smooth(u); x = cur.dx * SLIDE * w; z = cur.dz * SLIDE * w; y = Math.sin(u * Math.PI) * (next ? 0.1 : 0.14); yaw = -turn * w }   // 少し浮かせて山へ戻る
    }
    const w0 = this.sw
    if (!cur && w0) {
      const u = (now - w0.at) / w0.dur
      if (u >= 1) this.sw = null
      else if (u >= 0) {   // 0〜0.3 少し浮かせて手を出す、0.3〜0.8 布の上をすべらせて寄せる、0.8〜1 山へ戻る
        const {a, b} = w0
        if (u < 0.3) { const k = smooth(u / 0.3); x = a.x * k; z = a.z * k; y = lerp(0, LOW + 0.12, k) }
        else if (u < 0.8) { const k = smooth((u - 0.3) / 0.5); x = lerp(a.x, b.x, k); z = lerp(a.z, b.z, k); y = LOW + 0.12 * (1 - smooth((u - 0.3) / 0.1)) }
        else { const k = smooth((u - 0.8) / 0.2); x = b.x * (1 - k); z = b.z * (1 - k); y = lerp(LOW, 0, k) }
        yaw = clamp(Math.atan2(b.x - a.x, b.z - a.z) * 0.15, -0.35, 0.35) * (u < 0.8 ? 1 : 1 - smooth((u - 0.8) / 0.2))
      }
      live ||= this.busy(now)
    }
    this.pose(x, y, z, yaw); return live
  }
  pose(x, y, z, yaw) { this.off.set(x, y, z).applyMatrix3(this.world); this.hand.position.copy(this.home).add(this.off); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw); this.hand.quaternion.copy(this.q).invert().multiply(q).multiply(this.q); this.hand.updateMatrixWorld(true) }
}
