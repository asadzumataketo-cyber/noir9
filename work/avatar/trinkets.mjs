// 腕時計とピン(シーズンの報酬、本人の素材)を、NOIR9-Rig の手首と胸に着ける。
// 時計は、ラウンジと自分の手では通常版、ほかの席では遠距離版(_lod)。
// 卓では、同じ物を着けた人が何人いても1回で描く(InstancedMesh)。だれも着けていなければ何も作らない。
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { asset } from '../mobile.mjs'

// 手袋の手首(袖口のすぐ先)に巻く位置。左手の骨の座標、Rig の1m。素材は 文字盤 +Y・12時 +X。
// 左手では 12時を小指の側、文字盤を手の甲の側へ向け、手首の丸みに合わせて少し外へ傾ける
const WATCH_AT = [-0.001, .05, 0.0], WATCH_SIZE = 1.08, TILT = 18 * Math.PI / 180, C = Math.cos(TILT), S = Math.sin(TILT)
const WATCH_TURN = new T.Matrix4().makeBasis(new T.Vector3(-C, 0, -S), new T.Vector3(-S, 0, C), new T.Vector3(0, 1, 0))
export const watchFit = (k = 1) => new T.Matrix4().makeTranslation(...WATCH_AT.map(v => v * k)).multiply(WATCH_TURN).scale(new T.Vector3().setScalar(WATCH_SIZE * k))
// 革のバンドだけを、実物と同じように手首の形へ沿わせる(ケースと文字盤はそのまま、革の厚みも変えない)。
// WRIST は、時計の中心から見た手袋の太さ(10度ごと、mm。手袋の形から測り、0.6mmの余裕を足した。袖口の側と指の側の2つの縁)。素材の輪は 33×26mm のだ円
const WRIST = [[33.7, 31.4, 29.3, 28.4, 28.2, 29.0, 27.6, 25.6, 24.5, 24.2, 24.7, 25.9, 27.7, 29.2, 29.1, 29.3, 29.4, 28.8, 28.4, 27.0, 26.1, 24.8, 24.3, 23.3, 23.1, 23.2, 23.3, 24.1, 25.1, 26.4, 28.4, 30.8, 33.3, 36.0, 37.0, 36.0],
  [33.1, 30.5, 28.7, 27.9, 28.0, 28.9, 27.5, 25.4, 24.2, 23.9, 24.2, 25.4, 27.5, 29.7, 31.1, 33.0, 34.1, 35.4, 35.7, 35.2, 33.5, 30.1, 26.6, 24.4, 23.2, 22.6, 22.7, 23.5, 24.5, 26.0, 28.5, 30.6, 33.6, 36.3, 37.3, 36.0]]
function strap(p) {
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i); if (y > .0205 && Math.abs(x) < .0185) continue   // ケースの下は動かさない
    const a = Math.atan2(y, x), d = (a / Math.PI * 18 + 36) % 36, k = Math.floor(d), edge = Math.min(1, Math.max(0, (p.getZ(i) + .01) / .02))
    const [cuff, hand] = WRIST.map(w => w[k] + (w[(k + 1) % 36] - w[k]) * (d - k)), wrist = (cuff + (hand - cuff) * edge) / 1000
    const r = Math.hypot(x, y), f = (r + wrist - 1 / Math.hypot(Math.cos(a) / .033, Math.sin(a) / .026)) / r; p.setXY(i, x * f, y * f)
  }
}
// 左胸のえりの上。胸の骨(mixamorigSpine2)の座標。服の型ごとに、布の面から測った奥行き
const PIN_X = .088, PIN_Y = .092, PIN_Z = { suit: .1125, jacket: .105, tank: .109, lounge_suit: .1055, lounge_jacket: .0975 }, PIN_OUT = .0035, PIN_SIZE = .032
export function pinFit(cloth) {
  const n = new T.Vector3(.24, .33, .91).normalize(), x = new T.Vector3(0, 1, 0).cross(n).normalize(), y = n.clone().cross(x)
  return new T.Matrix4().makeBasis(x, y, n).setPosition(new T.Vector3(PIN_X, PIN_Y, PIN_Z[cloth] ?? PIN_Z.suit).addScaledVector(n, PIN_OUT)).scale(new T.Vector3().setScalar(PIN_SIZE))
}

const cache = new Map(), once = (k, f) => { if (!cache.has(k)) { const p = f(); cache.set(k, p); p.catch(() => cache.delete(k)) } return cache.get(k) }
const glb = url => once(url, () => new GLTFLoader().loadAsync(url).then(g => { g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh && o.material.name === 'Strap') { strap(o.geometry.attributes.position); o.geometry.computeVertexNormals() } }); return g.scene }))
// 4つの材質(金属・文字盤・革・ガラス)を、色の並んだ小さな絵1枚にまとめて、1回で描けるようにする。ガラスはほぼ透明で、卓では見えないので省く
export const watchMesh = url => once('one ' + url, async () => {
  const s = await glb(url), parts = []; s.traverse(o => { if (o.isMesh && !o.material.transparent) parts.push(o) })
  const n = parts.length, tex = (f, srgb) => { const d = new Uint8Array(n * 4); parts.forEach((o, i) => d.set(f(o.material), i * 4)); const t = new T.DataTexture(d, n, 1); if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t }
  const c = new T.Color(), map = tex(m => { c.copy(m.color).convertLinearToSRGB(); return [c.r * 255, c.g * 255, c.b * 255, 255] }, true), orm = tex(m => [255, m.roughness * 255, m.metalness * 255, 255])
  const glow = tex(m => { c.copy(m.color).convertLinearToSRGB(); return m.metalness > .5 ? [c.r * 255, c.g * 255, c.b * 255, 255] : [0, 0, 0, 255] }, true)   // 卓は暗く、金が黒く沈むので、金の所だけ少し明るくする
  const P = [], N = [], U = [], I = [], v = new T.Vector3(), q = new T.Matrix3()
  parts.forEach((o, i) => {
    const p = o.geometry.attributes.position, nn = o.geometry.attributes.normal, b = P.length / 3; q.getNormalMatrix(o.matrixWorld)
    for (let k = 0; k < p.count; k++) { P.push(...v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld)); N.push(...v.fromBufferAttribute(nn, k).applyMatrix3(q).normalize()); U.push((i + .5) / n, .5) }
    for (let k = 0; k < (o.geometry.index?.count ?? p.count); k++) I.push(b + (o.geometry.index ? o.geometry.index.getX(k) : k))
  })
  const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P, 3)).setAttribute('normal', new T.Float32BufferAttribute(N, 3)).setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I)
  return { geometry: g, material: new T.MeshPhysicalMaterial({ name: 'Watch', map, metalnessMap: orm, roughnessMap: orm, metalness: 1, roughness: 1, clearcoat: .45, clearcoatRoughness: .08, envMapIntensity: 1.35, emissive: '#fff', emissiveMap: glow, emissiveIntensity: .22 }) }
})
const plane = new T.PlaneGeometry(1, 1)
export const pinMesh = id => once('pin ' + id, () => new T.TextureLoader().loadAsync(asset('art/season/' + id + '.webp')).then(map => { map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; return { geometry: plane, material: new T.MeshStandardMaterial({ name: 'Pin', map, alphaTest: .45, metalness: .25, roughness: .38, emissive: '#fff', emissiveMap: map, emissiveIntensity: .12 }) } }))

// スーツ用の豪華装飾: 胸ポケットのシャンパンゴールド・チーフ + ベストの18Kゴールド懐中時計チェーン
const POCKET_FIT = new T.Matrix4().makeRotationFromEuler(new T.Euler(-.26, .24, -.12, 'YXZ')).setPosition(.086, .042, .118)
const CHAIN_FIT = new T.Matrix4()
const suitSquare = once('suit-square', async () => {
  const P = [
    -.015, -.002, 0,  .016, -.003, .001,  -.006, .022, .004,
    -.006, .022, .004, .016, -.003, .001,  .011, .019, .003,
    -.013, -.001, .002, .005, -.002, .003,  .002, .026, .006,
  ]
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals()
  return { geometry: g, material: new T.MeshPhysicalMaterial({ name: 'PocketSquare', color: 0xe8c987, roughness: .34, metalness: .16, sheen: .85, sheenRoughness: .4, sheenColor: new T.Color(0xfff1c9), envMapIntensity: 1.15, side: T.DoubleSide }) }
})
const suitChain = once('suit-chain', async () => {
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0.002, -0.022, 0.128),
    new T.Vector3(-0.022, -0.056, 0.127),
    new T.Vector3(-0.048, -0.072, 0.123),
    new T.Vector3(-0.072, -0.064, 0.117),
  ])
  const g = new T.TubeGeometry(curve, 16, .0028, 5, false)
  return { geometry: g, material: new T.MeshStandardMaterial({ name: 'WatchChain', color: 0xdcb35c, metalness: .92, roughness: .24, envMapIntensity: 1.4, emissive: 0x4b330d, emissiveIntensity: .25 }) }
})

// ラウンジ用: 通常版の時計を、材質もガラスもそのままで
export async function loungeWatch(id) {
  const o = (await glb(asset('avatars/' + id + '.glb'))).clone(true); o.traverse(m => { if (m.isMesh) { m.castShadow = !m.material.transparent; m.receiveShadow = true } })
  const g = new T.Group(); g.add(o); watchFit().decompose(g.position, g.quaternion, g.scale); return g
}
// ラウンジ用のピン: 近くで横から見ても板に見えないよう、同じ形を重ねて2mmの厚みを付ける
export async function loungePin(id, cloth) {
  const { geometry, material } = await pinMesh(id), g = new T.Group(), face = material.clone(), side = material.clone()   // ラウンジの灯りは強いので、卓より暗くして金の色を残す
  face.color.setScalar(.42); side.color.set('#4a3820'); face.emissiveIntensity = side.emissiveIntensity = 0
  for (let i = 0; i < 6; i++) { const m = new T.Mesh(geometry, i === 5 ? face : side); m.position.z = (i - 5) * .4e-3 / PIN_SIZE; m.castShadow = i === 0; m.receiveShadow = true; g.add(m) }
  pinFit(cloth).decompose(g.position, g.quaternion, g.scale); return g
}

// 卓: 着けている人の手首と胸に付いていく。seats() は [{ bones, watch, pin, cloth }]
export class TableTrinkets {
  constructor(scene, ready = () => {}) { this.scene = scene; this.ready = ready; this.sets = new Map(); this.key = '' }
  // だれが何を着けているかが変わった時だけ作り直す
  wear(seats) {
    const by = new Map()
    for (const s of seats) {
      for (const [kind, id] of [['watch', s.watch], ['pin', s.pin]]) if (id) { const k = kind + ' ' + id; (by.get(k) || by.set(k, []).get(k)).push({ bone: s.bones[kind === 'watch' ? 'mixamorigLeftHand' : 'mixamorigSpine2'], fit: kind === 'watch' ? watchFit() : pinFit(s.cloth) }) }
      if (s.cloth === 'suit' && s.bones.mixamorigSpine2) {
        (by.get('square') || by.set('square', []).get('square')).push({ bone: s.bones.mixamorigSpine2, fit: POCKET_FIT })
        ;(by.get('chain') || by.set('chain', []).get('chain')).push({ bone: s.bones.mixamorigSpine2, fit: CHAIN_FIT })
      }
    }
    for (const [k, set] of this.sets) if (!by.has(k)) set.mesh && (set.mesh.visible = false), set.list = []
    for (const [k, list] of by) {
      let set = this.sets.get(k); if (!set) { this.sets.set(k, set = { mesh: null, list }); const [kind, id] = k.split(' '); const loader = kind === 'square' ? suitSquare : kind === 'chain' ? suitChain : kind === 'watch' ? watchMesh(asset('avatars/' + id + '_lod.glb')) : pinMesh(id); loader.then(({ geometry, material }) => { set.mesh = this.make(set, geometry, material); this.show(set); this.ready() }, e => console.warn('NOIR 小物', e)) }
      set.list = list; this.show(set)
    }
  }
  make(set, geometry, material) {
    const m = new T.InstancedMesh(geometry, material, 8), w = new T.Matrix4(); m.frustumCulled = false; m.castShadow = false; m.name = material.name; const up = m.updateMatrixWorld
    // 人物の骨が決まったあと(シーンの最後)に、手首と胸の場所を写す。人物が動かないコマでも、掛け算が1人1回だけ
    m.updateMatrixWorld = function (f) { up.call(this, f); if (!m.visible) return; set.list.forEach((s, i) => m.setMatrixAt(i, w.multiplyMatrices(s.bone.matrixWorld, s.fit))); m.instanceMatrix.needsUpdate = true }
    return m
  }
  show(set) { const m = set.mesh; if (!m) return; m.count = set.list.length; m.visible = m.count > 0; if (m.visible) this.scene.add(m) }   // add し直すと、いつもシーンの最後(人物のあと)になる
}
