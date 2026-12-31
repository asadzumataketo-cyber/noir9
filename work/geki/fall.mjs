// オールイン: 手元の山を手で押し出し、止めた拍子に前へ崩れる。描画に依存しない(falltest.mjs で確かめる)。
// 額・枚数・順番には触らない。渡されたチップを、渡された枚数のまま動かすだけ。種は席とハンドの番号(だれにでも見える値)だけから作る。
//   const f = planFall({own: [{x,y,z,ry}…], laid: [{x,y,z,ry}…], to: {x,z}, keep: [形…], line: [{x,z}…], seed, lone})   卓の単位、y はチップの底。始められない時は null
//   f.run(秒)  そこまで計算を進める(1回で進める量には上限がある)。 f.pose(i, 入れ物)  own のあとに laid の順。 f.done 止まったか
//   f.reach = {w(s) 0〜1, T, until} と f.from, f.end は、人物の手を合わせるためのもの
// keep: はみ出してはいけない所 {x,z,r} か {x,z,yaw,w,d}。line: ほかの席の賭けの場所(間の真ん中を境にする)
import {CHIP, UNIT_PER_MM as U} from './core/const.mjs'
import {clamp, lerp, rng, smooth} from './core/math.mjs'
import {CLAY, tower, Tumble} from './core/tumble.mjs'
import {Clatter} from './core/clatter.mjs'
const {R, H} = CHIP
export const FEWEST = 12, MOST = 60, GATHER = 0.3, CALM = 1.9, LIMIT = 3.4       // 崩す枚数の下限と上限、山をまとめる秒、残った揺れを静める秒、計算を打ち切る秒
const MAT = {...CLAY, roll: 0.014, felt: {s: 0.65, k: 0.58, e: 0.06}}, V = 720, ACC = 0.2, STOP = 0.03, SOFT = 26, MARGIN = 4
// 向きつきの長方形・円の上で、点 p にいちばん近い点
function nearest(b, p) { if (b.r != null) { const l = Math.hypot(p.x - b.x, p.z - b.z) || 1; return {x: b.x + (p.x - b.x) / l * b.r, z: b.z + (p.z - b.z) / l * b.r, in: l < b.r} } const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0), dx = p.x - b.x, dz = p.z - b.z, u = dx * c - dz * s, v = dx * s + dz * c, a = clamp(u, -b.w / 2, b.w / 2), e = clamp(v, -b.d / 2, b.d / 2); return {x: b.x + a * c + e * s, z: b.z - a * s + e * c, in: a === u && e === v} }
export function planFall({own, laid = [], to, keep = [], line = [], seed = 1, lone = true, hear = null}) {
  const n = own.length, all = n + laid.length; if (n < FEWEST || all > MOST) return null
  const r = rng(seed), mm = p => ({x: p.x / U, y: p.y / U, z: p.z / U, ry: p.ry || 0}), src = own.map(mm), put = laid.map(mm), goal = {x: to.x / U, z: to.z / U}
  const c = src.reduce((a, p) => ({x: a.x + p.x / n, z: a.z + p.z / n}), {x: 0, z: 0}), D0 = Math.hypot(goal.x - c.x, goal.z - c.z); if (D0 < 60) return null
  const dx = (goal.x - c.x) / D0, dz = (goal.z - c.z) / D0, sx = -dz, sz = dx, run = Math.max(45, D0 - 34)              // 手を止めるのは、置き場所の少し手前。前へ倒れて、置き場所に広がる
  // まとめる山: 12〜20枚ずつ。列ごとに、近い山へ重ねる
  const m = n < 20 ? 1 : n < 42 ? 2 : 3, order = src.map((p, i) => ({i, s: (p.x - c.x) * sx + (p.z - c.z) * sz, f: (p.x - c.x) * dx + (p.z - c.z) * dz, y: p.y})).sort((a, b) => Math.round(a.s / 20) - Math.round(b.s / 20) || Math.round(a.f / 20) - Math.round(b.f / 20) || a.y - b.y)
  const w = new Tumble({max: all, mat: MAT}), start = Array(n), base = []; let at = 0
  for (let k = 0; k < m; k++) { const q = k < m - 1 ? Math.round(n / m + (r() - 0.5) * 3) : n - at, off = (k - (m - 1) / 2) * (2 * R + 2.5), f = (r() - 0.5) * 3, x = c.x + sx * off + dx * f, z = c.z + sz * off + dz * f; base.push({n: q, x, z, top: order[at + q - 1].i}); tower({x, z, n: q, r}).forEach((p, j) => { start[order[at + j].i] = p }); at += q }
  // 計算の中の番号: 山ごとに下から。id[i] が own の i 番目
  const id = Array(all); { let k = 0; at = 0; for (const b of base) { const list = order.slice(at, at + b.n).map(o => o.i), ids = w.stack(list.map(i => { const p = start[i], y = src[i].ry / 2; p.qy = Math.sin(y); p.qw = Math.cos(y); return p })); list.forEach((i, j) => { id[i] = ids[j] }); at += b.n; k++ } }
  // 先に賭けてあったチップは、その場の山のまま(押されたら動く)
  { const cols = new Map(); put.forEach((p, i) => { const k = [...cols.keys()].find(o => Math.hypot(o.x - p.x, o.z - p.z) < 12); if (k) cols.get(k).push(i); else cols.set(p, [i]) }); for (const l of cols.values()) { l.sort((a, b) => put[a].y - put[b].y); w.stack(l.map((i, j) => ({x: put[i].x, y: H * (j + 0.5), z: put[i].z, qx: 0, qy: Math.sin(put[i].ry / 2), qz: 0, qw: Math.cos(put[i].ry / 2), asleep: true}))).forEach((q, j) => { id[n + l[j]] = q }) } }
  // 越えない線: 通り道(まとめた山 → 置き場所)にいちばん近い所で、物との間に引く
  const way = []; for (let k = 0; k <= 8; k++) way.push({x: lerp(c.x, goal.x, k / 8), z: lerp(c.z, goal.z, k / 8)})
  const fence = []; for (const b0 of keep) { const b = b0.r != null ? {x: b0.x / U, z: b0.z / U, r: b0.r / U} : {x: b0.x / U, z: b0.z / U, yaw: b0.yaw, w: b0.w / U, d: b0.d / U}; let best = null; for (const p of way) { const q = nearest(b, p), l = Math.hypot(p.x - q.x, p.z - q.z); if (!q.in && (!best || l < best.l)) best = {q, l, p} } if (best && best.l > 1 && best.l < 260) { const {q, l, p} = best, nx = (p.x - q.x) / l, nz = (p.z - q.z) / l; fence.push({x: q.x + nx * MARGIN, z: q.z + nz * MARGIN, nx, nz, soft: SOFT}) } }
  for (const o of line) { const x = o.x / U, z = o.z / U, l = Math.hypot(goal.x - x, goal.z - z); if (l > 1 && l < 420) fence.push({x: (goal.x + x) / 2, z: (goal.z + z) / 2, nx: (goal.x - x) / l, nz: (goal.z - z) / l, soft: SOFT}) }
  w.fence = fence; const room = p => Math.min(...fence.map(f => (p.x - f.x) * f.nx + (p.z - f.z) * f.nz - R), 400)
  // 手: 山の後ろの壁。急に止める
  const wall = {kind: 'wall', x: 0, z: 0, nx: dx, nz: dz, vx: 0, vz: 0, w: m * (R + 1.5) + 14, low: 0, top: Math.min(55, H * n / m * 0.85)}, back = Math.max(...base.map(b => -((b.x - c.x) * dx + (b.z - c.z) * dz))) + R + 3; wall.x = c.x - dx * back; wall.z = c.z - dz * back; w.pushers = [wall]
  const way1 = run + 3, v = Math.min(V, way1 / (ACC / 2 + STOP / 2)), T1 = ACC + Math.max(0, way1 - v * (ACC + STOP) / 2) / v, T = T1 + STOP, speed = u => u < 0 || u >= T ? 0 : v * (u < ACC ? u / ACC : u < T1 ? 1 : (T - u) / STOP)
  const gone = u => u <= 0 ? 0 : u < ACC ? v * u * u / ACC / 2 : u < T1 ? v * (u - ACC / 2) : u < T ? way1 - (T - u) ** 2 * v / STOP / 2 : way1
  const clat = hear && new Clatter(hear), A = Array.from({length: all}, () => ({})), B = Array.from({length: all}, () => ({})), h = w.h; let t = 0, left = 0, solo = null, tried = !lone, last = 0
  const snap = o => { for (let i = 0; i < all; i++) w.pose(id[i], o[i]) }; snap(A); snap(B)
  w.onHit = (sp, type, x, z, i) => { clat?.add(sp, type, x * U); if (type === 'felt' && solo?.i === i) solo.hit = true }
  // 端の山の上から、1枚だけはぐれて、縁で回って止まる(広い側へ。狭い席ではしない)
  const flick = () => { tried = true; if (n < 16) return; const ends = [[base[0], -1], [base[m - 1], 1]].map(([b, s]) => { const i = id[b.top], p = {x: w.px[i] + sx * s * 72, z: w.pz[i] + sz * s * 72}; return {i, s, room: room(p)} }).sort((a, b) => b.room - a.room)[0]; if (ends.room < 14) return
    const {i, s} = ends, out = 340 + r() * 60, tip = 8 + r() * 1.5; if (w.flick(i, sx * s * out - dx * 30, 420, sz * s * out - dz * 30, s * sz * tip, 0, -s * sx * tip)) solo = {i, s, w: 26 + r() * 8, hit: false} }
  const f = {n, all, seed, T: GATHER + T, from: {x: c.x * U, z: c.z * U}, end: {x: (c.x + dx * run) * U, z: (c.z + dz * run) * U}, dir: {x: dx, z: dz}, reach: {w: s => clamp(gone(s) / way1), T, until: T}, done: false, world: w, fence, id,
    run(now) {
      if (f.done) return; const dt = clamp(now - last, 0, 0.05); last = now; clat?.play(dt); if (now < GATHER) return
      left += t ? dt : Math.min(dt, now - GATHER); let k = Math.floor(left / h); left -= k * h
      while (k-- > 0) { if (!k) snap(A); const u = t; wall.vx = dx * speed(u + h / 2); wall.vz = dz * speed(u + h / 2); w.advance(1); if (t > CALM) for (let g = 0; g < all; g++) if (w.list[g]) for (const c of ['vx', 'vz', 'wx', 'wy', 'wz', 'Lx', 'Ly', 'Lz']) w[c][g] *= 0.985; wall.x += wall.vx * h; wall.z += wall.vz * h; t += h
        if (solo?.hit) { const i = solo.i, g = w.of[i]; if (w.list[g].length === 1 && Math.abs(w.ny[i]) < 0.94) { w.vx[g] *= 0.35; w.vz[g] *= 0.35; w.spin(g, w.wx[g] * 0.25, solo.s * solo.w, w.wz[g] * 0.25); w.note(g) } solo = null }
        if (!tried && t > T) flick(); if (w.pushers.length && t > T + 0.12) w.pushers = [] }
      snap(B); if (t > T + 0.15 && (!w.busy || t > LIMIT)) { snap(A); f.done = true }
    },
    // 卓の単位で、チップの底の場所と向き
    pose(i, o) {
      const a = A[i], b = B[i]
      if (!t && i < n) { const u = smooth(last / GATHER), s = src[i], y = lerp(s.y + H / 2, a.y, u), far = Math.hypot(a.x - s.x, a.z - s.z); o.qx = o.qz = 0; o.qy = a.qy; o.qw = a.qw; o.x = lerp(s.x, a.x, u) * U; o.z = lerp(s.z, a.z, u) * U; o.y = (y - H / 2 + Math.sin(u * Math.PI) * Math.min(26, far * 0.5 + Math.max(0, a.y - s.y) * 0.3)) * U; return o }
      const k = f.done ? 1 : clamp(left / h), g = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -1 : 1; let x = lerp(a.qx * g, b.qx, k), y = lerp(a.qy * g, b.qy, k), z = lerp(a.qz * g, b.qz, k), q = lerp(a.qw * g, b.qw, k); const l = 1 / Math.hypot(x, y, z, q); x *= l; y *= l; z *= l; q *= l; o.qx = x; o.qy = y; o.qz = z; o.qw = q
      o.x = (lerp(a.x, b.x, k) - (x * y - q * z) * H) * U; o.y = (lerp(a.y, b.y, k) - (0.5 - x * x - z * z) * H) * U; o.z = (lerp(a.z, b.z, k) - (y * z + q * x) * H) * U; return o
    }}
  return f
}
