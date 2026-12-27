// ラウンジの撮影台。部屋は1枚の絵(art/home/lounge.webp、CSS)で、ここでは人物と品物だけを透明な画面に描く。
// 絵を撮ったカメラ(高さ・画角・地平線)を絵から割り出して同じカメラで人物を描くので、どこへ寄っても人物は敷物の上に座ったまま、絵とずれない。
// 絵を差し替えるときは、PHOTO の数字(地平線、敷物の中心)と、下の灯りを合わせる。
import * as T from 'three'

// 絵の寸法(px): 地平線の高さ hy、奥行きの倍率 f、敷物の中心 x。カメラは床から .85m、敷物の中心まで 5m → 人物の所で 1m = 500px
const PHOTO = { w: 2400, h: 1080, cx: 960, hy: 575, f: 2500, rug: 932, eye: .85, d: 5 }
// 展示ごとの寄り方: top〜bot(m)が、上の見出しと下の帯の間に収まる
export const STATIONS = {
  avatar:  { label: '仮面',         top: 1.55, bot: .60, yaw: .10 },
  closet:  { label: '衣装',         top: 1.49, bot: -.13, yaw: -.22 },
  crown:   { label: '王冠',         top: 1.64, bot: .92, yaw: .20 },
  table:   { label: 'カードとチップ', top: 1.40, bot: .40, yaw: 0, item: true, at: [0, .03, 0], h: .235 },
  stage:   { label: 'エモート',     top: 1.49, bot: -.13, yaw: 0 },
}
// 部屋に入ったときの全景(座った姿の全身と敷物が見える)
export const WIDE = [1.56, -.08]
const LIGHT = { top: '#ffe2ba', sconce: '#ff9f48', fill: '#ffcf9c' }
const FOV = 24, BAND = [.115, .845]

export class LoungeScene {
  constructor(canvas, { quality = 'mid', scale = 1.5 } = {}) {
    this.quality = quality
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(scale); r.setClearColor(0, 0); r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap
    const s = this.scene = new T.Scene(), pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(studio(), .02).texture; s.environmentIntensity = .5; pm.dispose()
    this.camera = new T.PerspectiveCamera(FOV, 2, .1, 20)
    this.photo = new T.PerspectiveCamera(Math.atan(PHOTO.hy / PHOTO.f) * 360 / Math.PI, 1, 1, 12); this.photo.position.set(0, PHOTO.eye, PHOTO.d)
    this.station = 'avatar'; this.zoomBy = 1; this.yaw = 0; this.spin = 0
    this.cam = [STATIONS.avatar.top, STATIONS.avatar.bot]; this.move = null; this.free = .65; this.onView = () => {}
    this.turn = new T.Group(); this.items = new T.Group(); this.items.visible = false; s.add(this.turn, this.items)   // turn: 人物と椅子、items: カードとチップ
    this.anims = new Set()
    // 絵と同じ灯り: 真上から細く落ちる暖かい灯り(影はこの1つだけ)、後ろの壁灯2つの縁の光、正面の弱い返し
    const spot = (c, i, p, t, a, pen) => { const l = new T.SpotLight(c, i, 9, a, pen, 1.6); l.position.set(...p); l.target.position.set(...t); s.add(l, l.target); return l }
    const k = this.key = spot(LIGHT.top, 58, [-.14, 3.7, 1.15], [0, .8, 0], .30, .9)
    k.castShadow = true; k.shadow.autoUpdate = false; k.shadow.mapSize.setScalar(quality === 'low' ? 1024 : 2048); k.shadow.camera.near = 1.6; k.shadow.camera.far = 5; k.shadow.bias = -.0004; k.shadow.normalBias = .006; k.shadow.radius = 6
    // 壁灯は椅子の背にさえぎられる。影は向きや服が変わったときだけ描き直す
    this.sconces = [-1.7, 1.7].map(x => { const l = spot(LIGHT.sconce, 9.5, [x, 1.75, -1.9], [0, 1.0, 0], .55, .9), h = l.shadow; l.castShadow = true; h.mapSize.setScalar(512); h.camera.near = 1; h.camera.far = 5; h.bias = -.001; h.normalBias = .012; h.autoUpdate = false; h.needsUpdate = true; return l })
    spot(LIGHT.fill, 5.5, [-1.7, 1.35, 3.2], [0, .95, 0], .4, 1)
    spot(LIGHT.fill, 12, [.5, .22, 2.9], [0, .22, .3], .26, 1)   // 磨いた床の照り返し: すねと靴の形が見えるくらい
    // 敷物に落ちる影: 椅子の下の接地の影と、真上の灯りの影
    const flat = (m, y, z) => { const f = new T.Mesh(new T.PlaneGeometry(2.3, 2.3), m); f.rotation.x = -Math.PI / 2; f.position.set(0, y, z); this.turn.add(f); return f }
    flat(new T.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, toneMapped: false }), .001, .06)
    const floor = new T.ShadowMaterial({ opacity: .62, depthWrite: false }); flat(floor, .002, 0).receiveShadow = true
    // 床の影は真上の灯りだけ(壁灯の影は、絵の敷物にもう描かれている)
    floor.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('getShadowMask()', 'getShadow( spotShadowMap[ 0 ], spotLightShadows[ 0 ].shadowMapSize, spotLightShadows[ 0 ].shadowIntensity, spotLightShadows[ 0 ].shadowBias, spotLightShadows[ 0 ].shadowRadius, vSpotLightCoord[ 0 ] )') }
    this.turn.position.x = (PHOTO.rug - PHOTO.cx) / PHOTO.f * PHOTO.d
  }
  resize(w, h) { this.w = w; this.h = h; this.renderer.setSize(w, h, false) }
  go(key) {
    const st = STATIONS[key]; if (!st) return
    const swap = !!st.item !== !!STATIONS[this.station].item
    this.station = key; this.zoomBy = 1; this.spin = st.yaw
    this.items.visible = !!st.item; this.turn.visible = !st.item
    if (swap) { this.cam = [st.top, st.bot]; this.move = null; this.yaw = st.yaw - .5 } else this.move = { t: 0, from: [...this.cam], to: [st.top, st.bot] }
  }
  reset() { this.go(this.station) }
  // 時計やピンのような小さな物を選ぶ間だけ、その場所へ寄る。null でいつもの寄り方に戻る
  focus(v) { const st = v || STATIONS[this.station]; this.zoomBy = 1; this.spin = st.yaw; this.move = { t: 0, from: [...this.cam], to: [st.top, st.bot] } }
  // 部屋は絵なので動かさず、人物(品物)を回す
  drag(dx) { this.spin = clamp(this.spin + dx * .009, -1.25, 1.25) }
  zoom(f) { this.zoomBy = clamp(this.zoomBy * f, .62, 1.4) }
  // 寄りや回転の途中か
  get moving() { return !!this.move || this.yaw !== this.spin }
  // いま画面に入れる、絵の中の四角(px)。人物は、選ぶ欄に隠れない側の真ん中に来る
  crop() {
    const [t, b] = this.cam, m = PHOTO.f / PHOTO.d, y = v => PHOTO.hy + (PHOTO.eye - v) * m, z = this.zoomBy, mid = (t + b) / 2, half = (t - b) / 2 * z
    const h = 2 * half * m / (BAND[1] - BAND[0]), w = h * this.w / this.h
    return { x: PHOTO.rug - w * this.free / 2, y: y(mid + half) - BAND[0] * h, w, h }
  }
  render(dt, raw, calm = false) {
    const m = this.move, st = STATIONS[this.station]
    if (m) { m.t = Math.min(1, m.t + (raw ?? dt) / .8); const k = m.t < .5 ? 4 * m.t ** 3 : 1 - (2 - 2 * m.t) ** 3 / 2; this.cam = m.from.map((v, i) => v + (m.to[i] - v) * k); if (m.t >= 1) this.move = null }
    this.yaw += (this.spin - this.yaw) * Math.min(1, (raw ?? dt) * 7); if (Math.abs(this.spin - this.yaw) < .0006) this.yaw = this.spin
    this.key.shadow.needsUpdate = !calm
    if ((this.stale = (this.stale || 0) - (raw ?? dt)) < 0 || Math.abs(this.yaw - (this.lit ?? 9)) > .02) { this.lit = this.yaw; this.stale = 1; for (const l of this.sconces) l.shadow.needsUpdate = true }
    this.turn.rotation.y = this.yaw; this.items.rotation.y = this.yaw
    for (const f of this.anims) f(dt)
    const c = this.crop(); this.onView(c, this.h / c.h, st.item ? 1 : clamp((1000 - c.h) / 420, 0, 1))
    let cam = this.photo
    if (st.item) {
      cam = this.camera; const d = st.h * this.zoomBy / 2 / Math.tan(FOV * Math.PI / 360), a = st.at, e = st.pitch ?? .42
      cam.aspect = this.w / this.h; cam.position.set(a[0], a[1] + Math.sin(e) * d, a[2] + Math.cos(e) * d); cam.lookAt(...a); cam.setViewOffset(this.w, this.h, this.w * (.5 - this.free / 2), 0, this.w, this.h)
    } else { cam.aspect = PHOTO.cx / PHOTO.hy; cam.setViewOffset(PHOTO.cx * 2, PHOTO.hy * 2, c.x, c.y, c.w, c.h) }
    this.renderer.render(this.scene, cam)
  }
  dispose() { this.renderer.dispose() }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// 映り込み用の部屋: 絵と同じく、茶色い木の壁、真上の灯り、左右の壁灯と真鍮の線、緑の敷物の照り返し
function studio() {
  const s = new T.Scene(), box = (w, h, d, p, c, k) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); s.add(m) }
  s.add(new T.Mesh(new T.SphereGeometry(12, 24, 16), new T.MeshBasicMaterial({ color: '#1a0f08', side: T.BackSide })))
  box(2.2, 2.2, .1, [-.4, 7, 1.6], '#ffdcae', 13); box(.45, 2, .1, [-5, 2.2, -3.4], '#ff9440', 20); box(.45, 2, .1, [5, 2.2, -3.4], '#ff9440', 20)
  for (const x of [-7, 7]) box(.14, 7, .1, [x, 1, .5], '#d08a3c', 3)
  box(.8, 4, .1, [-5.2, 1.6, 4.6], '#ffd9a8', 2.6); box(4, 1.4, .1, [3.4, 3.4, 5.4], '#5a3a22', 1.1); box(7, 7, .1, [0, -4, 1], '#12352a', .5)
  return s
}
function blob() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 8, 64, 64, 62)
  r.addColorStop(0, 'rgba(0,0,0,.9)'); r.addColorStop(.3, 'rgba(0,0,0,.78)'); r.addColorStop(.5, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c)
}
