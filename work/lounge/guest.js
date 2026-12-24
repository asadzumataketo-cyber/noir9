// 本人の NOIR-Nine の対戦相手(Guest 01)を、ラウンジの中央のアバターとして使う。
// 体(ベルベットの上着)と仮面は本人の GLB のまま。衣装は上着の色と縁取り、アバターは仮面の色に反映する。
// 帽子・眼鏡・時計・指輪は avatar.js と同じ作りの小物を、仮面と手首の位置に付ける(小物は仮素材)。
// 髪・靴・顔の表情は仮面と座った姿で見えないので反映しない。
import * as T from 'three'
import { Avatar, mat } from './avatar.js'

// 仮面の色(アバター設定の「肌」の番号で選ぶ)
export const MASK = ['#0f2a2a', '#1c2740', '#2a1a12', '#3a0e16', '#141214', '#3b3d44']
// 仮面の縁取りの金属(選んだアバターごと)
// 王冠を載せる位置(仮面の付け根からの位置・大きさ・前後の傾き)
export const CROWN = { pos: [0, .2, .02], scale: 1.45, tilt: -.08 }
export const TRIM = ['#c9cdd3', '#d4ad62', '#b87333', '#e8e4dc', '#8d8f94', '#d9c39a']

export class GuestAvatar extends Avatar {
  // src: noir-guests.glb の scene。seat: 置く位置(会場の座標)と向き
  constructor(src, seat, loadGlb = null) {
    super()
    this.loadGlb = loadGlb
    const g = (src.getObjectByName('Guest_01') || src.getObjectByName('Guest 01')).clone(true)
    g.position.set(0, 0, 0); g.quaternion.identity()
    this.model = g
    this.visor = g.getObjectByName('Visor_01') || g.getObjectByName('Visor 01')
    this.visorRest = this.visor.quaternion.clone()
    this.root.add(g)
    this.root.position.set(...seat.pos); this.root.rotation.y = seat.rotY
    // 材質は複製して、この人だけ色を変えられるようにする
    g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.castShadow = true; o.receiveShadow = true } })
    this.mats = {}
    g.traverse(o => { if (!o.isMesh) return; const inMask = !!o.parent && isUnder(o, this.visor); const k = (inMask ? 'mask:' : 'body:') + o.material.name; (this.mats[k] ||= []).push(o.material) })
    this.orig = Object.fromEntries(Object.entries(this.mats).map(([k, ms]) => [k, ms[0].color.clone()]))
    // 小物を付ける場所: avatar.js の骨の名前に合わせた空の点(この体の大きさに合わせて拡大)
    const pin = (name, parent, pos, rot = [0, 0, 0], s = 1) => { const o = new T.Object3D(); o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(s); parent.add(o); this.bones[name] = o }
    this.bones = {}
    pin('Head', this.visor, [0, -.1, .02], [0, 0, 0], 2.2)          // 仮面の中心(人の頭の約2.2倍)
    pin('LLowerArm', g, [.36, 1.2, .38], [-Math.PI / 2, 0, 0], 2.2)  // 左の前腕(前に伸びている)
    pin('RHand', g, [-.36, 1.2, .78], [-Math.PI / 2, 0, 0], 2.2)     // 右の手
    pin('LFoot', g, [0, -9, 0]); pin('RFoot', g, [0, -9, 0])          // 靴は見えない
    this.pose = {}; this.rest = {}
  }
  // 体: 仮面の色は「仮面の色」の設定(肌の番号を使う)、縁取りの金属は選んだアバターで変わる。表情・ひげ・体型は仮面と服で隠れる
  setBody(settings = this.settings, avatarLook = {}) {
    this.settings = { ...this.settings, ...settings }
    const c = MASK[this.settings.skin] || MASK[0], trim = TRIM[avatarLook.skin ?? 0] || TRIM[0]
    for (const k of Object.keys(this.mats)) { if (/^mask:Velvet/.test(k)) this.tint(k, c); if (/^mask:Silver/.test(k)) this.tint(k, trim) }
  }
  // 帽子: 台帳に glb があるもの(本人の Regalia の王冠)は本物のモデルを仮面の上に載せる。ほかは avatar.js の仮の帽子
  setHat(look = null) {
    const token = this.hatToken = (this.hatToken || 0) + 1
    if (!look?.glb || !this.loadGlb) return super.setHat(look)
    this.layer('hat', [])
    this.loadGlb(look.glb).then(src => {
      if (token !== this.hatToken) return            // 待っている間に別の帽子に替えた
      const c = src.clone(true); c.traverse(o => { if (o.isMesh) o.castShadow = true })
      // 王冠は接地面が原点・幅約0.24m。仮面の頭の上、両耳の間に収まる大きさにする
      c.position.set(...CROWN.pos); c.scale.setScalar(CROWN.scale); c.rotation.x = CROWN.tilt
      this.visor.add(c); this.layer('hat', [c])
    }).catch(() => { if (token === this.hatToken) super.setHat(look) })
  }
  setFace() {}
  setHair() {}
  setShoes() {}
  // 衣装: 上着(ベルベット)を base、縁取りの金属を accent にする。柄・光る衣装は色だけ反映
  setOutfit(look = {}) {
    for (const k of Object.keys(this.mats)) {
      if (/^body:Velvet/.test(k)) this.tint(k, look.base || this.orig[k].getStyle(), look.glow ? look.base : null)
      if (/^body:(Silver|Brushed brass)/.test(k)) this.tint(k, look.accent && /#[a-f0-9]{6}/i.test(look.accent) ? look.accent : this.orig[k].getStyle())
    }
  }
  tint(k, color, glow = null) {
    for (const m of this.mats[k] || []) { m.color.set(color); if (m.emissive) { m.emissive.set(glow || '#000'); m.emissiveIntensity = glow ? .35 : 0 } }
  }
  // 動き: 座ったまま呼吸と顔の向き。エモートは仮面(頭)の動きで表す(仮のアニメーション)
  update(dt) {
    this.t += dt
    const t = this.t, v = this.visor
    v.quaternion.copy(this.visorRest)
    const rot = (x, y, z) => v.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(x, y, z)))
    rot(Math.sin(t * .7) * .02, Math.sin(t * .3) * .1, 0)
    this.model.position.y = Math.sin(t * 1.6) * .004
    const e = this.emote
    if (!e) return
    e.t += dt
    const p = Math.min(1, e.t / 2), s = Math.sin(p * Math.PI)
    if (/shrug|think/.test(e.name)) rot(0, 0, .18 * s)
    else if (/bow|tip|salute/.test(e.name)) rot(.3 * s, 0, 0)
    else rot(Math.sin(e.t * 8) * .22 * s, 0, 0)
    if (p >= 1) this.emote = null
  }
}
function isUnder(o, parent) { for (let p = o.parent; p; p = p.parent) if (p === parent) return true; return false }
export { mat }
