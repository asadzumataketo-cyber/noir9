// チップの山が崩れる動きを、その場で計算する。薄い円柱(直径39mm・厚さ3.3mm)だけを扱う、小さくて軽い計算。
// 外部の物理エンジンは使わない。単位は mm・秒。質量は全部同じなので 1 とする。描画に依存しない。
//
//   const w = new Tumble({max: 60, mat: CLAY}); w.stack(tower({…})); … w.step(1 / 60); w.pose(i, o)
//   押すもの: w.pushers に {kind: 'ball', x, y, z, vx, vy, vz, r} (指) / {kind: 'wall', x, z, nx, nz, vx, vz, w, low, top} (手のひら。low〜top の高さだけで押す)。位置と速さは呼ぶ側が毎回入れる
//   ぶつかった音: w.onHit = (速さ mm/s, 'chip' | 'felt', x, z, 番号) => …
//
// 考え方
//   ・きれいに重なったチップは、まとめて1つの「かたまり」として動かす(20枚でも1つ分の計算。高く積んでもふるえない、沈まない)
//   ・1/480 秒ごとに、かたまりの中の1枚1枚の境目にかかる力を上から数える。横の力が摩擦を超えたらそこで滑り出し、
//     重さのかかる点が縁より外へ出たらそこで倒れ始める(資料の「剪断スライド」と「転倒」の分かれ目そのもの)
//   ・はがれたチップどうしは、当たりを毎回調べて力を解く。面と面なら重なった形(レンズ形)の端の4点+いちばん深い点、縁なら1点。
//     多角形に直さないので、なめらかに転がる。めり込みは位置だけを直し、速さには足さない(はじけ飛ばない)
//   ・ぴったり重なって落ち着いたら、またかたまりに戻る。全部止まったら計算を休む。さわられたら起きる
//   ・種と操作が同じなら、同じ結果になる(乱数は使わない)
import {CHIP, G} from './const.mjs'
const {R, H} = CHIP, HH = H / 2
const CA = R * R / 2, CD = R * R / 4 + H * H / 12                                             // 1枚の回りにくさ(重さ1)。軸まわり・横まわり
const NEAR = 0.6, SLOP = 0.02                                                                // 当たりを先に見ておく距離、許すめり込み mm
const PTS = 6                                                                                // 1組の当たりの点の数の上限
// 素材: 資料(本人 Dec 26)の「圧縮クレイ」と「厚手フェルト」の範囲から。s 止まっている時・k 滑っている時の摩擦、e はね返り、roll 布の転がりにくさ
export const CLAY = {chip: {s: 0.5, k: 0.4, e: 0.3}, felt: {s: 0.4, k: 0.32, e: 0.06}, hand: {s: 0.7, k: 0.6, e: 0}, roll: 0.035, bounce: 130}

export class Tumble {
  constructor({max = 80, mat = CLAY, rate = 480, iter = 9, floor = 0} = {}) {
    this.max = max; this.mat = mat; this.h = 1 / rate; this.iter = iter; this.floor = floor; this.n = 0; this.t = 0; this.pushers = []; this.onHit = null; this.fence = null
    const f = (n = max) => new Float64Array(n)
    // 1枚ごと: 位置・向き・軸、かたまりの中での位置と向き、前の刻みの速さと回る勢い、この刻みに外から受けた力
    for (const k of ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw', 'nx', 'ny', 'nz', 'mu', 'lx', 'ly', 'lz', 'mx', 'my', 'mz', 'mw', 'ovx', 'ovy', 'ovz', 'olx', 'oly', 'olz', 'fx', 'fy', 'fz', 'hx', 'hy', 'hz']) this[k] = f()
    this.of = new Int32Array(max)
    // かたまりごと: 重さの逆数、重心、向き、速さ、回る速さ、回る勢い、位置の直し。II は回りにくさの逆数(自分の座標)、W はその今の向き(6つの数)
    for (const k of ['im', 'gx', 'gy', 'gz', 'ga', 'gb', 'gc', 'gd', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'Lx', 'Ly', 'Lz', 'sx', 'sy', 'sz', 'ox', 'oy', 'oz', 'calm', 'quiet', 'lull', 'sum', 'num']) this[k] = f()
    this.II = f(max * 6); this.W = f(max * 6); this.awake = new Uint8Array(max); this.root = new Int32Array(max); this.list = Array.from({length: max}, () => null); this.pool = Array.from({length: max}, (_, i) => max - 1 - i)
    // 組ごとの覚え書き: 前の刻みの力と向き。番号は (相手, 自分)。相手 = max は卓、max+1… は押すもの
    this.span = max + 4; this.slot = new Map(); this.free = []; this.contacts = []; this.nc = 0; this.pairs = []; this.np = 0; this.stamp = 0
  }
  // 1枚ずつ、または下から順の山(まとめて1つのかたまりになる)を置く。戻り値は番号の並び
  add(o) { return this.stack([o])[0] }
  stack(list) {
    const ids = list.map(o => { const i = this.n++; this.px[i] = o.x; this.py[i] = o.y; this.pz[i] = o.z; this.qx[i] = o.qx; this.qy[i] = o.qy; this.qz[i] = o.qz; this.qw[i] = o.qw; this.mu[i] = o.mu || 1; this.axis(i); return i }), g = this.join(ids), o = list[0]
    this.awake[g] = o.asleep ? 0 : 1; this.calm[g] = this.lull[g] = 0; this.root[g] = g; this.vx[g] = o.vx || 0; this.vy[g] = o.vy || 0; this.vz[g] = o.vz || 0; this.spin(g, o.wx || 0, o.wy || 0, o.wz || 0); this.note(g); return ids
  }
  pose(i, o) { o.x = this.px[i]; o.y = this.py[i]; o.z = this.pz[i]; o.qx = this.qx[i]; o.qy = this.qy[i]; o.qz = this.qz[i]; o.qw = this.qw[i]; return o }
  axis(i) { const x = this.qx[i], y = this.qy[i], z = this.qz[i], w = this.qw[i]; this.nx[i] = 2 * (x * y - w * z); this.ny[i] = 1 - 2 * (x * x + z * z); this.nz[i] = 2 * (y * z + w * x) }
  get busy() { for (let g = 0; g < this.max; g++) if (this.list[g] && this.awake[g]) return true; return false }
  get moving() { let k = 0; for (let g = 0; g < this.max; g++) if (this.list[g] && this.awake[g]) k += this.list[g].length; return k }
  get blocks() { let k = 0; for (let g = 0; g < this.max; g++) if (this.list[g] && this.awake[g]) k++; return k }
  wake(g) { if (this.awake[g]) return; const r = this.root[g]; for (let j = 0; j < this.max; j++) if (this.list[j] && !this.awake[j] && this.root[j] === r) { this.awake[j] = 1; this.calm[j] = this.lull[j] = 0; this.note(j) } }

  // ---- かたまり
  // 下から順の番号の並びを、今の場所のまま1つにする。速さは呼んだ側が入れる
  join(ids) {
    const g = this.pool.pop(), n = ids.length, J = [0, 0, 0, 0, 0, 0]; let x = 0, y = 0, z = 0
    for (const i of ids) { x += this.px[i]; y += this.py[i]; z += this.pz[i] } x /= n; y /= n; z /= n
    for (const i of ids) { const dx = this.px[i] - x, dy = this.py[i] - y, dz = this.pz[i] - z, d = dx * dx + dy * dy + dz * dz + CD, k = CA - CD, a = this.nx[i], b = this.ny[i], c = this.nz[i]; J[0] += d - dx * dx + k * a * a; J[1] += d - dy * dy + k * b * b; J[2] += d - dz * dz + k * c * c; J[3] += k * a * b - dx * dy; J[4] += k * a * c - dx * dz; J[5] += k * b * c - dy * dz
      this.of[i] = g; this.lx[i] = dx; this.ly[i] = dy; this.lz[i] = dz; this.mx[i] = this.qx[i]; this.my[i] = this.qy[i]; this.mz[i] = this.qz[i]; this.mw[i] = this.qw[i] }
    const [A, B, C, D, E, F] = J, q = 1 / (A * (B * C - F * F) - D * (D * C - F * E) + E * (D * F - B * E)), I = this.II, k = g * 6
    I[k] = (B * C - F * F) * q; I[k + 1] = (A * C - E * E) * q; I[k + 2] = (A * B - D * D) * q; I[k + 3] = (E * F - D * C) * q; I[k + 4] = (D * F - B * E) * q; I[k + 5] = (D * E - A * F) * q
    for (let j = 0; j < 6; j++) this.W[k + j] = I[k + j]
    this.im[g] = 1 / n; this.gx[g] = x; this.gy[g] = y; this.gz[g] = z; this.ga[g] = this.gb[g] = this.gc[g] = 0; this.gd[g] = 1; this.sx[g] = this.sy[g] = this.sz[g] = this.ox[g] = this.oy[g] = this.oz[g] = 0; this.list[g] = ids; return g
  }
  // 回る速さを入れて、回る勢いもそろえる
  spin(g, x, y, z) { this.wx[g] = x; this.wy[g] = y; this.wz[g] = z; let a = 0, b = 0, c = 0; for (const i of this.list[g]) { const l = this.chipL(i, x, y, z), rx = this.px[i] - this.gx[g], ry = this.py[i] - this.gy[g], rz = this.pz[i] - this.gz[g], ux = y * rz - z * ry, uy = z * rx - x * rz, uz = x * ry - y * rx; a += l[0] + ry * uz - rz * uy; b += l[1] + rz * ux - rx * uz; c += l[2] + rx * uy - ry * ux } this.Lx[g] = a; this.Ly[g] = b; this.Lz[g] = c }
  chipL(i, x, y, z) { const l = this.cl ||= [0, 0, 0], k = (CA - CD) * (x * this.nx[i] + y * this.ny[i] + z * this.nz[i]); l[0] = x * CD + this.nx[i] * k; l[1] = y * CD + this.ny[i] * k; l[2] = z * CD + this.nz[i] * k; return l }
  // 1枚ごとの今の速さと回る勢いを覚える(次の刻みで、境目にかかる力を出すため)
  note(g) { const wx = this.wx[g], wy = this.wy[g], wz = this.wz[g]; for (const i of this.list[g]) { const rx = this.px[i] - this.gx[g], ry = this.py[i] - this.gy[g], rz = this.pz[i] - this.gz[g], l = this.chipL(i, wx, wy, wz); this.ovx[i] = this.vx[g] + wy * rz - wz * ry; this.ovy[i] = this.vy[g] + wz * rx - wx * rz; this.ovz[i] = this.vz[g] + wx * ry - wy * rx; this.olx[i] = l[0]; this.oly[i] = l[1]; this.olz[i] = l[2] } }
  // 山のいちばん上の1枚だけに勢いをつける(はぐれる1枚の見せ場)
  flick(i, x, y, z, wx, wy, wz) { const g = this.of[i], l = this.list[g]; if (l.length > 1) { const k = l.indexOf(i); if (k !== l.length - 1) return false; this.split(g, k) } const b = this.of[i]; this.wake(b); this.vx[b] += x; this.vy[b] += y; this.vz[b] += z; this.spin(b, this.wx[b] + wx, this.wy[b] + wy, this.wz[b] + wz); this.calm[b] = this.lull[b] = 0; this.note(b); return true }
  // 位置 at で上下に分ける。動きはそのまま引き継ぐ
  split(g, at) {
    const ids = this.list[g], w = [this.wx[g], this.wy[g], this.wz[g]], v = [this.vx[g], this.vy[g], this.vz[g]], c = [this.gx[g], this.gy[g], this.gz[g]], aw = this.awake[g], r = this.root[g], ca = this.calm[g], lu = this.lull[g]; this.list[g] = null; this.pool.push(g)
    for (const part of [ids.slice(0, at), ids.slice(at)]) { const k = this.join(part), rx = this.gx[k] - c[0], ry = this.gy[k] - c[1], rz = this.gz[k] - c[2]; this.vx[k] = v[0] + w[1] * rz - w[2] * ry; this.vy[k] = v[1] + w[2] * rx - w[0] * rz; this.vz[k] = v[2] + w[0] * ry - w[1] * rx; this.awake[k] = aw; this.calm[k] = ca; this.lull[k] = lu; this.root[k] = r; this.spin(k, ...w) }
  }
  // 上下のかたまりを1つに。勢いは足し合わせる
  merge(lo, hi) {
    const a = this.list[lo], b = this.list[hi], ma = a.length, mb = b.length, m = ma + mb, v = [(this.vx[lo] * ma + this.vx[hi] * mb) / m, (this.vy[lo] * ma + this.vy[hi] * mb) / m, (this.vz[lo] * ma + this.vz[hi] * mb) / m], w = [(this.wx[lo] * ma + this.wx[hi] * mb) / m, (this.wy[lo] * ma + this.wy[hi] * mb) / m, (this.wz[lo] * ma + this.wz[hi] * mb) / m], r = this.root[lo], calm = Math.min(this.calm[lo], this.calm[hi]), lull = Math.min(this.lull[lo], this.lull[hi])
    this.list[lo] = this.list[hi] = null; this.pool.push(lo, hi); const g = this.join([...a, ...b]); this.vx[g] = v[0]; this.vy[g] = v[1]; this.vz[g] = v[2]; this.awake[g] = 1; this.calm[g] = calm; this.lull[g] = lull; this.root[g] = r; this.spin(g, ...w); this.note(g); return g
  }
  // 境目にかかる力を、上から順に足して調べる。外れたら、いちばん無理のある所で分ける
  check(g, h) {
    const ids = this.list[g], n = ids.length; if (n < 2) return
    const wx = this.wx[g], wy = this.wy[g], wz = this.wz[g]; let Px = 0, Py = 0, Pz = 0, Tx = 0, Ty = 0, Tz = 0, cx = 0, cy = 0, cz = 0, worst = 1, at = 0
    for (let k = n - 1; k > 0; k--) {
      const i = ids[k], b = ids[k - 1], rx = this.px[i] - this.gx[g], ry = this.py[i] - this.gy[g], rz = this.pz[i] - this.gz[g], l = this.chipL(i, wx, wy, wz)
      const dx = this.vx[g] + wy * rz - wz * ry - this.ovx[i] - this.fx[i], dy = this.vy[g] + wz * rx - wx * rz - this.ovy[i] - this.fy[i] + G * h, dz = this.vz[g] + wx * ry - wy * rx - this.ovz[i] - this.fz[i]
      // 調べる点 c を、この境目の真ん中へ移す
      const nx = (this.px[i] + this.px[b]) / 2, ny = (this.py[i] + this.py[b]) / 2, nz = (this.pz[i] + this.pz[b]) / 2, mx = cx - nx, my = cy - ny, mz = cz - nz; if (k < n - 1) { Tx += my * Pz - mz * Py; Ty += mz * Px - mx * Pz; Tz += mx * Py - my * Px } cx = nx; cy = ny; cz = nz
      const ex = this.px[i] - cx, ey = this.py[i] - cy, ez = this.pz[i] - cz; Px += dx; Py += dy; Pz += dz; Tx += l[0] - this.olx[i] - this.hx[i] + ey * dz - ez * dy; Ty += l[1] - this.oly[i] - this.hy[i] + ez * dx - ex * dz; Tz += l[2] - this.olz[i] - this.hz[i] + ex * dy - ey * dx
      const sg = (this.px[i] - this.px[b]) * this.nx[i] + (this.py[i] - this.py[b]) * this.ny[i] + (this.pz[i] - this.pz[b]) * this.nz[i] > 0 ? 1 : -1, ax = this.nx[i] * sg, ay = this.ny[i] * sg, az = this.nz[i] * sg, N = Px * ax + Py * ay + Pz * az, S = Math.hypot(Px - ax * N, Py - ay * N, Pz - az * N), tn = Tx * ax + Ty * ay + Tz * az, M = Math.hypot(Tx - ax * tn, Ty - ay * tn, Tz - az * tn)
      const off = Math.hypot(this.px[i] - this.px[b] - ax * H, this.py[i] - this.py[b] - ay * H, this.pz[i] - this.pz[b] - az * H), lens = R - off / 2, tiny = G * h * 0.02
      if (N < tiny && S < tiny && M < tiny * R) continue
      const slide = (S + Math.abs(tn) / (R * 0.67)) / (this.mat.chip.s * this.mu[i] * this.mu[b] * Math.max(N, 1e-9)), tip = M / (lens * Math.max(N, 1e-9)), bad = Math.min(99, Math.max(slide, tip)); if (bad > worst) { worst = bad; at = k }
    }
    if (at) this.split(g, at)
  }

  // 覚え書き。無ければ作る
  memo(a, b) {
    const key = a * this.span + b; let m = this.slot.get(key)
    if (!m) { m = this.free.pop() || {jn: new Float64Array(PTS), tx: new Float64Array(PTS), ty: new Float64Array(PTS), tz: new Float64Array(PTS), slip: new Uint8Array(PTS), flat: false, seen: 0, hit: -1, dt: -9, dx: 0, dy: 0, dz: 0, ux: 1, uy: 0, uz: 0, key: 0}; m.jn.fill(0); m.tx.fill(0); m.ty.fill(0); m.tz.fill(0); m.slip.fill(0); m.ux = m.uy = m.uz = 0; m.hit = -1; m.key = key; m.used = 0; m.good = 0; m.look = 0; m.dt = -9; m.round = 0; m.turn = undefined; this.slot.set(key, m) }
    else if (m.seen < this.stamp - 1) { m.jn.fill(0); m.tx.fill(0); m.ty.fill(0); m.tz.fill(0) }
    m.seen = this.stamp; return m
  }
  // 当たりの点を1つ足す。b が a を押す向きが n(a から見て外へ)。a = -1 なら卓か押すもの(動かない側)
  touch(a, b, m, id, nx, ny, nz, x, y, z, gap, mat, vx = 0, vy = 0, vz = 0, r0 = null) {
    if (gap > NEAR) { m.jn[id] = m.tx[id] = m.ty[id] = m.tz[id] = 0; return }
    let c = this.contacts[this.nc]; if (!c) c = this.contacts[this.nc] = {a: 0, b: 0, ga: 0, gb: 0, id: 0, m: null, nx: 0, ny: 0, nz: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, gap: 0, mat: null, vx: 0, vy: 0, vz: 0, jn: 0, tx: 0, ty: 0, tz: 0, mn: 0, mt: 0, vn0: 0, peak: 0, mu: 1, off: false}
    this.nc++; m.used |= 1 << id
    c.a = a; c.b = b; const gb = c.gb = this.of[b], ga = c.ga = a >= 0 ? this.of[a] : -1; c.id = id; c.m = m; c.nx = nx; c.ny = ny; c.nz = nz; c.gap = gap; c.mat = mat; c.vx = vx; c.vy = vy; c.vz = vz; c.peak = 0; c.mu = a >= 0 ? this.mu[a] * this.mu[b] : 1
    c.bx = x - this.gx[gb]; c.by = y - this.gy[gb]; c.bz = z - this.gz[gb]; if (a >= 0) { c.ax = x - this.gx[ga]; c.ay = y - this.gy[ga]; c.az = z - this.gz[ga] }
    const k = this.inv(gb, c.bx, c.by, c.bz, nx, ny, nz) + (a >= 0 ? this.inv(ga, c.ax, c.ay, c.az, nx, ny, nz) : 0); c.mn = 1 / k
    // こする向きの重さは、2つの向きのうち軽い方に合わせる(行きすぎない)
    let tx, ty, tz; if (Math.abs(ny) < 0.8) { tx = -nz; ty = 0; tz = nx } else { tx = 0; ty = nz; tz = -ny } const l = 1 / Math.hypot(tx, ty, tz); tx *= l; ty *= l; tz *= l; const sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx
    c.mt = 1 / Math.max(this.inv(gb, c.bx, c.by, c.bz, tx, ty, tz) + (a >= 0 ? this.inv(ga, c.ax, c.ay, c.az, tx, ty, tz) : 0), this.inv(gb, c.bx, c.by, c.bz, sx, sy, sz) + (a >= 0 ? this.inv(ga, c.ax, c.ay, c.az, sx, sy, sz) : 0))
    // 前の刻みの力。こする力は、今の面の上に写す
    c.jn = m.jn[id]; const d = m.tx[id] * nx + m.ty[id] * ny + m.tz[id] * nz; c.tx = m.tx[id] - nx * d; c.ty = m.ty[id] - ny * d; c.tz = m.tz[id] - nz * d
    c.vn0 = this.rel(c)
  }
  // 点 r を d の向きに押した時の動きやすさ
  inv(g, rx, ry, rz, dx, dy, dz) { const cx = ry * dz - rz * dy, cy = rz * dx - rx * dz, cz = rx * dy - ry * dx, W = this.W, k = g * 6; return this.im[g] + W[k] * cx * cx + W[k + 1] * cy * cy + W[k + 2] * cz * cz + 2 * (W[k + 3] * cx * cy + W[k + 4] * cx * cz + W[k + 5] * cy * cz) }
  // b の点が a の点に対して、n の向きに離れる速さ
  rel(c) { const {gb: b, ga: a, nx, ny, nz} = c; let x = this.vx[b] + this.wy[b] * c.bz - this.wz[b] * c.by - c.vx, y = this.vy[b] + this.wz[b] * c.bx - this.wx[b] * c.bz - c.vy, z = this.vz[b] + this.wx[b] * c.by - this.wy[b] * c.bx - c.vz; if (a >= 0) { x -= this.vx[a] + this.wy[a] * c.az - this.wz[a] * c.ay; y -= this.vy[a] + this.wz[a] * c.ax - this.wx[a] * c.az; z -= this.vz[a] + this.wx[a] * c.ay - this.wy[a] * c.ax } return x * nx + y * ny + z * nz }
  kick(g, rx, ry, rz, x, y, z) { const m = this.im[g], tx = ry * z - rz * y, ty = rz * x - rx * z, tz = rx * y - ry * x, W = this.W, k = g * 6; this.vx[g] += x * m; this.vy[g] += y * m; this.vz[g] += z * m; this.Lx[g] += tx; this.Ly[g] += ty; this.Lz[g] += tz; this.wx[g] += W[k] * tx + W[k + 3] * ty + W[k + 4] * tz; this.wy[g] += W[k + 3] * tx + W[k + 1] * ty + W[k + 5] * tz; this.wz[g] += W[k + 4] * tx + W[k + 5] * ty + W[k + 2] * tz }
  push(c, x, y, z) { this.kick(c.gb, c.bx, c.by, c.bz, x, y, z); if (c.ga >= 0) this.kick(c.ga, c.ax, c.ay, c.az, -x, -y, -z) }

  // ---- 平らな面(卓、手のひら)とチップ。面の外向き n、面の上の点 p。top より高い所には当たらない
  plane(i, key, nx, ny, nz, px, py, pz, mat, vx, vy, vz, top = Infinity, low = -Infinity) {
    const ax = this.nx[i], ay = this.ny[i], az = this.nz[i], k = ax * nx + ay * ny + az * nz, d = (this.px[i] - px) * nx + (this.py[i] - py) * ny + (this.pz[i] - pz) * nz, s2 = Math.max(0, 1 - k * k), s = Math.sqrt(s2)
    if (d - HH * Math.abs(k) - R * s > NEAR) return false
    const m = this.memo(this.max + key, i), sg = k > 0 ? -1 : 1                    // 近い方の面
    // 面の中で、いちばん下る向き u と、それに直角の向き w
    let ux, uy, uz; if (s > 0.004) { ux = (ax * k - nx) / s; uy = (ay * k - ny) / s; uz = (az * k - nz) / s } else { ux = m.ux; uy = m.uy; uz = m.uz; const q = ux * ax + uy * ay + uz * az; ux -= ax * q; uy -= ay * q; uz -= az * q; let l = Math.hypot(ux, uy, uz); if (l < 0.5) { if (Math.abs(ax) < 0.7) { ux = 1 - ax * ax; uy = -ax * ay; uz = -ax * az } else { ux = -az * ax; uy = -az * ay; uz = 1 - az * az } l = Math.hypot(ux, uy, uz) } ux /= l; uy /= l; uz /= l }
    m.ux = ux; m.uy = uy; m.uz = uz; const wx = ay * uz - az * uy, wy = az * ux - ax * uz, wz = ax * uy - ay * ux
    if (key === 0 && s > 0.025 && s < 0.5) { const q = Math.atan2(uz, ux), d = q - (m.turn ?? q); m.round = (m.round || 0) + (d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d); m.turn = q; if (Math.abs(m.round) > Math.PI * 2) { m.round = 0; this.onHit?.(120 + s * 900, 'rim', this.px[i], this.pz[i], i) } }
    const at = (id, c, w, f) => { const x = this.px[i] + ax * HH * f + (ux * c + wx * w) * R, y = this.py[i] + ay * HH * f + (uy * c + wy * w) * R, z = this.pz[i] + az * HH * f + (uz * c + wz * w) * R, g = (x - px) * nx + (y - py) * ny + (z - pz) * nz; if (y > top || y < low) { m.jn[id] = 0; return } this.touch(-1, i, m, id, nx, ny, nz, x - nx * g * 0.5, y - ny * g * 0.5, z - nz * g * 0.5, g, mat, vx, vy, vz) }
    if (s < 0.3) { at(0, 1, 0, sg); at(1, 0, 1, sg); at(2, 0, -1, sg); at(3, -1, 0, sg) } else { at(0, 1, 0, sg); at(1, 0.94, 0.342, sg); at(2, 0.94, -0.342, sg); at(3, 1, 0, -sg) }
    return true
  }
  // ---- 指(球)とチップ
  ball(i, key, p, mat) {
    const dx = p.x - this.px[i], dy = p.y - this.py[i], dz = p.z - this.pz[i], ax = this.nx[i], ay = this.ny[i], az = this.nz[i], h = dx * ax + dy * ay + dz * az, rx = dx - ax * h, ry = dy - ay * h, rz = dz - az * h, l = Math.hypot(rx, ry, rz), ch = Math.max(-HH, Math.min(HH, h)), k = l > R ? R / l : 1
    let cx = ax * ch + rx * k, cy = ay * ch + ry * k, cz = az * ch + rz * k, nx = dx - cx, ny = dy - cy, nz = dz - cz, e = Math.hypot(nx, ny, nz)
    if (e > p.r + NEAR) return false
    if (e < 1e-6) { nx = rx / (l || 1); ny = ry / (l || 1); nz = rz / (l || 1); cx += nx * (R - l); cy += ny * (R - l); cz += nz * (R - l); e = l - R } else { nx /= e; ny /= e; nz /= e }
    this.touch(-1, i, this.memo(this.max + key, i), 0, -nx, -ny, -nz, this.px[i] + cx, this.py[i] + cy, this.pz[i] + cz, e - p.r, mat, p.vx || 0, p.vy || 0, p.vz || 0); return true
  }
  // ---- チップどうし。d の向き(a → b)に測ったすき間
  sep(d) { const a = this.A, b = this.B, ka = d[0] * this.nx[a] + d[1] * this.ny[a] + d[2] * this.nz[a], kb = d[0] * this.nx[b] + d[1] * this.ny[b] + d[2] * this.nz[b]; return this.ex * d[0] + this.ey * d[1] + this.ez * d[2] - HH * (Math.abs(ka) + Math.abs(kb)) - R * (Math.sqrt(Math.max(0, 1 - ka * ka)) + Math.sqrt(Math.max(0, 1 - kb * kb))) }
  chips(a, b) {
    const ex = this.ex = this.px[b] - this.px[a], ey = this.ey = this.py[b] - this.py[a], ez = this.ez = this.pz[b] - this.pz[a], D = this.D ||= [0, 0, 0], E = this.E ||= [0, 0, 0]; this.A = a; this.B = b
    if (ex * ex + ey * ey + ez * ez > 4 * (R * R + HH * HH) + 60) return
    const nax = this.nx[a], nay = this.ny[a], naz = this.nz[a], nbx = this.nx[b], nby = this.ny[b], nbz = this.nz[b]
    const da = ex * nax + ey * nay + ez * naz, db = ex * nbx + ey * nby + ez * nbz, kab = nax * nbx + nay * nby + naz * nbz
    // 面と面の向き
    const sa = da < 0 ? -1 : 1, sb = db < 0 ? -1 : 1, tilt = Math.sqrt(Math.max(0, 1 - kab * kab))
    const fa = Math.abs(da) - HH - HH * Math.abs(kab) - R * tilt, fb = Math.abs(db) - HH - HH * Math.abs(kab) - R * tilt; if (fa > NEAR || fb > NEAR) return
    let best = -1e9, kind = 0; const lie = (v, k, x, y, z) => { if (v > best) { best = v; kind = k; D[0] = x; D[1] = y; D[2] = z } }
    lie(fa, 1, nax * sa, nay * sa, naz * sa); lie(fb + 1e-4 * (fb > fa ? 1 : 0), 2, nbx * sb, nby * sb, nbz * sb)
    // 横から: 中心どうしの向きを、それぞれの面の中へ寄せたもの
    const side = (x, y, z) => { const l = Math.hypot(x, y, z); if (l < 1) return; E[0] = x / l; E[1] = y / l; E[2] = z / l; const v = this.sep(E); if (v > NEAR) return true; lie(v, 3, E[0], E[1], E[2]) }
    if (side(ex - nax * da, ey - nay * da, ez - naz * da) || side(ex - nbx * db, ey - nby * db, ez - nbz * db)) return
    if (tilt > 0.05 && side(ex, ey, ez)) return
    // 面の候補なら、相手のいちばん深い点が面の内側にあれば正しい。外なら、縁と縁なので向きを細かく探す
    if (kind < 3 && tilt >= 0.12) { const [cx, cy, cz, ox, oy, oz] = this.deep(kind); const i = kind === 1 ? a : b, dx = cx - this.px[i], dy = cy - this.py[i], dz = cz - this.pz[i], h = dx * this.nx[i] + dy * this.ny[i] + dz * this.nz[i]; if (dx * dx + dy * dy + dz * dz - h * h > R * R) kind = 3 }
    let m = null
    if (kind === 3 && tilt > 0.02) { m = this.memo(a, b); if (m.dt === this.stamp - 1) { E[0] = m.dx; E[1] = m.dy; E[2] = m.dz; const v = this.sep(E); if (v > best) { best = v; D[0] = E[0]; D[1] = E[1]; D[2] = E[2] } best = this.climb(D, best, 4) } else best = this.climb(D, best, 14); m.dt = this.stamp; m.dx = D[0]; m.dy = D[1]; m.dz = D[2]; if (best > NEAR) return }
    m ||= this.memo(a, b); const mat = this.mat.chip
    m.flat = kind < 3 && tilt < 0.12; if (m.flat) return this.lens(a, b, m, D, kind, mat)
    if (kind < 3) { // 傾いた縁が、面に乗る: いちばん深い点と、その左右
      const f = kind === 1 ? a : b, r = kind === 1 ? b : a, s = kind === 1 ? 1 : -1, nx = D[0] * s, ny = D[1] * s, nz = D[2] * s, rx = this.nx[r], ry = this.ny[r], rz = this.nz[r], k = rx * nx + ry * ny + rz * nz, sg = k > 0 ? -1 : 1, q = 1 / Math.sqrt(Math.max(1e-9, 1 - k * k)), ux = (rx * k - nx) * q, uy = (ry * k - ny) * q, uz = (rz * k - nz) * q, wx = ry * uz - rz * uy, wy = rz * ux - rx * uz, wz = rx * uy - ry * ux
      let any = 0; for (let j = 0; j < 3; j++) { const c = j ? 0.866 : 1, w = j === 1 ? 0.5 : j ? -0.5 : 0, x = this.px[r] + rx * HH * sg + (ux * c + wx * w) * R, y = this.py[r] + ry * HH * sg + (uy * c + wy * w) * R, z = this.pz[r] + rz * HH * sg + (uz * c + wz * w) * R, dx = x - this.px[f], dy = y - this.py[f], dz = z - this.pz[f], h = dx * nx + dy * ny + dz * nz, g = h - HH; if (dx * dx + dy * dy + dz * dz - h * h > R * R + 0.01) { m.jn[j] = 0; continue } any = 1; this.touch(a, b, m, j, D[0], D[1], D[2], x - nx * g * 0.5, y - ny * g * 0.5, z - nz * g * 0.5, g, mat) }
      if (any) return
    }
    // 縁と縁: 両方のいちばん近い点の真ん中
    const p = this.support(a, D, 1), px = p[0], py = p[1], pz = p[2], q = this.support(b, D, -1); let x = (px + q[0]) / 2, y = (py + q[1]) / 2, z = (pz + q[2]) / 2
    if (Math.abs(D[0] * nax + D[1] * nay + D[2] * naz) < 0.02 && Math.abs(D[0] * nbx + D[1] * nby + D[2] * nbz) < 0.02) { const s = (da + 0) / 2, l = Math.max(-HH, Math.min(HH, s)); x = this.px[a] + D[0] * R + nax * l; y = this.py[a] + D[1] * R + nay * l; z = this.pz[a] + D[2] * R + naz * l }   // 横に並んだ時は、高さの重なりの真ん中
    this.touch(a, b, m, 5, D[0], D[1], D[2], x, y, z, best, mat)
  }
  // 円柱の、d の向きにいちばん出ている点
  support(i, d, s) { const o = this.sp ||= [0, 0, 0], x = d[0] * s, y = d[1] * s, z = d[2] * s, k = x * this.nx[i] + y * this.ny[i] + z * this.nz[i], q = Math.sqrt(Math.max(1e-12, 1 - k * k)), h = k > 1e-4 ? HH : k < -1e-4 ? -HH : 0, r = q > 1e-3 ? R / q : 0; o[0] = this.px[i] + this.nx[i] * h + (x - this.nx[i] * k) * r; o[1] = this.py[i] + this.ny[i] * h + (y - this.ny[i] * k) * r; o[2] = this.pz[i] + this.nz[i] * h + (z - this.nz[i] * k) * r; return o }
  deep(kind) { return kind === 1 ? this.support(this.B, this.D, -1) : this.support(this.A, this.D, 1) }
  // すき間がいちばん大きくなる向きへ、少しずつ登る
  climb(D, best, most) {
    const {A: a, B: b, E} = this; let step = most > 4 ? 0.25 : 0.06
    for (let k = 0; k < most && step > 0.004; k++) {
      let p = this.support(b, D, -1), gx = p[0], gy = p[1], gz = p[2]; p = this.support(a, D, 1); gx -= p[0]; gy -= p[1]; gz -= p[2]; const h = gx * D[0] + gy * D[1] + gz * D[2]; gx -= D[0] * h; gy -= D[1] * h; gz -= D[2] * h; const l = Math.hypot(gx, gy, gz); if (l < 0.02) break
      const s = Math.min(step, l / R) / l; E[0] = D[0] + gx * s; E[1] = D[1] + gy * s; E[2] = D[2] + gz * s; const q = 1 / Math.hypot(E[0], E[1], E[2]); E[0] *= q; E[1] *= q; E[2] *= q; const v = this.sep(E)
      if (v > best) { best = v; D[0] = E[0]; D[1] = E[1]; D[2] = E[2]; step *= 1.2 } else step *= 0.4
    }
    return best
  }
  // 面と面(ほとんど平行): 重なった形の端の4点と、いちばん深い点
  lens(a, b, m, D, kind, mat) {
    const f = kind === 1 ? a : b, g = kind === 1 ? b : a, s = kind === 1 ? 1 : -1, nx = D[0] * s, ny = D[1] * s, nz = D[2] * s, rx = this.nx[g], ry = this.ny[g], rz = this.nz[g], k = rx * nx + ry * ny + rz * nz, sg = k > 0 ? -1 : 1
    // f の面を基準に: g の中心のずれ e
    const dx = this.px[g] - this.px[f], dy = this.py[g] - this.py[f], dz = this.pz[g] - this.pz[f], h = dx * nx + dy * ny + dz * nz, gx = dx + rx * HH * sg, gy = dy + ry * HH * sg, gz = dz + rz * HH * sg, gh = gx * nx + gy * ny + gz * nz, ox = gx - nx * gh, oy = gy - ny * gh, oz = gz - nz * gh, e = Math.hypot(ox, oy, oz); if (e >= 2 * R) return
    let ux, uy, uz; if (e > 1.2 || m.ux === 0 && m.uy === 0 && m.uz === 0 && e > 0.05) { ux = ox / e; uy = oy / e; uz = oz / e } else { ux = m.ux; uy = m.uy; uz = m.uz; const q = ux * nx + uy * ny + uz * nz; ux -= nx * q; uy -= ny * q; uz -= nz * q; let l = Math.hypot(ux, uy, uz); if (l < 0.5) { if (Math.abs(nx) < 0.7) { ux = 1 - nx * nx; uy = -nx * ny; uz = -nx * nz } else { ux = -nz * nx; uy = -nz * ny; uz = 1 - nz * nz } l = Math.hypot(ux, uy, uz) } ux /= l; uy /= l; uz /= l }
    if (ux * m.ux + uy * m.uy + uz * m.uz < 0) { ux = -ux; uy = -uy; uz = -uz }   // 点の番号が入れ替わらないように
    m.ux = ux; m.uy = uy; m.uz = uz; const wx = D[1] * uz - D[2] * uy, wy = D[2] * ux - D[0] * uz, wz = D[0] * uy - D[1] * ux
    const out = (id, x, y, z) => { // 重なりの真ん中から (x,y,z) の向きへ、両方の円の内側の端まで
      const p = (ox * x + oy * y + oz * z) / 2, c = e * e / 4 - R * R, r = Math.min(-p + Math.sqrt(Math.max(0, p * p - c)), p + Math.sqrt(Math.max(0, p * p - c))) * 0.995, qx = ox / 2 + x * r, qy = oy / 2 + y * r, qz = oz / 2 + z * r
      const gap = gh + ((gx - nx * gh - qx) * rx + (gy - ny * gh - qy) * ry + (gz - nz * gh - qz) * rz) / k - HH, l = HH + gap * 0.5
      this.touch(a, b, m, id, D[0], D[1], D[2], this.px[f] + qx + nx * l, this.py[f] + qy + ny * l, this.pz[f] + qz + nz * l, gap, mat) }
    out(0, ux, uy, uz); out(1, -ux, -uy, -uz); out(2, wx, wy, wz); out(3, -wx, -wy, -wz)
    const tx = rx - nx * k, ty = ry - ny * k, tz = rz - nz * k, tl = Math.hypot(tx, ty, tz); if (tl > 0.004) { const q = (k > 0 ? 1 : -1) / tl; out(4, tx * q, ty * q, tz * q) } else m.jn[4] = 0
  }

  // 近くにいる組だけを拾い直す(1/60 秒に2回)。同じかたまりの中は調べない(分かれたら次の刻みで拾う)
  broad() { const p = this.pairs, D = 2 * Math.hypot(R, HH) + 3, n = this.n, of = this.of; let k = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = of[i], b = of[j]; if (!this.awake[a] && !this.awake[b]) continue; const x = this.px[i] - this.px[j], y = this.py[i] - this.py[j], z = this.pz[i] - this.pz[j], v = D + Math.min(12, (Math.abs(this.vx[a] - this.vx[b]) + Math.abs(this.vy[a] - this.vy[b]) + Math.abs(this.vz[a] - this.vz[b])) / 120); if (x * x + y * y + z * z < v * v) { p[k++] = i; p[k++] = j } } this.np = k }

  step(dt = 1 / 60) { this.advance(Math.max(1, Math.round(dt / this.h))) }
  // 細かい刻み(1/480 秒)を count 回進める
  advance(count) {
    if (!this.busy && !this.pushers.length) { this.t += this.h * count; return }
    const h = this.h, n = this.n, N = this.max, M = this.mat, T = M.bounce, L = this.list
    for (let s = 0; s < count; s++) {
      if (s % 4 === 0) this.broad()
      this.stamp++; this.nc = 0
      for (let g = 0; g < N; g++) if (L[g] && this.awake[g]) { this.vy[g] -= G * h; if (this.fence) for (const f of [].concat(this.fence)) this.slow(g, h, f) }
      for (let i = 0; i < n; i++) this.fx[i] = this.fy[i] = this.fz[i] = this.hx[i] = this.hy[i] = this.hz[i] = 0
      // 当たりを調べる。卓を先に
      for (let i = 0; i < n; i++) if (this.awake[this.of[i]] && this.py[i] < this.floor + R + 3) this.plane(i, 0, 0, 1, 0, 0, this.floor, 0, M.felt, 0, 0, 0)
      for (let k = 0; k < this.pushers.length; k++) { const p = this.pushers[k]; for (let i = 0; i < n; i++) { const c = this.nc; if (p.kind === 'ball') this.ball(i, 1 + k, p, M.hand); else if (Math.abs((this.px[i] - p.x) * p.nz - (this.pz[i] - p.z) * p.nx) < p.w + R * 0.8 && (this.px[i] - p.x) * p.nx + (this.pz[i] - p.z) * p.nz > -R) this.plane(i, 1 + k, p.nx, 0, p.nz, p.x, 0, p.z, M.hand, p.vx || 0, 0, p.vz || 0, p.top, p.low); if (this.nc > c && !this.awake[this.of[i]]) this.wake(this.of[i]) } }
      for (let k = 0; k < this.np; k += 2) { const a = this.pairs[k], b = this.pairs[k + 1], x = this.of[a], y = this.of[b]; if (x === y || !this.awake[x] && !this.awake[y]) continue; const c = this.nc; this.chips(a, b); if (this.nc > c && !(this.awake[x] && this.awake[y])) { const o = this.awake[x] ? x : y; if (Math.hypot(this.vx[o], this.vy[o], this.vz[o]) > 25 || Math.hypot(this.wx[o], this.wy[o], this.wz[o]) > 1.5) this.wake(o === x ? y : x) } }
      const C = this.contacts, nc = this.nc
      // 前の力から始めて、少しずつ合わせる
      for (let k = 0; k < nc; k++) { const c = C[k]; c.off = this.frozen(c); if (c.off) continue; if (c.a >= 0 && !c.m.flat && c.gap < -0.25) { c.jn *= 0.6; c.tx *= 0.6; c.ty *= 0.6; c.tz *= 0.6 } const j = c.jn; this.push(c, c.nx * j + c.tx, c.ny * j + c.ty, c.nz * j + c.tz) }
      for (let q = 0; q < this.iter; q++) if (q & 1) for (let k = nc - 1; k >= 0; k--) this.solve(C[k], h, q === this.iter - 1); else for (let k = 0; k < nc; k++) this.solve(C[k], h, q === this.iter - 1)
      // はね返り
      for (let k = 0; k < nc; k++) { const c = C[k]; if (c.off || c.vn0 > -T || c.peak === 0 || !c.mat.e || c.gap < -0.25) continue; const v = this.rel(c), j0 = c.jn, j = Math.max(0, j0 - (v + c.mat.e * c.vn0) * c.mn), d = j - j0; c.jn = j; this.push(c, c.nx * d, c.ny * d, c.nz * d) }
      this.roll()
      // ほとんど止まりかけたら、残りのふるえを早めに抜く(寄りかかった山が、いつまでも動き続けないように)
      for (let g = 0; g < N; g++) if (L[g] && this.awake[g] && this.calm[g] > 0) { const k = 1 - 8 * h; this.vx[g] *= k; this.vy[g] *= k; this.vz[g] *= k; this.wx[g] *= k; this.wy[g] *= k; this.wz[g] *= k; this.Lx[g] *= k; this.Ly[g] *= k; this.Lz[g] *= k }
      for (let k = 0; k < nc; k++) this.fix(C[k])
      for (let k = nc - 1; k >= 0; k--) this.fix(C[k])
      // 覚えておく。新しく当たった組は、速さを知らせる。1枚ごとに外から受けた力も集める
      for (let k = 0; k < nc; k++) { const c = C[k], m = c.m, i = c.id; if (c.off) continue; m.jn[i] = c.jn; m.tx[i] = c.tx; m.ty[i] = c.ty; m.tz[i] = c.tz; if (c.jn > 0) { if (this.onHit && c.mat !== M.hand && c.vn0 < -40 && this.t - m.hit > 0.04) this.onHit(-c.vn0, c.a < 0 ? 'felt' : 'chip', this.gx[c.gb] + c.bx, this.gz[c.gb] + c.bz, c.b); m.hit = this.t
        const x = c.nx * c.jn + c.tx, y = c.ny * c.jn + c.ty, z = c.nz * c.jn + c.tz; this.bear(c.b, c.gb, c.bx, c.by, c.bz, x, y, z); if (c.a >= 0) this.bear(c.a, c.ga, c.ax, c.ay, c.az, -x, -y, -z) } }
      for (let g = 0; g < N; g++) { const l = L[g]; if (!l) continue; if (!this.awake[g]) { this.vx[g] = this.vy[g] = this.vz[g] = this.wx[g] = this.wy[g] = this.wz[g] = this.Lx[g] = this.Ly[g] = this.Lz[g] = 0; continue } if (l.length > 1) { this.check(g, h) } }
      for (let g = 0; g < N; g++) if (L[g] && this.awake[g]) { if (L[g].length > 1) this.note(g); this.move(g, h) }
      this.t += h
    }
    this.settle(h * count); this.rest(h * count); if (this.slot.size > 600) for (const [k, m] of this.slot) if (m.seen < this.stamp - 60) { this.slot.delete(k); this.free.push(m) }
  }
  // 札や POT の手前でそっと止める: fence = {x, z, nx, nz, soft}(1つでも並びでも)の線へ近づく勢いだけを、手前 soft mm から少しずつ抜く
  slow(g, h, f) {
    let d = Infinity, i = -1; for (const c of this.list[g]) { const q = (this.px[c] - f.x) * f.nx + (this.pz[c] - f.z) * f.nz; if (q < d) { d = q; i = c } } d -= R; if (d > f.soft) return   // 塊の中で、線にいちばん近い1枚を見る
    const x = this.px[i] - this.gx[g], y = this.py[i] - this.gy[g], z = this.pz[i] - this.gz[g], v = (this.vx[g] + this.wy[g] * z - this.wz[g] * y) * f.nx + (this.vz[g] + this.wx[g] * y - this.wy[g] * x) * f.nz, out = d < -0.5 ? Math.min(150, -d * 20) : 0; if (v >= out) return   // 越えた分は、ゆっくり押し戻す
    const u = Math.min(1, 1 - d / f.soft), k = d < 0 ? 1 : Math.min(1, u * u * 60 * h), j = (out - v) * k / this.inv(g, x, y, z, f.nx, 0, f.nz); this.kick(g, x, y, z, f.nx * j, 0, f.nz * j)
  }
  bear(i, g, rx, ry, rz, x, y, z) { rx += this.gx[g] - this.px[i]; ry += this.gy[g] - this.py[i]; rz += this.gz[g] - this.pz[i]; this.fx[i] += x; this.fy[i] += y; this.fz[i] += z; this.hx[i] += ry * z - rz * y; this.hy[i] += rz * x - rx * z; this.hz[i] += rx * y - ry * x }
  // かたまりを動かして、中の1枚1枚の場所を出す。回る勢い(角運動量)が保たれるように回す
  move(g, h) {
    this.gx[g] += this.vx[g] * h + this.sx[g]; this.gy[g] += this.vy[g] * h + this.sy[g]; this.gz[g] += this.vz[g] * h + this.sz[g]
    const f = h / 2, wx = this.wx[g] + this.ox[g] / h, wy = this.wy[g] + this.oy[g] / h, wz = this.wz[g] + this.oz[g] / h, qx = this.ga[g], qy = this.gb[g], qz = this.gc[g], qw = this.gd[g]; this.sx[g] = this.sy[g] = this.sz[g] = this.ox[g] = this.oy[g] = this.oz[g] = 0
    let a = qx + f * (wx * qw + wy * qz - wz * qy), b = qy + f * (wy * qw + wz * qx - wx * qz), c = qz + f * (wz * qw + wx * qy - wy * qx), d = qw - f * (wx * qx + wy * qy + wz * qz); const l = 1 / Math.sqrt(a * a + b * b + c * c + d * d); a *= l; b *= l; c *= l; d *= l; this.ga[g] = a; this.gb[g] = b; this.gc[g] = c; this.gd[g] = d
    const r0 = 1 - 2 * (b * b + c * c), r1 = 2 * (a * b - c * d), r2 = 2 * (a * c + b * d), r3 = 2 * (a * b + c * d), r4 = 1 - 2 * (a * a + c * c), r5 = 2 * (b * c - a * d), r6 = 2 * (a * c - b * d), r7 = 2 * (b * c + a * d), r8 = 1 - 2 * (a * a + b * b)
    for (const i of this.list[g]) { const x = this.lx[i], y = this.ly[i], z = this.lz[i], X = this.mx[i], Y = this.my[i], Z = this.mz[i], V = this.mw[i]; this.px[i] = this.gx[g] + r0 * x + r1 * y + r2 * z; this.py[i] = this.gy[g] + r3 * x + r4 * y + r5 * z; this.pz[i] = this.gz[g] + r6 * x + r7 * y + r8 * z; this.qx[i] = d * X + a * V + b * Z - c * Y; this.qy[i] = d * Y - a * Z + b * V + c * X; this.qz[i] = d * Z + a * Y - b * X + c * V; this.qw[i] = d * V - a * X - b * Y - c * Z; this.axis(i) }
    // 回りにくさを今の向きへ: W = Q·II·Qᵀ
    const I = this.II, W = this.W, k = g * 6, A = I[k], B = I[k + 1], C = I[k + 2], D = I[k + 3], E = I[k + 4], F = I[k + 5], m0 = r0 * A + r1 * D + r2 * E, m1 = r0 * D + r1 * B + r2 * F, m2 = r0 * E + r1 * F + r2 * C, m3 = r3 * A + r4 * D + r5 * E, m4 = r3 * D + r4 * B + r5 * F, m5 = r3 * E + r4 * F + r5 * C, m6 = r6 * A + r7 * D + r8 * E, m7 = r6 * D + r7 * B + r8 * F, m8 = r6 * E + r7 * F + r8 * C
    W[k] = m0 * r0 + m1 * r1 + m2 * r2; W[k + 1] = m3 * r3 + m4 * r4 + m5 * r5; W[k + 2] = m6 * r6 + m7 * r7 + m8 * r8; W[k + 3] = m0 * r3 + m1 * r4 + m2 * r5; W[k + 4] = m0 * r6 + m1 * r7 + m2 * r8; W[k + 5] = m3 * r6 + m4 * r7 + m5 * r8
    const x = this.Lx[g], y = this.Ly[g], z = this.Lz[g]; this.wx[g] = W[k] * x + W[k + 3] * y + W[k + 4] * z; this.wy[g] = W[k + 3] * x + W[k + 1] * y + W[k + 5] * z; this.wz[g] = W[k + 4] * x + W[k + 5] * y + W[k + 2] * z
  }
  frozen(c) { return !this.awake[c.gb] && (c.ga < 0 || !this.awake[c.ga]) }
  solve(c, h, last) {
    if (c.off) return
    const {ga: a, gb: b, nx, ny, nz} = c
    let x = this.vx[b] + this.wy[b] * c.bz - this.wz[b] * c.by - c.vx, y = this.vy[b] + this.wz[b] * c.bx - this.wx[b] * c.bz - c.vy, z = this.vz[b] + this.wx[b] * c.by - this.wy[b] * c.bx - c.vz
    if (a >= 0) { x -= this.vx[a] + this.wy[a] * c.az - this.wz[a] * c.ay; y -= this.vy[a] + this.wz[a] * c.ax - this.wx[a] * c.az; z -= this.vz[a] + this.wx[a] * c.ay - this.wy[a] * c.ax }
    // こする力(止まっている間は強く、滑り出したら弱い)
    { const vn = x * nx + y * ny + z * nz, m = c.m, mu = (m.slip[c.id] ? c.mat.k : c.mat.s) * c.mu; let tx = c.tx - (x - nx * vn) * c.mt, ty = c.ty - (y - ny * vn) * c.mt, tz = c.tz - (z - nz * vn) * c.mt; const l = Math.hypot(tx, ty, tz), lim = mu * c.jn; if (l > lim) { const q = lim / (l || 1); tx *= q; ty *= q; tz *= q; if (last) m.slip[c.id] = (x - nx * vn) ** 2 + (y - ny * vn) ** 2 + (z - nz * vn) ** 2 > 900 ? 1 : 0 } else if (last && l < lim * 0.9) m.slip[c.id] = 0
      const dx = tx - c.tx, dy = ty - c.ty, dz = tz - c.tz; c.tx = tx; c.ty = ty; c.tz = tz; this.push(c, dx, dy, dz) }
    const vn = this.rel(c); const b0 = c.gap > 0 ? c.gap / h : 0
    const j0 = c.jn, j = Math.max(0, j0 - c.mn * (vn + b0)), d = j - j0; c.jn = j; if (j > c.peak) c.peak = j; this.push(c, nx * d, ny * d, nz * d)
  }
  // めり込みを戻す。速さには足さないので、はね上がらない(動かす量だけを s・o にためておく)
  fix(c) {
    if (c.gap > -SLOP || c.off) return
    const {ga: a, gb: b, nx, ny, nz} = c; let g = c.gap + SLOP + (this.sx[b] + this.oy[b] * c.bz - this.oz[b] * c.by) * nx + (this.sy[b] + this.oz[b] * c.bx - this.ox[b] * c.bz) * ny + (this.sz[b] + this.ox[b] * c.by - this.oy[b] * c.bx) * nz
    if (a >= 0) g -= (this.sx[a] + this.oy[a] * c.az - this.oz[a] * c.ay) * nx + (this.sy[a] + this.oz[a] * c.ax - this.ox[a] * c.az) * ny + (this.sz[a] + this.ox[a] * c.ay - this.oy[a] * c.ax) * nz
    if (g >= 0) return; const j = Math.min(0.4, -g * 0.25) * c.mn; this.shift(b, c.bx, c.by, c.bz, nx * j, ny * j, nz * j); if (a >= 0) this.shift(a, c.ax, c.ay, c.az, -nx * j, -ny * j, -nz * j)
  }
shift(g, rx, ry, rz, x, y, z) { const m = this.im[g], tx = ry * z - rz * y, ty = rz * x - rx * z, tz = rx * y - ry * x, W = this.W, k = g * 6; this.sx[g] += x * m; this.sy[g] += y * m; this.sz[g] += z * m; this.ox[g] += W[k] * tx + W[k + 3] * ty + W[k + 4] * tz; this.oy[g] += W[k + 3] * tx + W[k + 1] * ty + W[k + 5] * tz; this.oz[g] += W[k + 4] * tx + W[k + 5] * ty + W[k + 2] * tz }
  // 布の上の転がりにくさ: 乗っている重さに応じて、転がる・まわる勢いを抜く
  roll() {
    const C = this.contacts, q = this.mat.roll * R, W = this.W
    for (let k = 0; k < this.nc; k++) { const c = C[k]; if (c.off || c.a >= 0 || c.mat !== this.mat.felt || c.jn <= 0) continue
      const g = c.gb, wx = this.wx[g], wy = this.wy[g], wz = this.wz[g], w = Math.hypot(wx, wy, wz); if (w < 1e-3) continue; const x = wx / w, y = wy / w, z = wz / w, b = g * 6, e = W[b] * x * x + W[b + 1] * y * y + W[b + 2] * z * z + 2 * (W[b + 3] * x * y + W[b + 4] * x * z + W[b + 5] * y * z), j = Math.min(w / e, q * c.jn)
      this.Lx[g] -= x * j; this.Ly[g] -= y * j; this.Lz[g] -= z * j; this.wx[g] -= (W[b] * x + W[b + 3] * y + W[b + 4] * z) * j; this.wy[g] -= (W[b + 3] * x + W[b + 1] * y + W[b + 5] * z) * j; this.wz[g] -= (W[b + 4] * x + W[b + 5] * y + W[b + 2] * z) * j }
  }
  // ぴったり重なって落ち着いた上下は、1つのかたまりに戻す
  settle(dt) {
    const C = this.contacts, end = []; for (let k = 0; k < this.nc; k++) { const c = C[k], m = c.m; if (c.a < 0 || c.id > 3 || c.off) continue; if (m.look !== this.stamp) { m.look = this.stamp; m.pts = 0; end.push(c) } if (c.jn > 0 && !m.slip[c.id]) m.pts++ }
    for (const c of end) { const m = c.m, x = this.of[c.a], y = this.of[c.b]; if (x === y || !this.list[x] || !this.list[y]) continue
      const still = m.pts === 4 && Math.hypot(this.vx[x] - this.vx[y], this.vy[x] - this.vy[y], this.vz[x] - this.vz[y]) < 30 && Math.hypot(this.wx[x] - this.wx[y], this.wy[x] - this.wy[y], this.wz[x] - this.wz[y]) < 0.6; m.good = still ? (m.good || 0) + dt : 0; if (m.good < 0.07) continue
      const A = this.list[x], B = this.list[y]; if (A[A.length - 1] === c.a && B[0] === c.b) this.merge(x, y); else if (B[B.length - 1] === c.b && A[0] === c.a) this.merge(y, x); else if (A[A.length - 1] === c.a && B[B.length - 1] === c.b) { B.reverse(); this.merge(x, y) } else if (A[0] === c.a && B[0] === c.b) { A.reverse(); this.merge(x, y) } m.good = 0 }
  }
  // 止まった山は休む。つながっているもの全部が落ち着いた時だけ
  rest(dt) {
    const {root, list, max: n} = this, find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
    for (let g = 0; g < n; g++) if (list[g] && this.awake[g]) root[g] = g
    for (let k = 0; k < this.nc; k++) { const c = this.contacts[k]; if (c.a < 0 || c.jn <= 0) continue; const a = this.of[c.a], b = this.of[c.b]; if (a === b || !this.awake[a] || !this.awake[b]) continue; const x = find(a), y = find(b); if (x !== y) root[Math.max(x, y)] = Math.min(x, y) }
    for (let g = 0; g < n; g++) { if (!list[g] || !this.awake[g]) continue; const v = Math.hypot(this.vx[g], this.vy[g], this.vz[g]), w = Math.hypot(this.wx[g], this.wy[g], this.wz[g]), m = list[g].length; this.calm[g] = v < (this.calm[g] > 0 ? 24 : 16) && w < (this.calm[g] > 0 ? 1.4 : 0.9) ? this.calm[g] + dt : 0; root[g] = find(g); this.quiet[g] = 1e9; this.sum[g] = this.num[g] = 0; this.sum[root[g]] += Math.max(v, w * R * 0.6) * m; this.num[root[g]] += m }
    // 山ごとの平均の動きが小さいまま続いたら、1枚だけふるえていても休む
    for (let g = 0; g < n; g++) if (list[g] && this.awake[g]) { const r = root[g]; this.lull[g] = this.sum[r] < this.num[r] * 12 ? this.lull[g] + dt : 0; this.quiet[r] = Math.min(this.quiet[r], Math.max(this.calm[g], this.lull[g] - 0.2)) }
    for (let g = 0; g < n; g++) if (list[g] && this.awake[g] && this.quiet[root[g]] > 0.2) this.awake[g] = 2
    for (let g = 0; g < n; g++) if (this.awake[g] === 2) { this.awake[g] = 0; this.vx[g] = this.vy[g] = this.vz[g] = this.wx[g] = this.wy[g] = this.wz[g] = this.Lx[g] = this.Ly[g] = this.Lz[g] = 0 }
  }
}
// まっすぐ積んだ山。手で積んだような小さなずれ(0.1〜0.6mm)と向き、1枚ごとの滑りやすさの差を入れる
export function tower({x = 0, z = 0, n = 20, r, slack = 0.45, asleep = true}) {
  const out = []; let cx = 0, cz = 0; for (let j = 0; j < n; j++) { const a = r() * Math.PI * 2, d = (0.15 + r() * 0.85) * slack; if (j) { cx = cx * 0.7 + Math.cos(a) * d; cz = cz * 0.7 + Math.sin(a) * d } const y = r() * Math.PI; out.push({x: x + cx, y: H * (j + 0.5), z: z + cz, qx: 0, qy: Math.sin(y), qz: 0, qw: Math.cos(y), mu: 0.93 + r() * 0.14, asleep}) }
  return out
}
