// 相手の人物と椅子を、spots.mjs の並び(GUEST_AT)へ動かす。人物も椅子も本人の3Dデータ(noir-guests.glb / noir-club.glb)のまま、置き場所と向きだけを変える。
// 椅子は会場の大きな3Dデータの一部なので、席のまわりの箱に入る頂点だけを一緒に動かす(椅子の部品はほかとつながっていない)
import * as T from 'three'
import {GUEST_AT, GUEST_OLD, SEAT_GAP, TABLE_W, A, B, K_CLUB, facing} from './spots.mjs'

export const SEAT_LIFT=.16/K_CLUB
const turn = n => facing(GUEST_AT[n]) - facing(GUEST_OLD[n], 3.43)
// guest: Guest 0n の節(会場の座標のまま、拡大する前)
export function moveGuest(guest, n) {
  if (!SEAT_GAP) return
  guest.position.y += SEAT_LIFT
  guest.position.x = GUEST_AT[n][0]; guest.position.z = GUEST_AT[n][1]
  guest.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn(n)))
}
// root: 会場(拡大する前)。ほかの加工(材質の置き換え・部屋の切り分け)より先に呼ぶ。動かした頂点の数を返す
export function moveChairs(root) {
  if (!SEAT_GAP) return 0
  let count = 0; root.updateMatrixWorld(true)
  const seats = GUEST_OLD.map((o, n) => o && {o, to: GUEST_AT[n], s: Math.sin(facing(o, 3.43)), c: Math.cos(facing(o, 3.43)), a: turn(n)}).filter(Boolean), v = new T.Vector3(), inv = new T.Matrix4(), up = new T.Vector3(0, 1, 0), nm = new T.Matrix3(), back = new T.Matrix3(), done = new Set()
  root.traverse(m => {
    if (!m.isMesh || !['Onyx', 'Brushed brass', 'Oxblood', 'Walnut', 'Baize', 'Foil'].includes(m.material.name) || done.has(m.geometry.attributes.position)) return
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal; done.add(p); inv.copy(m.matrixWorld).invert(); nm.getNormalMatrix(m.matrixWorld); back.getNormalMatrix(inv)
    const chair = ['Onyx', 'Brushed brass', 'Oxblood'].includes(m.material.name), a0 = A / TABLE_W / K_CLUB, b0 = B / K_CLUB, wide = (TABLE_W - 1) * a0
    const lim = m.material.name === 'Onyx' ? .1 : .38   // 黒い部品は、卓の縁(同じ材質)に触れない所まで
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y > 1.95) continue
      let moved = false
      if (chair) for (const q of seats) {
        const dx = v.x - q.o[0], dz = v.z - q.o[1], side = dx * q.c - dz * q.s, front = dx * q.s + dz * q.c   // 人から見た左右と前後
        if (Math.abs(side) > .6 || front > lim || front < -.7) continue
        v.set(dx, v.y + SEAT_LIFT*T.MathUtils.smoothstep(v.y,0,.55), dz).applyAxisAngle(up, q.a); p.setXYZ(i, ...v.set(v.x + q.to[0], v.y, v.z + q.to[1]).applyMatrix4(inv).toArray())
        if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).applyAxisAngle(up, q.a).applyMatrix3(back).normalize(); n.setXYZ(i, v.x, v.y, v.z) }
        count++; moved = true; break
      }
      // 卓を横へ広げる: 布の中は同じ割合で伸ばし、縁の木は太さを変えずに外へずらす
      if (wide && !moved && m.material.name !== 'Oxblood' && v.y < 1.25) { const e = Math.hypot(v.x / a0, v.z / b0); if (e < 1.36) { v.x += wide * v.x / a0 / Math.max(1, e); p.setXYZ(i, ...v.applyMatrix4(inv).toArray()) } }
    }
    p.needsUpdate = true; if (n) n.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.boundingBox = null
  })
  return count
}
