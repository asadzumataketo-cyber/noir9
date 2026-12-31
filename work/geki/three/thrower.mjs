// キャラが自分の右手で、札とチップを掴んで投げる。本人のUnity版(CharacterCardThrower / ThrowableCasinoItem)を Three.js 用に作り直したもの。
//   TwoBoneIKConstraint → solveArm()。weight を 0→1→0 で補間し、下がったあとは骨の動き(keys から作った腕振り)が主導権を持つ
//   HandSocket          → this.grip[kind].socket(札用・チップ用の位置と向き)。Rigidbody の Kinematic → item.held
//   OnThrowReleaseEvent → 腕振りの REL 秒で release()。ThrowProfile / CardAerodynamics → core/flight.mjs
// 骨の計算は、見た目とは別の骨組み(メートル、キャラの足もとが原点、+z が正面)で行い、最後に写す。
import * as T from 'three'
import {CARD, CHIP, DEG} from '../core/const.mjs'
import {clamp, lerp, smooth} from '../core/math.mjs'
import {aimAt, fly, place, PROFILES, profileOf} from '../core/flight.mjs'
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)
const rot = (axis, deg) => Q().setFromAxisAngle(axis, deg * DEG), basis = (x, y, z) => Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
const PRE = 'mixamorig', FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'], RIGHT = ['RightArm', 'RightForeArm', 'RightHand'], LEFT = ['LeftArm', 'LeftForeArm', 'LeftHand'], SPINE = ['Spine1', 'Spine2', 'Neck', 'Head']
export const TABLE = 0.744
export const TIMING = {reach: 0.24, fade: 0.15, attach: 0.07, wind: 0.23, pre: 0.31, release: 0.4, follow: 0.5, settle: 0.66, back: 0.55}

export {RIGHT, LEFT, SPINE, FINGERS, PRE}
export class Thrower {
  constructor({anim, z = -600, size = {card: CARD, chip: CHIP}, profiles = PROFILES, onGrab = () => {}, onThrow = () => {}, onImpact = () => {}}) {
    Object.assign(this, {profiles, onGrab, onThrow, onImpact, size, z0: z, pin: null, low: 0}); this.root = anim.scene.clone(true); this.b = {}; this.root.traverse(o => { if (o.name.startsWith(PRE)) this.b[o.name.slice(PRE.length)] = o })
    this.names = Object.keys(this.b); this.root.updateMatrixWorld(true); { const H = this.b.RightHand.matrixWorld.clone().invert(); this.joints = Object.fromEntries(FINGERS.map(f => [f, [1, 2, 3, 4].map(i => this.wp('RightHand' + f + i).applyMatrix4(H))])) } const clip = anim.animations.find(a => a.name === 'Idle'); this.idle = {dur: clip.duration, tracks: clip.tracks.map(t => { const [n, k] = t.name.split('.'); return [this.root.getObjectByName(n), k, t.createInterpolant()] }).filter(t => t[0]?.[t[1]]?.fromArray)}; this.root.updateMatrixWorld(true)
    this.bind = Object.fromEntries(this.names.map(n => [n, this.b[n].quaternion.clone()])); this.arm = {R: this.measure(RIGHT), L: this.measure(LEFT)}
    this.grip = {card: this.makeGrip('card'), chip: this.makeGrip('chip')}
    this.clock = 0; this.phase = 'idle'; this.t = 0; this.held = null; this.flights = []; this.ik = 0; this.sock = V(); this.update(0)
  }
  // ---- 骨の下ごしらえ ----
  measure([a, f, h]) {
    const A = this.wp(a), F = this.wp(f), H = this.wp(h), y1 = F.clone().sub(A), y2 = H.clone().sub(F), n = y1.clone().cross(y2).normalize(), L1 = y1.length(), L2 = y2.length()
    const inv = (y, bone) => { y = y.clone().normalize(); return basis(n.clone().cross(y).negate().normalize(), y, n).invert().multiply(this.wq(bone)) }
    return {L1, L2, up: inv(y1, a), fore: inv(y2, f)}
  }
  wp(n) { return this.b[n].getWorldPosition(V()) } wq(n) { return this.b[n].getWorldQuaternion(Q()) }
  setWorld(n, q) { const b = this.b[n]; b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q)); b.updateMatrixWorld(true) }
  // 指: 手の横の軸(x)まわりに曲げる角度(度)を、付け根・まん中・先の順に。spread は開き、twist はねじり
  turns([f1, f2, f3], spread = 0, twist = 0) { return [rot(Z, spread).multiply(rot(X, -f1)).multiply(rot(Y, twist)), rot(X, -f2), rot(X, -f3)] }
  finger(side, name, f, spread, twist) { let P = Q(); return this.turns(f, spread, twist).map((r, i) => { const n = side + 'Hand' + name + (i + 1), l = P.clone().invert().multiply(r).multiply(P).multiply(this.bind[n]); P = P.multiply(this.bind[n]); return [n, l] }) }
  tip(name, f, spread, twist) { // 手の座標で、指の腹の位置と、腹の向き
    const J = this.joints[name], R = Q(), p = J[0].clone(), T3 = this.turns(f, spread, twist); let j3
    for (let i = 0; i < 3; i++) { R.multiply(T3[i]); if (i === 2) j3 = p.clone(); p.add(J[i + 1].clone().sub(J[i]).applyQuaternion(R)) }
    const y = J[3].clone().sub(J[2]).normalize(), up = name === 'Thumb' ? V(-0.55, 0, 0.83) : Z.clone(), n = up.addScaledVector(y, -up.dot(y)).normalize().negate().applyQuaternion(R); return {p: j3.lerp(p, 0.6).addScaledVector(n, name === 'Thumb' ? 0.0085 : 0.0072), n}
  }
  // 指を曲げたときの関節の位置(手の座標)
  bent(name, f, spread, twist) { const J = this.joints[name], R = Q(), p = J[0].clone(), out = [p.clone()]; this.turns(f, spread, twist).forEach((r, i) => { R.multiply(r); p.add(J[i + 1].clone().sub(J[i]).applyQuaternion(R)); out.push(p.clone()) }); return out }
  solve(v, cost, lim) { let c = cost(v); for (let r = 0; r < 4; r++) for (let s = 24; s > 0.05; s *= 0.75) for (let k = 0; k < 5; k++) for (let i = 0; i < v.length; i++) for (const d of [s, -s]) { const u = [...v]; u[i] = clamp(u[i] + d, ...lim[i]); const e = cost(u); if (e < c) { v = u; c = e } } return [v, c] }
  // 指ポーズ(GrabType 1 = 札、2 = チップ)と HandSocket。親指は、挟む相手と向かい合う角度を計算で探す
  //   札: 拾うときは指先で上から。投げるときは、親指を上、曲げた人さし指を下にして札を挟む(手首のスナップで水平に回る持ち方)
  //   チップ: 上から、親指と人さし指・中指でふちを挟む
  makeGrip(kind) {
    const T5 = [[-35, 60], [-5, 55], [-5, 65], [-50, 60], [-95, 95]], ease = (v, w = 0.06) => v.reduce((c, x) => c + (x / 60) ** 2 * w, 0), set = (F, th, sp = {}) => { const L = {Thumb: this.finger('Right', 'Thumb', th.slice(0, 3), th[3], th[4])}; for (const k in F) L[k] = this.finger('Right', k, F[k], sp[k]); return Object.fromEntries(Object.values(L).flat()) }, fan = {Index: 3, Ring: -3, Pinky: -6}
    if (kind === 'chip') {
      const gap = this.size.chip.D / 1000 - 0.001, lim = [[10, 60], [15, 70], [5, 40], ...T5], want = [28, 42, 18], read = v => { const a = this.tip('Index', v.slice(0, 3)), b = this.tip('Middle', v.slice(0, 3)), t = this.tip('Thumb', v.slice(3, 6), v[6], v[7]); return {t, m: a.p.lerp(b.p, 0.5), n: a.n.add(b.n).normalize()} }
      const [v, c] = this.solve([...want, 20, 15, 20, 10, -20], v => { const {t, m, n} = read(v), d = t.p.clone().sub(m), l = d.length(); d.normalize(); return ((l - gap) * 700) ** 2 + (1 - d.dot(n)) * 4 + (1 + t.n.dot(d)) * 3 + ease(v.map((x, i) => x - (want[i] ?? 0))) }, lim), {t, m} = read(v)
      const f = m.clone().sub(t.p).normalize(), u = V(0, -0.8, 0.6), up = u.addScaledVector(f, -u.dot(f)).normalize(), S = {p: m.clone().lerp(t.p, 0.5), q: basis(up.clone().cross(f), up, f)}, F = w => ({Index: v.slice(0, 3).map(x => x * w), Middle: v.slice(0, 3).map(x => x * w), Ring: [48 * w, 58 * w, 28 * w], Pinky: [52 * w, 60 * w, 30 * w]})
      const fingers = set(F(1), v.slice(3)); return {fingers, pick: fingers, open: set(F(0.62), [v[3] - 12, v[4] - 8, v[5] - 10, v[6] + 14, v[7] * 0.8], fan), socket: S, pickSocket: S, cost: c, v}
    }
    const F = {Index: [38, 58, 30], Middle: [48, 62, 34], Ring: [55, 66, 36], Pinky: [58, 66, 36]}, J = this.bent('Index', F.Index), m = J[1].clone().lerp(J[2], 0.6).add(V(-0.0078, 0, 0)), goal = m.clone().add(V(-0.0012, 0.002, 0))
    const [v, c] = this.solve([10, 15, 20, 0, -40], v => { const t = this.tip('Thumb', v.slice(0, 3), v[3], v[4]); return t.p.clone().sub(goal).lengthSq() * 4e5 + (1 - t.n.x) * 6 + ease(v) }, T5)
    const long = this.size.card.L / 2000, up = V(-1, 0, 0), f = V(0, 0.75, -0.66).normalize(), P = {Index: [24, 22, 10], Middle: [22, 22, 10], Ring: [28, 26, 14], Pinky: [32, 30, 16]}, e = this.bent('Index', P.Index)[3].lerp(this.bent('Middle', P.Middle)[3], 0.5), pu = V(0, -0.34, 0.94), pf = V(0, 0.94, 0.34), sock = (up, f, p) => ({p, q: basis(f.clone().cross(up.clone().negate()), f, up.clone().negate())})
    return {fingers: set(F, v), pick: set(P, [14, 14, 16, -6, -20], fan), open: set({Index: [8, 14, 6], Middle: [10, 16, 8], Ring: [18, 22, 10], Pinky: [22, 26, 12]}, [v[0] - 10, v[1] - 10, v[2] - 14, v[3] + 16, v[4] * 0.7], fan), socket: sock(up, f, m.clone().addScaledVector(f, long - 0.0235)), pickSocket: sock(pu, pf, e.clone().addScaledVector(pu, -0.0065).addScaledVector(pf, long - 0.0565)), cost: c, v}
  }
  // ---- 腕のIK(2本の骨)。weight は 0 = 動きのまま、1 = 目標にぴったり ----
  solveArm(side, target, hand, pole, weight = 1) {
    const [a, f, h] = side === 'R' ? RIGHT : LEFT, m = this.arm[side], was = [a, f, h].map(n => this.b[n].quaternion.clone()), S = this.wp(a), d = target.clone().sub(S), D = clamp(d.length(), Math.abs(m.L1 - m.L2) + 1e-3, m.L1 + m.L2 - 2e-3); d.normalize()
    const k = clamp((m.L1 ** 2 + D * D - m.L2 ** 2) / (2 * m.L1 * D), -1, 1), side0 = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), E = S.clone().addScaledVector(d, m.L1 * k).addScaledVector(side0, m.L1 * Math.sqrt(1 - k * k)), W = S.clone().addScaledVector(d, D)
    const y1 = E.clone().sub(S).normalize(), y2 = W.clone().sub(E).normalize(), n = y1.clone().cross(y2).normalize(), bs = y => basis(n.clone().cross(y).negate().normalize(), y, n)
    this.setWorld(a, bs(y1).multiply(m.up)); let F = bs(y2).multiply(m.fore)
    // 手首のねじれは、7割を前腕に受け持たせる(袖口がねじ切れて見えないように)
    const rel = F.clone().invert().multiply(hand).multiply(this.bind[h].clone().invert()), tw = 2 * Math.atan2(rel.y, rel.w), w = MID + ((tw - MID + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; this.tw = w / DEG
    F = F.multiply(Q().setFromAxisAngle(Y, w * 0.68)); this.setWorld(f, F); this.setWorld(h, hand)
    if (weight < 1) { [a, f, h].forEach((name, i) => this.b[name].quaternion.copy(was[i].slerp(this.b[name].quaternion, weight))); this.b[a].updateMatrixWorld(true) }
    return D >= m.L1 + m.L2 - 3e-3
  }
  // 物の位置と向き(キャラの座標)から、手首の位置と向き
  wrist(kind, p, q, name = 'socket') { const s = this.grip[kind][name], H = q.clone().multiply(s.q.clone().invert()); return {p: p.clone().sub(s.p.clone().applyQuaternion(H)), q: H} }
  // heading(0 = 正面、正 = キャラの左)、nose 先を上げる、bank 親指側を上げる(度)
  itemQ(kind, heading, nose = 0, bank = 0) { const q = rot(Y, heading).multiply(rot(X, -nose)).multiply(rot(Z, bank)); return kind === 'card' ? q.multiply(basis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0))) : q }
  toLocal(o) { return {p: V(o.x / 1000, o.y / 1000 + TABLE, (o.z - this.z0) / 1000), q: new T.Quaternion(o.qx, o.qy, o.qz, o.qw)} }
  toWorld(p, q, o) { o.x = p.x * 1000; o.y = (p.y - TABLE) * 1000; o.z = p.z * 1000 + this.z0; o.qx = q.x; o.qy = q.y; o.qz = q.z; o.qw = q.w; return o }
  // 投げる計算で使う形(向き yaw と傾き tx, tz)へ直す
  split(kind, p, q) { const n = (kind === 'card' ? V(0, 0, -1) : V(0, 1, 0)).applyQuaternion(q), a = Math.acos(clamp(n.y, -1, 1)), l = Math.hypot(n.x, n.z) || 1, tx = n.z / l * a, tz = -n.x / l * a, d = (kind === 'card' ? V(0, 1, 0) : V(1, 0, 0)).applyQuaternion(q.clone().premultiply(Q().setFromAxisAngle(V(tx, 0, tz).normalize(), a).invert())); return {x: p.x * 1000, y: (p.y - TABLE) * 1000, z: p.z * 1000 + this.z0, yaw: kind === 'card' ? Math.atan2(-d.x, -d.z) : Math.atan2(-d.z, d.x), tx, tz} }
  // ---- 腕振り: 要所の形(物の場所・向き・上半身)を先に骨の角度へ直し、なめらかにつなぐ ----
  keys(kind, aim, M = TIMING, K = this.swing(kind, M)) {
    this.still(); const S = this.wp('RightArm')
    return K.map(k => {
      const a = aim * (k.a || 0), p = V(...k.p).sub(S).applyAxisAngle(Y, a * 0.75).add(S), w = {p, q: this.wrist(kind, V(), this.itemQ(kind, k.h + (kind === 'card' ? 41 : 0) + a / DEG, k.nose, k.bank)).q}; this.still(); this.spine(k.turn + a / DEG * 0.25, k.lean); const far = this.solveArm('R', w.p, w.q, POLE[kind])
      return {t: k.t, turn: k.turn + a / DEG * 0.25, lean: k.lean, q: RIGHT.map(n => this.b[n].quaternion.clone()), far}
    })
  }
  swing(kind, M, style = null) {
    // p 手首の場所、h 手の向き(0 = 正面、正 = 内側へ)、nose・bank 物の傾き、turn・lean 上半身、a 狙いの向きをどれだけ足すか
    if (kind === 'card') {
      if (style === 'slide') return [ // 低い位置からスッと滑らせるクールなスライド投げ
        {t: 0, p: [-0.17, 0.87, 0.33], h: 24, nose: 2, bank: 0, turn: 0, lean: 2},
        {t: M.wind, p: [-0.10, 0.865, 0.28], h: 52, nose: 1, bank: 2, turn: 7, lean: 2, a: 0.3},
        {t: M.pre, p: [-0.12, 0.86, 0.34], h: 36, nose: 2, bank: 1, turn: 1, lean: 5, a: 0.7},
        {t: M.release, p: [-0.175, 0.855, 0.43], h: 6, nose: 2, bank: 0, turn: -4, lean: 8, a: 1},
        {t: M.follow, p: [-0.215, 0.86, 0.445], h: -12, nose: -2, bank: -2, turn: -6, lean: 8, a: 1},
        {t: M.settle, p: [-0.22, 0.865, 0.40], h: -6, nose: -4, bank: -1, turn: -4, lean: 4, a: 0.7},
      ]
      if (style === 'muck2') return [ // 2枚重ねてやや上からキレよく弾き出すマック投げ
        {t: 0, p: [-0.17, 0.91, 0.33], h: 40, nose: 5, bank: 2, turn: 0, lean: 0},
        {t: M.wind, p: [-0.02, 0.955, 0.255], h: 94, nose: 4, bank: 7, turn: 15, lean: -1, a: 0.3},
        {t: M.pre, p: [-0.06, 0.925, 0.32], h: 74, nose: 6, bank: 4, turn: 3, lean: 7, a: 0.65},
        {t: M.release, p: [-0.165, 0.895, 0.42], h: 14, nose: 7, bank: -2, turn: -8, lean: 12, a: 1},
        {t: M.follow, p: [-0.28, 0.885, 0.39], h: -32, nose: -6, bank: -8, turn: -14, lean: 11, a: 1},
        {t: M.settle, p: [-0.27, 0.88, 0.37], h: -16, nose: -10, bank: -4, turn: -9, lean: 6, a: 0.7},
      ]
      return [ // spin(既定): 手首スナップの水平スピン投げ
        {t: 0, p: [-0.17, 0.90, 0.33], h: 35, nose: 4, bank: 0, turn: 0, lean: 0}, {t: M.wind, p: [-0.035, 0.935, 0.265], h: 88, nose: 2, bank: 4, turn: 13, lean: -2, a: 0.3},
        {t: M.pre, p: [-0.055, 0.915, 0.315], h: 72, nose: 4, bank: 2, turn: 2, lean: 5, a: 0.6}, {t: M.release, p: [-0.165, 0.905, 0.405], h: 12, nose: 6, bank: 0, turn: -7, lean: 9, a: 1},
        {t: M.follow, p: [-0.265, 0.905, 0.385], h: -26, nose: -4, bank: -6, turn: -12, lean: 9, a: 1}, {t: M.settle, p: [-0.27, 0.885, 0.37], h: -15, nose: -10, bank: -4, turn: -8, lean: 5, a: 0.7},
      ]
    }
    if (style === 'flick') return [ // 1枚フリック投げ: 手首を鋭く返して軽く弾き上げる
      {t: 0, p: [-0.17, 0.92, 0.33], h: 10, nose: -6, bank: 0, turn: 0, lean: 0},
      {t: M.wind, p: [-0.145, 0.945, 0.275], h: 20, nose: -34, bank: 4, turn: 5, lean: -2, a: 0.35},
      {t: M.pre, p: [-0.16, 0.92, 0.34], h: 12, nose: -26, bank: 2, turn: 0, lean: 3, a: 0.8},
      {t: M.release, p: [-0.17, 0.96, 0.415], h: 0, nose: 18, bank: -2, turn: -4, lean: 6, a: 1},
      {t: M.follow, p: [-0.175, 1.005, 0.425], h: -8, nose: 56, bank: -4, turn: -7, lean: 7, a: 1},
      {t: M.settle, p: [-0.18, 0.94, 0.395], h: -2, nose: 16, bank: 0, turn: -4, lean: 4, a: 0.7},
    ]
    if (style === 'drop') return [ // 複数枚の重厚な投げ込み: 高めに構えてしっかり落とす
      {t: 0, p: [-0.17, 0.94, 0.33], h: 6, nose: 0, bank: 0, turn: 0, lean: 0},
      {t: M.wind, p: [-0.15, 1.01, 0.26], h: 12, nose: -18, bank: 0, turn: 9, lean: -4, a: 0.4},
      {t: M.pre, p: [-0.165, 0.975, 0.345], h: 8, nose: -12, bank: 0, turn: 1, lean: 6, a: 0.8},
      {t: M.release, p: [-0.17, 0.94, 0.42], h: 2, nose: 6, bank: 0, turn: -6, lean: 11, a: 1},
      {t: M.follow, p: [-0.175, 0.92, 0.435], h: -2, nose: 24, bank: 0, turn: -9, lean: 11, a: 1},
      {t: M.settle, p: [-0.18, 0.92, 0.40], h: 0, nose: 10, bank: 0, turn: -6, lean: 6, a: 0.7},
    ]
    return [ // toss(既定): 自然な指先トス
      {t: 0, p: [-0.17, 0.935, 0.33], h: 8, nose: 0, bank: 0, turn: 0, lean: 0}, {t: M.wind, p: [-0.155, 0.975, 0.265], h: 14, nose: -26, bank: 0, turn: 7, lean: -3, a: 0.4},
      {t: M.pre, p: [-0.165, 0.935, 0.335], h: 10, nose: -20, bank: 0, turn: 0, lean: 4, a: 0.8}, {t: M.release, p: [-0.17, 0.95, 0.405], h: 2, nose: 10, bank: 0, turn: -5, lean: 8, a: 1},
      {t: M.follow, p: [-0.172, 0.975, 0.42], h: -4, nose: 42, bank: 0, turn: -8, lean: 9, a: 1}, {t: M.settle, p: [-0.18, 0.93, 0.40], h: 0, nose: 12, bank: 0, turn: -5, lean: 5, a: 0.7},
    ]
  }
  rest(t) { for (const n of this.names) this.b[n].quaternion.copy(this.bind[n]); for (const [o, k, f] of this.idle.tracks) o[k].fromArray(f.evaluate(t % this.idle.dur)) }
  still() { if (this.pin) return this.load(this.pin); this.rest(0); this.root.updateMatrixWorld(true) }
  // low: 腰に近い背骨に受け持たせる割合(卓では遠くへ手を伸ばすので、腰から倒す)
  spine(turn, lean) { const k = (1 - this.low) / 2; for (const [n, w] of [['Spine', this.low], ['Spine1', k], ['Spine2', k]]) if (w) this.b[n].quaternion.multiply(rot(Y, turn * w).multiply(rot(X, lean * w))); this.b.Neck.quaternion.multiply(rot(Y, -turn * 0.45).multiply(rot(X, -lean * 0.3))); this.b.Head.quaternion.multiply(rot(Y, -turn * 0.45).multiply(rot(X, -lean * 0.3))); this.b[this.low ? 'Spine' : 'Spine1'].updateMatrixWorld(true) }
  // 要所と要所の間(3次のなめらかな線)
  between(K, t) {
    let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++
    const a = K[i], b = K[i + 1], p = K[i - 1] || a, n = K[i + 2] || b, h = b.t - a.t, u = clamp((t - a.t) / h), u2 = u * u, u3 = u2 * u, c = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2]
    const mix = (x0, x1, x2, x3) => { const m1 = p === a ? 0 : (x2 - x0) / (b.t - p.t) * h, m2 = n === b ? 0 : (x3 - x1) / (n.t - a.t) * h; return c[0] * x1 + c[1] * m1 + c[2] * x2 + c[3] * m2 }
    const same = (q, r) => q.dot(r) < 0 ? [-q.x, -q.y, -q.z, -q.w] : [q.x, q.y, q.z, q.w]
    return {turn: mix(p.turn, a.turn, b.turn, n.turn), lean: mix(p.lean, a.lean, b.lean, n.lean), q: a.q.map((q, j) => { const A = [q.x, q.y, q.z, q.w], P = same(p.q[j], q), B = same(b.q[j], q), N = same(n.q[j], q); return new T.Quaternion(...A.map((_, k) => mix(P[k], A[k], B[k], N[k]))).normalize() })}
  }
  // ---- 操作 ----
  startGrab(item) { if (this.phase !== 'idle' && this.phase !== 'back' || this.held) return false; this.item = item; this.phase = 'reach'; this.t = 0; this.K = this.keys(item.kind, 0, TIMING, this.swing(item.kind, TIMING, item.style)); this.layer0 = this.layer || 0; return true }
  // 狙いを決めて、道すじ(予測線)を計算する。投げる前なら何度でもよい
  plan(kind, target, seed = 1, floor = 0, style = null) {
    const save = this.save(), R = TIMING.release, S0 = this.swing(kind, TIMING, style); let aim = 0, K, a
    const at = s => { const k = this.between(K, s); this.still(); this.spine(k.turn, k.lean); RIGHT.forEach((n, j) => this.b[n].quaternion.copy(k.q[j])); this.b.RightArm.updateMatrixWorld(true); return this.socket(kind) }
    // 腕を狙いの向きへ回すと手の場所も動くので、何度か合わせ直す
    for (let i = 0; i < 6; i++) { K = this.keys(kind, aim, TIMING, S0); a = at(R); const want = Math.atan2(target[0] - a.p.x * 1000, target[1] - a.p.z * 1000 - this.z0); aim = clamp(aim + (want - aim) * 0.6, -0.7, 0.7) }
    const b = at(R - 0.004), v = a.p.clone().sub(b.p).multiplyScalar(1000 / 0.004), st = this.split(kind, a.p, a.q), f = aimAt(profileOf(this.profiles, kind, style), st, target, [v.x, v.y, v.z], seed, floor); f.start = st; f.handSpeed = v.length() / 1000
    this.load(save); return {kind, style, K, flight: f, target, seed}
  }
  throwAt(plan) { if (this.phase !== 'hold' || !this.held || plan.kind !== this.held.kind) return false; this.K = plan.K; this.go = plan; this.phase = 'throw'; this.t = 0; return true }
  socket(kind) { const s = this.grip[kind].socket, q = this.wq('RightHand'); return {p: this.wp('RightHand').add(s.p.clone().applyQuaternion(q)), q: q.multiply(s.q)} }
  // 札は、拾ったときの持ち方から、投げる持ち方へ、手の中で持ちかえる
  socketMix(kind, u) { const G = this.grip[kind], q = this.wq('RightHand'), p = G.pickSocket.p.clone().lerp(G.socket.p, u), r = G.pickSocket.q.clone().slerp(G.socket.q, u); return {p: this.wp('RightHand').add(p.applyQuaternion(q)), q: q.multiply(r)} }
  save() { return this.names.map(n => [this.b[n].position.clone(), this.b[n].quaternion.clone()]) } load(s) { this.names.forEach((n, i) => { this.b[n].position.copy(s[i][0]); this.b[n].quaternion.copy(s[i][1]) }); this.root.updateMatrixWorld(true) }
  // 投げる動きの「離す瞬間」。コマが飛んでも必ずここを通り、遅れた分(late 秒)だけ先へ進めて放す(OnThrowReleaseEvent)
  release(late = 0) { const it = this.held, f = this.go.flight, k = this.socket(it.kind); this.held = null; it.state = 'fly'; it.flight = f; it.t = late; it.hit = 0; const s = f.start; it.off = [k.p.x * 1000 - s.x, (k.p.y - TABLE) * 1000 - s.y, k.p.z * 1000 + this.z0 - s.z]; this.flights.push(it); this.onThrow(it.kind, f.speed, s.x) }
  // ---- 1コマ ----
  update(dt) {
    const M = TIMING; this.clock += dt; this.t += dt
    if (this.phase === 'reach' && this.t >= M.reach) { this.t -= M.reach; this.phase = 'hold'; const it = this.item; this.held = it; it.state = 'held'; it.from = {...it.o}; this.onGrab(it.kind, it.o.x) }
    for (const it of this.flights) it.t += dt
    if (this.phase === 'throw' && this.held && this.t >= M.release) { this.pose(M.release); this.carry(); this.release(this.t - M.release) }
    if (this.phase === 'throw' && this.t >= M.settle) { this.t -= M.settle; this.phase = 'back' }
    if (this.phase === 'back' && this.t >= M.back) { this.phase = 'idle'; this.K = null }
    this.pose(this.t); if (this.held) this.carry()
    for (const it of this.flights) { const f = it.flight, e = Math.exp(-it.t * 30); f.at(it.t, it.o); it.o.x += it.off[0] * e; it.o.y += it.off[1] * e; it.o.z += it.off[2] * e; while (it.hit < f.hits.length && it.t >= f.hits[it.hit].t) { const h = f.hits[it.hit++]; this.onImpact(it.kind, h.speed, h.x) } if (it.t >= f.dur) it.state = 'rest' }
    this.flights = this.flights.filter(i => i.state === 'fly')
  }
  carry() { const it = this.held, k = this.phase === 'hold' ? this.socketMix(it.kind, smooth(this.t / 0.22)) : this.socket(it.kind); const u = this.phase === 'hold' ? smooth(this.t / TIMING.attach) : 1; this.toWorld(k.p, k.q, it.o); if (u < 1) { const a = it.from, q = new T.Quaternion(a.qx, a.qy, a.qz, a.qw), r = new T.Quaternion(it.o.qx, it.o.qy, it.o.qz, it.o.qw); q.slerp(r, u); for (const c of 'xyz') it.o[c] = lerp(a[c], it.o[c], u); [it.o.qx, it.o.qy, it.o.qz, it.o.qw] = [q.x, q.y, q.z, q.w] } }
  pose(t) {
    const M = TIMING, ph = this.phase; this.rest(this.clock); this.root.updateMatrixWorld(true)
    const L = {p: this.wp('LeftHand'), q: this.wq('LeftHand')}, home = {p: this.wp('RightHand'), q: this.wq('RightHand')}
    // 腕振りの層: 掴んだら 1、投げ終わったら 0 へ
    let w = 0, k = null, g = 0, open = 0, ik = 0, pick = 0; const kind = (this.held || this.item)?.kind
    if (ph === 'hold') { w = 1; k = this.K[0]; g = 1; ik = 1 - smooth(t / M.fade); pick = 1 - smooth(t / 0.2) }
    if (ph === 'throw') { w = 1; k = this.between(this.K, t); g = 1; open = smooth((t - M.release + 0.006) / 0.045) }
    if (ph === 'back') { w = 1 - smooth(t / M.back); k = this.K.at(-1); g = w; open = 1 }
    if (ph === 'reach') { g = smooth(t / M.reach); pick = 1; open = 1 - smooth(t / M.reach * 1.6 - 0.6); ik = smooth(t / M.reach) }
    this.layer = w; this.ik = ik
    if (k) { this.spine(k.turn * w, k.lean * w); RIGHT.forEach((n, i) => this.b[n].quaternion.slerp(k.q[i], w)); this.b.RightArm.updateMatrixWorld(true); this.solveArm('L', L.p, L.q, LPOLE) }
    if (ik > 0) { // 物へ手を伸ばす。物が動いても追いかける
      const it = this.item, a = this.toLocal(ph === 'hold' ? it.from : it.o), u = ph === 'reach' ? smooth(t / M.reach) : 1; a.p.y += 0.003
      const q = this.grabQ(it.kind, a), W = this.wrist(it.kind, a.p, q, 'pickSocket'), p = home.p.clone().lerp(W.p, u); p.y += Math.sin(u * Math.PI) * 0.045; this.solveArm('R', p, home.q.clone().slerp(W.q, u), POLE.reach, ik)
    }
    if (g > 0) { const G = this.grip[kind]; for (const n in G.fingers) this.b[n].quaternion.slerp(G.fingers[n].clone().slerp(G.pick[n], pick).slerp(G.open[n], open), g) }
    this.root.updateMatrixWorld(true)
  }
  // 掴むときの物の向き: 物の置き方に合わせ、手が自然に届く向き(裏返しの持ち方にならない側)を選ぶ
  grabQ(kind, a) { const s = this.split(kind, a.p, a.q); if (kind === 'chip') return this.itemQ('chip', 14); let h = (s.yaw / DEG + 180 + 540) % 360 - 180; if (h < -90) h += 180; if (h > 90) h -= 180; return this.itemQ('card', h) }
  copyTo(map) { for (const n of this.names) { const b = map[PRE + n]; if (b) { b.position.copy(this.b[n].position); b.quaternion.copy(this.b[n].quaternion) } } }
}
export const MID = 70 * DEG, POLE = {card: V(-0.75, -0.62, -0.3).normalize(), chip: V(-0.9, -0.5, -0.3).normalize(), reach: V(-0.85, -0.45, -0.3).normalize()}, LPOLE = V(0.85, -0.5, -0.3).normalize()
