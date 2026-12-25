// ラウンジの中央のアバター: 本人の NOIR9-Rig(骨格つき・着席)。仮面は選んだアバター、型は衣装の cut、色は衣装の色か「衣装の色」の設定。
// 帽子・眼鏡・時計・指輪は avatar.js の小物を骨に付ける(小物は仮素材)。王冠は本人の Regalia のモデル。
import * as T from 'three'
import { Extras, EMOTE_KIND } from './avatar.js'
import { createRig, maskOf, clothOf, CLUB_SCALE, CROWN_FIT, DYES } from '../avatar/noir-rig.mjs'

// エモートの種類 → 骨格の動き(Idle 以外は1回で Idle に戻る)
const CLIP_OF = { nod: 'Check', wave: 'Win', thumb: 'Bet', clap: 'Win', think: 'Peek', shrug: 'Lose', bow: 'Fold', salute: 'Win', tip: 'Peek' }

// 帽子(つばの高さが .17 の作り)を頭の骨に載せる位置: [x, y, z, 大きさ]。仮面の頭のてっぺんに合わせる
const HAT_FIT = { horse: [0, .03, -.03, .85], jackal: [0, .03, -.01, .85], owl: [0, -.03, .01, 1.15], fox: [0, .01, -.01, .95] }
// サングラスの位置: [目の高さ, 仮面の前の面](頭の骨から、仮面の形を測った値)
const EYE_FIT = { horse: [.125, .165], jackal: [.105, .148], owl: [.112, .148], fox: [.112, .148] }

export class RigAvatar extends Extras {
  constructor(data, seat, loadGlb = null) {
    super()
    this.loadGlb = loadGlb
    this.rig = createRig(data, 'horse', 'suit')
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
  // 帽子とサングラスを、今の仮面の頭のてっぺんと目の高さに合わせる
  fit() {
    const [x, y, z, s] = HAT_FIT[this.mask], [ey, ez] = EYE_FIT[this.mask]
    this.bones.Hat.position.set(x, y, z); this.bones.Hat.scale.setScalar(s); this.bones.Eyes.position.set(0, ey - .17, ez - .17)
  }
  setOutfit(look = {}) {
    this.outfitLook = look
    const c = clothOf(look)
    if (c !== this.cloth) { this.cloth = c; this.rig.wear(this.mask, this.cloth) }
    this.dye()
  }
  dye() { this.rig.color(DYES[this.settings.dye || 0] || this.outfitLook.base || null) }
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
  play(name) { this.rig.play(CLIP_OF[EMOTE_KIND[name] || name] || 'Win') }
  update(dt) { this.rig.mixer.update(dt) }
}
