// ラウンジの撮影台。部屋は1枚の絵(art/home/lounge.webp、CSS)で、ここでは人物と品物だけを透明な画面に描く。
// 部屋の絵(作り方は noir9/home/tools/room.py)と同じカメラで人物を描くので、どこへ寄っても人物は光の輪の真ん中に座ったまま、絵とずれない。
// 絵を差し替えるときは、PHOTO の数字(地平線、床の輪の中心)と、下の灯りを合わせる。
// 3Dを描けない機械では、this.flat が真になる。寄り方の計算だけをして、人物は用意した絵を置く(main.js)
import * as T from 'three'

// 絵の寸法(px): 地平線の高さ hy、奥行きの倍率 f、床の輪の中心 x。カメラは床から .85m、輪の中心まで 5m → 人物の所で 1m = 500px
const PHOTO = { cx: 960, hy: 575, f: 2500, rug: 960, eye: .85, d: 5 }
// 展示ごとの寄り方: top〜bot(m)が、上の見出しと下の帯の間に収まる
export const STATIONS = {
  avatar:  { label: '仮面',         top: 1.55, bot: .60, yaw: .10 },
  closet:  { label: '衣装',         top: 1.49, bot: -.13, yaw: -.22 },
  crown:   { label: '王冠',         top: 1.64, bot: .92, yaw: .20 },
  table:   { label: 'カードとチップ', top: 1.40, bot: .40, yaw: 0, item: true, at: [0, .015, .01], h: .285 },
  stage:   { label: 'エモート',     top: 1.49, bot: -.13, yaw: 0 },
}
const LIGHT = { top: '#fff1de', fill: '#fff5ea' }
const FOV = 24, BAND = [.10, .80]

export class LoungeScene {
  constructor(canvas, { quality = 'mid', scale = 1.5 } = {}) {
    this.quality = quality
    this.station = 'avatar'; this.zoomBy = 1; this.yaw = 0; this.spin = 0; this.shine = 1
    this.cam = [STATIONS.avatar.top, STATIONS.avatar.bot]; this.move = null; this.free = .65; this.onView = () => {}; this.anims = new Set()
    this.turn = new T.Group(); this.items = new T.Group(); this.items.visible = false
    const s = this.scene = new T.Scene(); s.add(this.turn, this.items)   // turn: 人物と椅子、items: カードとチップ
    let r; try { r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }) } catch (e) { console.warn('3Dを描けません', e); this.flat = true; return }
    r.setPixelRatio(scale); r.setClearColor(0, 0); r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap
    const pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(studio(), .006).texture; s.environmentIntensity = .62; pm.dispose()
    this.camera = new T.PerspectiveCamera(FOV, 2, .1, 20)
    this.photo = new T.PerspectiveCamera(Math.atan(PHOTO.hy / PHOTO.f) * 360 / Math.PI, 1, 1, 12); this.photo.position.set(0, PHOTO.eye, PHOTO.d)
    // 絵と同じ灯り: 真上から細く落ちる暖かい灯り(影はこの1つだけ)、正面の弱い返し。後ろの壁灯の縁の光は、映り込み(studio)の金色の柱が受け持つ(灯りを増やすと、磨いた椅子を描くのが一気に重くなる)
    const spot = (c, i, p, t, a, pen) => { const l = new T.SpotLight(c, i, 9, a, pen, 1.6); l.position.set(...p); l.target.position.set(...t); s.add(l, l.target); return l }
    const k = this.key = spot(LIGHT.top, 44, [-.14, 3.7, 1.15], [0, .8, 0], .30, .9)
    k.castShadow = true; k.shadow.autoUpdate = false; k.shadow.mapSize.setScalar(quality === 'low' ? 1024 : 2048); k.shadow.camera.near = 1.6; k.shadow.camera.far = 5; k.shadow.bias = -.0004; k.shadow.normalBias = .006; k.shadow.radius = 6
    spot(LIGHT.fill, 30, [-2.4, 2.2, 2.2], [0, .9, 0], .4, 1)
    spot(LIGHT.fill, 4, [1.2, .5, 2.9], [0, .12, .4], .26, 1)   // 磨いた床の照り返し: すねと靴の形が見えるくらい
    // 椅子の下の接地の影。磨いた黒い石なので、ほかの影は落ちず、映り込み(Mirror)が見える
    const f = new T.Mesh(new T.PlaneGeometry(1.9, 1.9), new T.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, toneMapped: false })); f.rotation.x = -Math.PI / 2; f.position.set(0, .001, .04); this.turn.add(f)
    this.turn.position.x = (PHOTO.rug - PHOTO.cx) / PHOTO.f * PHOTO.d
    if (quality !== 'low') this.mirror = new Mirror(quality === 'high' ? .5 : .34)
  }
  resize(w, h) { this.w = w; this.h = h; this.renderer?.setSize(w, h, false) }
  // 着せ替えた時: 映り込みの光が、仮面や椅子の上をひと回りすべる
  gleam() { this.shine = 0 }
  go(key) {
    let st = STATIONS[key]; if (!st) return
    const swap = !!st.item !== !!STATIONS[this.station].item
    this.station = key; this.zoomBy = 1; this.spin = st.yaw
    if (this.flat) st = STATIONS.avatar   // 用意した絵はひざまでなので、いつも仮面の時の寄り方にする
    this.items.visible = !!st.item; this.turn.visible = !st.item
    if (swap) { this.cam = [st.top, st.bot]; this.move = null; this.yaw = st.yaw - .5 } else this.move = { t: 0, from: [...this.cam], to: [st.top, st.bot] }
  }
  reset() { this.go(this.station) }
  // 時計やピンのような小さな物を選ぶ間だけ、その場所へ寄る。null でいつもの寄り方に戻る
  focus(v) { if (this.flat) return; const st = v || STATIONS[this.station]; this.zoomBy = 1; this.spin = st.yaw; this.move = { t: 0, from: [...this.cam], to: [st.top, st.bot] } }
  // 部屋は絵なので動かさず、人物(品物)を回す
  drag(dx) { this.spin = clamp(this.spin + dx * .009, -1.25, 1.25) }
  zoom(f) { this.zoomBy = clamp(this.zoomBy * f, .62, 1.4) }
  // 寄りや回転の途中か
  get moving() { return !!this.move || this.shine < 1 || this.yaw !== this.spin }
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
    if (this.shine < 1) { this.shine = Math.min(1, this.shine + (raw ?? dt) / 1.1); this.scene.environmentRotation.y = (1 - (1 - this.shine) ** 3) * Math.PI * 2 }
    if (this.flat) { const c = this.crop(); return this.onView(c, this.h / c.h, st.item ? 1 : clamp((1000 - c.h) / 420, 0, 1)) }
    this.key.shadow.needsUpdate = !calm
    this.turn.rotation.y = this.yaw; this.items.rotation.y = this.yaw
    for (const f of this.anims) f(dt)
    const c = this.crop(); this.onView(c, this.h / c.h, st.item ? 1 : clamp((1000 - c.h) / 420, 0, 1))
    let cam = this.photo
    if (st.item) {
      cam = this.camera; const d = st.h * this.zoomBy / 2 / Math.tan(FOV * Math.PI / 360), a = st.at, e = st.pitch ?? .42
      cam.aspect = this.w / this.h; cam.position.set(a[0], a[1] + Math.sin(e) * d, a[2] + Math.cos(e) * d); cam.lookAt(...a); cam.setViewOffset(this.w, this.h, this.w * (.5 - this.free / 2), this.h * .075, this.w, this.h)   // 下の帯に隠れないよう、少し上に置く
    } else { cam.aspect = PHOTO.cx / PHOTO.hy; cam.setViewOffset(PHOTO.cx * 2, PHOTO.hy * 2, c.x, c.y, c.w, c.h) }
    const r = this.renderer; r.autoClear = false; r.clear(); if (this.mirror && !st.item) this.mirror.draw(r, this.scene, c, calm && this.mirror.ready)
    r.render(this.scene, cam); r.autoClear = true
  }
  dispose() { this.renderer?.dispose() }
}
// 磨いた石の床への映り込み: 床の下の、上下さかさのカメラから小さく描き、足元から離れるほどぼかして薄める。床が見える寄り方の時だけ描く
class Mirror {
  constructor(k) {
    this.k = k; this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }); this.cam = new T.PerspectiveCamera(Math.atan(PHOTO.hy / PHOTO.f) * 360 / Math.PI, PHOTO.cx / PHOTO.hy, 1, 12); this.cam.position.set(0, -PHOTO.eye, PHOTO.d)
    this.u = { t: { value: this.rt.texture }, y: { value: new T.Vector2() }, px: { value: new T.Vector2() } }
    const m = new T.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, blending: T.NoBlending, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `uniform sampler2D t;uniform vec2 y,px;varying vec2 v;
      void main(){float p=y.x+(1.-v.y)*y.y,h=clamp((p-985.)/235.,0.,1.);if(p<975.||h>=1.){gl_FragColor=vec4(0.);return;}
       vec2 o=px*(.7+h*3.);vec2 q=vec2(v.x,1.-v.y);vec4 c=texture2D(t,q)*2.;for(int i=0;i<8;i++){float a=float(i)*.7854;c+=texture2D(t,q+vec2(cos(a),sin(a))*o*(i%2==0?1.:.55));}gl_FragColor=c*.1;
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
       gl_FragColor*=pow(1.-h,1.3)*vec4(.62,.62,.62,.94);}` })
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), m); this.quad.frustumCulled = false; this.s = new T.Scene(); this.s.add(this.quad)
  }
  // keep: 止まっている間は、前に描いた映り込みをそのまま使う(呼吸の動きは、床では見えない)
  draw(r, scene, c, keep) {
    this.ready = c.y + c.h >= 1000; if (!this.ready) return
    if (keep) return r.render(this.s, this.cam)
    const s = r.getDrawingBufferSize(new T.Vector2()), w = Math.round(s.x * this.k), h = Math.round(s.y * this.k); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h)
    this.cam.setViewOffset(PHOTO.cx * 2, PHOTO.hy * 2, c.x, 2 * PHOTO.hy - c.y - c.h, c.w, c.h); this.u.y.value.set(c.y, c.h); this.u.px.value.set(1 / w, 1 / h)
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, this.cam); r.setRenderTarget(null); r.render(this.s, this.cam)
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// 映り込み用の撮影部屋: 暗い部屋に、大きな白い板の灯りを並べる。磨いた面には、この板がまっすぐな光の帯になって映る(車や時計を撮る時の並べ方)
function studio() {
  const s = new T.Scene(), box = (w, h, p, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.lookAt(0, .9, 0); s.add(m) }
  s.add(new T.Mesh(new T.SphereGeometry(12, 24, 16), new T.MeshBasicMaterial({ color: '#0b0908', side: T.BackSide })))
  box(3.6, 2.2, [-.3, 6, 1.4], '#fff0dc', 10)                                                             // 真上の大きな板
  box(1.1, 5.5, [-5.2, 2.0, 2.6], '#fff6ea', 11); box(.5, 5.5, [5.4, 2.0, 1.8], '#fff0dc', 12)             // 左前と右の縦長の板: 仮面と袖に通る光の筋
  box(.5, 5, [-3.6, 1.8, -4.4], '#ffd3a0', 17); box(.5, 5, [3.6, 1.8, -4.4], '#ffd3a0', 17)               // 後ろの金色の柱: 輪郭
  box(5, .5, [0, .3, 6], '#fff3e2', 1.4); box(8, 8, [0, -5, 0], '#1a1410', .6)                             // 正面の足元と、床
  return s
}
function blob() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 8, 64, 64, 62)
  r.addColorStop(0, 'rgba(0,0,0,.9)'); r.addColorStop(.3, 'rgba(0,0,0,.78)'); r.addColorStop(.5, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c)
}
