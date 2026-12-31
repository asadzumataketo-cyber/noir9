// ラウンジの中央のアバター: 本人の NOIR9-Rig(骨格つき・着席)。仮面は選んだアバター、型は衣装の cut、色は衣装の色か「衣装の色」の設定。
// 帽子・眼鏡・時計・指輪は avatar.js の小物を骨に付ける(小物は仮素材)。王冠は本人の Regalia のモデル。
import * as T from 'three'
import { Extras, EMOTE_KIND } from './avatar.js'
import { dress, clothKind } from './fabric.js'
import { loungeWatch, loungePin } from '../avatar/trinkets.mjs'
import { createRig, maskOf, clothOf, CLUB_SCALE, CROWN_FIT, DYES } from '../avatar/noir-rig.mjs'

// エモートの種類 → 骨格の動き(Idle 以外は1回で Idle に戻る)
const CLIP_OF = { nod: 'Check', wave: 'Win', thumb: 'Bet', clap: 'Win', think: 'Peek', shrug: 'Lose', bow: 'Fold', salute: 'Win', tip: 'Peek' }

// 帽子(つばの高さが .17 の作り)を頭の骨に載せる位置: [x, y, z, 大きさ]。仮面の頭のてっぺんに合わせる
const HAT_FIT = { horse: [0, .03, -.03, .85], jackal: [0, .03, -.01, .85], owl: [0, -.03, .01, 1.15], fox: [0, .01, -.01, .95] }
// サングラスの位置: [目の高さ, 仮面の前の面](頭の骨から、仮面の形を測った値)
const EYE_FIT = { horse: [.125, .165], jackal: [.105, .148], owl: [.112, .148], fox: [.112, .148] }

// くつろいだ座り方。左手はひじ掛けの上、右手はひざの上に置く(手首の位置 m: 横、高さ、前後。ひじの向き)
const REST = { Left: { at: [.345, .762, .205], pole: [.5, -.5, -.8], hand: -.10, tilt: 0 }, Right: { at: [-.165, .676, .215], pole: [-.75, -.25, -.6], hand: .12, tilt: 0 } }
// 背もたれに寄りかかる角度(前後、左右のひねり、かしげ)。頭は首で起こして前を見る
const LEAN = { Spine: [-.105, 0, .022], Spine1: [-.024, .042, .012], Spine2: [.045, .036, -.012], Neck: [.05, -.03, -.01], Head: [.04, -.02, .035], LeftShoulder: [0, -.061, -.076], RightShoulder: [0, .108, .138] }
// 脚: 右足を少し前へ、左足を少し引いて外へ開く [すね(前後), もも(横)]
const LEGS = { Left: [-.02, .10], Right: [-.16, -.07] }

const turnQ = new T.Quaternion(), turnE = new T.Euler()
export class RigAvatar extends Extras {
  // sit: 座った姿に仕立て直した上着とズボン(avatars/lounge_*.glb、tools/tailor.py)。{ suit, jacket }
  constructor(data, seat, loadGlb = null, sit = {}) {
    super()
    this.loadGlb = loadGlb; this.sit = sit
    this.rig = createRig({ ...data, ...Object.fromEntries(Object.entries(sit).map(([k, scene]) => ['outfit_' + k, { scene }])) }, 'horse', 'suit')
    this.hips()
    this.rig.root.scale.setScalar(seat.scale ?? CLUB_SCALE)
    this.root.add(this.rig.root)
    this.root.position.set(...seat.pos); this.root.rotation.y = seat.rotY
    this.mask = 'horse'; this.cloth = 'suit'; this.outfitLook = {}; this.hatLook = null
    // 小物を付ける場所(avatar.js の setHat などが使う名前)。Mixamo の骨は手の方向が +Y なので、前腕と手は上下を返す
    const B = this.rig.bones, pin = (name, bone, pos, rot = [0, 0, 0], s = 1) => { const o = new T.Object3D(); o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(s); (bone || this.rig.root).add(o); this.bones[name] = o }
    this.bones = {}
    pin('Hat', this.rig.head, [0, 0, 0]); pin('Eyes', this.rig.head, [0, 0, 0], [0, 0, 0], 1.6); this.fit()
    pin('LLowerArm', B.mixamorigLeftForeArm, [0, 0, 0], [0, 0, Math.PI])
    pin('RHand', B.mixamorigRightHand, [0, 0, 0], [0, 0, Math.PI])
  }
  // 体: アバターは仮面を決める。「衣装の色」は設定の dye(0 は衣装そのまま)
  setBody(settings = this.settings, avatarLook = {}) {
    this.settings = { ...this.settings, ...settings }
    const m = maskOf(avatarLook)
    if (m !== this.mask) { this.mask = m; this.rig.wear(this.mask, this.cloth); this.fit(); this.setHat(this.hatLook) }
    this.dye()
  }
  // 仕立て直した服はズボンまでひと続きなので、元のズボンと腰を隠す
  hips() {
    const on = !this.sit[this.cloth ?? 'suit']
    this.rig.root.traverse(o => { if (o.isMesh && !o.userData.part && (o.parent?.name === 'Trousers' || o.name === 'Trousers' || (o.parent?.name === 'Legs' && (o.userData.mat ?? o.material.name) === 'Graphite'))) o.visible = on })
  }
  // 帽子とサングラスを、今の仮面の頭のてっぺんと目の高さに合わせる
  fit() {
    const [x, y, z, s] = HAT_FIT[this.mask], [ey, ez] = EYE_FIT[this.mask]
    this.bones.Hat.position.set(x, y, z); this.bones.Hat.scale.setScalar(s); this.bones.Eyes.position.set(0, ey - .17, ez - .17)
  }
  setOutfit(look = {}, id = '') {
    this.outfitLook = look; this.kind = clothKind(id, look)
    const c = clothOf(look)
    if (c !== this.cloth) { this.cloth = c; this.rig.wear(this.mask, this.cloth); this.hips(); this.setPin(this.pinLook) }
    this.dye()
  }
  // 布の色と質感(work/lounge/fabric.js)。仮面・襟・金具・手袋もここで作り直す
  dye() { dress(this.rig.root, this.kind || 'wool', DYES[this.settings.dye || 0] || this.outfitLook.base || '#141214', this.cloth === 'tank', this.gear) }
  // 手袋と袖口の色(シーズンの報酬)
  setGear(g = {}) { this.gear = g; this.dye() }
  setHat(look = null) {
    this.hatLook = look
    const token = this.hatToken = (this.hatToken || 0) + 1
    if (!look?.glb || !this.loadGlb) return super.setHat(look)
    this.layer('hat', [])
    this.loadGlb(look.glb).then(src => {
      if (token !== this.hatToken) return
      const [x, y, z, s] = CROWN_FIT[this.mask] || CROWN_FIT.jackal, c = src.clone(true)
      c.position.set(x, y, z); c.scale.setScalar(s); c.traverse(o => { if (o.isMesh) o.castShadow = true })
      this.rig.head.add(c); this.layer('hat', [c])
    }).catch(() => { if (token === this.hatToken) super.setHat(look) })
  }
  // 本物の素材(シーズンの報酬): 時計は左の手首、ピンは左のえり。届いたら一覧の画面に描き直しを頼む(onReady)
  async bring(slot, make, bone) {
    const token = (this.tokens ??= {})[slot] = {}; this.layer(slot, [])
    try { const o = await make(); if (this.tokens[slot] !== token) return; bone.add(o); this.layer(slot, [o]); this.onReady?.() } catch (e) { console.warn('小物を読めませんでした', e) }
  }
  setWatch(look = null) {
    if (look?.glb) return void this.bring('watch', () => loungeWatch(look.glb), this.rig.bones.mixamorigLeftHand)
    if (this.tokens) this.tokens.watch = null
    super.setWatch(look)
  }
  setPin(look = null) {
    this.pinLook = look; if (!look?.img) { if (this.tokens) this.tokens.pin = null; return this.layer('pin', []) }
    this.bring('pin', () => loungePin(look.img, (this.sit[this.cloth] ? 'lounge_' : '') + this.cloth), this.rig.bones.mixamorigSpine2)
  }
  play(name) { this.rig.play(CLIP_OF[EMOTE_KIND[name] || name] || 'Win'); this.busy = 1.2 + (T.AnimationClip.findByName(this.rig.clips, CLIP_OF[EMOTE_KIND[name] || name] || 'Win')?.duration || 1) }
  // 骨を、体の向きを基準に少し回す。次の1こまの前に元へ戻すので、積み重ならない
  lean(b, [x, y, z], w) {
    if (!b) return
    const p = b.parent.getWorldQuaternion(new T.Quaternion()).premultiply(this.rig.root.getWorldQuaternion(new T.Quaternion()).invert())
    b.quaternion.premultiply(turnQ.setFromEuler(turnE.set(x * w, y * w, z * w)).multiply(p).premultiply(p.clone().invert()))
    b.updateMatrixWorld(true)
  }
  // エモートの途中か、ひじ掛けに腕を戻している途中か
  get moving() { return this.busy > 0 || (this.rest ?? 1) < .995 }
  update(dt) {
    this.pose ??= Object.values(this.rig.bones).map(b => [b, b.quaternion.clone()])
    for (const [b, q] of this.pose) b.quaternion.copy(q)
    this.rig.mixer.update(dt); for (const [b, q] of this.pose) q.copy(b.quaternion)
     this.t = (this.t || 0) + dt
    this.busy = Math.max(0, (this.busy || 0) - dt)
    // Idle は卓に手を置く形なので、ここでは椅子のひじ掛けに腕を置く(エモートの間は元の動きに戻す)
    const w = this.rest = (this.rest ?? 1) + ((this.busy > .5 ? 0 : 1) - (this.rest ?? 1)) * Math.min(1, dt * 5)
    // 呼吸: 吸うより吐く方を長く
    const c = (this.t / 4.4) % 1, br = c < .45 ? .5 - .5 * Math.cos(c / .45 * Math.PI) : .5 + .5 * Math.cos((c - .45) / .55 * Math.PI), B = this.rig.bones
    if (B.mixamorigSpine1) B.mixamorigSpine1.rotation.x -= br * .014
    if (B.mixamorigHead) { B.mixamorigHead.rotation.y += Math.sin(this.t * .37) * .05 * w; B.mixamorigHead.rotation.x += Math.sin(this.t * .53 + 1) * .018 * w }
    if (w < .01) return
    for (const k in LEAN) this.lean(B['mixamorig' + k], LEAN[k], w)
    for (const k in LEGS) { const [fold, out] = LEGS[k]; this.lean(B[`mixamorig${k}UpLeg`], [0, out, 0], w); this.lean(B[`mixamorig${k}Leg`], [fold, 0, 0], w); this.lean(B[`mixamorig${k}Foot`], [-fold, 0, 0], w) }
    this.rig.root.updateMatrixWorld(true)
    for (const side of ['Left', 'Right']) this.arm(B['mixamorig' + side + 'Arm'], B['mixamorig' + side + 'ForeArm'], B['mixamorig' + side + 'Hand'], REST[side], w)
    // Fingers relax progressively over the armrest and knee. update() restores the
    // unposed quaternions before each frame, including the start of an emote.
    for (const side of ['Left','Right']) {
      const sign = side === 'Left' ? 1 : -1
      for (const [j,name] of ['Index','Middle','Ring','Pinky'].entries()) {
        const bend = (side === 'Left' ? .084 : .052) * (.7 + j*.41)
        for (let i=1;i<=3;i++) this.lean(B['mixamorig'+side+'Hand'+name+i],
          [bend*[0,1,.8,.4][i], i===1 ? sign*[.035,.01,-.012,-.045][j] : 0, 0], w)
      }
    }
  }
  // 肩・ひじの2つの骨を曲げて、手首をひじ掛けの上へ運ぶ(手の向きは、水平と腕なりの間)
  arm(a, f, h, rest, w) {
    if (!a || !f || !h) return
    const root = this.rig.root, P = o => root.worldToLocal(o.getWorldPosition(new T.Vector3()))
    const s = P(a), e = P(f), k = P(h), l1 = s.distanceTo(e), l2 = e.distanceTo(k), hq = h.getWorldQuaternion(new T.Quaternion()), hl = h.quaternion.clone()
    const to = new T.Vector3(...rest.at); to.lerpVectors(k, to, w)
    const d = to.clone().sub(s), n = Math.min(d.length(), (l1 + l2) * .995); d.normalize()
    const pole = new T.Vector3(...rest.pole); pole.addScaledVector(d, -pole.dot(d)).normalize()
    const c = (l1 * l1 + n * n - l2 * l2) / (2 * n), el = s.clone().addScaledVector(d, c).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - c * c)))
    if (w < 1) el.lerpVectors(e, el, w)
    const rq = root.getWorldQuaternion(new T.Quaternion()), aim = (bone, from, dir) => {
      const cur = from.applyQuaternion(rq).normalize(), want = dir.applyQuaternion(rq).normalize(), q = new T.Quaternion().setFromUnitVectors(cur, want), wq = bone.getWorldQuaternion(new T.Quaternion()).premultiply(q), pq = bone.parent.getWorldQuaternion(new T.Quaternion()).invert()
      bone.quaternion.copy(pq.multiply(wq)); bone.updateMatrixWorld(true)
    }
    aim(a, e.clone().sub(s), el.clone().sub(s)); const e2 = P(f); aim(f, P(h).sub(e2), to.clone().sub(e2))
    const y = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0).applyQuaternion(rq), rest.hand * w); h.quaternion.copy(h.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(y.multiply(hq)).slerp(hl, .55 * w)); h.updateMatrixWorld(true)
  }
}
