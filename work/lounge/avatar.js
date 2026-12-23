// 3D アバター(共通骨格 noir-rig-v1)と、仮の衣装・髪型・小物。
// 骨の名前と位置はこのファイルの RIG が正本。本番の衣装・髪型 GLB は同じ名前の骨でスキニングして作れば
// attachSkinned() でそのまま着せ替えられる。
// 【仮素材】ここで作る体・服・髪・小物はすべてコードで作る仮モデル(マニフェストの art=placeholder)。
import * as T from 'three'

// 骨: [名前, 親, 親からの位置(x,y,z) メートル]。身長およそ1.75m、腰の高さ0.95m
export const RIG_NAME = 'noir-rig-v1'
export const RIG = [
  ['Hips', null, [0, .95, 0]],
  ['Spine', 'Hips', [0, .12, 0]], ['Chest', 'Spine', [0, .17, 0]], ['Neck', 'Chest', [0, .2, 0]], ['Head', 'Neck', [0, .1, 0]],
  ['LShoulder', 'Chest', [.075, .16, 0]], ['LUpperArm', 'LShoulder', [.11, 0, 0]], ['LLowerArm', 'LUpperArm', [0, -.29, 0]], ['LHand', 'LLowerArm', [0, -.26, 0]],
  ['RShoulder', 'Chest', [-.075, .16, 0]], ['RUpperArm', 'RShoulder', [-.11, 0, 0]], ['RLowerArm', 'RUpperArm', [0, -.29, 0]], ['RHand', 'RLowerArm', [0, -.26, 0]],
  ['LUpperLeg', 'Hips', [.09, -.04, 0]], ['LLowerLeg', 'LUpperLeg', [0, -.44, 0]], ['LFoot', 'LLowerLeg', [0, -.43, 0]],
  ['RUpperLeg', 'Hips', [-.09, -.04, 0]], ['RLowerLeg', 'RUpperLeg', [0, -.44, 0]], ['RFoot', 'RLowerLeg', [0, -.43, 0]],
]
export const SKIN = ['#f3d6c1', '#e8c0a0', '#d6a27c', '#b67d55', '#8a5a3b', '#5b3a28']
export const HAIR = ['#141110', '#3a2618', '#6b4428', '#a57a48', '#d9c39a', '#8d8f94', '#e8e4dc', '#6e1f22']
export const BUILD = [{ w: .9, d: .92 }, { w: 1, d: 1 }, { w: 1.14, d: 1.1 }] // 細身・標準・がっしり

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
const capsule = (r, len) => G('cap' + r + len, () => new T.CapsuleGeometry(r, len, 6, 12))
const sphere = r => G('sph' + r, () => new T.SphereGeometry(r, 24, 16))
const cyl = (r1, r2, h, s = 20) => G('cyl' + r1 + r2 + h + s, () => new T.CylinderGeometry(r1, r2, h, s))
const box = (x, y, z) => G('box' + x + y + z, () => new T.BoxGeometry(x, y, z))
function mesh(g, m, at = [0, 0, 0], rot = null, scale = null) {
  const o = new T.Mesh(g, m); o.position.set(...at); if (rot) o.rotation.set(...rot); if (scale) o.scale.set(...scale)
  o.castShadow = true; o.receiveShadow = true; return o
}

export class Avatar {
  constructor() {
    this.root = new T.Group(); this.root.name = 'Avatar'
    this.bones = {}
    for (const [name, parent, pos] of RIG) {
      const b = new T.Bone(); b.name = name; b.position.set(...pos)
      ;(parent ? this.bones[parent] : this.root).add(b); this.bones[name] = b
    }
    this.rest = Object.fromEntries(Object.entries(this.bones).map(([k, b]) => [k, b.quaternion.clone()]))
    this.skeleton = new T.Skeleton(Object.values(this.bones))
    this.layers = {} // 部位ごとに付けたもの(付け替えのときに外す)
    this.settings = { face: 0, skin: 1, hairColor: 0, build: 1, mood: 0, beard: 0 }
    this.look = {}
    this.emote = null; this.t = 0
    // 腕を少し下ろした自然な立ち姿
    this.pose = { LUpperArm: [0, 0, .1], RUpperArm: [0, 0, -.1], LLowerArm: [-.15, 0, 0], RLowerArm: [-.15, 0, 0] }
  }
  // 部位の付け替え。物は骨の子にするので、骨が動けば一緒に動く
  layer(slot, parts) {
    for (const o of this.layers[slot] || []) o.removeFromParent()
    this.layers[slot] = parts
  }
  attach(boneName, obj) { this.bones[boneName].add(obj); return obj }

  // 体(肌・体型・顔・表情・ひげ)
  setBody(settings = this.settings, avatarLook = {}) {
    this.settings = { ...this.settings, ...settings }
    const s = this.settings, b = BUILD[avatarLook.build === 'slim' ? 0 : avatarLook.build === 'broad' ? 2 : s.build] || BUILD[1]
    const skin = mat(SKIN[avatarLook.skin ?? s.skin] || SKIN[1], { rough: .55, sheen: .3 })
    this.skinMat = skin; this.b = b
    const P = []
    P.push(this.attach('Hips', mesh(capsule(.13 * b.w, .06), skin, [0, .02, 0], [0, 0, Math.PI / 2], [1, 1, .8 * b.d])))
    P.push(this.attach('Spine', mesh(capsule(.125 * b.w, .1), skin, [0, .08, 0], null, [1, 1, .75 * b.d])))
    P.push(this.attach('Chest', mesh(capsule(.15 * b.w, .08), skin, [0, .09, 0], null, [1, 1, .72 * b.d])))
    P.push(this.attach('Neck', mesh(capsule(.045, .06), skin, [0, .04, 0])))
    for (const side of ['L', 'R']) {
      P.push(this.attach(side + 'UpperArm', mesh(capsule(.045 * b.w, .2), skin, [0, -.14, 0])))
      P.push(this.attach(side + 'LowerArm', mesh(capsule(.038 * b.w, .19), skin, [0, -.13, 0])))
      P.push(this.attach(side + 'Hand', mesh(box(.06, .09, .028), skin, [0, -.05, 0])))
      P.push(this.attach(side + 'UpperLeg', mesh(capsule(.07 * b.w, .32), skin, [0, -.22, 0])))
      P.push(this.attach(side + 'LowerLeg', mesh(capsule(.052 * b.w, .32), skin, [0, -.22, 0])))
    }
    this.layer('body', P)
    this.setFace()
    if (!this.layers.shoes?.length) this.setShoes(null)
  }
  setFace() {
    const s = this.settings, skin = this.skinMat, F = []
    // 顔の形6種: 頭の縦横比・あご・鼻の大きさを変える
    const shapes = [[1, 1.12, .95], [.95, 1.15, .9], [1.04, 1.08, 1], [.97, 1.2, .92], [1.06, 1.05, 1.02], [.92, 1.1, .96]][s.face] || [1, 1.1, 1]
    const head = mesh(sphere(.105), skin, [0, .09, .005], null, [shapes[0], shapes[1], shapes[2]])
    F.push(this.attach('Head', head))
    const dark = mat('#1a1414', { rough: .3 }), lip = mat(new T.Color(SKIN[s.skin] || SKIN[1]).multiplyScalar(.78).getStyle(), { rough: .5 })
    const brow = mat(HAIR[s.hairColor] || HAIR[0], { rough: .8 })
    const mood = s.mood // 0 ふつう 1 笑顔 2 自信 3 真剣 4 驚き
    for (const x of [-.036, .036]) {
      F.push(this.attach('Head', mesh(sphere(.011), dark, [x, .105, .093], null, [1, mood === 4 ? 1.3 : .8, .6])))
      const bt = mood === 3 ? (x > 0 ? -.25 : .25) : mood === 2 ? (x > 0 ? .15 : -.15) : 0
      F.push(this.attach('Head', mesh(box(.03, .006, .008), brow, [x, .128 + (mood === 4 ? .008 : 0), .095], [0, 0, bt])))
    }
    F.push(this.attach('Head', mesh(box(.016, .03, .02), skin, [0, .085, .104], [-.25, 0, 0], [1, [1, .9, 1.1, .95, 1.05, .92][s.face] || 1, 1])))
    const smile = mood === 1 ? .35 : mood === 2 ? .15 : 0
    F.push(this.attach('Head', mesh(box(.034 + smile * .02, .006, .006), lip, [0, .052, .098], [0, 0, 0], [1, mood === 4 ? 2.5 : 1, 1])))
    if (smile) for (const x of [-.019, .019]) F.push(this.attach('Head', mesh(box(.008, .005, .006), lip, [x, .056, .096], [0, 0, x > 0 ? smile : -smile])))
    for (const x of [-.1, .1]) F.push(this.attach('Head', mesh(sphere(.018), skin, [x * shapes[0], .09, 0], null, [.5, 1, .8])))
    // ひげ5種(0=なし)
    if (s.beard) {
      const hc = mat(HAIR[s.hairColor] || HAIR[0], { rough: .9 })
      if (s.beard === 1) F.push(this.attach('Head', mesh(box(.05, .008, .01), hc, [0, .066, .1])))
      if (s.beard >= 2) F.push(this.attach('Head', mesh(sphere(.07), hc, [0, .04, .045], null, [1.2, s.beard === 4 ? 1 : .55, .9])))
      if (s.beard === 3) F.push(this.attach('Head', mesh(box(.05, .008, .01), hc, [0, .066, .1])))
    }
    this.layer('face', F)
  }
  // 髪型: shape は台帳の look.shape。tint があれば髪色より優先
  setHair(look = {}) {
    const c = mat(look.tint || HAIR[this.settings.hairColor] || HAIR[0], { rough: .75, emissive: look.glow ? look.tint : null })
    const H = [], at = (g, p, r, s) => H.push(this.attach('Head', mesh(g, c, p, r, s)))
    // 頭の上半分だけを覆う半球(顔にかぶらないよう、額より上と後頭部だけ)
    const dome = G('dome', () => new T.SphereGeometry(.114, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5))
    const cap = (y = .13, sy = .62) => { at(dome, [0, .1 + (y - .13) * .5, -.006], [-.28, 0, 0], [1.03, 1 + (sy - .62) * .6, 1.05]); at(sphere(.1), [0, .08, -.045], null, [1.02, .9, .8]) }
    switch (look.shape) {
      case 'buzz': at(dome, [0, .1, -.004], [-.28, 0, 0], [.99, .9, 1.01]); break
      case 'crop': cap(.12, .7); break
      case 'part': cap(.125, .7); at(box(.12, .03, .1), [-.02, .2, .02], [0, 0, .25]); break
      case 'slick': cap(.125, .72); at(sphere(.1), [0, .13, -.045], null, [1, .7, 1.1]); break
      case 'undercut': at(dome, [0, .1, -.004], [-.28, 0, 0], [.98, .85, 1]); at(box(.15, .05, .16), [0, .2, 0], [.1, 0, 0]); break
      case 'pomp': cap(.12, .7); at(sphere(.07), [0, .21, .05], null, [1.3, .8, 1]); break
      case 'bob': cap(.13, .72); at(cyl(.12, .125, .13), [0, .05, -.01]); break
      case 'long': cap(.13, .72); at(box(.24, .3, .1), [0, -.03, -.06]); break
      case 'pony': cap(.13, .7); at(capsule(.03, .14), [0, .05, -.13], [.4, 0, 0]); break
      case 'curls': for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; at(sphere(.04), [Math.cos(a) * .085, .16 + (i % 2) * .03, Math.sin(a) * .085 - .01]) } cap(.12, .65); break
      case 'braids': cap(.12, .68); for (const x of [-.06, 0, .06]) at(capsule(.018, .22), [x, -.02, -.1]); break
      case 'bun': cap(.12, .68); at(sphere(.05), [0, .2, -.08]); break
      case 'waves': cap(.13, .74); at(box(.22, .16, .12), [0, .04, -.06]); at(sphere(.05), [.08, .17, .06]); break
      default: cap()
    }
    this.layer('hair', H)
  }
  // 衣装: look.cut(suit/jacket/vest/knit/double/tux/coat/dress)、base・accent の色、pattern、glow
  setOutfit(look = {}) {
    const b = this.b || BUILD[1], base = look.base || '#2b2a2c', acc = look.accent || '#f1eee8'
    const cloth = look.pattern ? patterned(base, look.pattern) : mat(base, { rough: look.cut === 'tux' ? .45 : .8, sheen: look.cut === 'dress' ? .6 : .2 })
    const accent = mat(acc, { rough: .5, metal: /#[bd][0-9a-f]8/i.test(acc) ? .6 : 0, emissive: look.glow ? acc : null })
    const shirt = mat('#f1eee8', { rough: .7 }), O = [], at = (bone, g, m, p, r, s) => O.push(this.attach(bone, mesh(g, m, p, r, s)))
    // 体より少し大きく作り、肌が服を突き抜けないようにする(体の部品は服の内側に入る)
    const k = 1.12
    const top = cloth
    at('Hips', capsule(.13 * b.w * k, .07), look.cut === 'dress' ? cloth : mat('#1d1c1e', { rough: .8 }), [0, .02, 0], [0, 0, Math.PI / 2], [1, 1, .82 * b.d])
    at('Spine', capsule(.125 * b.w * k, .11), top, [0, .08, 0], null, [1, 1, .78 * b.d])
    at('Chest', capsule(.152 * b.w * k, .09), top, [0, .09, 0], null, [1, 1, .76 * b.d])
    if (look.cut !== 'knit') {
      // シャツの襟元とネクタイ/蝶ネクタイ
      at('Chest', box(.07, .12, .01), shirt, [0, .14, .13 * b.d], [-.12, 0, 0])
      if (look.cut === 'tux' || look.cut === 'dress') at('Chest', box(.06, .02, .02), mat('#0b0b0c', { rough: .4 }), [0, .2, .135 * b.d])
      else if (look.cut !== 'vest') at('Chest', box(.022, .14, .01), accent, [0, .12, .137 * b.d], [-.12, 0, 0])
      // 襟(ラペル)
      if (['suit', 'double', 'tux', 'coat', 'jacket'].includes(look.cut)) for (const x of [-.045, .045]) at('Chest', box(.035, .16, .012), look.cut === 'tux' ? accent : cloth, [x, .11, .13 * b.d], [-.12, 0, x > 0 ? -.35 : .35])
      if (look.cut === 'double') for (const y of [.02, .07]) for (const x of [-.03, .03]) at('Chest', sphere(.008), accent, [x, y, .145 * b.d])
    } else at('Neck', cyl(.055, .06, .06), cloth, [0, .02, 0])
    for (const side of ['L', 'R']) {
      if (look.cut !== 'vest') {
        at(side + 'UpperArm', capsule(.052 * b.w * k, .2), cloth, [0, -.14, 0])
        at(side + 'LowerArm', capsule(.045 * b.w * k, .17), cloth, [0, -.12, 0])
        at(side + 'LowerArm', cyl(.04, .04, .02), shirt, [0, -.215, 0])
      } else at(side + 'UpperArm', capsule(.05 * b.w * k, .2), shirt, [0, -.14, 0]), at(side + 'LowerArm', capsule(.043 * b.w * k, .17), shirt, [0, -.12, 0])
      if (look.cut === 'dress') continue
      at(side + 'UpperLeg', capsule(.075 * b.w * k, .32), mat(look.cut === 'jacket' || look.cut === 'knit' ? '#1d1c1e' : base, { rough: .8 }), [0, -.22, 0])
      at(side + 'LowerLeg', capsule(.058 * b.w * k, .32), mat(look.cut === 'jacket' || look.cut === 'knit' ? '#1d1c1e' : base, { rough: .8 }), [0, -.22, 0])
    }
    if (look.cut === 'dress') at('Hips', cyl(.17 * b.w, .34 * b.w, .82, 28), cloth, [0, -.4, 0])
    if (look.cut === 'coat') at('Hips', cyl(.165 * b.w, .2 * b.w, .5, 24), cloth, [0, -.2, 0])
    this.layer('outfit', O)
  }
  setShoes(look = null) {
    const c = mat(look?.color || '#141214', { rough: look?.gloss ? .15 : .55, metal: look?.gloss ? .2 : 0, emissive: look?.glow ? look.color : null }), S = []
    for (const side of ['L', 'R']) {
      S.push(this.attach(side + 'Foot', mesh(box(.085, .06, .24), c, [0, -.01, .05])))
      if (look?.shape === 'boot') S.push(this.attach(side + 'Foot', mesh(cyl(.055, .05, .12), c, [0, .06, 0])))
      if (look?.shape === 'heel') S.push(this.attach(side + 'Foot', mesh(box(.02, .07, .02), c, [0, -.05, -.06])))
      if (look?.accent) S.push(this.attach(side + 'Foot', mesh(box(.087, .02, .04), mat(look.accent, { metal: .9, rough: .25 }), [0, -.02, .16])))
      if (look?.shape === 'sneaker') S.push(this.attach(side + 'Foot', mesh(box(.088, .02, .245), mat('#e8e4dc'), [0, -.035, .05])))
    }
    this.layer('shoes', S)
  }
  setHat(look = null) {
    if (!look) return this.layer('hat', [])
    const c = mat(look.color, { rough: .7, metal: look.shape === 'crown' ? .9 : 0, emissive: look.glow ? look.color : null }), H = [], at = (g, p, r, s) => H.push(this.attach('Head', mesh(g, c, p, r, s)))
    const band = mat('#0b0b0c', { rough: .5 })
    switch (look.shape) {
      case 'cap': at(cyl(.12, .115, .06), [0, .19, .0]); at(box(.12, .01, .08), [0, .165, .1], [.15, 0, 0]); break
      case 'beanie': at(G('dome2', () => new T.SphereGeometry(.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * .55)), [0, .11, -.005], [-.2, 0, 0], [1, 1.05, 1]); break
      case 'beret': at(cyl(.14, .1, .04), [0, .2, -.01], [0, 0, .2]); break
      case 'bowler': at(G('dome2', () => new T.SphereGeometry(.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * .55)), [0, .15, 0]); at(cyl(.16, .16, .01), [0, .16, 0]); break
      case 'top': at(cyl(.11, .11, .2), [0, .27, 0]); at(cyl(.17, .17, .012), [0, .17, 0]); H.push(this.attach('Head', mesh(cyl(.112, .112, .03), band, [0, .19, 0]))); break
      case 'crown': for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; at(box(.03, .07, .01), [Math.cos(a) * .1, .23, Math.sin(a) * .1], [0, -a + Math.PI / 2, 0]) } at(cyl(.11, .11, .03), [0, .2, 0]); break
      default: // fedora / trilby
        at(cyl(.1, .115, .11), [0, .22, 0]); at(cyl(look.shape === 'trilby' ? .15 : .18, look.shape === 'trilby' ? .15 : .18, .012), [0, .17, 0])
        H.push(this.attach('Head', mesh(cyl(.116, .116, .025), band, [0, .185, 0])))
    }
    this.layer('hat', H)
  }
  setEyewear(look = null) {
    if (!look) return this.layer('eyewear', [])
    const lens = mat(look.lens, { metal: .6, rough: .08, emissive: look.glow ? '#666' : null }), rim = mat(look.rim, { metal: .8, rough: .3 }), E = []
    const w = look.shape === 'shield' ? .1 : .038
    if (look.shape === 'shield') E.push(this.attach('Head', mesh(box(.12, .035, .01), lens, [0, .107, .105])))
    else for (const x of [-.036, .036]) {
      E.push(this.attach('Head', mesh(look.shape === 'round' ? cyl(.019, .019, .006, 18) : box(w, .026, .006), lens, [x, .106, .106], look.shape === 'round' ? [Math.PI / 2, 0, 0] : null)))
    }
    E.push(this.attach('Head', mesh(box(.12, .006, .006), rim, [0, .12, .106])))
    for (const x of [-.06, .06]) E.push(this.attach('Head', mesh(box(.004, .004, .09), rim, [x, .112, .065])))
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
  // 本番の衣装(GLB)を着せる: GLB の SkinnedMesh の骨を、名前でこのアバターの骨に付け替える
  attachSkinned(slot, gltfScene) {
    const parts = []
    gltfScene.traverse(o => {
      if (!o.isSkinnedMesh) return
      const bones = o.skeleton.bones.map(b => this.bones[b.name] || null)
      if (bones.some(b => !b)) { console.warn('骨の名前が', RIG_NAME, 'と合わない', o.name); return }
      const sk = new T.Skeleton(bones, o.skeleton.boneInverses)
      const m = new T.SkinnedMesh(o.geometry, o.material); m.bind(sk, o.bindMatrix); m.castShadow = true
      this.root.add(m); parts.push(m)
    })
    this.layer(slot, parts)
    return parts.length
  }

  // 動き: 立ち姿の呼吸と重心移動、エモートは2秒前後の簡単な動き(仮のアニメーション)
  play(name) { this.emote = { name, t: 0 } }
  update(dt) {
    this.t += dt
    const t = this.t, B = this.bones
    for (const [k, q] of Object.entries(this.rest)) B[k].quaternion.copy(q)
    const rot = (k, x = 0, y = 0, z = 0) => { const e = new T.Euler(x, y, z); B[k].quaternion.multiply(new T.Quaternion().setFromEuler(e)) }
    for (const [k, [x, y, z]] of Object.entries(this.pose)) rot(k, x, y, z)
    rot('Chest', Math.sin(t * 1.6) * .012); rot('Hips', 0, Math.sin(t * .4) * .03, Math.sin(t * .5) * .015); rot('Head', Math.sin(t * .7) * .02, Math.sin(t * .3) * .08)
    const e = this.emote
    if (!e) return
    e.t += dt
    const p = Math.min(1, e.t / (EMOTE_LEN[e.name] || 2)), s = Math.sin(p * Math.PI), w = Math.sin(e.t * 9)
    switch (EMOTE_KIND[e.name] || 'nod') {
      case 'nod': rot('Head', Math.sin(e.t * 8) * .25 * s); break
      case 'wave': rot('RUpperArm', 0, 0, -2.4 * s); rot('RLowerArm', 0, 0, w * .4 * s); break
      case 'thumb': rot('RUpperArm', -1.1 * s, 0, -.5 * s); rot('RLowerArm', -1.2 * s); break
      case 'clap': rot('LUpperArm', -1 * s, 0, -.35 * s); rot('RUpperArm', -1 * s, 0, .35 * s); rot('LLowerArm', -.6 * s, 0, -(.2 + w * .2) * s); rot('RLowerArm', -.6 * s, 0, (.2 + w * .2) * s); break
      case 'think': rot('RUpperArm', -.8 * s, 0, -.6 * s); rot('RLowerArm', -2.2 * s); rot('Head', .15 * s, 0, .1 * s); break
      case 'shrug': rot('LShoulder', 0, 0, .25 * s); rot('RShoulder', 0, 0, -.25 * s); rot('LLowerArm', -.8 * s); rot('RLowerArm', -.8 * s); rot('Head', 0, 0, .15 * s); break
      case 'bow': rot('Spine', .45 * s); rot('Chest', .2 * s); break
      case 'salute': rot('RUpperArm', -.4 * s, 0, -1.6 * s); rot('RLowerArm', -1.9 * s); break
      case 'tip': rot('RUpperArm', -.6 * s, 0, -1.7 * s); rot('RLowerArm', -2 * s); rot('Head', .12 * s); break
    }
    if (p >= 1) this.emote = null
  }
}
// エモートの id(台帳の look.anim)→ 動きの種類。【仮】専用の動きがないものは近い動きで代用している
export const EMOTE_KIND = { nod: 'nod', wave: 'wave', thumb: 'thumb', clap: 'clap', think: 'think', shrug: 'shrug', tip: 'tip', chipspin: 'thumb', flick: 'wave', sip: 'think', salute: 'salute', gg: 'thumb', nice: 'clap', bow: 'bow', tie: 'think', tower: 'clap', slowclap: 'clap', shades: 'tip', fan: 'wave', crown: 'tip' }
export const EMOTE_OWN = new Set(['nod', 'wave', 'thumb', 'clap', 'think', 'shrug', 'tip', 'salute', 'bow'])
const EMOTE_LEN = { slowclap: 3, bow: 2.4 }

// 模様のある布(縦縞・大理石)を Canvas で作る
function patterned(base, pattern) {
  const key = base + pattern
  if (mats.has(key)) return mats.get(key)
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128)
  if (pattern === 'stripe') { g.strokeStyle = 'rgba(220,220,225,.35)'; g.lineWidth = 1; for (let x = 4; x < 128; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke() } }
  else { g.strokeStyle = 'rgba(235,235,240,.25)'; g.lineWidth = 1.2; for (let i = 0; i < 9; i++) { g.beginPath(); let x = Math.random() * 128, y = 0; g.moveTo(x, y); while (y < 128) { x += Math.random() * 16 - 8; y += 9; g.lineTo(x, y) } g.stroke() } }
  const tex = new T.CanvasTexture(c); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(2, 2); tex.colorSpace = T.SRGBColorSpace
  const m = new T.MeshStandardMaterial({ map: tex, roughness: .75 }); mats.set(key, m); return m
}
