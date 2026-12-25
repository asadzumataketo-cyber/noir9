// 全部のチップを1つの InstancedMesh で描く。額面ごとの絵は DataArrayTexture の層で切り替え、動いた分だけ送る。
//   const chips = new ChipField({max: 700, faces: [img…], rims: [img…], unit: 1mm あたりの長さ}); scene.add(chips.mesh)
//   share に別の ChipField を渡すと、絵と材質を使い回す(チップの雨)
//   chips.set(番号, 姿勢, 層); chips.count = n; chips.commit()
import * as T from 'three'
import {CHIP} from '../core/const.mjs'
export function chipGeometry(unit, seg = 56, bevel = 0.5) {
  const R = CHIP.R * unit, H = CHIP.H * unit, B = bevel * unit, pos = [], nor = [], uv = [], part = [], idx = [], prof = []
  for (let i = 0; i <= 3; i++) { const a = i * Math.PI / 6; prof.push([R - B + Math.sin(a) * B, -H / 2 + B - Math.cos(a) * B, Math.sin(a), -Math.cos(a)]) } for (let i = 0; i <= 3; i++) { const a = i * Math.PI / 6; prof.push([R - B + Math.cos(a) * B, H / 2 - B + Math.sin(a) * B, Math.cos(a), Math.sin(a)]) }
  for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); for (const [r, y, nr, ny] of prof) { pos.push(x * r, y, z * r); nor.push(x * nr, ny, z * nr); uv.push(s / seg, (y + H / 2) / H); part.push(1) } }
  const P = prof.length; for (let s = 0; s < seg; s++) for (let k = 0; k < P - 1; k++) { const a = s * P + k, b = a + P; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  for (const up of [1, -1]) { const c = pos.length / 3; pos.push(0, up * H / 2, 0); nor.push(0, up, 0); uv.push(0.5, 0.5); part.push(0); for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); pos.push(x * (R - B), up * H / 2, z * (R - B)); nor.push(0, up, 0); uv.push(0.5 + x / 2, 0.5 - up * z / 2); part.push(0) } for (let s = 1; s <= seg; s++) up > 0 ? idx.push(c, c + s + 1, c + s) : idx.push(c, c + s, c + s + 1) }
  const g = new T.BufferGeometry(); for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['part', part, 1]]) g.setAttribute(n, new T.Float32BufferAttribute(a, k)); g.setIndex(idx); return g
}
// 絵を同じ大きさにそろえて、層に重ねる
export function layers(images, w, h, aniso = 4) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', {willReadFrequently: true}), d = new Uint8Array(w * h * 4 * images.length)
  images.forEach((m, i) => { x.clearRect(0, 0, w, h); x.save(); x.translate(0, h); x.scale(1, -1); x.drawImage(m, 0, 0, w, h); x.restore(); d.set(x.getImageData(0, 0, w, h).data, i * w * h * 4) })
  const t = new T.DataArrayTexture(d, w, h, images.length); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.colorSpace = T.SRGBColorSpace; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.wrapS = T.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; return t
}
export class ChipField {
  constructor({max = 700, faces, rims, unit = 1, size = 512, aniso = 4, seg = 56, share = null, glow = 0}) {
    this.unit = unit; const g = share ? share.mesh.geometry.clone() : chipGeometry(unit, seg); this.layer = new T.InstancedBufferAttribute(new Float32Array(max).fill(-1), 1); this.layer.setUsage(T.DynamicDrawUsage); g.setAttribute('layer', this.layer)
    let m = share?.mesh.material
    if (!m) {
    const u = {tFace: {value: layers(faces, size, size, aniso)}, tRim: {value: layers(rims, size * 2, 32, aniso)}}
    m = new T.MeshPhysicalMaterial({roughness: 0.47, clearcoat: 0.16, clearcoatRoughness: 0.4, envMapIntensity: 0.8})
    m.onBeforeCompile = s => { Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float layer, part; varying vec3 vChip; varying float vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvChip = vec3(uv, layer); vPart = part;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tFace, tRim; varying vec3 vChip; varying float vPart;')
        .replace('#include <map_fragment>', 'vec3 cu = vec3(vChip.xy, floor(vChip.z + .5)); vec4 cf = texture(tFace, cu), cr = texture(tRim, cu); diffuseColor.rgb *= vPart > .5 ? cr.rgb : cf.rgb;').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`) }
    }
    this.mesh = new T.InstancedMesh(g, m, max); this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0
    this.a = this.mesh.instanceMatrix.array; this.lo = max; this.hi = -1; this.ll = max; this.lh = -1; this.sent = 0
  }
  get count() { return this.mesh.count } set count(n) { this.mesh.count = n }
  // 前と同じ姿勢なら何も送らない
  set(i, o, layer) {
    const {qx: x, qy: y, qz: z, qw: w} = o, k = this.unit, a = this.a, b = i * 16
    const v = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, o.x * k, o.y * k, o.z * k, 1]
    let moved = false; for (let j = 0; j < 16; j++) if (Math.abs(a[b + j] - v[j]) > 1e-6) { moved = true; break }
    if (moved) { a.set(v, b); if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i }
    if (this.layer.array[i] !== layer) { this.layer.array[i] = layer; if (i < this.ll) this.ll = i; if (i > this.lh) this.lh = i }
  }
  commit() {
    const m = this.mesh.instanceMatrix; this.sent = 0
    if (this.hi >= 0) { m.clearUpdateRanges(); m.addUpdateRange(this.lo * 16, (this.hi - this.lo + 1) * 16); m.needsUpdate = true; this.sent = this.hi - this.lo + 1 }
    if (this.lh >= 0) { this.layer.clearUpdateRanges(); this.layer.addUpdateRange(this.ll, this.lh - this.ll + 1); this.layer.needsUpdate = true }
    this.lo = this.ll = Infinity; this.hi = this.lh = -1
  }
}
