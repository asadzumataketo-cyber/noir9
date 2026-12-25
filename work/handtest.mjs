// 相手が自分の手でチップと札を掴んで投げる動きの試験(描画なし)。node work/handtest.mjs [three と esbuild のある node_modules]
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
const here = path.dirname(new URL(import.meta.url).pathname), mods = path.resolve(process.argv[2] || here + '/node_modules'), tmp = fs.mkdtempSync('/tmp/handtest-')
createRequire(mods + '/x.js')('esbuild').buildSync({stdin: {contents: `export * from '${here}/geki/three/hands.mjs'; export * from '${here}/geki/moves.mjs'; export * from '${here}/spots.mjs'; export * as T from 'three'; export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'`, resolveDir: here}, bundle: true, format: 'esm', outfile: tmp + '/b.mjs', nodePaths: [mods]})
const {TableHands, HAND, RELEASE, handChip, foldHold, muckMove, seatSpots, GUEST_AT, K_CLUB, MUCK, T, GLTFLoader} = await import(tmp + '/b.mjs')
const b = fs.readFileSync(here + '/avatars/anim.glb'), anim = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), K = K_CLUB, unit = 1.103 / 0.744 * K, H = new TableHands({anim, unit})
let bad = 0; const ok = (v, m) => { if (!v) { bad++; console.log('不合格', m) } }, TURN = [0, -0.9397, -0.766, -0.5, -0.17365, 0.17365, 0.5, 0.766, 0.9397], stat = {miss: 0, jump: 0, chip: 0, lean: 0, ms: 0, n: 0, prep: 0}
function person(k) {
  const g = 9 - k, y = TURN[g], root = new T.Object3D(); root.position.set(GUEST_AT[g][0] * K, -1.103 * K, GUEST_AT[g][1] * K); root.quaternion.set(0, y, 0, Math.sqrt(1 - y * y)); root.translateZ(0.24 * K)
  const sc = anim.scene.clone(true), bones = {}; sc.traverse(o => { if (o.name.startsWith('mixamorig')) bones[o.name] = o }); H.th.rest(0); for (const n of H.th.names) bones['mixamorig' + n].quaternion.copy(H.th.b[n].quaternion)
  const keep = H.bones({bones}); return {rig: {root, bones}, sc, back: () => { for (const [o, q] of keep) o.quaternion.copy(q) }, keep}
}
const hand = (P, a) => { P.sc.updateMatrixWorld(true); return new T.Vector3().setFromMatrixPosition(P.rig.bones[a.f.m < 0 ? 'mixamorigLeftHand' : 'mixamorigRightHand'].matrixWorld) }
for (let k = 1; k < 9; k++) {
  const s = seatSpots(k), S = s.stack
  for (const n of [1, 3, 6, 12]) for (const fps of [15, 60, 240]) {
    const P = person(k), src = Array.from({length: n}, (_, i) => ({x: S.x, y: 0.046 * (n - 1 - i + 3), z: S.z})).reverse(), to = src.map((_, i) => ({x: s.bet.x + 0.01 * i, y: 0.046 * i, z: s.bet.z})), t0 = performance.now(), a = H.start(P.rig, {kind: n > 6 ? 'push' : 'chip', from: src, to: s.bet}, 1000); stat.prep = Math.max(stat.prep, performance.now() - t0)
    const mv = src.map((p, i) => handChip(a, i, p, to[i], 1.2 + i, 77 + i)), end = Math.max(a.dur, ...mv.map(m => m.dur)); let last = null, lastC = null, o = {}; stat.lean = Math.max(stat.lean, a.body.lean)
    for (let f = 0; f <= (end + 0.1) * fps + 1; f++) {
      const t = f / fps; P.back(); const t1 = performance.now(), live = H.step(P.rig, a, 1000 + t * 1000); stat.ms += performance.now() - t1; stat.n++; ok(live === t < a.dur, '終わりの時刻')
      if (!live) P.back()
      const h = hand(P, a); ok(h.y > 0.744 - 0.012, `席${k} 手が卓に入る ${h.y}`); if (last && fps === 240) { const d = h.distanceTo(last) * 1000; stat.jump = Math.max(stat.jump, d); ok(d < 42, `席${k} ${n}枚 手が飛ぶ ${d.toFixed(0)}mm ${t.toFixed(3)}`) } last = h
      const now = mv.map(m => ({...m.at(t, o)})); now.forEach((c, i) => { ok(c.y > -0.004, `席${k} チップが卓に入る ${c.y}`); if (lastC && fps === 240) { const d = Math.hypot(c.x - lastC[i].x, c.y - lastC[i].y, c.z - lastC[i].z); stat.chip = Math.max(stat.chip, d); ok(d < 0.2, `席${k} チップが飛ぶ ${d.toFixed(2)} ${t.toFixed(3)}`) } }); lastC = now
      if (n <= 6 && t > HAND.reach + HAND.attach && t < a.release - 1 / fps) { const c = now[0], q = a.sock.p; stat.miss = Math.max(stat.miss, Math.hypot(c.x - q.x, c.z - q.z)) }
    }
    mv.forEach((m, i) => { const c = m.at(end + 0.01, {}); ok(Math.hypot(c.x - to[i].x, c.y - to[i].y, c.z - to[i].z) < 1e-6, `席${k} 置き場所がずれる`) })
    ok(P.keep.every(([x, q]) => x.quaternion.angleTo(q) < 2e-3), '姿勢が戻らない')
  }
  // 降りる: 伏せたまま運び、捨て札置き場に止まる
  const P = person(k), yaw = s.hand.yaw, a = H.start(P.rig, {kind: 'card', from: [{x: s.hand.x, z: s.hand.z, yaw}], to: MUCK}, 0), lie = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, yaw)), cards = [-0.25, 0.25].map(d => ({p: new T.Vector3(s.hand.x + Math.cos(yaw) * d, 0.012, s.hand.z - Math.sin(yaw) * d), q: lie.clone()})), hold = foldHold(a, cards), p = new T.Vector3(), q = new T.Quaternion(); let lp = null
  for (let t = 0; t < a.release; t += 1 / 240) { P.back(); H.step(P.rig, a, t * 1000); for (const i of [0, 1]) { hold.at(i, t, p, q); const n = new T.Vector3(0, 0, 1).applyQuaternion(q); ok(n.y < -0.55, `席${k} 札の表が上を向く ${n.y.toFixed(2)} ${t.toFixed(2)}`); ok(p.y > 0.01, '札が卓に入る'); if (!i) { if (lp) ok(p.distanceTo(lp) < 0.25, `席${k} 札が飛ぶ ${p.distanceTo(lp).toFixed(2)} ${t.toFixed(2)}`); lp = p.clone() } } }
  const mv = muckMove([0, 1].map(() => ({x: a.rel.p.x, z: a.rel.p.z, yaw: hold.yaw})), MUCK, 0.78, 9, 0), e = mv.at(0, mv.dur, {}); ok(Math.hypot(e.x - MUCK.x, e.z - MUCK.z) < 0.75, `席${k} 捨て札の場所 ${e.x.toFixed(2)},${e.z.toFixed(2)}`)
}
ok(stat.miss < 0.12, `手とチップが離れている ${stat.miss}`)
console.log(`離すまで${RELEASE.toFixed(2)}秒 手の動き最大${stat.jump.toFixed(1)}mm/刻み チップ最大${stat.chip.toFixed(3)} 倒し最大${stat.lean}度 用意${stat.prep.toFixed(1)}ms 1コマ${(stat.ms / stat.n).toFixed(3)}ms`)
fs.rmSync(tmp, {recursive: true, force: true}); console.log(bad ? `不合格 ${bad}` : '合格'); process.exit(bad ? 1 : 0)
