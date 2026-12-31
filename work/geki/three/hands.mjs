// 卓に座っている人(NOIR9-Rig)が、自分の右手でチップと札を掴んで投げる。動きの部品は thrower.mjs(試すページの「キャラ」と同じもの)。
//
//   chip  賭け(6枚まで): 手を伸ばして上から掴み、放る
//   push  賭け(7枚から): 手のひらで山の後ろを押し出す
//   card  降りる: 伏せた2枚を重ねて掴み、手首のスナップで捨て札置き場へ滑らせる
//
// 骨の計算は、見た目とは別の骨組み1つ(全員で使い回す)で行い、結果だけを人物の骨へ書く。待機の動き(mixer)の姿勢を土台にするので、終わると自然に戻る。
// 時刻はすべて now(ミリ秒)から計算する。コマが飛んでも「離す瞬間」は必ず通る。
import * as T from 'three'
import {CARD, CHIP, UNIT_PER_MM as U} from '../core/const.mjs'
import {clamp, lerp, smooth} from '../core/math.mjs'
import {pushWay} from '../core/push.mjs'
import {chipMove, LIFT} from '../moves.mjs'
import {fingerTable, GUEST_GRIP} from './grips.mjs'
import {FINGERS, LEFT, POLE, PRE, RIGHT, TABLE, Thrower} from './thrower.mjs'
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), DEG = Math.PI / 180, UP = V(0, 1, 0)
// 秒。掴む(reach)→ 振りかぶる → 離す(release)→ 戻る。相手を待たせないよう、試すページより短くしてある
export const HAND = {reach: 0.24, attach: 0.1, wind: 0.13, pre: 0.2, release: 0.27, follow: 0.36, settle: 0.48, back: 0.42}
export const RELEASE = HAND.reach + HAND.release                       // 動き始めから手を離すまで
export const PUSH_AT = 0.2                                             // 押し始めるまで
const OUT = [...RIGHT, ...LEFT, 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...FINGERS.flatMap(f => [1, 2, 3].map(i => 'RightHand' + f + i))]
export const side = (n, m) => m > 0 ? n : n.startsWith('Right') ? 'Left' + n.slice(5) : n.startsWith('Left') ? 'Right' + n.slice(4) : n, flip = q => { q.y *= -1; q.z *= -1; return q }
export const BOTH = [...new Set(OUT.flatMap(n => [n, side(n, -1)]))]
export const FREE = {fix: 0, pinch: 0, busy: 0}
const WALL = {Index: [12, 14, 8], Middle: [12, 14, 8], Ring: [14, 16, 10], Pinky: [18, 20, 12]}

export class TableHands {
  // unit: 人物の1mが卓の何単位か。card: 卓の札の幅(卓の単位)
  constructor({anim, unit, card = 0.78}) {
    const k = 1000 / unit, W = card * k; this.unit = unit; this.chipH = CHIP.H * U / unit; this.cardW = card
    this.th = new Thrower({anim, z: 0, size: {card: {W, L: W * CARD.L / CARD.W, T: 0.3}, chip: {D: CHIP.D * U * k, H: CHIP.H * U * k}}})
    // チップを挟む形は、枚数ごとに手袋の面から計算した数値(grips.mjs)。親指・人さし指・中指・薬指の腹が、束の横に触れる
    const h = CHIP.H * U * k / 1000; this.grips = GUEST_GRIP.map((g, n) => { if (!g) return null; const q = Q().set(...g.q), socket = {p: V(...g.p).add(V(0, -h * n / 2, 0).applyQuaternion(q)), q}, f = fingerTable(b => this.th.bind[b], g.f); return {fingers: f, pick: f, open: fingerTable(b => this.th.bind[b], g.o), socket, pickSocket: socket} })
    this.th.low = 0.5; this.th.still(); const g = this.th; this.wall = Object.fromEntries(Object.entries({...WALL}).flatMap(([n, f]) => g.finger('Right', n, f, 0)).concat(g.finger('Right', 'Thumb', [0, 8, 8], -20, -10)))
  }
  // ---- 卓 ⇔ 人物の座標 ----
  // m = -1 のときは左右を鏡に映して計算する(左手で掴むとき)
  frame(root, m = 1) { return {p: root.position.clone(), q: root.quaternion.clone(), i: root.quaternion.clone().invert(), m} }
  local(f, p) { return V(p.x - f.p.x, p.y || 0, p.z - f.p.z).applyQuaternion(f.i).multiplyScalar(1 / this.unit).multiply(V(f.m, 1, 1)).add(V(0, TABLE, 0)) }
  world(f, p) { const v = p.clone(); v.y -= TABLE; v.multiplyScalar(this.unit); v.x *= f.m; const y = v.y; v.applyQuaternion(f.q); v.x += f.p.x; v.z += f.p.z; v.y = y; return v }
  // 人物の今の骨を、計算用の骨組みへ写す
  take(bones, m = 1) { const b = this.th.b; for (const n of this.th.names) { const o = bones[PRE + side(n, m)]; if (o) { b[n].position.copy(o.position); b[n].quaternion.copy(o.quaternion); if (m < 0) { b[n].position.x *= -1; flip(b[n].quaternion) } } } this.th.root.updateMatrixWorld(true) }
  // 手首が target に届くように、上半身をひねって前へ倒す。返すのは {turn, lean}(度)
  bow(target, turn) { const th = this.th, s = th.save(), R = (th.arm.R.L1 + th.arm.R.L2) * 0.985; let lean = 0; for (; lean < 46; lean += 2) { th.load(s); th.spine(turn, lean); if (th.wp('RightArm').distanceTo(target) < R) break } th.load(s); return {turn, lean} }
  // 今の姿勢(計算用の骨組みに入っている)から、要所1つ分の右腕の角度を作る
  keyAt(pin, t, W, body, pole) { const th = this.th; th.load(pin); th.spine(body.turn, body.lean); const far = th.solveArm('R', W.p, W.q, pole); return {t, turn: body.turn, lean: body.lean, q: RIGHT.map(n => th.b[n].quaternion.clone()), far} }

  // ---- 始める ----
  // rig: {root, bones}。o: {kind, from:[{x,y,z,yaw}] 今ある場所, to:{x,z} 行き先, n 枚数}。始められないときは null
  start(rig, o, now) {
    const th = this.th, c = o.from.reduce((a, p) => a.add(V(p.x, p.y || 0, p.z)), V()).multiplyScalar(1 / o.from.length), a = {...o, t0: now}
    // 山が体の左にあるときは左手で掴む
    let f = this.frame(rig.root); if (o.kind !== 'card' && this.local(f, c).x > 0) f = this.frame(rig.root, -1)
    if (o.kind === 'chip') th.grip.chip = this.grips[clamp(o.from.length, 1, 6)]
    a.f = f; this.take(rig.bones, f.m); const pin = a.pin = th.save(); th.pin = pin
    try {
      if (o.kind === 'push') return this.startPush(a, c)
      // 掴む所
      let p, q; const kind = o.kind
      if (kind === 'chip') { a.n = o.from.length; const top = o.from.reduce((m, x) => x.y > m.y ? x : m); p = this.local(f, {x: top.x, y: 0, z: top.z}); p.y = TABLE + Math.max(top.y / this.unit + this.chipH * (1 - a.n / 2), this.chipH * a.n / 2); q = th.itemQ('chip', clamp(Math.atan2(p.x + 0.17, p.z) / DEG * 0.8, -20, 45)) }
      else { p = this.local(f, c); p.y = TABLE + 0.004; const d = V(Math.sin(o.from[0].yaw || 0), 0, Math.cos(o.from[0].yaw || 0)).applyQuaternion(f.i); let h = Math.atan2(d.x, d.z) / DEG; if (h < -90) h += 180; if (h > 90) h -= 180; q = th.itemQ('card', h) }
      a.grab = {p, q}; const W = th.wrist(kind, p, q, 'pickSocket'); W.p.y = Math.max(W.p.y, TABLE + 0.03); a.W = W
      const body = a.body = this.bow(W.p, clamp((p.x + 0.12) * 55, -14, 30))
      // 腕振り: 1つ目の要所を「掴んだ形」にし、あとは試すページの形。行き先の方へ体ごと向ける
      const style = o.style || (kind === 'chip' ? (a.n === 1 ? 'flick' : a.n >= 4 ? 'drop' : 'toss') : 'spin')
      const goal = this.local(f, o.to), M = HAND, S = th.swing(kind, M, style), k0 = this.keyAt(pin, 0, W, body, POLE.reach); let aim = 0, K, rel
      for (const k of S) { k.lean += body.lean * [0, 0.35, 0.5, 0.6, 0.6, 0.35][S.indexOf(k)]; if (kind === 'chip') k.p[1] -= 0.02; else k.p[1] += 0.03 }
      for (let i = 0; i < 5; i++) { K = th.keys(kind, aim, M, S); K[0] = k0; rel = this.swingAt(a, K, M.release); aim = clamp(aim + (Math.atan2(goal.x - rel.p.x, goal.z - rel.p.z) - aim) * 0.6, -1.1, 1.1) }
      a.style = style; a.K = K; a.rel = this.item(f, kind, rel); a.release = RELEASE; a.dur = M.reach + M.settle + M.back; a.sock = this.item(f, kind, {p, q}); return a
    } finally { th.pin = null }
  }
  swingAt(a, K, t) { const th = this.th, k = th.between(K, t); th.load(a.pin); th.spine(k.turn, k.lean); RIGHT.forEach((n, i) => th.b[n].quaternion.copy(k.q[i])); th.root.updateMatrixWorld(true); return th.socket(a.kind) }
  // 卓の座標での位置と向き
  item(f, kind, s) { return {p: this.world(f, s.p), q: f.q.clone().multiply(f.m < 0 ? flip(s.q.clone()) : s.q)} }
  startPush(a, c) {
    const f = a.f, C0 = this.local(f, {x: c.x, z: c.z}), C1 = this.local(f, a.to), d = C1.clone().sub(C0).setY(0), D = d.length() || 1; d.multiplyScalar(1 / D)
    const back = Math.max(...a.from.map(p => -this.local(f, {x: p.x, z: p.z}).sub(C0).dot(d))) + CHIP.D * U / 2 / this.unit
    const y = clamp(Math.max(...a.from.map(p => p.y)) / this.unit * 0.5, 0.03, 0.06), T2 = 0.5 + 0.12 * clamp(Math.hypot(a.to.x - c.x, a.to.z - c.z) / U / 500)
    // 手のひらを進む向きへ、指先は体の内側へ向けた「壁」の形
    const palm = d.clone(), fing = V(0.93, -0.12, 0).addScaledVector(palm, 0.25), Zb = palm.clone().negate(); fing.addScaledVector(Zb, -fing.dot(Zb)).normalize(); const q = Q().setFromRotationMatrix(new T.Matrix4().makeBasis(fing.clone().cross(Zb), fing, Zb))
    const run = a.run   // オールイン(geki/fall.mjs): 山と同じ速さで押して、急に止める
    a.way = s => { const w = run ? run.w(s) : pushWay(s, T2), e = run ? back : lerp(back, Math.min(back, 0.13), smooth(s / T2)); return C0.clone().addScaledVector(d, w * D - e - 0.022).addScaledVector(fing, -0.1).setY(TABLE + y + 0.012) }
    const last = run ? run.until : 0.62 * T2, far = a.way(last), near = a.way(0); this.th.load(a.pin); a.body = this.bow(near, clamp((C0.x + 0.12) * 50, -14, 26)); this.th.load(a.pin); a.body2 = this.bow(far, clamp((C1.x + 0.12) * 50, -18, 30)); a.body2.lean = Math.min(a.body2.lean, a.body.lean + 16)
    Object.assign(a, {hq: q, until: last, release: PUSH_AT + last, dur: PUSH_AT + last + HAND.back}); return a
  }

  // ---- 1コマ ----
  // 人物の骨(mixer が書いた待機の姿勢)に、手の動きを重ねる。終わったら false
  step(rig, a, now) {
    const t = (now - a.t0) / 1000, M = HAND; if (t < 0) return true
    if (a.kind !== 'push' && !a.held && t >= a.release) { this.pose(rig, a, a.release); a.held = {p: a.sock.p.clone(), q: a.sock.q.clone()} }       // 離す瞬間の手の場所を必ず1度計算する
    if (t >= a.dur) return false
    const backStart = a.kind === 'push' ? a.release : M.reach + M.settle
    const afterMix = a.after ? smooth((t - backStart) / M.back) : 0
    this.pose(rig, a, a.after ? Math.min(t, backStart) : t)
    const b = this.th.b, mix = a.before ? 1 - smooth(t / 0.2) : 0
    const list = a.after ? BOTH : OUT
    for (const n of list) {
      const k = side(n, a.f.m), o = rig.bones[PRE + k]; if (!o) continue
      if (OUT.includes(n)) { o.quaternion.copy(b[n].quaternion); if (a.f.m < 0) flip(o.quaternion) }
      if (mix > 0 && a.before[k]) o.quaternion.slerp(a.before[k], mix)
      if (afterMix > 0 && a.after.qMap[k]) o.quaternion.slerp(a.after.qMap[k], afterMix)
    }
    return true
  }
  // side の手の場所を変えられない度合い(0〜1)。木枠をよける時に使う(rail.mjs)。fix: 掴む・押す間、pinch: 指で挟んでいる間(押す時は、木枠に当たる分だけ手を上げてよい)、busy: 手をのばしている間(となりの人がよける)
  holding(a, side, now) { if (side !== (a.f.m < 0 ? 'Left' : 'Right')) return FREE; const t = (now - a.t0) / 1000, r = a.kind === 'push' ? PUSH_AT : HAND.reach, fix = smooth(t / r) * (1 - smooth((t - a.release) / HAND.back)); return {fix, pinch: a.kind === 'push' ? 0 : fix, busy: smooth(t / r * 2) * (1 - smooth((t - a.release - HAND.back * 0.5) / HAND.back))} }
  bones(rig) { return BOTH.flatMap(n => { const b = rig.bones[PRE + n]; return b ? [[b, b.quaternion.clone()]] : [] }) }
  now(rig) { return Object.fromEntries(BOTH.map(n => [n, rig.bones[PRE + n]?.quaternion.clone()])) }
  pose(rig, a, t) {
    const th = this.th, M = HAND; this.take(rig.bones, a.f.m); const L = {p: th.wp('LeftHand'), q: th.wq('LeftHand')}, home = {p: th.wp('RightHand'), q: th.wq('RightHand')}
    const fingers = (F, w) => { for (const n in F) th.b[n].quaternion.slerp(F[n], w) }, left = () => th.solveArm('L', L.p, L.q, V(0.85, -0.5, -0.3).normalize())
    if (a.kind === 'push') {
      const u = smooth(t / PUSH_AT), s = clamp(t - PUSH_AT, 0, a.until), w = a.after ? 1 : 1 - smooth((t - a.release) / M.back), k = smooth(s / a.until), W = a.way(s); if (t < PUSH_AT) W.y += Math.sin(u * Math.PI) * 0.05
      th.spine(lerp(a.body.turn, a.body2.turn, k) * u * w, lerp(a.body.lean, a.body2.lean, k) * u * w); left(); const p = home.p.clone().lerp(W, u); p.lerp(home.p, 1 - w); if (w < 1) p.y += Math.sin(w * Math.PI) * 0.05
      th.solveArm('R', p, home.q.clone().slerp(a.hq, Math.min(u, w)), POLE.chip, 1); fingers(this.wall, Math.min(u, w)); th.root.updateMatrixWorld(true); return
    }
    const G = a.kind === 'chip' ? th.grip.chip = this.grips[clamp(a.n, 1, 6)] : th.grip[a.kind]
    if (t < M.reach) {
      const u = smooth(t / M.reach); th.spine(a.body.turn * u, a.body.lean * u); left(); const p = home.p.clone().lerp(a.W.p, u); p.y += Math.sin(u * Math.PI) * 0.05; th.solveArm('R', p, home.q.clone().slerp(a.W.q, u), POLE.reach, 1)
      const open = 1 - smooth(t / M.reach * 1.6 - 0.6); for (const n in G.fingers) th.b[n].quaternion.slerp(G.pick[n].clone().slerp(G.open[n], open), u); th.root.updateMatrixWorld(true); return
    }
    const s = t - M.reach, w = a.after ? 1 : 1 - smooth((s - M.settle) / M.back), k = th.between(a.K, Math.min(s, M.settle)), pick = 1 - smooth(s / 0.13), open = smooth((s - M.release + 0.006) / 0.045)
    th.spine(k.turn * w, k.lean * w); RIGHT.forEach((n, i) => th.b[n].quaternion.slerp(k.q[i], w)); th.b.RightArm.updateMatrixWorld(true); left()
    for (const n in G.fingers) th.b[n].quaternion.slerp(G.fingers[n].clone().slerp(G.pick[n], pick).slerp(G.open[n], open), w)
    th.root.updateMatrixWorld(true); if (s <= M.release + 1e-6) a.sock = this.item(a.f, a.kind, th.socketMix(a.kind, 1 - pick))
  }
}
// ---- 手に持ったチップの動き。chipMove と同じ形 {dur, at(秒, 入れ物)} を返すので、table.js はそのまま描ける ----
const yq = ry => new T.Quaternion(0, Math.sin(ry / 2), 0, Math.cos(ry / 2)), put = (o, p, q) => { o.x = p.x; o.y = p.y; o.z = p.z; o.qx = q.x; o.qy = q.y; o.qz = q.z; o.qw = q.w; return o }
// a: start() の返したもの。i: 束の下から何枚目。from, to: 今の場所と行き先(チップの底)
export function handChip(a, i, from, to, ry, seed) {
  if (a.kind === 'push') { const m = chipMove('push', from, to, ry, seed, i); return {kind: 'hand', dur: PUSH_AT + m.dur, at: (t, o) => m.at(Math.max(0, t - PUSH_AT), o)} }
  // 束の中の場所(チップの底)。手の傾きに合わせて一緒に傾く
  const n = a.n, turn = yq(ry), src = V(from.x, from.y, from.z), H = CHIP.H * U
  const hold = s => { const up = V(0, 1, 0).applyQuaternion(s.q), lie = Q().setFromUnitVectors(UP, up).multiply(turn); return {p: s.p.clone().addScaledVector(up, (i - n / 2) * H), q: lie} }
  const go = letGo(a.rel.p, hold(a.rel), i, to, ry, seed, a.style), p0 = V(), q0 = Q()
  return {kind: 'hand', dur: a.release + go.dur, at(t, o) {
    const g = HAND.reach
    if (t < g - 0.02) return put(o, src, turn)
    if (t < a.release && !a.held) { const u = smooth((t - g + 0.02) / HAND.attach), s = hold(a.sock); return put(o, p0.copy(src).lerp(s.p, u), q0.copy(turn).slerp(s.q, u)) }
    return go.at(t - a.release, o, hold(a.held || a.rel))
  }}
}
// 手を離れたチップ1枚。c: 束の真ん中、s: 離す瞬間のそのチップの場所(底)と向き、i: 下から何枚目。
// 計算した道すじ(moves.mjs)へ、手の中の場所と向きからなめらかに移る。at(離してからの秒, 入れ物)
export function letGo(c, s, i, to, ry, seed, style = null) {
  const bias = style === 'flick' ? 0.18 : style === 'drop' ? -0.14 : 0
  const high = clamp((c.y - to.y) / (80 * U) + bias, 0.18, 0.85), m = chipMove('toss', {x: c.x, y: c.y, z: c.z}, to, ry, seed, 0, high), slow = 1 + 0.07 * i, start = m.at(LIFT, {}), p0 = V(), q0 = Q(), q1 = Q()
  return {dur: (m.dur - LIFT) * slow, at(d, o, h = s) {
    d = Math.max(0, d); const e = Math.exp(-d * 13) * (1 - smooth((d / ((m.land - LIFT) * slow) - .65) / .35)); m.at(LIFT + d / slow, o); if (e < 0.004) return o
    q0.set(o.qx, o.qy, o.qz, o.qw).slerp(q1.copy(h.q), e); return put(o, p0.set(o.x + (h.p.x - start.x) * e, Math.max(o.y + (h.p.y - start.y) * e, 0), o.z + (h.p.z - start.z) * e), q0)
  }}
}
// 降りるとき: 伏せた2枚を手の中で重ねて持つ。cards: 今の札の位置と向き(cards.js の形)。どちらの面も裏の絵なので、手に持っても表は出ない
export function foldHold(a, cards) {
  const G = HAND.reach, fan = [-0.05, 0.06], rel = cards.map((c, i) => Q().setFromAxisAngle(V(0, 0, 1), fan[i % 2])), y = V(0, 1, 0).applyQuaternion(a.rel.q), p0 = V(), q0 = Q()
  return {yaw: Math.atan2(y.x, y.z), at(i, t, p, q) {
    const c = cards[i]; if (t < G - 0.02 && !a.held) { p.copy(c.p); q.copy(c.q); return }
    const s = a.held || a.sock, u = smooth((t - G + 0.02) / HAND.attach); q0.copy(s.q).multiply(rel[i]); p0.copy(s.p).addScaledVector(V(0, 0, -1).applyQuaternion(q0), 0.012 * i + 0.006); p.copy(c.p).lerp(p0, u); q.copy(c.q).slerp(q0, u); p.y = Math.max(p.y, 0.012)
  }}
}
