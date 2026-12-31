// ラウンジの品物(カード・チップ・卓の布)。絵はゲームで使っているもの(art/)をそのまま貼るので、見た目は卓と同じ。
import * as T from 'three'
import { FELT, METAL } from './fabric.js'
import { backArt, chipEdge, cloth } from '../season/gear.mjs'

const loader = new T.TextureLoader(), cache = new Map()
const tex = (url, rep) => { if (!cache.has(url)) { const t = loader.load(url); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; cache.set(url, t) } return cache.get(url) }

// 1枚の写真のように組んだ静物: 真鍮の縁の丸い盆に卓の布を張り、チップの山と、A♠ K♥ と裏向きの札を置く
export class StillLife {
  constructor(group, base = '') {
    this.g = group; this.base = base; this.made = false; this.flipT = 1
  }
  // eq: いまの装備(試着も)。カード裏、チップの縁、布の報酬を、卓と同じ絵と色で見せる
  show(eq = {}) {
    if (!this.made) this.make()
    const b = this.cards[0].material[0], u = backArt(eq); b.map = tex(u || this.base + 'art/cards/back.webp')
    const c = cloth(eq)?.[1] || '#07301f'; if (c !== this.feltColor) { this.feltColor = c; this.felt.material = FELT(c) }
    if (this.edge !== (eq.chips || '')) { this.edge = eq.chips || ''; for (const [m, url, part] of this.chipMats) this.rim(m, url, part, eq) }
  }
  rim(m, url, part, eq) {
    const k = url + eq.chips, plain = tex(url)
    if (cache.has(k)) { m.map = cache.get(k); return }
    const t = loader.load(url, () => chipEdge(t, part, () => { cache.set(k, t); if (this.edge === eq.chips) { m.map = t; this.changed?.() } }, eq)); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; m.map = plain
  }
  make() {
    this.made = true; this.chipMats = []
    const g = this.g, add = (m, p = [0, 0, 0], r = [0, 0, 0]) => { m.position.set(...p); m.rotation.set(...r); m.castShadow = m.receiveShadow = true; g.add(m); return m }
    const lathe = (pts, m) => new T.Mesh(new T.LatheGeometry(pts.map(([x, y]) => new T.Vector2(x, y)), 128), m), arc = (cx, cy, r, a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r] })
    // 盆: 布、金の細い線、漆の丸い縁、真鍮の輪
    this.felt = add(new T.Mesh(new T.CircleGeometry(.152, 96), FELT(this.feltColor = '#07301f')), [0, 0, 0], [-Math.PI / 2, 0, 0])
    const line = add(new T.Mesh(new T.RingGeometry(.1285, .1300, 128), METAL('#c9a052', .4)), [0, .0002, 0], [-Math.PI / 2, 0, 0]); line.castShadow = false
    add(lathe([[.146, -.004], ...arc(.163, .001, .0145, Math.PI, 0, 20), [.177, -.02]].reverse(), new T.MeshPhysicalMaterial({ color: '#07080a', roughness: .2, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.4, side: T.DoubleSide })))
    add(lathe(arc(.1775, -.004, .0035, -Math.PI / 2, Math.PI * 1.5, 20), METAL('#c08a3e', .25)))
    add(lathe([[.10, -.034], [.172, -.03], [.176, -.006]], METAL('#7a5426', .4)))
    for (const o of g.children) o.userData.base = true
    // チップ: 上面と側面の絵、角を少し丸めた形
    const R = .0195, H = .0033, b = .00035
    const side = new T.LatheGeometry([[R - b, 0], [R, b], [R, H - b], [R - b, H]].map(([x, y]) => new T.Vector2(x, y)), 64), top = new T.CircleGeometry(R - b, 64)
    const pile = (d, n, x, z) => {
      const tm = new T.MeshPhysicalMaterial({ map: tex(this.base + 'art/chip-' + d + '-top-hd.webp'), roughness: .42, clearcoat: .5, clearcoatRoughness: .2 }), rm = new T.MeshStandardMaterial({ map: tex(this.base + 'art/chip-' + d + '-rim-hd.webp'), roughness: .55 })
      this.chipMats.push([tm, this.base + 'art/chip-' + d + '-top-hd.webp', 'top'], [rm, this.base + 'art/chip-' + d + '-rim-hd.webp', 'rim'])
      for (let i = 0; i < n; i++) {
        const k = Math.sin(i * 12.9 + d) * 43758.5, f = k - Math.floor(k), c = new T.Group(), s = new T.Mesh(side, rm), t = new T.Mesh(top, tm)
        t.rotation.x = -Math.PI / 2; t.position.y = H; s.castShadow = s.receiveShadow = t.receiveShadow = true; c.add(s, t); c.position.set(x + (f - .5) * .0011, i * (H + .00004), z + (((f * 7) % 1) - .5) * .0011); c.rotation.y = f * 6.28; c.userData.kind = 'chips'; g.add(c)
      }
      return n * H
    }
    pile(1000, 11, -.062, -.034); pile(500, 8, -.020, -.058); pile(100, 14, .024, -.050); pile(25000, 4, -.092, .008)
    const lean = add(new T.Group(), [.066, .0168, -.0325]); lean.userData.kind = 'chips'; { const s = new T.Mesh(side, new T.MeshStandardMaterial({ map: tex(this.base + 'art/chip-5000-rim-hd.webp'), roughness: .55 })), t = new T.Mesh(top, new T.MeshPhysicalMaterial({ map: tex(this.base + 'art/chip-5000-top-hd.webp'), roughness: .5 })); t.rotation.x = -Math.PI / 2; t.position.y = H; s.castShadow = true; this.chipMats.push([t.material, this.base + 'art/chip-5000-top-hd.webp', 'top'], [s.material, this.base + 'art/chip-5000-rim-hd.webp', 'rim']); lean.add(s, t); lean.rotation.set(1.12, .25, -.25) }
    // 札: 角の丸い、厚みのある紙。わずかに反らせる
    const card = (face, x, y, z, ry) => {
      const w = .063, h = .088, r = .0032, sh = new T.Shape(); sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0); sh.lineTo(w / 2, h / 2 - r); sh.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2); sh.lineTo(-w / 2 + r, h / 2); sh.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI); sh.lineTo(-w / 2, -h / 2 + r); sh.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5)
      const e = new T.ExtrudeGeometry(sh, { depth: .0005, bevelEnabled: false, curveSegments: 8 }), u = e.attributes.uv, p = e.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5)
      const m = new T.Mesh(e, [new T.MeshPhysicalMaterial({ map: tex(this.base + 'art/cards/' + face + '.webp'), roughness: .36, clearcoat: .8, clearcoatRoughness: .12 }), new T.MeshStandardMaterial({ color: '#d9d2c2', roughness: .8 })]); m.userData.kind = 'cards'; return add(m, [x, y, z], [-Math.PI / 2, 0, ry])
    }
    this.cards = [card('back', .078, .0003, .018, -.62), card('As', -.026, .0008, .052, .16), card('Kh', .024, .0016, .050, -.12)]
  }
  // 一覧の画像を撮るとき: 札だけ、チップだけを残す
  only(kind) { for (const o of this.g.children) o.visible = !kind || !!o.userData.base || o.userData.kind === kind }
  face(f) { f.forEach((n, i) => { this.cards[i + 1].material[0].map = tex(this.base + 'art/cards/' + n + '.webp') }) }
}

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
