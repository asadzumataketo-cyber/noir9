// 曲がる札。形は1つを全部の札で使い回し、曲げは頂点シェーダーで計算する。影にも同じ曲げをかける。
// 使い方: const card = new BendCard({back, face, edge?}); scene.add(card.mesh); card.set(姿勢, 1mm あたりの長さ)
import * as T from 'three'
import {CARD} from '../core/const.mjs'
import {BEND_GLSL} from '../core/bend.mjs'

// 角を丸めた薄い板。細かさ nx・ny は曲がりのなめらかさ(画質「低」では減らす)
export function cardGeometry(nx = 22, ny = 32, r = 3.4) {
  const {W, L, T: H} = CARD, cuts = (len, n) => { const h = len / 2, a = [-h, -h + r * 0.15, -h + r * 0.5, -h + r]; for (let i = 1; i < n; i++) a.push(-h + r + (len - 2 * r) * i / n); return a.concat(h - r, h - r * 0.5, h - r * 0.15, h) }
  const X = cuts(W, nx), Y = cuts(L, ny), pos = [], nor = [], uv = [], idx = [], groups = []
  // 角の四角い升目を、四分円へ写す
  const corner = (x, y) => { const cx = Math.sign(x) * (W / 2 - r), cy = Math.sign(y) * (L / 2 - r), a = (x - cx) / r * Math.sign(x), b = (y - cy) / r * Math.sign(y); if (a <= 0 || b <= 0) return [x, y]; const k = Math.max(a, b) / Math.hypot(a, b); return [cx + (x - cx) * k, cy + (y - cy) * k] }
  const add = (x, y, z, n, u, v) => { pos.push(x, y, z); nor.push(...n); uv.push(u, v); return pos.length / 3 - 1 }
  for (const up of [1, -1]) {                                                // 裏(+z)、表(-z)
    const at = idx.length, base = pos.length / 3
    for (const y0 of Y) for (const x0 of X) { const [x, y] = corner(x0, y0); add(x, y, up * H / 2, [0, 0, up], 0.5 + up * x / W, 0.5 + y / L) }
    for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { const a = base + j * X.length + i, b = a + 1, c = a + X.length, d = c + 1; up > 0 ? idx.push(a, b, d, a, d, c) : idx.push(a, d, b, a, c, d) }
    groups.push([at, idx.length - at])
  }
  const rim = [], at = idx.length                                             // ふち
  for (let i = 0; i < X.length - 1; i++) rim.push(corner(X[i], Y[0])); for (let j = 0; j < Y.length - 1; j++) rim.push(corner(X.at(-1), Y[j]))
  for (let i = X.length - 1; i > 0; i--) rim.push(corner(X[i], Y.at(-1))); for (let j = Y.length - 1; j > 0; j--) rim.push(corner(X[0], Y[j]))
  const n = rim.length, b0 = pos.length / 3
  rim.forEach(([x, y], i) => { const p = rim[(i + n - 1) % n], q = rim[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, m = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0]; add(x, y, -H / 2, m, 0, 0); add(x, y, H / 2, m, 0, 1) })
  for (let i = 0; i < n; i++) { const a = b0 + i * 2, b = b0 + (i + 1) % n * 2; idx.push(a, b, b + 1, a, b + 1, a + 1) }
  groups.push([at, idx.length - at])
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
  groups.forEach(([s, c], i) => g.addGroup(s, c, i)); return g
}
// どの材質にも曲げを足す。uniforms は札ごと、プログラムは全部の札で共通
export function bendMaterial(m, uniforms, depth = false) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    const v = s.vertexShader.replace('#include <common>', '#include <common>\n' + BEND_GLSL)
    s.vertexShader = depth ? v.replace('#include <begin_vertex>', 'vec3 transformed = position, bendN = vec3(0., 0., 1.); bendCard(transformed, bendN);')
      : v.replace('#include <beginnormal_vertex>', 'vec3 bendP = position, objectNormal = normal; bendCard(bendP, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = bendP;')
  }
  m.customProgramCacheKey = () => 'bend' + depth
  return m
}
let shared
export class BendCard {
  constructor({back, face, edge = 0xe9e2d2, geometry, finish = {roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.35}}) {
    this.u = {uPre: {value: new T.Vector4()}, uB0: {value: new T.Vector4()}, uB1: {value: new T.Vector2(1, 0)}}
    const mat = o => bendMaterial(new T.MeshPhysicalMaterial({...finish, ...o}), this.u)
    this.mesh = new T.Mesh(geometry || (shared ||= cardGeometry()), [mat({map: back}), mat({map: face}), mat({color: edge, clearcoat: 0})])
    this.mesh.customDepthMaterial = bendMaterial(new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking}), this.u, true)
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false
  }
  set(o, k = 1) {
    const {mesh: m, u} = this
    m.position.set(o.x * k, o.y * k, o.z * k); m.quaternion.set(o.qx, o.qy, o.qz, o.qw); m.scale.setScalar(k)
    u.uPre.value.set(o.ox, o.oy, o.oz, o.or); u.uB0.value.set(o.kind, o.ax, o.ay, o.ang); u.uB1.value.set(o.p, o.q)
  }
}
