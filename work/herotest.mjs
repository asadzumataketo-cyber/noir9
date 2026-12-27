// 自分の手でチップを挟んで放る動きの試験(描画なし)。node work/herotest.mjs [three と esbuild のある node_modules]
// 手袋の実際の面(頂点)とチップの束の距離を測る: 持っている間のすき間とめり込み、離したあとの当たり、卓・となりの山との当たり、手の飛び、手首の曲がり
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
const here = path.dirname(new URL(import.meta.url).pathname), mods = path.resolve(process.argv[2] || here + '/node_modules'), tmp = fs.mkdtempSync('/tmp/herotest-')
createRequire(mods + '/x.js')('esbuild').buildSync({stdin: {contents: `export * from '${here}/geki/three/heroarms.mjs'; export {handChip} from '${here}/geki/three/hands.mjs'; export * from '${here}/spots.mjs'; export {rise} from '${here}/geki/three/rail.mjs'; export * as T from 'three'; export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'`, resolveDir: here}, bundle: true, format: 'esm', outfile: tmp + '/b.mjs', nodePaths: [mods]})
const {HeroArms, MY, GRIPPED, MY_RELEASE, handChip, seatSpots, columnsAt, K_CLUB: K, T, GLTFLoader, rise} = await import(tmp + '/b.mjs')
const b = fs.readFileSync(here + '/art/noir-arms.glb'), A = new HeroArms((await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')).scene, K), R = 0.255, H = 0.046, MM = 1000 / A.unit
let bad = 0; const seen = new Set(), ok = (v, m) => { if (!v) { bad++; const k = m.replace(/[-\d.]+/g, '#').replace(/^山# #枚(混ぜ)?/, m.slice(0, 2 + (process.env.ALL ? 9 : 0))); if (!seen.has(k)) { seen.add(k); console.log('不合格', m) } } }
// 左手の頂点。t は指の番号(0 手のひら、1〜5 親指から)
const verts = []; for (const m of A.meshes) { if (!/Kidskin|enamel/i.test(m.material.name)) continue; const J = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight, c = J.count / 2; for (let i = c; i < 2 * c; i++) { let w = 0, j = 0; for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > w) { w = W.getComponent(i, k); j = J.getComponent(i, k) } const n = A.skeleton.bones[j].name; if (/Arm/.test(n)) continue; verts.push({m, i, f: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].findIndex(f => n.includes(f)) + 1}) } }
const v = new T.Vector3(), q = new T.Quaternion(), u = new T.Vector3(), hand = () => { A.root.updateMatrixWorld(true); A.skeleton.update(); return verts.map(p => ({f: p.f, p: p.m.getVertexPosition(p.i, new T.Vector3()).applyMatrix4(p.m.matrixWorld)})) }
// チップ1枚(底の真ん中と向き)からの距離(卓の単位)。負ならめり込み
const gap = (p, c) => { v.copy(p).sub(u.set(c.x, c.y, c.z)).applyQuaternion(q.set(-c.qx, -c.qy, -c.qz, c.qw)); const r = Math.hypot(v.x, v.z) - R, y = v.y < 0 ? -v.y : v.y > H ? v.y - H : -Math.min(v.y, H - v.y); return r > 0 && y > 0 ? Math.hypot(r, y) : Math.max(r, y) }
// 袖(前腕・二の腕)が木枠に入る深さ(卓の単位、手前の椅子側は見えないので除く)
const sleeve = []; for (const m of A.meshes) { if (!/suit|Cotton/i.test(m.material.name)) continue; const c = m.geometry.attributes.position.count; for (let i = 0; i < c; i += 3) sleeve.push([m, i]) }
const rail = () => { A.root.updateMatrixWorld(true); A.skeleton.update(); let d = 0; for (const [m, i] of sleeve) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); const h = rise(v.x, v.z); if (h > 0.05) d = Math.max(d, h - v.y) } return d }
const S = seatSpots(0), stat = {rail: 0, gap: 0, deep: 0, after: 0, table: 0, near: 0, jump: 0, bend: 0, open: 1e9, part: 0, ms: 0, n: 0}
const L = A.arm.L, wrist = () => new T.Vector3().setFromMatrixPosition(L.b.RightHand.matrixWorld)
const cols = columnsAt('S', S.stack, 4).map((c, i) => ({...c, h: [9, 6, 7, 9][i] * H}))
for (const main of [0, 1, 2, 3]) for (const n of [1, 2, 3, 4, 5, 6]) for (const mixd of [false, true]) {
  if (mixd && n < 2) continue; const left = cols.map(c => c.h / H), from = []; for (let i = 0; i < n; i++) { const c = mixd && i === n - 1 ? (main + 1) % 4 : main; if (left[c] < 1) continue; left[c]--; from.push({x: cols[c].x, y: left[c] * H, z: cols[c].z}) }
  const k = from.length, to = {x: 1.4, z: 3}, near = cols.map((c, i) => ({x: c.x, z: c.z, h: left[i] * H})).filter(c => c.h > 0), name = `山${main} ${k}枚${mixd ? '混ぜ' : ''}`; A.act = null; A.place(); const a = A.toss(from, to, near, 0), dst = from.map((_, i) => ({x: to.x, y: i * H, z: to.z})), mv = from.map((_, i) => a.chip(i, dst[i], 0.7 + i, 11 + i)), end = Math.max(a.dur, ...mv.map(m => m.dur))
  let lw = null, lc = null; const dt = 1 / 120
  for (let t = 0; t <= end + dt; t += dt) {
    const t0 = performance.now(), live = A.step(t * 1000); stat.ms += performance.now() - t0; stat.n++; const w = wrist(); A.root.updateMatrixWorld(true); const w1 = wrist(); if (lw) { const d = w1.distanceTo(lw) * MM; stat.jump = Math.max(stat.jump, d); ok(d < 60, `${name} 手が飛ぶ ${d.toFixed(0)}mm ${t.toFixed(3)}秒`) } lw = w1.clone()
    const c = mv.map(m => m.at(Math.min(t, m.dur), {})); if (lc) c.forEach((p, i) => { const d = Math.hypot(p.x - lc[i].x, p.y - lc[i].y, p.z - lc[i].z); ok(d < 0.2, `${name} チップが飛ぶ ${d.toFixed(2)} ${t.toFixed(3)}秒`); ok(p.y > -0.004, `${name} チップが卓に入る`) }); lc = c
    if (t < 0.05 || Math.round(t / dt) % 2 || t > MY_RELEASE + 0.3) continue
    { const d = rail(); stat.rail = Math.max(stat.rail, d); ok(d < 0.12, `${name} 袖が木枠に入る ${d.toFixed(2)} ${t.toFixed(2)}秒`) }
    const V = hand(), low = Math.min(...V.map(p => p.p.y)); stat.table = Math.min(stat.table, low); ok(low > -0.02, `${name} 手が卓に入る ${(low * MM).toFixed(1)}mm ${t.toFixed(2)}秒`)
    const d = [9, 9, 9, 9, 9, 9]; for (const p of V) for (const x of c) d[p.f] = Math.min(d[p.f], gap(p.p, x)); const mm = d.map(x => x * MM), min = Math.min(...mm)
    if (t > GRIPPED + 0.005 && t < MY_RELEASE - 0.005) { stat.gap = Math.max(stat.gap, mm[1], mm[2], mm[3]); stat.deep = Math.min(stat.deep, min); ok(Math.max(mm[1], mm[2], mm[3]) < 1.2, `${name} 指とチップにすき間 ${mm.map(x => x.toFixed(1))} ${t.toFixed(2)}秒`); ok(min > -0.8, `${name} 指がめり込む ${mm.map(x => x.toFixed(1))} ${t.toFixed(2)}秒`) }
    else if (t > MY_RELEASE) { stat.after = Math.min(stat.after, min); ok(min > -3, `${name} 離したあとに指を通り抜ける ${mm.map(x => x.toFixed(1))} ${t.toFixed(3)}秒`); if (Math.abs(t - MY_RELEASE - 0.06) < dt * 1.01) stat.part = Math.max(stat.part, 0), stat.open = Math.min(stat.open, Math.max(mm[1], mm[2])) }
    else if (t > MY.reach * 0.5) { ok(min > -4, `${name} 近づく時に指がめり込む ${mm.map(x => x.toFixed(1))} ${t.toFixed(2)}秒`); stat.near0 = Math.min(stat.near0 ?? 0, min) }
    if (t < MY_RELEASE && t > 0.05) for (const o of near) for (const p of V) if (p.p.y < o.h) { const e = (R - Math.hypot(p.p.x - o.x, p.p.z - o.z)) * MM, f = (o.h - p.p.y) * MM; if (e > 0) { if (Math.min(e, f) > stat.near) stat.at = `${name} 指${p.f} ${t.toFixed(2)}秒`; stat.near = Math.max(stat.near, Math.min(e, f)); if (Math.min(e, f) > 5) ok(false, `${name} となりの山に指が入る ${Math.min(e, f).toFixed(1)}mm ${t.toFixed(2)}秒`) } }
    const F = L.b.RightHand.quaternion.clone().multiply(L.rel.clone().invert()), ang = 2 * Math.acos(Math.min(1, Math.hypot(F.y, F.w))) * 180 / Math.PI; stat.bend = Math.max(stat.bend, ang)
  }
  mv.forEach((m, i) => { const c = m.at(m.dur + 1, {}); ok(Math.hypot(c.x - dst[i].x, c.y - dst[i].y, c.z - dst[i].z) < 1e-6, `${name} 置き場所がずれる`) }); ok(!A.act, '終わらない')
}
console.log(`持っている間: すき間 最大${stat.gap.toFixed(2)}mm めり込み 最大${(-stat.deep).toFixed(2)}mm / 近づく時のめり込み ${(-stat.near0).toFixed(1)}mm / 離して0.06秒後の指のすき間 最小${stat.open.toFixed(0)}mm 離したあとの当たり ${(-stat.after).toFixed(1)}mm / となりの山 ${stat.near.toFixed(1)}mm(${stat.at}) 卓 ${(stat.table * MM).toFixed(1)}mm / 手の動き最大${stat.jump.toFixed(0)}mm/刻み 手首の曲がり最大${stat.bend.toFixed(0)}度 / 1コマ${(stat.ms / stat.n).toFixed(3)}ms / 袖が木枠に入る深さ 最大${(stat.rail * MM).toFixed(0)}mm(置いてある時 ${(A.act = null, A.place(), rail() * MM).toFixed(0)}mm)`)
ok(stat.bend < 60, "掴む時に手首が60度以上曲がる")
ok(stat.rail * MM < 2, "投げる時に袖が木枠へ2mm以上入る")
A.act=null; A.place()
const idle=A.points('R'), discard=A.discard(0)
for(let ms=0;ms<=800;ms+=10){
  A.rightTime=ms; A.place()
  const pts=A.points('R')
  ok(pts.every(p=>Number.isFinite(p.y)&&p.y>=0),'捨て札で手が卓に入る')
  if(ms>=220&&ms<=360)ok(pts[2].distanceTo(discard.point(ms/1000,new T.Vector3()))<.12,'指と札のずれ')
}
ok(!A.discarding && A.points('R')[1].distanceTo(idle[1])<1e-5,'待機姿勢へ戻らない')
console.log(bad ? `不合格 ${bad}` : '合格'); fs.rmSync(tmp, {recursive: true, force: true}); process.exit(bad ? 1 : 0)
