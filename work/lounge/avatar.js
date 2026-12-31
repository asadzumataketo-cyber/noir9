// ラウンジの人物に付ける小物(帽子・サングラス・時計・指輪。シーズンの腕時計とピンは本物の素材で、rig-avatar.js が付ける)と、色と質感の材質。
// 体・顔・髪・服をコードで作る仮の人形はやめた(2026-12-26)。人物は本人の NOIR9-Rig だけ(rig-avatar.js)。
// 【仮素材】ここの小物はコードで作る仮のモデル(マニフェストの art=placeholder)。
import * as T from 'three'

const mats = new Map()
// 材質は色・金属感・粗さで使い回す(描画の負担を減らす)
export function mat(color, { metal = 0, rough = .6, emissive = null, sheen = 0 } = {}) {
  const key = color + metal + rough + emissive + sheen
  if (!mats.has(key)) {
    const m = sheen ? new T.MeshPhysicalMaterial({ color, metalness: metal, roughness: rough, sheen, sheenColor: new T.Color(color).multiplyScalar(1.4) })
      : new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough })
    if (emissive) { m.emissive = new T.Color(emissive); m.emissiveIntensity = .9 }
    mats.set(key, m)
  }
  return mats.get(key)
}
const geo = new Map()
const G = (key, make) => { if (!geo.has(key)) geo.set(key, make()); return geo.get(key) }
const sphere = r => G('sph' + r, () => new T.SphereGeometry(r, 24, 16))
const cyl = (r1, r2, h, s = 20) => G('cyl' + r1 + r2 + h + s, () => new T.CylinderGeometry(r1, r2, h, s))
const box = (x, y, z) => G('box' + x + y + z, () => new T.BoxGeometry(x, y, z))
function mesh(g, m, at = [0, 0, 0], rot = null, scale = null) {
  const o = new T.Mesh(g, m); o.position.set(...at); if (rot) o.rotation.set(...rot); if (scale) o.scale.set(...scale)
  o.castShadow = true; o.receiveShadow = true; return o
}

// 小物の付け外し。骨(this.bones)がまだ無い間は何も出さない(人物が届くまでの代わりにもなる)
export class Extras {
  constructor() { this.root = new T.Group(); this.bones = {}; this.layers = {}; this.settings = {} }
  // 部位の付け替え。物は骨の子にするので、骨が動けば一緒に動く
  layer(slot, parts) {
    for (const o of this.layers[slot] || []) o.removeFromParent()
    this.layers[slot] = parts
  }
  attach(boneName, obj) { this.bones[boneName]?.add(obj); return obj }

  setBody() {}
  setOutfit() {}
  setGear() {}
  setHat(look = null) {
    if (!look) return this.layer('hat', [])
    const c = mat(look.color, { rough: .7, metal: look.shape === 'crown' ? .9 : 0, emissive: look.glow ? look.color : null }), H = [], at = (g, p, r, s) => H.push(this.attach('Hat', mesh(g, c, p, r, s)))
    const band = mat('#0b0b0c', { rough: .5 })
    switch (look.shape) {
      case 'cap': at(cyl(.12, .115, .06), [0, .19, .0]); at(box(.12, .01, .08), [0, .165, .1], [.15, 0, 0]); break
      case 'beanie': at(G('dome2', () => new T.SphereGeometry(.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * .55)), [0, .11, -.005], [-.2, 0, 0], [1, 1.05, 1]); break
      case 'beret': at(cyl(.14, .1, .04), [0, .2, -.01], [0, 0, .2]); break
      case 'bowler': at(G('dome2', () => new T.SphereGeometry(.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * .55)), [0, .15, 0]); at(cyl(.16, .16, .01), [0, .16, 0]); break
      case 'top': at(cyl(.11, .11, .2), [0, .27, 0]); at(cyl(.17, .17, .012), [0, .17, 0]); H.push(this.attach('Hat', mesh(cyl(.112, .112, .03), band, [0, .19, 0]))); break
      case 'crown': for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; at(box(.03, .07, .01), [Math.cos(a) * .1, .23, Math.sin(a) * .1], [0, -a + Math.PI / 2, 0]) } at(cyl(.11, .11, .03), [0, .2, 0]); break
      default: // fedora / trilby
        at(cyl(.1, .115, .11), [0, .22, 0]); at(cyl(look.shape === 'trilby' ? .15 : .18, look.shape === 'trilby' ? .15 : .18, .012), [0, .17, 0])
        H.push(this.attach('Hat', mesh(cyl(.116, .116, .025), band, [0, .185, 0])))
    }
    this.layer('hat', H)
  }
  setEyewear(look = null) {
    if (!look) return this.layer('eyewear', [])
    const lens = mat(look.lens, { metal: .6, rough: .08, emissive: look.glow ? '#666' : null }), rim = mat(look.rim, { metal: .8, rough: .3 }), E = []
    const w = look.shape === 'shield' ? .1 : .038
    if (look.shape === 'shield') E.push(this.attach('Eyes', mesh(box(.12, .035, .01), lens, [0, .107, .105])))
    else for (const x of [-.036, .036]) {
      E.push(this.attach('Eyes', mesh(look.shape === 'round' ? cyl(.019, .019, .006, 18) : box(w, .026, .006), lens, [x, .106, .106], look.shape === 'round' ? [Math.PI / 2, 0, 0] : null)))
    }
    E.push(this.attach('Eyes', mesh(box(.12, .006, .006), rim, [0, .12, .106])))
    for (const x of [-.06, .06]) E.push(this.attach('Eyes', mesh(box(.004, .004, .09), rim, [x, .112, .065])))
    this.layer('eyewear', E)
  }
  setWatch(look = null) {
    if (!look) return this.layer('watch', [])
    const W = [this.attach('LLowerArm', mesh(cyl(.042, .042, .02), mat(look.strap, { rough: .5, metal: .4 }), [0, -.2, 0]))]
    W.push(this.attach('LLowerArm', mesh(cyl(.022, .022, .012), mat(look.case, { metal: .95, rough: .2, emissive: look.glow ? look.dial : null }), [0, -.2, .042], [Math.PI / 2, 0, 0])))
    W.push(this.attach('LLowerArm', mesh(cyl(.018, .018, .002), mat(look.dial, { rough: .3 }), [0, -.2, .049], [Math.PI / 2, 0, 0])))
    this.layer('watch', W)
  }
  setRing(look = null) {
    if (!look) return this.layer('ring', [])
    const R = [this.attach('RHand', mesh(G('ring', () => new T.TorusGeometry(.011, .003, 8, 20)), mat(look.metal, { metal: 1, rough: .18, emissive: look.glow ? look.metal : null }), [-.018, -.08, .0], [Math.PI / 2, 0, 0]))]
    if (look.stone) R.push(this.attach('RHand', mesh(sphere(.006), mat(look.stone, { rough: .05, metal: .2 }), [-.018, -.08, .016])))
    this.layer('ring', R)
  }
  setPin() {}
  play() {}
  update() {}
}
// エモートの id(台帳の look.anim)→ 動きの種類。【仮】専用の動きがないものは近い動きで代用している
export const EMOTE_KIND = { nod: 'nod', wave: 'wave', thumb: 'thumb', clap: 'clap', think: 'think', shrug: 'shrug', tip: 'tip', chipspin: 'thumb', flick: 'wave', sip: 'think', salute: 'salute', gg: 'thumb', nice: 'clap', bow: 'bow', tie: 'think', tower: 'clap', slowclap: 'clap', shades: 'tip', fan: 'wave', crown: 'tip' }
