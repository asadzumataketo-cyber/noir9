// 卓の木枠(ひじ置き)に腕がめり込まないようにする部品。会場(venue.glb)の木枠は、布のまわりを囲む高さ0.39の丸い縁(だ円)なので、式だけで高さが分かる。
//   sit(x, z, r)   太さ r の腕を置ける高さ(腕の中心)。卓の外では -9
//   overRail()     自分の腕(一人称)を木枠の上に通す
//   clearRail()    相手の腕: 手首を木枠の上に乗せ、ひじを外へ回して前腕を木枠の上に通す。掴んでいる間の手の場所は変えない
import * as T from 'three'
import {clamp, lerp, smooth} from '../core/math.mjs'
export const RAIL = {a: 11.25, b: 5.64, top: 0.39}
const STEP = 0.05, SHAPE = [0.1, 0.23, 0.285, 0.33, 0.355, 0.375, 0.39, 0.39, 0.39, 0.39, 0.39, 0.375, 0.355, 0.33, 0.29, 0.24, 0.18, 0.1]   // 布のふちから外へ 0.05 ごとの高さ
// 布のふちからの距離(外が正)
export const edge = (x, z) => { const u = x / RAIL.a, w = z / RAIL.b, f = Math.sqrt(u * u + w * w); return f < 0.3 ? -9 : (f - 1) * f / Math.hypot(u / RAIL.a, w / RAIL.b) }
const height = d => { if (d < -STEP) return 0; const i = d / STEP, k = Math.floor(i); if (k >= SHAPE.length - 1) return -9; return lerp(k < 0 ? 0 : SHAPE[k], SHAPE[k + 1], i - k) }
const over = (d, r) => { let h = -9; for (let i = -3; i <= 3; i++) { const e = i / 3.5; h = Math.max(h, height(d + e * r) + Math.sqrt(1 - e * e) * r) } return h }
export const rise = (x, z) => height(edge(x, z))                                         // 木枠の上の面の高さ(試験用)
export const sit = (x, z, r) => over(edge(x, z), r)

// 前の点 at(高さは布から)から長さ L の腕を、木枠に入らない所まで持ち上げる角度。(hx, hz) は手前へ向かう水平の向き、t は今の角度、r0・r1 は at 側と先の太さ
const free = (at, hx, hz, L, r0, r1, t, piles) => { const c0 = Math.cos(t) * L, s0 = Math.sin(t) * L; for (let i = 1; i <= 9; i++) { const k = i / 9; if (sit(at.x + hx * c0 * k, at.z + hz * c0 * k, lerp(r0, r1, k)) > at.y + s0 * k + 0.004 || piles && i > 2 && heap(piles, at.x + hx * c0 * k, at.z + hz * c0 * k, lerp(r0, r1, k)) > at.y + s0 * k) return false } return true }
// 積んだチップの上を通すための高さ(中心)。piles: [{x, z, h}]
const heap = (piles, x, z, r) => { let h = -9; for (const o of piles) { const e = Math.hypot(x - o.x, z - o.z) - 0.255; if (e < r) h = Math.max(h, o.h + (e > 0 ? Math.sqrt(r * r - e * e) : r)) } return h }
const least = (ok, t, top) => { if (ok(t)) return t; let lo = t, hi = t; do { lo = hi; hi = Math.min(top, hi + 0.1) } while (hi < top && !ok(hi)); if (hi >= top && !ok(hi)) return top; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; ok(m) ? hi = m : lo = m } return hi }
const BACK_Z = 6.9, FLAT = 0.02                                                                    // 二の腕を起こしてよい角度(これより起こすと、自分の目の前をふさぐ)
// 一人称の腕: 手首 W を動かさず、前腕を持ち上げてひじ E を木枠より高くし、二の腕を低いまま手前へ通す。W・E・S は布からの高さ、卓の単位。E と S を書きかえ、二の腕をのばす割合を返す(遠くへ伸ばした時も、袖が木枠の手前まで続くように)。m: 右手 1、左手 -1。piles: 前腕の下に残っている自分のチップ
export function overRail(W, E, S, r, m, piles) {
  const L2 = E.distanceTo(W), L0 = S.distanceTo(E), tu = Math.min(FLAT, Math.atan2(S.y - E.y, Math.hypot(S.x - E.x, S.z - E.z))); if (S.z < BACK_Z) { S.z = BACK_Z; S.x = m * Math.max(m * S.x, 1.25) } const f = Math.hypot(E.x - W.x, E.z - W.z) || 1, fx = (E.x - W.x) / f, fz = (E.z - W.z) / f, g = Math.hypot(S.x - E.x, S.z - E.z) || 1, gx = (S.x - E.x) / g, gz = (S.z - E.z) / g, at = e0
  const up = t => at.set(W.x + fx * Math.cos(t) * L2, W.y + Math.sin(t) * L2, W.z + fz * Math.cos(t) * L2), back = E => Math.max(L0, Math.min((BACK_Z - E.z) / Math.max(gz, 0.35), L0 * 3))
  let t = least(t => free(W, fx, fz, L2, r[0], r[1], t) && free(up(t), gx, gz, back(at), r[1], r[2], FLAT), Math.atan2(E.y - W.y, f), 1.2)
  if (piles?.length) t = least(t => free(W, fx, fz, L2, r[0], r[1], t, piles), t, t + 0.14)                     // 山の上も通す。目の前をふさがないよう、上げるのは少しだけ
  E.copy(up(t)); const L1 = back(E)
  const u = least(u => free(E, gx, gz, L1, r[1], r[2], u), tu, FLAT); S.set(E.x + gx * Math.cos(u) * L1, E.y + Math.sin(u) * L1, E.z + gz * Math.cos(u) * L1); return L1 / L0
}
const e0 = new T.Vector3()

const V = () => new T.Vector3(), Q = () => new T.Quaternion(), PRE = 'mixamorig', DEG = Math.PI / 180
const S = V(), E = V(), W = V(), M = V(), O = V(), C = V(), ax = V(), u = V(), v = V(), E1 = V(), W1 = V(), TH = V(), TIP = V(), p = V(), a1 = V(), b1 = V(), q0 = Q(), q1 = Q(), q2 = Q(), hq = Q(), pq = Q()
const ARM = [0.27, 0.19], WRIST = 0.19, BACK = 0.42, SIDES = ['Left', 'Right']                 // 前腕の太さ(ひじ側、手首側)
// 前腕(ひじ E1 → 手首 W1)が木枠に入る深さ
const deep = () => { let d = -9; for (let i = 0; i <= 8; i++) { const k = i / 8; p.lerpVectors(E1, W1, k); d = Math.max(d, sit(p.x, p.z, lerp(ARM[0], ARM[1], k)) - p.y) } return d }
const swing = (R, a) => E1.copy(C).addScaledVector(u, R * Math.cos(a)).addScaledVector(v, R * Math.sin(a))
let tipOn = false
// 手を下へ向ける角度: want まで。TIP は手首から親指の先。手のひらと指が木枠に入る時は、入らない所まで戻す(a1 は指の向き)
const droop = (l, now, want) => {
  const ok = t => { const c = Math.cos(now - t), h = Math.sin(now - t); for (const k of [0.35, 0.7, 1.05, 1.35]) if (sit(W1.x + a1.x * l * k * c, W1.z + a1.z * l * k * c, 0.1) > W1.y + l * k * h + 0.01 + (k > 1 ? 0.05 : 0)) return false; if (tipOn) { p.copy(TIP).applyAxisAngle(b1, t).add(W1); if (sit(p.x, p.z, 0.05) > p.y) return false } return true }
  if (ok(want)) return want; let lo = 0, hi = want; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; ok(m) ? lo = m : hi = m } return lo
}
const fresh = b => b?.updateWorldMatrix(false, false)                              // この骨だけ(親は済んでいる)。全部の骨は、描く時に three.js が計算する
const turn = (b, q) => { b.matrixWorld.decompose(p, q, u); return q }, setWorld = (b, q) => { turn(b.parent, pq); b.quaternion.copy(pq.invert().multiply(q)); fresh(b) }

// bones: 人物の骨。hold(side) は、手の場所を変えられない度合い(0〜1)。fix: 掴む・押す間、pinch: 指で挟んでいる間。keep(bone) は、書きかえる前に呼ぶ。walls: となりの席との境 {Left, Right}(x, z, 外向きの向き nx, nz、busy: となりの人がこちら側の手を動かしている度合い)
export function clearRail(bones, hold, keep, walls) {
  let worst = 0; bones[PRE + 'Spine2'].updateWorldMatrix(true, false)
  for (const s of SIDES) {
    const A = bones[PRE + s + 'Arm'], F = bones[PRE + s + 'ForeArm'], H = bones[PRE + s + 'Hand'], K = bones[PRE + s + 'HandMiddle3']; if (!A || !F || !H || !K) continue
    fresh(A.parent); fresh(A); fresh(F); fresh(H); for (const n of ['HandMiddle1', 'HandMiddle2', 'HandMiddle3', 'HandThumb1', 'HandThumb2', 'HandThumb3']) fresh(bones[PRE + s + n])
    { const o = PRE + (s === 'Left' ? 'Right' : 'Left'); fresh(bones[o + 'Shoulder']); fresh(bones[o + 'Arm']) }
    S.setFromMatrixPosition(A.matrixWorld); E.setFromMatrixPosition(F.matrixWorld); W.setFromMatrixPosition(H.matrixWorld); M.setFromMatrixPosition(K.matrixWorld); O.setFromMatrixPosition(bones[PRE + (s === 'Left' ? 'Right' : 'Left') + 'Arm'].matrixWorld)
    // 手首: 木枠に近いほど、木枠の上に乗せる
    const hd = hold(s), near = smooth((edge(W.x, W.z) + 0.75) / 0.6), th = bones[PRE + s + 'HandThumb2']; if (th) TH.setFromMatrixPosition(th.matrixWorld)
    W1.copy(M).sub(W).setY(0); const n0 = W1.length(); W1.multiplyScalar(n0 > 0.2 ? -BACK * near * (1 - smooth(edge(W.x, W.z) / 0.4)) * (1 - hd.fix) / n0 : 0).add(W)       // 少し手前へ引く(手を下げた指先が、前のチップに入らないように)
    const w = walls?.[s], give = w ? 0.45 * w.busy() * (1 - hd.fix) : 0; if (give) { W1.x -= w.nx * give; W1.z -= w.nz * give }                 // となりの人が手をのばしてきたら、手もひじも自分の側へよける
    const up = Math.max(0, (lerp(0.21, 0.66, near) - W.y) * (1 - hd.fix), (sit(W1.x, W1.z, WRIST) - W.y) * (1 - hd.pinch), th ? (sit(TH.x + W1.x - W.x, TH.z + W1.z - W.z, 0.07) + 0.08 - TH.y) * (1 - hd.pinch) : 0); W1.y += up
    // ひじ: 肩と手首を結ぶ線のまわりに、外へ回して持ち上げる
    const L1 = S.distanceTo(E), L2 = E.distanceTo(W); ax.copy(W1).sub(S); let D = ax.length(); const max = (L1 + L2) * 0.998; ax.divideScalar(D); if (D > max) { W1.copy(S).addScaledVector(ax, max); D = max }
    const k = clamp((L1 * L1 + D * D - L2 * L2) / (2 * D), -L1, L1), R = Math.sqrt(L1 * L1 - k * k); C.copy(S).addScaledVector(ax, k); u.copy(E).sub(C); u.addScaledVector(ax, -u.dot(ax)).normalize(); v.copy(ax).cross(u); if (v.dot(p.copy(S).sub(O)) < 0) v.negate()
    swing(R, 0); let a = 0
    if (deep() > 0) {
      const wide = () => w && (E1.x - w.x) * w.nx + (E1.z - w.z) * w.nz > -0.3 - give                                 // となりの人との境を、ひじが越えない
      let lo = 0, hi = 0, best = 9, at = 0, ok = false; for (hi = 0.15; hi < 2.3; hi += 0.15) { swing(R, hi); if (wide()) break; const e = deep(); if (e < best) { best = e; at = hi } if (e <= 0) { ok = true; break } lo = hi }
      if (hi < 2.3 && (ok || best < 9)) { for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; swing(R, m); (ok ? deep() > 0 : !wide()) ? lo = m : hi = m } a = ok ? hi : lo } else a = at
      swing(R, a); worst = Math.max(worst, deep())
    }
    if (!a && up < 1e-4 && W1.distanceToSquared(W) < 1e-8) continue
    keep(A); keep(F); keep(H)
    turn(H, hq); if (up > 0) { a1.copy(M).sub(W); const l = a1.length(); a1.y = 0; const n = a1.length() / l; if (n > 0.3) { const tip = bones[PRE + s + 'HandThumb3']; if (tipOn = !!tip) TIP.setFromMatrixPosition(tip.matrixWorld).sub(W); a1.normalize(); b1.set(a1.z, 0, -a1.x); hq.premultiply(q0.setFromAxisAngle(b1, droop(l, Math.asin(clamp((M.y - W.y) / l, -1, 1)), Math.asin(clamp(up / l * 0.92, 0, 0.72)) * smooth((n - 0.3) / 0.4)))) } }   // 手首を上げた分、手を下へ向けて指先を布に残す
    turn(A, q1); turn(F, q2); a1.copy(E).sub(S).normalize(); b1.copy(E1).sub(S).normalize(); setWorld(A, q1.premultiply(q0.setFromUnitVectors(a1, b1)))
    a1.copy(W).sub(E).normalize(); b1.copy(W1).sub(E1).normalize(); setWorld(F, q2.premultiply(q0.setFromUnitVectors(a1, b1))); setWorld(H, hq)
  }
  return worst
}
