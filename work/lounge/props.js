// ラウンジの展示物(チップ・カード・テーブル・フレーム・ネームプレート・背景・トロフィー・演出)。
// 【仮素材】すべてコードで作る仮モデル。ただし台帳で art='game' のもの(今のチップ・今のカード・今の卓)は
// ゲームで使っている絵(art/*.webp)をそのまま貼るので、見た目は本番と同じ。
import * as T from 'three'
import { mat } from './avatar.js'

const loader = new T.TextureLoader()
const texCache = new Map()
export function tex(url) {
  if (!texCache.has(url)) { const t = loader.load(url); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; texCache.set(url, t) }
  return texCache.get(url)
}
// 今のチップの額面ごとの絵(上面と側面)。art/chip-<額面>-top.webp
const DENOMS = [10, 50, 100, 500, 1000, 5000, 25000]

// チップの山(スキン1つ分)。look.set==='current' なら今のゲームの絵、それ以外は仮の色
export function chipStack(item, base = '') {
  const g = new T.Group(), look = item?.look || {}
  const geo = new T.CylinderGeometry(.039, .039, .0033 * 1.0, 40)
  for (let s = 0; s < 4; s++) {
    const n = 6 + ((s * 5) % 7)
    for (let i = 0; i < n; i++) {
      let m
      if (look.set === 'current') {
        const d = DENOMS[(s * 2) % DENOMS.length]
        const top = new T.MeshStandardMaterial({ map: tex(base + 'art/chip-' + d + '-top.webp'), roughness: .45 })
        const rim = new T.MeshStandardMaterial({ map: tex(base + 'art/chip-' + d + '-rim.webp'), roughness: .5 })
        m = [rim, top, top]
      } else {
        const body = mat(look.body || '#222', { rough: look.metal ? .25 : .5, metal: look.metal ? .5 : 0, emissive: look.glow ? look.edge : null })
        const edge = stripeMat(look.body || '#222', look.edge || '#eee')
        m = [edge, body, body]
      }
      const c = new T.Mesh(geo, m); c.position.set((s % 2) * .09 - .045, .0017 + i * .0034, (s >> 1) * .09 - .045)
      c.rotation.y = Math.random() * 6; c.castShadow = c.receiveShadow = true; g.add(c)
    }
  }
  return g
}
function stripeMat(a, b) {
  const key = 'stripe' + a + b
  if (texCache.has(key)) return texCache.get(key)
  const c = document.createElement('canvas'); c.width = 256; c.height = 16
  const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 256, 16); g.fillStyle = b
  for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 12, 16)
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  const m = new T.MeshStandardMaterial({ map: t, roughness: .5 }); texCache.set(key, m); return m
}

// カード: 表は今のゲームの絵(art/cards.webp)、裏はスキンの色。【仮】スキンごとの表の絵はまだない(数字とスートの読みやすさを守るため、表は今の絵を使う)
const CARD = [.063, .088]
export function cardPair(item, base = '') {
  const g = new T.Group(), look = item?.look || {}
  const shape = new T.Shape(), [w, h] = CARD, r = .003
  shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); shape.lineTo(w / 2, h / 2 - r)
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); shape.lineTo(-w / 2 + r, h / 2); shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  const geo = new T.ShapeGeometry(shape, 4)
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + w / 2) / w, (uv.getY(i) + h / 2) / h)
  // 今のカードの絵は1枚の画像(13列×5行、行は♠♥♦♣と裏面)に並んでいる。A♠ と K♥ を切り出して表に貼る
  const faces = [[0, 0], [12, 1]].map(([col, row]) => {
    const m = new T.MeshStandardMaterial({ color: '#faf6ec', roughness: .35 })
    { const t = tex(base + 'art/cards.webp').clone(); t.needsUpdate = true; t.repeat.set(1 / 13, 1 / 5); t.offset.set(col / 13, 1 - (row + 1) / 5); m.map = t; m.color.set('#fff') }
    return m
  })
  const back = backMat(look)
  for (let i = 0; i < 2; i++) {
    const card = new T.Group()
    const f = new T.Mesh(geo, faces[i]), b = new T.Mesh(geo, back); b.rotation.y = Math.PI; b.position.z = -.0004
    card.add(f, b); card.position.set(i * .045 - .022, 0, i * .002); card.rotation.z = (i ? -1 : 1) * .12
    f.castShadow = b.castShadow = true; g.add(card)
  }
  g.userData.cards = g.children
  return g
}
function backMat(look) {
  const key = 'back' + JSON.stringify(look)
  if (texCache.has(key)) return texCache.get(key)
  const c = document.createElement('canvas'); c.width = 128; c.height = 180
  const g = c.getContext('2d'), col = look.back || '#101012'
  g.fillStyle = '#f5efe1'; g.fillRect(0, 0, 128, 180); g.fillStyle = col; g.fillRect(8, 8, 112, 164)
  g.strokeStyle = look.foil ? '#d8c08a' : 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.strokeRect(14, 14, 100, 152)
  g.fillStyle = look.foil ? '#d8c08a' : 'rgba(255,255,255,.75)'; g.font = 'bold 44px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 64, 92)
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  const m = new T.MeshStandardMaterial({ map: t, roughness: look.foil ? .25 : .4, metalness: look.foil ? .3 : 0, emissive: look.glow ? new T.Color('#3a2c10') : new T.Color(0) })
  texCache.set(key, m); return m
}

// テーブル(小さな展示用の楕円卓): フェルト・レール・外枠の色を変える
export function pokerTable(item) {
  const look = item?.look || {}, g = new T.Group()
  const felt = look.felt === 'current' ? '#0f4a3a' : look.felt || '#0f4a3a'
  const ell = (rx, rz, h, m, y) => { const c = new T.Mesh(new T.CylinderGeometry(1, 1, h, 48), m); c.scale.set(rx, 1, rz); c.position.y = y; c.castShadow = c.receiveShadow = true; g.add(c); return c }
  ell(.62, .38, .05, mat(look.rim || '#4a3426', { rough: .4, metal: /#[bd][0-9a-f]8/i.test(look.rim || '') ? .8 : .1 }), .74)
  ell(.6, .36, .06, mat(look.rail || '#2a1d17', { rough: .45, sheen: .4, emissive: look.glow ? '#2a2210' : null }), .78)
  ell(.52, .29, .062, mat(felt, { rough: .95, sheen: .8 }), .785)
  const leg = new T.Mesh(new T.CylinderGeometry(.06, .12, .74, 20), mat('#141214', { rough: .5 })); leg.position.y = .37; leg.castShadow = true; g.add(leg)
  return g
}

// アイコンフレーム: 金属の輪。glow は光る、anim は回る・脈打つ
export function frameModel(item) {
  const look = item?.look || {}, g = new T.Group()
  const m = mat(look.metal || '#b08a4a', { metal: .95, rough: look.shape === 'guilloche' ? .35 : .22, emissive: look.glow ? look.metal : null })
  const ring = look.shape === 'octagon' ? new T.TorusGeometry(.08, .012, 10, 8) : new T.TorusGeometry(.08, look.shape === 'bezel' ? .016 : .01, 14, 48)
  g.add(new T.Mesh(ring, m))
  const disc = new T.Mesh(new T.CircleGeometry(.075, 40), mat('#0d0d0f', { rough: .6 })); disc.position.z = -.004; g.add(disc)
  if (look.shape === 'crown' || look.shape === 'crest') for (let i = 0; i < 5; i++) { const s = new T.Mesh(new T.ConeGeometry(.01, .03, 6), m); s.position.set((i - 2) * .025, .098 + (i === 2 ? .01 : 0), 0); g.add(s) }
  g.userData.anim = look.anim || null
  return g
}

// 平らな札(ネームプレート・背景・称号)。文字は Canvas で描く
export function plate(text, look = {}, w = .3, h = .08, sub = '') {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w)
  const g = c.getContext('2d')
  if (look.a) { const gr = g.createLinearGradient(0, 0, 512, c.height); gr.addColorStop(0, look.a); gr.addColorStop(1, look.b || look.a); g.fillStyle = gr }
  else g.fillStyle = look.base || '#141214'
  g.fillRect(0, 0, 512, c.height)
  if (look.pattern === 'lines') { g.strokeStyle = 'rgba(216,192,138,.35)'; for (let x = -c.height; x < 512; x += 26) { g.beginPath(); g.moveTo(x, c.height); g.lineTo(x + c.height, 0); g.stroke() } }
  g.strokeStyle = look.text || '#d8c08a'; g.lineWidth = 4; g.strokeRect(6, 6, 500, c.height - 12)
  g.fillStyle = look.text || '#f1eee8'; g.textAlign = 'center'; g.textBaseline = 'middle'
  // 文字は板の幅に収まる大きさまで小さくする
  let size = Math.round(c.height * (sub ? .32 : .42)); g.font = '600 ' + size + 'px Georgia, serif'
  while (size > 10 && g.measureText(text).width > 450) { size -= 2; g.font = '600 ' + size + 'px Georgia, serif' }
  g.fillText(text, 256, c.height * (sub ? .4 : .52))
  if (sub) { g.font = Math.round(c.height * .2) + 'px system-ui'; g.globalAlpha = .75; g.fillText(sub, 256, c.height * .74) }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: look.foil ? .25 : .55, metalness: look.foil ? .4 : 0, emissive: look.glow ? new T.Color('#2a2210') : new T.Color(0) }))
  return m
}

// トロフィー: 獲得済みは金属、未獲得は暗い影だけ
export function trophy(owned, rarityColor = '#d8c08a') {
  const g = new T.Group(), m = owned ? mat(rarityColor, { metal: 1, rough: .2 }) : mat('#1b1a1c', { rough: .8 })
  const cup = new T.Mesh(new T.LatheGeometry([[0, 0], [.03, 0], [.03, .015], [.01, .02], [.01, .06], [.045, .08], [.05, .13], [0, .13]].map(([x, y]) => new T.Vector2(x, y)), 24), m)
  cup.castShadow = true; g.add(cup)
  for (const x of [-.055, .055]) { const h = new T.Mesh(new T.TorusGeometry(.016, .004, 8, 16, Math.PI), m); h.position.set(x, .105, 0); h.rotation.z = x > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(h) }
  return g
}

// 勝利・オールインの演出プレビュー(粒子)。【仮】本番の演出とは別の簡易版
export class FxPreview {
  constructor(scene, at) { this.scene = scene; this.at = at; this.parts = []; this.t = 0 }
  play(look = {}, color = '#d8c08a') {
    this.stop()
    const n = look.fx === 'rain' || look.fx === 'bubbles' ? 160 : 90
    const geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), vel = []
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * .25
      pos.set([this.at.x + Math.cos(a) * r, this.at.y + (look.fx === 'rain' ? 1.2 : .1), this.at.z + Math.sin(a) * r], i * 3)
      vel.push(look.fx === 'rain' ? [0, -.6 - Math.random() * .6, 0] : look.fx === 'bubbles' ? [(Math.random() - .5) * .1, .3 + Math.random() * .4, (Math.random() - .5) * .1] : [Math.cos(a) * (.4 + Math.random()), .8 + Math.random() * .8, Math.sin(a) * (.4 + Math.random())])
    }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    const pts = new T.Points(geo, new T.PointsMaterial({ color: look.color || color, size: look.fx === 'bubbles' ? .03 : .022, transparent: true, depthWrite: false, blending: T.AdditiveBlending }))
    this.scene.add(pts); this.parts.push(pts); this.vel = vel; this.t = 0; this.look = look
    if (look.fx === 'beam' || look.fx === 'spot' || look.fx === 'crown' || look.fx === 'flash') {
      const beam = new T.Mesh(new T.CylinderGeometry(.05, .35, 2.2, 24, 1, true), new T.MeshBasicMaterial({ color: look.color || color, transparent: true, opacity: .18, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }))
      beam.position.set(this.at.x, this.at.y + 1.1, this.at.z); this.scene.add(beam); this.parts.push(beam)
    }
  }
  update(dt) {
    if (!this.parts.length) return
    this.t += dt
    const pts = this.parts[0], a = pts.geometry.attributes.position
    for (let i = 0; i < a.count; i++) {
      const v = this.vel[i]; if (this.look.fx !== 'rain' && this.look.fx !== 'bubbles') v[1] -= 1.6 * dt
      a.setXYZ(i, a.getX(i) + v[0] * dt, a.getY(i) + v[1] * dt, a.getZ(i) + v[2] * dt)
    }
    a.needsUpdate = true
    for (const p of this.parts) p.material.opacity = Math.max(0, 1 - this.t / 2.2) * (p.isPoints ? 1 : .2)
    if (this.t > 2.3) this.stop()
  }
  stop() { for (const p of this.parts) { p.removeFromParent(); p.geometry.dispose(); p.material.dispose() } this.parts = [] }
}
