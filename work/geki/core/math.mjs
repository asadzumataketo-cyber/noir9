// 描画に依存しない小さな計算だけを置く(Three.js を読み込まないので、試験を Node だけで回せる)
import {CHIP} from './const.mjs'
const {R, H} = CHIP
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v
export const lerp = (a, b, u) => a + (b - a) * u
export const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u) }

// 種つきの乱数(mulberry32)。同じ種なら全員の画面で同じ動きになる。Math.random は使わない
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
export const range = (r, a, b) => a + (b - a) * r()

export const pose = () => ({x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1})

// 傾き alpha(傾ける軸の向き phi、卓の面内)のあとに、自分の軸まわりの回り yaw を足した向き
export function tilt(o, phi, alpha, yaw = 0) {
  const s = Math.sin(alpha / 2), c = Math.cos(alpha / 2), ax = Math.cos(phi) * s, az = Math.sin(phi) * s
  const ys = Math.sin(yaw / 2), yc = Math.cos(yaw / 2)
  o.qx = ax * yc - az * ys; o.qy = c * ys; o.qz = az * yc + ax * ys; o.qw = c * yc
  return o
}
// チップの軸(上向きの面の向き)
export function normal(o) {
  const {qx: x, qy: y, qz: z, qw: w} = o
  return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]
}
// 傾きが alpha のとき、いちばん低い縁がちょうど卓に触れる中心の高さ
export const rest = alpha => H / 2 * Math.abs(Math.cos(alpha)) + R * Math.abs(Math.sin(alpha))
// いちばん低い所の高さ(0 未満なら卓にめり込んでいる)
export const lowest = o => { const ny = normal(o)[1]; return o.y - H / 2 * Math.abs(ny) - R * Math.sqrt(Math.max(0, 1 - ny * ny)) }

// 2枚のチップ(薄い円柱)のすき間 mm。負ならめり込み。
// すべての向き d について「d 方向に投影したすき間」を取り、その最大が本当のすき間になる(分離軸)
export function gapChips(a, b, bail = Infinity) {
  const cx = b.x - a.x, cy = b.y - a.y, cz = b.z - a.z
  const far = Math.hypot(cx, cy, cz)
  const reach = Math.hypot(R, H / 2) * 2
  if (far - reach > bail) return far - reach
  const na = normal(a), nb = normal(b)
  const proj = (x, y, z) => {
    const da = x * na[0] + y * na[1] + z * na[2], db = x * nb[0] + y * nb[1] + z * nb[2]
    return cx * x + cy * y + cz * z - H / 2 * (Math.abs(da) + Math.abs(db)) - R * (Math.sqrt(Math.max(0, 1 - da * da)) + Math.sqrt(Math.max(0, 1 - db * db)))
  }
  let best = -Infinity, bx = 0, by = 1, bz = 0
  const tryDir = (x, y, z) => { const l = Math.hypot(x, y, z); if (l < 1e-9) return; x /= l; y /= l; z /= l; const v = proj(x, y, z); if (v > best) { best = v; bx = x; by = y; bz = z } }
  for (const s of [1, -1]) { tryDir(na[0] * s, na[1] * s, na[2] * s); tryDir(nb[0] * s, nb[1] * s, nb[2] * s); tryDir((na[0] + nb[0]) * s, (na[1] + nb[1]) * s, (na[2] + nb[2]) * s) }
  tryDir(cx, cy, cz); tryDir(cx, 0, cz)
  for (const n of [na, nb]) { const d = cx * n[0] + cy * n[1] + cz * n[2]; const ex = cx - n[0] * d, ey = cy - n[1] * d, ez = cz - n[2] * d, l = Math.hypot(ex, ey, ez); if (l < 1e-9) continue
    // 軸と、相手のいる向きの間を順に試す(縁と縁が斜めに近いとき)
    for (let i = -8; i <= 8; i++) { const c = Math.cos(i * Math.PI / 16), t = Math.sin(i * Math.PI / 16); tryDir(ex / l * c + n[0] * t, ey / l * c + n[1] * t, ez / l * c + n[2] * t) }
    for (let w = 0.1; w > 0.002; w /= 2) { const t0 = Math.asin(Math.max(-1, Math.min(1, bx * n[0] + by * n[1] + bz * n[2]))); for (const a of [t0 - w, t0 + w]) { const c = Math.cos(a), t = Math.sin(a); tryDir(ex / l * c + n[0] * t, ey / l * c + n[1] * t, ez / l * c + n[2] * t) } }
  }
  // いちばん良い向きのまわりを細かく探す
  for (let step = 0.35; step > 0.0008; step *= 0.6) {
    for (let guard = 0, moved = true; moved && guard < 12; guard++) {
      const v = best, ux = Math.abs(by) < 0.9 ? 0 : 1, uy = ux ? 0 : 1
      let px = by * 0 - bz * uy, py = bz * ux, pz = bx * uy - by * ux
      const l = Math.hypot(px, py, pz); px /= l; py /= l; pz /= l
      const qx = by * pz - bz * py, qy = bz * px - bx * pz, qz = bx * py - by * px, ox = bx, oy = by, oz = bz
      for (let i = 0; i < 6; i++) { const c = Math.cos(i * Math.PI / 3) * step, s = Math.sin(i * Math.PI / 3) * step; tryDir(ox + px * c + qx * s, oy + py * c + qy * s, oz + pz * c + qz * s) }
      moved = best > v + 1e-7
    }
  }
  return best
}
