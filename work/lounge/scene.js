// プライベートラウンジの3D空間と、展示エリア間のカメラ移動。
// 部屋: 画質「中」「高」は本人の NOIR-Club の会場(useClub)。読めないときと画質「低」はコードで作る軽い部屋で、展示台に会場の椅子を置いて座らせる。
import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mat } from './avatar.js'

// 展示エリア: カメラの位置と見る点、ドラッグで回せる角度、近づける範囲
export const STATIONS = {
  avatar:  { label: 'アバター',       eye: [.27, 1.5, 1.95], at: [.27, 1.13, 0],  spin: true },
  closet:  { label: 'クローゼット',   eye: [-.1, 1.5, 2.7], at: [.15, 1.05, -.2], spin: true },
  face:    { label: '帽子と色',       eye: [.2, 1.6, 1.35], at: [.2, 1.3, 0],    spin: true },
  frames:  { label: 'フレーム',       eye: [2.2, 1.55, .2],  at: [3.9, 1.35, -1.9] },
  vault:   { label: 'チップ金庫',     eye: [2.75, 1.3, 1.75], at: [3.45, .98, 1.2] },
  cards:   { label: 'カード',         eye: [-2.8, 1.3, 1.7], at: [-3.45, 1.12, 1.2] },
  table:   { label: 'テーブル',       eye: [0, 1.9, -1.2],  at: [0, .8, -3.3] },
  trophies:{ label: 'トロフィー',     eye: [-1, 1.55, -.8],  at: [-2.7, 1.3, -2.9] },
  stage:   { label: '演出',           eye: [0, 1.8, 4.2],   at: [0, 1.1, 0],   spin: true },
}

export class LoungeScene {
  constructor(canvas, { quality = 'mid', scale = 1.5, shadows = true } = {}) {
    this.quality = quality
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' })
    r.setPixelRatio(scale); r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
    r.shadowMap.enabled = shadows; r.shadowMap.type = T.PCFSoftShadowMap
    const s = this.scene = new T.Scene(); s.background = new T.Color('#070607'); s.fog = new T.Fog('#070607', 9, 18)
    const pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .35
    this.camera = new T.PerspectiveCamera(42, 2, .05, 40)
    this.cam = { pos: new T.Vector3(...STATIONS.avatar.eye), at: new T.Vector3(...STATIONS.avatar.at) }
    this.move = null; this.station = 'avatar'; this.orbit = { yaw: 0, pitch: 0, zoom: 1 }; this.seatZ = 2.55
    this.slots = {} // 展示の置き場所(中身は main.js が入れ替える)
    this.anims = new Set()
    this.shell = []; this.furn = {}; this.lights = []
    this.build(shadows)
  }
  build(shadows) {
    const s = this.scene
    // 床: 黒大理石(Canvas で筋を描く)
    const floor = new T.Mesh(new T.PlaneGeometry(14, 12), new T.MeshStandardMaterial({ map: marble('#0d0c0e', 'rgba(205,205,215,.16)'), roughness: .18, metalness: .1 }))
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor); this.shell.push(floor)
    // 壁: チャコールのパネルとエメラルドのベルベット、真鍮の線
    const wall = mat('#1a191b', { rough: .85 }), velvet = mat('#123b2e', { rough: .95, sheen: .7 }), brass = mat('#b08a4a', { metal: 1, rough: .3 }), walnut = mat('#2e1f16', { rough: .55 })
    const add = (g, m, p, r) => { const o = new T.Mesh(g, m); o.position.set(...p); if (r) o.rotation.set(...r); o.receiveShadow = true; s.add(o); this.shell.push(o); return o }
    add(new T.PlaneGeometry(14, 4.2), wall, [0, 2.1, -4.6])
    add(new T.PlaneGeometry(12, 4.2), wall, [-5, 2.1, 0], [0, Math.PI / 2, 0])
    add(new T.PlaneGeometry(12, 4.2), wall, [5, 2.1, 0], [0, -Math.PI / 2, 0])
    add(new T.PlaneGeometry(14, 12), mat('#0c0b0c', { rough: 1 }), [0, 4.2, 0], [Math.PI / 2, 0, 0])
    for (const x of [-3.2, 0, 3.2]) { add(new T.PlaneGeometry(2.2, 2.4), velvet, [x, 1.9, -4.58]); add(new T.BoxGeometry(2.3, .02, .02), brass, [x, .68, -4.55]); add(new T.BoxGeometry(2.3, .02, .02), brass, [x, 3.12, -4.55]) }
    add(new T.BoxGeometry(14, .5, .06), walnut, [0, .25, -4.57]) // 腰板
    add(new T.BoxGeometry(.06, .5, 12), walnut, [-4.97, .25, 0]); add(new T.BoxGeometry(.06, .5, 12), walnut, [4.97, .25, 0])

    // 中央: 円形の展示台とスポットライト
    const pod = add(new T.CylinderGeometry(.75, .8, .12, 64), new T.MeshStandardMaterial({ map: marble('#111013', 'rgba(220,210,190,.22)'), roughness: .12, metalness: .1 }), [0, .06, 0])
    pod.castShadow = true
    add(new T.TorusGeometry(.775, .012, 8, 96), brass, [0, .12, 0], [Math.PI / 2, 0, 0])
    this.podium = new T.Group(); this.podium.position.y = .12; s.add(this.podium); this.shell.push(pod)

    // 鏡(画質「高」だけ本物の映り込み。ほかは暗い光沢の板)
    const mirrorFrame = add(new T.BoxGeometry(1.06, 2.06, .05), brass, [1.55, 1.15, -1.25], [0, -.55, 0])
    if (this.quality === 'high') {
      const m = new Reflector(new T.PlaneGeometry(1, 2), { textureWidth: 512, textureHeight: 1024, color: '#8a8a8f' })
      m.position.set(1.55, 1.15, -1.22); m.rotation.y = -.55; m.translateZ(.03); s.add(m); this.shell.push(m)
    } else add(new T.PlaneGeometry(1, 2), new T.MeshStandardMaterial({ color: '#16161a', metalness: 1, roughness: .08 }), [1.55 + .015, 1.15, -1.22 + .02], [0, -.55, 0])
    mirrorFrame.castShadow = true

    // 展示棚(フレーム・トロフィー): ウォルナットの棚板に真鍮の縁
    for (const [x, key] of [[3.3, 'frames'], [-3.3, 'trophies']]) {
      const g = new T.Group(); g.position.set(x, 0, -2.4); g.rotation.y = x > 0 ? -.5 : .5; s.add(g)
      const back = new T.Mesh(new T.BoxGeometry(1.8, 2.2, .06), mat('#141315', { rough: .8 })); back.position.set(0, 1.25, -.2); g.add(back)
      for (const y of [.75, 1.25, 1.75]) { const sh = new T.Mesh(new T.BoxGeometry(1.7, .03, .3), walnut); sh.position.set(0, y, -.05); sh.castShadow = sh.receiveShadow = true; g.add(sh); const e = new T.Mesh(new T.BoxGeometry(1.7, .008, .008), brass); e.position.set(0, y + .015, .1); g.add(e) }
      this.slots[key] = g; this.furn[key] = g
      const l = new T.PointLight('#ffd9a0', 1.6, 3.2, 2); l.position.set(x * .85, 2.3, -1.7); s.add(l); this.lights.push([l, key])
    }
    // チップ金庫: 黒い金庫とガラスケース
    {
      const g = new T.Group(); g.position.set(3.5, 0, 1.2); g.rotation.y = -Math.PI / 2 + .25; s.add(g)
      const safe = new T.Mesh(new T.BoxGeometry(1, .85, .7), mat('#121113', { metal: .6, rough: .35 })); safe.position.y = .425; safe.castShadow = true; g.add(safe)
      const dial = new T.Mesh(new T.CylinderGeometry(.07, .07, .03, 32), brass); dial.rotation.x = Math.PI / 2; dial.position.set(-.25, .5, .36); g.add(dial)
      const glass = new T.Mesh(new T.BoxGeometry(.7, .4, .5), new T.MeshPhysicalMaterial({ color: '#ffffff', transmission: .9, roughness: .05, thickness: .02, transparent: true, opacity: .25 })); glass.position.set(.1, 1.05, 0); g.add(glass)
      const stand = new T.Group(); stand.position.set(.1, .86, 0); g.add(stand); this.slots.vault = stand; this.furn.vault = g
      const l = new T.SpotLight('#fff0d6', 6, 4, .5, .6, 2); l.position.set(2.8, 2.8, 1.1); l.target = stand; s.add(l); this.lights.push([l, 'vault'])
    }
    // カード展示: ウォルナットの台とケース
    {
      const g = new T.Group(); g.position.set(-3.5, 0, 1.2); g.rotation.y = Math.PI / 2 - .25; s.add(g)
      const desk = new T.Mesh(new T.BoxGeometry(1.1, .9, .6), walnut); desk.position.y = .45; desk.castShadow = true; g.add(desk)
      const top = new T.Mesh(new T.BoxGeometry(1.0, .02, .5), mat('#123b2e', { rough: .95, sheen: .8 })); top.position.y = .91; g.add(top)
      const stand = new T.Group(); stand.position.set(0, 1.05, 0); g.add(stand); this.slots.cards = stand; this.furn.cards = g
      const l = new T.SpotLight('#fff0d6', 6, 4, .5, .6, 2); l.position.set(-2.8, 2.8, 1.1); l.target = stand; s.add(l); this.lights.push([l, 'cards'])
    }
    // テーブル展示エリア
    { const g = new T.Group(); g.position.set(0, 0, -3.3); s.add(g); this.slots.table = g; this.furn.table = g
      const l = new T.SpotLight('#ffe2b0', 10, 5, .55, .5, 2); l.position.set(0, 3.6, -2.6); l.target = g; l.castShadow = shadows; s.add(l); this.lights.push([l, 'table']) }
    // 衣装クローゼット: 開いた戸棚に、掛かった服の影(仮)。中央のアバターを見る位置の後ろに置く
    {
      const g = new T.Group(); g.position.set(-2.6, 0, -1.9); g.rotation.y = .7; s.add(g); this.furn.closet = g
      const box = (w, h, d, m, p) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(...p); o.castShadow = o.receiveShadow = true; g.add(o) }
      box(2, 2.4, .05, walnut, [0, 1.2, -.3]); box(.05, 2.4, .6, walnut, [-1, 1.2, 0]); box(.05, 2.4, .6, walnut, [1, 1.2, 0]); box(2.05, .05, .6, walnut, [0, 2.4, 0])
      box(1.9, .02, .02, brass, [0, 2.05, 0])
      const cols = ['#141214', '#2b2a2c', '#1c2740', '#123b2e', '#4a3426', '#6e1f2a', '#e9e0cc']
      cols.forEach((c, i) => { const coat = new T.Mesh(new T.CapsuleGeometry(.11, .55, 4, 10), mat(c, { rough: .8 })); coat.scale.z = .45; coat.position.set(-.8 + i * .27, 1.55, 0); coat.castShadow = true; g.add(coat); const hook = new T.Mesh(new T.TorusGeometry(.03, .005, 6, 12, Math.PI), brass); hook.position.set(-.8 + i * .27, 2.0, 0); g.add(hook) })
      const l = new T.PointLight('#ffd9a0', 1.4, 3, 2); l.position.set(-2.2, 2.3, -1.3); s.add(l); this.lights.push([l, 'closet'])
    }
    // 演出の舞台は中央の展示台を使う

    // 照明: 暖色の間接光、展示台のスポット
    s.add(new T.HemisphereLight('#f3dcc0', '#0a0809', .35))
    const key = this.key = new T.SpotLight('#ffe4bf', 28, 7, .42, .55, 1.6); key.position.set(.6, 4, 1.6); key.target.position.set(0, .9, 0); s.add(key, key.target)
    key.castShadow = shadows; key.shadow.mapSize.set(this.quality === 'high' ? 2048 : 1024, this.quality === 'high' ? 2048 : 1024); key.shadow.bias = -.0004; key.shadow.normalBias = .02
    const rim = new T.DirectionalLight('#9fb8ff', .35); rim.position.set(-3, 3, -4); s.add(rim)
    for (const x of [-4.4, 4.4]) for (const z of [-3.6, 0, 3.6]) { const l = new T.PointLight('#ffb870', .9, 3.5, 2); l.position.set(x, 3.6, z); s.add(l); this.lights.push([l, 'wall']) } // 壁の上の間接照明
    // 壁の上の光の帯
    for (const x of [-4.9, 4.9]) { const st = new T.Mesh(new T.BoxGeometry(.02, .03, 11), new T.MeshBasicMaterial({ color: '#ffcf8a' })); st.position.set(x, 3.95, 0); s.add(st); this.shell.push(st) }
  }
  // 本人の NOIR-Club の会場をラウンジの部屋にする。卓のまわりに展示を置き直し、アバターは手前の席に座らせる。
  // club: noir-club.glb の scene(床が y=0、卓面 1.103m、内側はおよそ ±6.3m)
  useClub(club) {
    const s = this.scene, hi = this.quality === 'high'
    club.traverse(o => {
      if (!o.isMesh) return
      const ms = Array.isArray(o.material) ? o.material : [o.material]
      o.material = ms.map(m => {
        if (m.name === 'Alabaster') return new T.MeshBasicMaterial({ color: new T.Color(1, .62, .32).multiplyScalar(1.5) })   // 照明の光る面
        if (m.name === 'Baize') return new T.MeshStandardMaterial({ name: 'Baize', color: m.color.clone().multiplyScalar(1.6), roughness: .92, envMapIntensity: .4 })
        m.envMapIntensity = .7; return m
      })
      if (o.material.length === 1) o.material = o.material[0]
      o.receiveShadow = true; o.castShadow = hi
    })
    s.add(club); this.club = club
    for (const o of this.shell) o.visible = false
    for (const [l, k] of this.lights) if (k === 'wall') l.visible = false
    this.podium.visible = false
    s.fog = new T.Fog('#070607', 14, 30); s.environmentIntensity = .5
    // 展示の置き場所: 棚は左右のカーテンの前、チップとカードは卓の上、テーブルの見本は奥、クローゼットは左手前
    const put = (k, p, ry) => { const g = this.furn[k]; g.position.set(...p); g.rotation.y = ry }
    put('frames', [5.6, 0, -2.2], -Math.PI / 2); put('trophies', [-5.6, 0, -2.2], Math.PI / 2)
    put('table', [0, 0, -4.7], 0); put('closet', [-1.9, 0, this.seatZ + 2.3], Math.PI)
    for (const [k, p] of [['vault', [.85, 1.105, -.35]], ['cards', [-.85, 1.17, -.35]]]) { this.furn[k].visible = false; const st = this.slots[k]; st.removeFromParent(); st.position.set(...p); st.rotation.set(0, 0, 0); s.add(st) }
    const light = (k, p, t) => { for (const [l, kk] of this.lights) if (kk === k) { l.position.set(...p); if (l.target) { if (t) { l.target.position.set(...t); s.add(l.target) } } } }
    light('frames', [4.4, 2.6, -1.6]); light('trophies', [-4.4, 2.6, -1.6]); light('closet', [-1.6, 2.8, this.seatZ + 1.2])
    light('vault', [1.2, 3, .6], null); light('cards', [-1.2, 3, .6], null); light('table', [0, 3.6, -3.4], null)
    // アバターの席(卓の手前)を照らす
    const z = this.seatZ
    this.key.position.set(.4, 4.2, z - 1.6); this.key.target.position.set(0, 1.7, z); this.key.distance = 8
    for (const [x, zz] of [[-4.3, -5.6], [4.3, -5.6], [-4.3, 5.6], [4.3, 5.6]]) { const l = new T.PointLight('#ffb870', 2.2, 7, 2); l.position.set(x, 3.2, zz); s.add(l) }
    // カメラの位置
    Object.assign(STATIONS, {
      avatar:  { label: 'アバター',     eye: [0, 2.45, z - 2.7], at: [0, 1.7, z] },
      closet:  { label: 'クローゼット', eye: [1.5, 2.35, z - 2.3], at: [-.5, 1.6, z + .6] },
      face:    { label: '帽子と色',   eye: [.08, 2.2, z - 1.5], at: [-.2, 1.95, z] },
      frames:  { label: 'フレーム',     eye: [3.3, 1.6, -2.3], at: [5.6, 1.3, -1.45] },
      vault:   { label: 'チップ金庫',   eye: [1.55, 1.75, .55], at: [.85, 1.15, -.35] },
      cards:   { label: 'カード',       eye: [-1.55, 1.75, .55], at: [-.85, 1.2, -.35] },
      table:   { label: 'テーブル',     eye: [2.7, 3.1, -3.0], at: [0, 1.0, 0] },
      trophies:{ label: 'トロフィー',   eye: [-3.1, 1.6, -2.9], at: [-5.6, 1.3, -2.9] },
      stage:   { label: '演出',         eye: [3.4, 2.7, 2.4], at: [0, 1.35, .7] },
    })
    this.clubMode = true
    // テーブルのスキンは会場の卓そのものの羅紗(Baize)の色で見せる
    this.felt = []; club.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name === 'Baize') this.felt.push([m, m.color.clone()]) })
    this.go(this.station)
  }
  tableSkin(look = {}) {
    for (const [m, c] of this.felt || []) { if (!look.felt || look.felt === 'current') m.color.copy(c); else m.color.set(look.felt).multiplyScalar(1.6); m.emissive?.set(look.glow ? '#0b1a14' : '#000') }
  }
  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix() }
  // 展示エリアへ滑らかにカメラを動かす
  go(key) {
    const st = STATIONS[key]; if (!st) return
    this.furn.closet.visible = !!this.clubMode || key !== 'trophies'   // 軽い部屋では、戸棚がトロフィーの棚の前に重なるので隠す
    this.station = key; this.orbit = { yaw: 0, pitch: 0, zoom: 1 }
    this.move = { t: 0, from: this.cam.pos.clone(), fromAt: this.cam.at.clone(), to: new T.Vector3(...st.eye), toAt: new T.Vector3(...st.at) }
  }
  reset() { this.go(this.station) }
  drag(dx, dy) { const o = this.orbit, y = this.clubMode ? 1.35 : 1; o.yaw = clamp(o.yaw - dx * .005, -y, y); o.pitch = clamp(o.pitch + dy * .003, -.25, .35) }
  zoom(f) { this.orbit.zoom = clamp(this.orbit.zoom * f, .45, 1.6) }
  // raw: 実際に経った時間。描画が遅い端末でもカメラの移動は0.9秒で終わる
  render(dt, raw) {
    const m = this.move
    if (m) {
      m.t = Math.min(1, m.t + (raw ?? dt) / .9); const k = m.t < .5 ? 4 * m.t ** 3 : 1 - (-2 * m.t + 2) ** 3 / 2
      this.cam.pos.lerpVectors(m.from, m.to, k); this.cam.at.lerpVectors(m.fromAt, m.toAt, k); if (m.t >= 1) this.move = null
    }
    // 見る点のまわりを回る(ドラッグ)・近づく(ピンチ)
    const off = this.cam.pos.clone().sub(this.cam.at), r = off.length() * this.orbit.zoom
    const sph = new T.Spherical().setFromVector3(off); sph.radius = r; sph.theta += this.orbit.yaw; sph.phi = clamp(sph.phi - this.orbit.pitch, .35, 1.75)
    this.camera.position.copy(this.cam.at).add(new T.Vector3().setFromSpherical(sph)); this.camera.lookAt(this.cam.at)
    for (const f of this.anims) f(dt)
    this.renderer.render(this.scene, this.camera)
  }
  // 使わなくなった3Dの資源を手放す
  dispose() { this.scene.traverse(o => { o.geometry?.dispose?.(); }); this.renderer.dispose() }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function marble(base, vein) {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 512, 512)
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = vein; g.lineWidth = .5 + rnd() * 1.6; g.beginPath()
    let x = rnd() * 512, y = 0; g.moveTo(x, y)
    while (y < 512) { x += rnd() * 30 - 15; y += 10 + rnd() * 12; g.lineTo(x, y) }
    g.stroke()
  }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4
  return t
}
