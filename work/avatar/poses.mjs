// 待っている間の姿勢(椅子にもたれる・ひじを卓のふちにつく)。table-rigs.mjs が使う。
//
//   back    背もたれにもたれ、手はひざの上        one     もたれて、片手だけ卓のふちに
//   fold    もたれて腕組み                        cheek   片ひじをついて頬づえ
//   clasp   両ひじをついて、手を組む              side    片腕をふちに横たえて、前へ寄りかかる
//   chin    片ひじをつき、顎に指先を添えて思案    prowl   両ひじを広くついて前のめりに睨む
//   regal   背筋を伸ばし、片手をふちに優雅に置く  lounge  斜めに深くもたれて余裕を見せる
//   steeple 両ひじをつき、胸の前で指先を合わせる
//
// 姿勢の角度は、席・姿勢・左右の組ごとに1度だけ計算して覚えておく(手の動きの骨組み Thrower を借りる)。毎コマは、覚えた角度へ混ぜるだけ。
// 姿勢を選ぶのに使うのは名前と時間だけ。手札・賭けの額・強さは渡していない(姿勢から手の強さが分からないように)
import * as T from 'three'
import {FINGERS, LEFT, PRE, RIGHT, TABLE} from '../geki/three/thrower.mjs'
import {flip, side} from '../geki/three/hands.mjs'
import {sit} from '../geki/three/rail.mjs'
import {clamp, lerp, smooth} from '../geki/core/math.mjs'
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), DEG = Math.PI / 180
const rot = (x, y, z) => Q().setFromEuler(new T.Euler(x * DEG, y * DEG, z * DEG, 'YXZ'))
const basis = (f, b) => { f = f.clone().normalize(); b = b.clone().addScaledVector(f, -b.dot(f)).normalize(); return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(f.clone().cross(b), f, b)) }   // 指の向き f、手の甲の向き b
// 指の曲げ(付け根・まん中・先、度)
const CURL = {knuckle: [[58, 78, 42], [60, 82, 44], [64, 84, 44], [66, 84, 44], [14, 26, 24]], fist: [[62, 80, 45], [66, 84, 45], [70, 86, 45], [72, 86, 45], [18, 30, 30]], soft: [[22, 28, 14], [26, 32, 16], [30, 36, 18], [34, 40, 20], [8, 14, 12]], flat: [[8, 12, 6], [10, 14, 7], [13, 17, 8], [17, 20, 10], [4, 8, 6]], hook: [[40, 52, 26], [46, 56, 28], [52, 60, 30], [56, 62, 30], [14, 22, 18]], think: [[14, 20, 12], [54, 72, 38], [60, 78, 42], [64, 80, 42], [12, 18, 16]]}
const NAMES = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']
export const CURLS = CURL

// 右利きの形で書く(人から見て右が x のマイナス、前が z、高さは床から、m)。左右を入れかえた形は計算で作る。
//   slide 腰を後ろへ、lean 前へ倒す(度)、turn 体の向き、roll 体の横の傾き、head [うつむき, 向き, かしげ]、look 目線の動きをどれだけ通すか
//   腕: e ひじを木枠につく所 [x, z の始め]、d ひじから手首への向き / w 手首の場所、pole ひじの向き。 f 指の向き、b 手の甲の向き、c 指の曲げ
// 待機ポーズでは「机のふちに手をかけとく」静止姿勢を廃し、手元チップスタック弄り・伏せ札の角触り・腕組み/指先合わせ等の落ち着かない仕草にする
export const POSES = {
  back: {slide: 0.11, lean: -16, head: [4, 0, 0], look: 1, R: {w: [-0.14, 'felt', 0.25], pole: [-0.7, -0.5, -0.2], f: [0.15, -0.32, 0.94], b: [0, 0.92, 0.38], c: 'hook'}, L: {w: [0.11, 0.70, 0.01], pole: [0.8, -0.3, -0.5], f: [-1, -0.15, 0.12], b: [-0.1, 0.8, 0.6], c: 'soft'}},
  one: {slide: 0.04, lean: 4, turn: -6, head: [5, 5, 2], look: 1, R: {w: [-0.19, 'felt', 0.27], pole: [-0.68, -0.55, -0.15], f: [0.18, -0.35, 0.92], b: [0, 0.92, 0.38], c: 'hook'}, L: {w: [0.12, 0.72, 0.015], pole: [0.8, -0.3, -0.5], f: [-1, -0.15, 0.12], b: [-0.1, 0.8, 0.6], c: 'soft'}},
  fold: {slide: 0.12, lean: -17, head: [5, 0, 0], look: 1, R: {w: [0.075, 0.90, 0.03], pole: [-0.7, -0.7, 0.1], f: [1, 0.12, -0.12], b: [0, 0.35, 1], c: 'flat'}, L: {w: [-0.06, 0.865, 0.05], pole: [0.7, -0.7, 0.1], f: [-1, 0.1, -0.35], b: [0, 0.3, 1], c: 'soft'}},
  cheek: {slide: 0, lean: 9, turn: 4, roll: 6, head: [3, 3, 11], look: 0.35, R: {e: [-0.2, 0.13], d: [0.02, 1, -0.3], f: [0.45, 1, 0.1], b: [-0.8, 0.3, 0.5], c: 'fist'}, L: {w: [0.18, 'felt', 0.27], pole: [0.68, -0.55, -0.15], f: [-0.22, -0.36, 0.9], b: [0, 0.92, 0.38], c: 'hook'}},
  clasp: {slide: 0, lean: 9, head: [2, 0, 0], look: 0.8, R: {e: [-0.2, 0.13], d: [0.68, 0.72, 0.22], f: [0.8, 0.5, 0.25], b: [-0.4, -0.1, 0.9], c: 'hook'}, L: {e: [0.2, 0.13], d: [-0.68, 0.72, 0.22], f: [-0.8, 0.5, 0.25], b: [0.4, -0.1, 0.9], c: 'fist'}},
  lift: {slide: 0.05, lean: -4, head: [0, 0, 0], look: 1, R: {w: [-0.17, 0.985, 0.08], pole: [-0.9, -0.08, -0.18], f: [0.3, -0.1, 1], b: [0, 1, 0.1], c: 'soft'}, L: {w: [0.17, 0.985, 0.08], pole: [0.9, -0.08, -0.18], f: [-0.3, -0.1, 1], b: [0, 1, 0.1], c: 'soft'}},   // 途中の形(手をひざとふちの間で動かす時、ふちの上を通すため)
  tuck: {slide: 0.08, lean: -10, head: [0, 0, 0], look: 1, R: {w: [-0.13, 0.94, 0.03], pole: [-0.7, -0.4, -0.3], f: [1, 0, 0.25], b: [0, 0.8, 0.6], c: 'soft'}, L: {w: [0.13, 0.94, 0.03], pole: [0.7, -0.4, -0.3], f: [-1, 0, 0.25], b: [0, 0.8, 0.6], c: 'soft'}},   // もたれる時の途中の形
  knock: {slide: 0, lean: 0, head: [0, 0, 0], look: 1, R: {w: [-0.165, 'felt', 0.29], pole: [-0.7, -0.5, -0.2], f: [0.15, -0.5, 1], b: [0, 1, 0.5], c: 'knuckle'}, L: {w: [0.14, 0.72, 0.02], pole: [0.8, -0.35, -0.45], f: [-0.9, -0.12, 0.2], b: [-0.1, 0.8, 0.55], c: 'soft'}},   // チェックで卓を叩く形(geki/knock.mjs)
  side: {slide: 0, lean: 10, turn: 7, roll: -2, head: [4, -4, -2], look: 0.85, R: {w: [-0.07, 'felt', 0.28], pole: [-0.66, -0.52, -0.15], f: [0.22, -0.32, 0.92], b: [0, 0.92, 0.36], c: 'think'}, L: {w: [0.19, 'felt', 0.26], pole: [0.68, -0.55, -0.15], f: [-0.18, -0.36, 0.92], b: [0, 0.92, 0.38], c: 'hook'}},
  // ---- 追加の座り姿勢(5種): チップ弄り・手札触り・思案 ----
  chin: {slide: 0, lean: 8, turn: 5, roll: 4, head: [5, -4, 6], look: 0.5, R: {e: [-0.18, 0.13], d: [0.36, 0.92, -0.22], f: [0.55, 0.82, -0.15], b: [-0.75, 0.25, 0.6], c: 'think'}, L: {w: [0.19, 'felt', 0.27], pole: [0.68, -0.55, -0.15], f: [-0.2, -0.35, 0.92], b: [0, 0.92, 0.38], c: 'hook'}},
  prowl: {slide: 0, lean: 13, turn: 0, roll: 0, head: [2, 0, 0], look: 0.9, R: {w: [-0.19, 'felt', 0.28], pole: [-0.7, -0.55, -0.12], f: [0.16, -0.38, 0.91], b: [0, 0.92, 0.38], c: 'hook'}, L: {w: [0.08, 'felt', 0.28], pole: [0.66, -0.52, -0.15], f: [-0.22, -0.32, 0.92], b: [0, 0.92, 0.36], c: 'think'}},
  regal: {slide: 0.05, lean: -4, turn: -4, roll: 0, head: [2, 4, 0], look: 1, R: {w: [-0.18, 'felt', 0.27], pole: [-0.68, -0.55, -0.15], f: [0.16, -0.36, 0.92], b: [0, 0.92, 0.38], c: 'hook'}, L: {w: [0.12, 0.72, 0.02], pole: [0.8, -0.35, -0.45], f: [-0.9, -0.12, 0.2], b: [-0.1, 0.8, 0.55], c: 'soft'}},
  lounge: {slide: 0.09, lean: -10, turn: -9, roll: -4, head: [4, 8, -3], look: 0.95, R: {w: [-0.08, 'felt', 0.27], pole: [-0.66, -0.52, -0.15], f: [0.24, -0.32, 0.92], b: [0, 0.92, 0.36], c: 'think'}, L: {w: [0.12, 0.70, 0.015], pole: [0.82, -0.28, -0.48], f: [-0.95, -0.15, 0.15], b: [-0.12, 0.8, 0.58], c: 'soft'}},
  steeple: {slide: 0, lean: 7, turn: 0, roll: 0, head: [3, 0, 0], look: 0.75, R: {e: [-0.21, 0.13], d: [0.62, 0.76, 0.16], f: [0.78, 0.62, 0.12], b: [-0.35, 0.15, 0.92], c: 'flat'}, L: {e: [0.21, 0.13], d: [-0.62, 0.76, 0.16], f: [-0.78, 0.62, 0.12], b: [0.35, 0.15, 0.92], c: 'flat'}},
}
// 待機中の落ち着かない仕草タイプ: chips=チップスタック弄り / cards=手札の角触り / both=チップ＆手札 / fingers=指先トントン
export const FIDGET = {
  back: 'chips', one: 'chips', regal: 'chips', chin: 'chipsL', cheek: 'chipsL',
  side: 'cards', lounge: 'cards', prowl: 'both', clasp: 'fingers', steeple: 'fingers', fold: 'rest',
}
const BODY = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head'], TIPS = ['Right', 'Left'].flatMap(s => FINGERS.flatMap(f => [1, 2, 3].map(i => s + 'Hand' + f + i)))
export const LEAN = new Set(['back', 'fold', 'regal', 'lounge'])     // もたれる・後傾の形
export const BONES = [...BODY, ...RIGHT, ...LEFT, ...TIPS]
const mirror = d => { const v = a => a && [-a[0], ...a.slice(1)], arm = a => ({...a, w: v(a.w), e: v(a.e), d: v(a.d), pole: v(a.pole), f: v(a.f), b: v(a.b)}); return {...d, turn: -(d.turn || 0), roll: -(d.roll || 0), head: [d.head[0], -d.head[1], -d.head[2]], R: arm(d.L), L: arm(d.R)} }

const p0 = V(), finger = (th, c) => { for (const [i, n] of NAMES.entries()) for (const [b, q] of th.finger('Right', n, CURL[c][i], [3, 0, -3, -6, 0][i], n === 'Thumb' ? -30 : 0)) th.b[b].quaternion.copy(q); th.b.RightHand.updateMatrixWorld(true) }
// 1つの姿勢を計算する。hands: TableHands、root: 人物の置き場所。返すのは {q: 骨ごとの角度, slide: 腰を下げる量(m)}
// 腕は右だけ計算し、左は、左右を入れかえた形の右腕を鏡に映す(手首のねじれの向きが、左右で同じになるように)
export function solve(hands, root, name, m = 1) {
  const a = half(hands, root, name, m, 1), b = half(hands, root, name, -m, -1), q = BONES.map((n, i) => n.startsWith('Left') ? flip(b.q[BONES.indexOf(side(n, -1))]) : a.q[i])
  return {q, slide: a.slide, look: a.look, miss: Math.max(a.miss, b.miss)}
}
function half(hands, root, name, m, way) {
  const th = hands.th, d = m < 0 ? mirror(POSES[name]) : POSES[name], fr = hands.frame(root, way), keep = th.save(), pin = th.pin; th.pin = null
  try {
    th.rest(0); const hip = th.b.Hips, hz = hip.position.clone(); th.root.updateMatrixWorld(true)
    const up = {Neck: th.wq('Neck'), Head: th.wq('Head')}
    { const p = th.wp('Hips'); p.z -= d.slide || 0; hip.position.copy(hip.parent.worldToLocal(p)) }
    for (const [n, w] of [['Spine', 0.5], ['Spine1', 0.25], ['Spine2', 0.25]]) th.b[n].quaternion.multiply(rot((d.lean || 0) * w, (d.turn || 0) * w, (d.roll || 0) * w))
    th.root.updateMatrixWorld(true); const H = rot(...d.head)
    th.setWorld('Neck', th.wq('Neck').slerp(H.clone().multiply(up.Neck), 0.55)); th.setWorld('Head', H.multiply(up.Head))
    const high = (x, z, r) => { const p = hands.world(fr, V(x, TABLE, z)), h = sit(p.x, p.z, r * hands.unit); return TABLE + Math.max(h, 0) / hands.unit }
    let miss = 0; {
      const a = d.R, S = th.wp('RightArm'), {L1, L2} = th.arm.R, W = V(), pole = V()
      let E = null; const dir = a.d && V(...a.d).normalize()
      if (a.e) {   // ひじを木枠につく: 二の腕の長さに合う前後の位置を探す
        const at = z => V(a.e[0], high(a.e[0], z, 0.05), z); let best = at(a.e[1]), c = 9; for (let z = 0.08; z < 0.3; z += 0.005) { const p = at(z), e = Math.abs(p.distanceTo(S) - L1 * 0.995); if (e < c) { c = e; best = p } }
        miss = Math.max(miss, c); E = best.clone().sub(S).setLength(L1).add(S); W.copy(dir).multiplyScalar(L2).add(E); pole.copy(E).sub(S)
        for (let i = 0; i < 12 && [0.35, 0.6, 0.85, 1].some(k => { p0.lerpVectors(E, W, k); return high(p0.x, p0.z, lerp(0.052, 0.036, k)) > p0.y + 0.002 }); i++) { dir.y += 0.04; W.copy(dir).setLength(L2).add(E) }      // 前腕が木枠に入らない所まで上げる
      } else { W.set(a.w[0], typeof a.w[1] === 'number' ? a.w[1] : high(a.w[0], a.w[2], 0.045), a.w[2]); pole.set(...a.pole).normalize() }
      const bend = f => { th.solveArm('R', W, basis(f, V(...a.b)), pole); finger(th, a.c) }, f = V(...a.f).normalize(); bend(f)
      if (!a.e && a.w[1] === 'rail') for (let i = 0; i < 14; i++) { const e = th.wp('RightForeArm'); if (![0.1, 0.35, 0.6, 0.85].some(k => { p0.lerpVectors(e, W, k); return high(p0.x, p0.z, lerp(0.052, 0.036, k)) > p0.y + 0.002 })) break; pole.y += 0.16; W.y += 0.003; bend(f) }   // ひじを外へ上げて、前腕を木枠の上に通す
      if (a.w?.[1] === 'felt') for (let i = 0; i < 24; i++) {   // いちばん低い指の関節が布に触れる高さへ。指が木枠に当たるなら手を前へ、腕が当たるなら、ひじを上げて手を下へ向ける
        const J = FINGERS.flatMap(n => [1, 2, 3].map(j => th.wp('RightHand' + n + j))); W.y -= Math.min(...J.map(p => p.y)) - TABLE - 0.013; bend(f); const e = th.wp('RightForeArm')
        const tip = FINGERS.some(n => [2, 3].some(j => { const p = th.wp('RightHand' + n + j); return high(p.x, p.z, 0.012) > p.y + 0.004 })), arm = [0.15, 0.4, 0.6, 0.8, 1].some(k => { p0.lerpVectors(e, W, k); return high(p0.x, p0.z, lerp(0.055, 0.036, k)) > p0.y })
        if (!tip && !arm) break; if (tip) W.z += 0.008; if (arm) { pole.y += 0.1; f.y -= 0.05; W.z += 0.002 } bend(f)
      }
      if (a.e || a.w[1] === 'rail') for (let i = 0; i < 14 && FINGERS.some(n => [2, 3, 4].some(j => { const o = th.b['RightHand' + n + j]; if (!o) return false; o.getWorldPosition(p0); return high(p0.x, p0.z, 0.014) > p0.y })); i++) { f.y += 0.09; W.y += 0.003; bend(f) }       // 指先が木枠に入らない所まで、手を起こす
    }
    const out = {q: BONES.map(n => th.b[n].quaternion.clone()), slide: d.slide || 0, look: d.look, miss}; hip.position.copy(hz); return out
  } finally { th.pin = pin; th.load(keep) }
}

// ---- 人ごとの癖。名前から決めるので、同じ人はいつも同じ癖になる ----
const LIKE = [
  ['back', 'cheek', 'one'], ['clasp', 'back', 'side'], ['fold', 'one', 'clasp'],
  ['cheek', 'side', 'back'], ['one', 'fold', 'cheek'], ['side', 'clasp', 'fold'],
  ['chin', 'regal', 'clasp'], ['prowl', 'side', 'fold'], ['regal', 'lounge', 'one'],
  ['lounge', 'back', 'chin'], ['steeple', 'chin', 'regal'], ['prowl', 'steeple', 'back'],
]
const MASK_LIKE = {
  owl: [['steeple', 'chin', 'cheek'], ['chin', 'back', 'steeple'], ['cheek', 'steeple', 'one']],
  jackal: [['prowl', 'fold', 'clasp'], ['fold', 'prowl', 'side'], ['clasp', 'prowl', 'one']],
  fox: [['lounge', 'side', 'one'], ['side', 'cheek', 'lounge'], ['one', 'lounge', 'fold']],
  horse: [['regal', 'back', 'one'], ['back', 'regal', 'clasp'], ['one', 'regal', 'fold']],
}
const MASK_PACE = { owl: 1.06, jackal: 0.86, fox: 0.94, horse: 1.02 }
export function habit(name, mask = null) {
  let h = 7; for (const c of String(name)) h = (h * 33 + c.charCodeAt(0)) >>> 0
  const pool = MASK_LIKE[mask] || LIKE, pace = MASK_PACE[mask] || 1
  return { like: pool[h % pool.length], m: (h >>> 5) % 4 ? 1 : -1, slow: +(pace * (0.85 + ((h >>> 8) % 7) * 0.05)).toFixed(3), mask }
}
// 次の姿勢。よくする姿勢ほど出やすく、同じ姿勢は続けない。null は、ふつうに座って両手をふちに置く形
// back: もたれる形だけから選ぶ(すぐとなりの人の番で、ひじをつくと手に当たる時)
export function choose(h, now, back = false, rnd = Math.random) {
  let list = [[h.like[0], 5], [h.like[1], 3], [h.like[2], 2]].filter(x => x[0] !== now && !(back && !LEAN.has(x[0])))
  if (!list.length) list = (back ? ['back', 'regal', 'lounge'] : h.like).filter(n => n !== now).map(n => [n, 1])
  let r = rnd() * list.reduce((a, x) => a + x[1], 0)
  for (const [n, w] of list) if ((r -= w) < 0) return {name: n, m: rnd() < 0.8 ? h.m : -h.m}
  return {name: list[0]?.[0] || 'back', m: h.m}
}

// ---- 1人分の、今の姿勢 ----
const ARMS = BODY.length, ease = u => smooth(u)
export class Sitter {
  constructor(root, bones) { this.root = root; this.bones = BONES.map(n => bones[PRE + n]); this.hips = bones[PRE + 'Hips']; this.base = BONES.map(() => Q()); this.buf = BONES.map(() => Q()); this.from = BONES.map(() => Q()); this.hip = V(); this.to = null; this.name = null; this.t0 = this.dur = 0; this.live = true; this.slide = this.slide0 = 0; this.look = this.look0 = 1; this.saved = false }
  // 動いているか、姿勢をとっているか(false なら、何も書きかえなくてよい)
  get on() { return !!this.to || this.moving }
  // アクション終了時すでに次の姿勢へブレンド完了しているとき、初期ポーズに戻さずそのまま保持する
  hold(name, to) {
    if (!to) return
    this.name = name; this.to = to; this.moving = false; this.live = false
    this.slide = this.slide0 = to.slide; this.look = this.look0 = to.look
    to.q.forEach((q, i) => { this.buf[i].copy(q); this.from[i].copy(q) })
  }
  // to: solve() の結果、または null(ふつうの座り方へ戻る)。fromMap があれば今の骨姿勢から直接つなぐ
  go(name, to, way, sec, now, fromMap = null) {   // way(もたれる形か) → 途中の形。離れる時と着く時で、通り道を分ける
    if (!to && !this.on && !fromMap) return
    if (fromMap) { this.live = false; BONES.forEach((n, i) => { if (fromMap[n]) this.from[i].copy(fromMap[n]); else if (this.bones[i]) this.from[i].copy(this.bones[i].quaternion) }) }
    else { this.live = !this.on; if (this.on) (this.moving ? this.buf : this.to.q).forEach((q, i) => this.from[i].copy(q)) }
    this.slide0 = this.slide; this.look0 = this.look; this.to = to; const lean = n => LEAN.has(n); this.via = [way(lean(this.name ?? name)), way(lean(name ?? this.name))]; this.late = lean(name) || lean(this.name); this.name = to ? name : null;   // late: もたれる時・戻る時は、手を上げてから体を動かし、体が止まるころに手を下ろす
    this.t0 = now; this.dur = sec * 1000; this.moving = true
  }
  // 手の動きが始まる時: 今見えている形を渡して、姿勢を終える(腰は少しかけて戻る)
  drop() { if (!this.on) return null; const src = this.moving ? this.buf : this.to.q, o = Object.fromEntries(BONES.map((n, i) => [n, src[i].clone()])); this.to = null; this.moving = false; this.name = null; return o }
  save() { this.bones.forEach((b, i) => b && this.base[i].copy(b.quaternion)); this.hip.copy(this.hips.position); this.saved = true }
  put() { if (!this.saved) return; this.bones.forEach((b, i) => b?.quaternion.copy(this.base[i])); this.hips.position.copy(this.hip); this.saved = false }
  // 骨へ書く。呼ぶ前の骨は、ふつうの座り方になっていること
  write(now, dt) {
    let s = this.to ? this.to.slide : 0, l = this.to ? this.to.look : 1
    if (this.moving) {
      const x = clamp((now - this.t0) / this.dur), via = this.via, late = this.late
      // 体幹が先に動き、首・頭はワンテンポ遅れて追従する(アクターの重みとフォロースルー)
      const w = late ? ease((x - 0.18) / 0.54) : ease(x / 0.72)
      const wHead = ease((x - (late ? 0.24 : 0.08)) / (late ? 0.62 : 0.78))
      const settle = Math.sin(clamp((x - 0.58) / 0.42) * Math.PI) * 0.035
      const a1 = late ? 0.45 : 0.62, b1 = late ? 0.5 : 0.38
      for (let i = 0; i < BONES.length; i++) {
        const b = this.bones[i]; if (!b) continue; const u = i < 3 ? clamp(w + settle, 0, 1.04) : i < ARMS ? wHead : ease(x), a = this.live ? b.quaternion : this.from[i], z = this.to ? this.to.q[i] : b.quaternion, o = this.buf[i]
        if (via && i >= ARMS && i < ARMS + 6) { const h = (i - ARMS) % 3 === 2; o.copy(a).slerp(via[0].q[i], smooth(x / (h ? 0.32 : a1))).slerp(via[1].q[i], smooth((x - 0.3) / 0.35)).slerp(z, h ? smooth((x - 0.62) / 0.38) : smooth((x - b1) / (1 - b1))) }   // 手首は先に起こし、最後に下ろす(指先が木枠を通らないように)
        else o.copy(a).slerp(z, u)
      }
      s = lerp(this.slide0, s, clamp(w + settle * 0.6, 0, 1)); l = lerp(this.look0, l, wHead); this.bones.forEach((b, i) => b?.quaternion.copy(this.buf[i])); if (x >= 1) { this.moving = false }
    } else if (this.to) this.bones.forEach((b, i) => b?.quaternion.copy(this.to.q[i]))
    else { s = this.slide * Math.exp(-dt / 0.09); if (s < 1e-4) s = 0 }
    this.slide = s; this.look = l
    if (s) this.shift(s)
  }
  shift(s) { const h = this.hips, p = h.parent; p.updateWorldMatrix(true, false); v0.set(0, 0, -s).transformDirection(this.root.matrixWorld).multiplyScalar(s * this.root.scale.x); h.position.add(v1.copy(v0).add(v2.setFromMatrixPosition(p.matrixWorld)).applyMatrix4(m0.copy(p.matrixWorld).invert())) }
}
const v0 = V(), v1 = V(), v2 = V(), m0 = new T.Matrix4()
