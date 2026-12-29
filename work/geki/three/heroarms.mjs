// 自分の両腕(一人称)。左手の指先でチップを挟み、持ち上げて、放る。art/noir-arms.glb(tools/arms.mjs)の右腕を鏡に映して左腕を作り、1つの骨組みにまとめる(描く回数は、骨のない前の腕の半分)。
//   toss  賭け(6枚まで): 指で束を挟む → 持ち上げる → 指を開いて放る。道すじは今までと同じ計算(moves.mjs)
//   push  賭け(7枚から)とオールイン: 手のひらで山の後ろを押す
//   hold  指で掴んで動かす時(mygrab.mjs): 挟んだまま付いていき、置いてから指を開く
// 束と手は1つの道すじから計算するので、持っている間は手とチップがずれない。時刻はすべて now(ミリ秒)から。
import * as T from 'three'
import {CHIP, UNIT_PER_MM as U} from '../core/const.mjs'
import {clamp, lerp, smooth} from '../core/math.mjs'
import {pushWay} from '../core/push.mjs'
import {letGo, PUSH_AT} from './hands.mjs'
import {FINGERS, fingerTable, MY_GRIP} from './grips.mjs'
import {overRail} from './rail.mjs'
import {CheckMotionController} from '../knock.mjs'
export const ARM_METRES = Object.freeze({upper:.283, forearm:.270})
export const SIZE = 1.103 / 0.744 * 1.1, FLOOR = 1.103                        // 手の大きさ(Rig 1m → 会場の m)と、会場での卓の高さ
export const MY = {reach: 0.25, close: 0.09, lift: 0.12, swing: 0.14, follow: 0.13, back: 0.48}
export const GRIPPED = MY.reach + MY.close, MY_RELEASE = GRIPPED + MY.lift + MY.swing
const REST = [.493, .37], THICK = [0.275, 0.425, 0.45]   // 置いてある時に手首を上げる量(卓の単位)と、手を下へ向ける角度。前腕と二の腕の太さ(手首・ひじ・肩)
const CURL = {Thumb: [0, 0, 0], Index: [4, 8, 6], Middle: [5, 10, 8], Ring: [7, 12, 8], Pinky: [8, 12, 8]}   // 置いてある時の曲げ(tools/arms.mjs と同じ)
const WALL = [[4, 10, 10, 0, -10], [12, 14, 8], [12, 14, 8], [14, 16, 10], [18, 20, 12]]
const FIST = [[14, 26, 24, 0, -10], [46, 62, 34], [50, 66, 36], [54, 68, 36], [58, 70, 36]]                // 卓を叩く時の、軽く握った形
const H = CHIP.H * U, R = CHIP.R * U, DEG = Math.PI / 180, PRE = 'mixamorig', TURN = [-0.09, 0.8], UP = new T.Vector3(0, 1, 0), FWD = new T.Vector3(0, 1, 0)
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), flip = q => { q.y *= -1; q.z *= -1; return q }, yaw = a => Q().setFromAxisAngle(UP, a), v0 = V(), v1 = V(), v2 = V(), q0 = Q(), q1 = Q(), q2 = Q()
const herm = (o, a, va, b, vb, h, u) => { const w = u * u, k = w * u; return o.copy(a).multiplyScalar(2 * k - 3 * w + 1).addScaledVector(va, (k - 2 * w + u) * h).addScaledVector(b, 3 * w - 2 * k).addScaledVector(vb, (k - w) * h) }

// 材質 m0 を写して色を付ける。R・L は右手・左手の色(null なら元の色)。左右で違う時は、頂点の色で塗り分ける(1つの面のまま、描く回数は増えない)
export function tint(o, m0, R, L) {
  const m = m0.clone(); m.name = m0.name; if (R === L) { if (R) m.color.set(R); return m }
  const n = o.geometry.attributes.position.count, w = new Float32Array(n * 3), c = [R, L].map(x => new T.Color().set(x ?? m0.color)); for (let i = 0; i < n; i++) c[i < n / 2 ? 0 : 1].toArray(w, i * 3)   // 前の半分が右手、後ろの半分が鏡に映した左手
  o.geometry.setAttribute('color', new T.BufferAttribute(w, 3)); m.color.setRGB(1, 1, 1); m.vertexColors = true; return m
}

// 手袋の甲と袖をバインド姿勢で整える。指先と掌側の接触面は動かさない。
// Split shared edges once, retaining the four strongest joint influences.
function refineGlove(g,local,K) {
  const {position:p,skinIndex:j,skinWeight:w}=g.attributes
  const xyz=[],ids=[],weights=[],edges=new Map(),tri=[]
  function vertex(a,b) {
    const id=xyz.length/3, mix=new Map()
    for(let k=0;k<3;k++)xyz.push((p.getComponent(a,k)+p.getComponent(b,k))*.5)
    for(const i of [a,b])for(let k=0;k<4;k++){
      const bone=j.getComponent(i,k)
      mix.set(bone,(mix.get(bone)||0)+w.getComponent(i,k))
    }
    const top=[...mix].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((s,v)=>s+v[1],0)
    for(let k=0;k<4;k++){ids.push(top[k]?.[0]??0);weights.push((top[k]?.[1]??0)/sum)}
    return id
  }
  for(let i=0;i<p.count;i++)vertex(i,i)
  function edge(a,b){
    const key=Math.min(a,b)*p.count+Math.max(a,b)
    if(!edges.has(key))edges.set(key,vertex(a,b))
    return edges.get(key)
  }
  // Keep the original grip surface and its exact skinning. Only split
  // edges with both endpoints above the contact side of the hand.
  const dorsal=Array.from({length:p.count},(_,i)=>{
    const v=V().fromBufferAttribute(p,i).applyMatrix4(local).multiplyScalar(K)
    return .56*v.x+.83*v.z>.018 && v.y>.06
  })
  const ix=g.index.array
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i],b=ix[i+1],c=ix[i+2]
    if(dorsal[a]&&dorsal[b]&&dorsal[c]){
      const d=edge(a,b),e=edge(b,c),f=edge(c,a)
      tri.push(a,d,f,d,b,e,e,c,f,d,e,f)
    }else if(dorsal[a]&&dorsal[b])tri.push(a,edge(a,b),c,edge(a,b),b,c)
    else if(dorsal[b]&&dorsal[c])tri.push(b,edge(b,c),a,edge(b,c),c,a)
    else if(dorsal[c]&&dorsal[a])tri.push(c,edge(c,a),b,edge(c,a),a,b)
    else tri.push(a,b,c)
  }
  const out=new T.BufferGeometry()
  out.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  out.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4))
  out.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  out.setIndex(tri);out.computeVertexNormals()
  return out
}

// Right hand bind coordinates, using the three joint centres of each finger.
const digits=[
  [[-.13,.556],[-.149,.720],[-.181,.843]],
  [[-.04,.526],[-.052,.702],[-.085,.834]],
  [[.05,.495],[.035,.659],[-.002,.781]],
  [[.14,.464],[.120,.598],[.083,.696]]
]
const bell=x=>Math.exp(-x*x)
function relief(x,y,z){
  if(y<.08||z<-.05)return 0
  let h=0
  for(const [[a,b],[c,d],[e,f]] of digits){
    const t=clamp((y-.1)/(b-.1))
    h+=.012*bell((x-a*(.56+.44*t))/.027)*bell((y-b+.13)/.16)
    h+=.028*bell((x-a)/.04)*bell((y-b+.028)/.055)
    h+=.011*bell((x-c)/.036)*bell((y-d)/.038)
    h+=.006*bell((x-e)/.032)*bell((y-f)/.026)
    for(const [u,v] of [[a,b],[c,d]]){
      const q=y-v+.18*(x-u)
      h-=.005*bell((x-u)/.046)*(bell((q-.034)/.011)+.7*bell((q+.047)/.012))
    }
  }
  return h*smooth((z-.008)/.055)
}

function tailor(out, material, frame, count, K) {
  const glove = material === 'Kidskin'
  if (!glove && material !== 'Dye_suit' && material !== 'Satin') return
  const local = frame.clone().invert(), p = V(), pos = out.attributes.position
  for (let i = 0; i < count; ++i) {
    p.fromBufferAttribute(pos, i).applyMatrix4(local).multiplyScalar(K)
    if (glove) {
      const back = .56*p.x + .83*p.z, across = .83*p.x - .56*p.z
      const swell = smooth((p.y+.04)/.24) * smooth((.67-p.y)/.18) * smooth((back+.012)/.075)
      const arch = relief(across,p.y,back)+.092 * swell * (1-.32*smooth(Math.abs(across)/.21))
      p.x += .56*arch + .83*across*swell*.16
      p.z += .83*arch - .56*across*swell*.16
    } else {
      // 袖口を残し、骨の中心軸に沿って肘まわりの厚みを戻す。
      const u = smooth((-p.y-.08)/.93)
      const width = 1 + .085*u
      p.x *= width; p.z *= width
    }
    p.divideScalar(K).applyMatrix4(frame)
    pos.setXYZ(i,p.x,p.y,p.z); pos.setXYZ(i+count,-p.x,p.y,p.z)
  }
  out.computeVertexNormals()
  // 肘の布の陰影を一度だけ平均化。左右や縫い目をまたいで混ぜない。
  if (material === 'Dye_suit') {
    const normals = out.attributes.normal, ix = out.index.array
    const sum = new Float32Array(normals.count * 3), degree = new Uint16Array(normals.count)
    for (let i = 0; i < ix.length; i += 3) for (let j = 0; j < 3; j++) {
      const a = ix[i+j], b = ix[i+(j+1)%3]
      degree[a]++; degree[b]++
      for (let k = 0; k < 3; ++k) {
        sum[3*a+k] += normals.array[3*b+k]
        sum[3*b+k] += normals.array[3*a+k]
      }
    }
    for (let i = 0; i < normals.count; ++i) {
      if (!degree[i]) continue
      p.fromBufferAttribute(pos,i)
      if (i >= count) p.x *= -1
      const t = -p.applyMatrix4(local).y * K
      const w = .62 * smooth((t-.42)/.5)
      for (let k=3*i; k<3*i+3; ++k) normals.array[k] = lerp(normals.array[k], sum[k]/degree[i], w)
    }
    out.normalizeNormals()
  }
}

// Split forearm rotation between the elbow and cuff. Joint offsets, glove
// skinning and the hand frame used for chip contact stay unchanged.
function bindSleeve(g, bones, arm, start, end) {
  const {position,skinIndex,skinWeight} = g.attributes
  const fore = bones.indexOf(arm.b.RightForeArm), helper = bones.indexOf(arm.roll)
  const inv = arm.b.RightForeArm.matrixWorld.clone().invert().multiply(arm.b.RightArm.parent.matrixWorld)
  const frame=inv.clone().invert(), upper=bones.indexOf(arm.b.RightArm)
  const p = V()
  for (let i=start; i<end; ++i) {
    // Blend the sleeve over a band centered on the real elbow. The crease
    // in the seated asset used to read as a second hinge closer to the cuff.
    p.fromBufferAttribute(position,i).applyMatrix4(inv)
    const u = p.y/arm.L2
    if(Math.abs(u)<.43){
      const band=1-smooth(Math.abs(u)/.43)
      const radius=Math.hypot(p.x,p.z)
      if(radius>1e-6){
        const k=lerp(1,(.097-.013*u)/radius,band*.63)
        p.x*=k; p.z*=k
        p.applyMatrix4(frame)
        position.setXYZ(i,p.x,p.y,p.z)
      }
      const weight=smooth((u+.35)/.70)
      const wristShare = weight*smooth((u-.08)/.80)
      skinIndex.setXYZW(i,upper,helper,fore,0)
      skinWeight.setXYZW(i,1-weight,weight-wristShare,wristShare,0)
      continue
    }
    let slot=-1, free=-1
    for (let j=0; j<4; ++j) {
      if (!skinWeight.getComponent(i,j)) free=j
      else if (skinIndex.getComponent(i,j)===fore) slot=j
    }
    if (slot<0 || free<0) continue
    const t = p.fromBufferAttribute(position,i).applyMatrix4(inv).y/arm.L2
    const w = skinWeight.getComponent(i,slot)
    const part = w * (1-smooth((t-.08)/.80))
    if (part<=0) continue
    skinIndex.setComponent(i,free,helper)
    skinWeight.setComponent(i,free,part)
    skinWeight.setComponent(i,slot,w-part)
  }
}

const shoulderBase=V()
export class HeroArms {
  // scene: 読み込んだ腕、K: 会場の1mが卓の何単位か、dress(mesh): 材質と影を決める
  constructor(scene, K, dress = () => {}) {
    this.K = K; this.unit = SIZE * K; this.root = new T.Group(); this.root.scale.setScalar(K); this.root.position.y = -FLOOR * K; scene.updateMatrixWorld(true)
    const src = {}, meshes = []; scene.traverse(o => { if (o.isBone) src[o.name.slice(PRE.length)] = o; else if (o.isSkinnedMesh) meshes.push(o) })
    const names = meshes[0].skeleton.bones.map(b => b.name.slice(PRE.length)), n = names.length, bones = []; this.arm = {}
    for (const s of ['R', 'L']) {
      const b = {}, m = s === 'R' ? 1 : -1
      for (const k of names) { const o = src[k], c = b[k] = new T.Bone(); c.name = 'My' + s + k; c.position.copy(o.position); c.quaternion.copy(o.quaternion); if (m < 0) { c.position.x *= -1; flip(c.quaternion) } bones.push(c); const up = names.find(p => src[p] === o.parent); (up ? b[up] : this.root).add(c) }
      this.arm[s] = {m, b, off: V()}
    }
    // Fit both sleeve segments to the same dimensions as the pose viewer.
    // The baked arm contains a long camera skirt behind the shoulder.
    this.root.updateMatrixWorld(true)
    const right=this.arm.R.b
    const wrist=V().setFromMatrixPosition(right.RightHand.matrixWorld).sub(this.root.position).divideScalar(K)
    const fore=FWD.clone().applyQuaternion(right.RightForeArm.getWorldQuaternion(Q()))
    const upper=FWD.clone().applyQuaternion(right.RightArm.getWorldQuaternion(Q()))
    const f0=right.RightHand.position.length(), u0=right.RightForeArm.position.length()
    const elbow=wrist.clone().addScaledVector(fore,-f0)
    const df=ARM_METRES.forearm*SIZE-f0, du=ARM_METRES.upper*SIZE-u0
    for(const {b,m} of Object.values(this.arm)){
      const shift=fore.clone().multiplyScalar(-df).addScaledVector(upper,-du)
      shift.x*=m
      b.RightArm.position.add(shift)
      b.RightForeArm.position.setLength(u0+du)
      b.RightHand.position.setLength(f0+df)
    }
    const fit=(out,c,mat)=>{
      const pos=out.attributes.position,p=V(),axis=V()
      for(let i=0;i<c;i++){
        p.fromBufferAttribute(pos,i)
        const back=axis.subVectors(elbow,p).dot(upper)
        const cuff=axis.subVectors(wrist,p).dot(fore)
        // Nest the shirt inside the jacket and keep the facing inside the cuff.
        if(cuff<.14){
          const taper=1-smooth((cuff-.045)/.095)
          const r=mat==='Cotton'?-.085:mat==='Satin'?-.115:mat==='Dye_suit'?.065:0
          p.addScaledVector(axis.subVectors(p,wrist).addScaledVector(fore,cuff),r*taper)
        }
        p.addScaledVector(fore,-df*smooth((cuff-.065)/(f0-.065)))
        p.addScaledVector(upper,-du*clamp(back/u0))
        if(back>u0){
          const shoulder=elbow.clone().addScaledVector(fore,-df).addScaledVector(upper,-u0-du)
          const excess=back-u0
          p.addScaledVector(upper,excess).sub(shoulder)
          p.multiplyScalar(1-smooth(excess/(SIZE*.20)))
          p.add(shoulder).addScaledVector(upper,-SIZE*.047*Math.tanh(excess/(SIZE*.10)))
        }
        pos.setXYZ(i,p.x,p.y,p.z)
        pos.setXYZ(i+c,-p.x,p.y,p.z)
      }
    }
    this.root.updateMatrixWorld(true); const inv = Q(), wp = o => { const v = V().setFromMatrixPosition(o.matrixWorld); v.divideScalar(K).y += FLOOR; return v }, wq = o => o.getWorldQuaternion(Q())
    for (const a of Object.values(this.arm)) { const {b} = a, S = wp(b.RightArm), E = wp(b.RightForeArm), W = wp(b.RightHand); Object.assign(a, {S, E, W, L1: S.distanceTo(E), L2: E.distanceTo(W), qa: wq(b.RightArm), qf: wq(b.RightForeArm), qh: wq(b.RightHand), se: E.clone().sub(S).normalize(), ew: W.clone().sub(E).normalize()}); a.rel = a.qf.clone().invert().multiply(a.qh); a.W.y += REST[0] / K; a.W.z += .166; a.W.x += a.m * .015;
      a.contact = a.qh.clone().premultiply(yaw(a.m * .52)).premultiply(q0.setFromAxisAngle(v0.set(1,0,0), -.115)); a.qh.premultiply(yaw(a.m * .31)); a.qh.premultiply(q0.setFromAxisAngle(v0.set(1, 0, 0), -REST[1])) }
    // 指の形。右手で作り、左手は鏡に映す
    const bind = k => { const f = FINGERS.find(f => k.includes(f)), i = +k.slice(-1); return src[k].quaternion.clone().multiply(q0.setFromAxisAngle(v0.set(1, 0, 0), -CURL[f][i - 1] * DEG)) }, both = five => { const R1 = fingerTable(bind, five); return {R: R1, L: Object.fromEntries(Object.entries(R1).map(([k, q]) => [k, flip(q.clone())]))} }
    // 待機中は親指を開き、小指側ほど深く曲げる。
    this.rest = both([[10,14,12,2,6],[9,21,12],[11,24,14],[15,28,16],[19,32,20]])
    // 束に触れない小指だけ付け根から10度起こし、隣の山を避ける。
    const liftPinky = pose => pose.map((v,i) => FINGERS[i] === "Pinky" ? [v[0]-10,...v.slice(1)] : v)
    this.grip = MY_GRIP.map(g => { if (!g) return null; const p = V(...g.p), q = Q().set(...g.q); return {f: both(liftPinky(g.f)), o: both(liftPinky(g.o)), R: {p, q: q.clone().invert()}, L: {p: V(-p.x, p.y, p.z), q: flip(q.clone()).invert()}} }); this.wall = both(WALL); this.fist = both(FIST).R
    // Append after both hand chains so the mirrored indices remain stable.
    for (const [side,a] of Object.entries(this.arm)) {
      a.roll = new T.Bone()
      a.roll.name = 'SleeveRoll'+side
      a.b.RightForeArm.add(a.roll)
      bones.push(a.roll)
    }
    // 左右を1つにまとめる
    this.root.updateMatrixWorld(true); const skel = this.skeleton = new T.Skeleton(bones); this.meshes = []
    for (const o of meshes) {
      const g = o.material.name==="Kidskin" ? refineGlove(o.geometry,right.RightHand.matrixWorld.clone().invert().multiply(this.root.matrixWorld),K) : o.geometry, c = g.attributes.position.count, out = new T.BufferGeometry(), dbl = (a, size, Kind, f, norm = false) => { const w = new Kind(c * 2 * size); for (let i = 0; i < c; i++) for (let j = 0; j < size; j++) { const x = a.array[i * (a.isInterleavedBufferAttribute ? a.data.stride : size) + (a.offset || 0) + j]; w[i * size + j] = x; w[(c + i) * size + j] = f(x, j) } return new T.BufferAttribute(w, size, norm) }, mir = (x, j) => j ? x : -x
      out.setAttribute('position', dbl(g.attributes.position, 3, Float32Array, mir)); out.setAttribute('normal', dbl(g.attributes.normal, 3, Float32Array, mir)); const J = g.attributes.skinIndex, W = g.attributes.skinWeight; out.setAttribute('skinIndex', dbl(J, 4, J.array.constructor, x => x + n)); out.setAttribute('skinWeight', dbl(W, 4, W.array.constructor, x => x, W.normalized))
      const ix = g.index.array, all = new Uint16Array(ix.length * 2); all.set(ix); for (let i = 0; i < ix.length; i += 3) { all[ix.length + i] = ix[i] + c; all[ix.length + i + 1] = ix[i + 2] + c; all[ix.length + i + 2] = ix[i + 1] + c } out.setIndex(new T.BufferAttribute(all, 1))
      if (/^(Dye_suit|Satin|Cotton|Champagne)$/.test(o.material.name)) fit(out,c,o.material.name)
      tailor(out, o.material.name, this.arm.R.b.RightHand.matrixWorld.clone().premultiply(this.root.matrixWorld.clone().invert()), c, K)
      if (/^(Dye_suit|Satin|Cotton|Champagne)$/.test(o.material.name)) {
        bindSleeve(out,bones,this.arm.R,0,c)
        bindSleeve(out,bones,this.arm.L,c,2*c)
        if (/^(Dye_suit|Satin)$/.test(o.material.name)) out.computeVertexNormals()
      }
      const m = new T.SkinnedMesh(out, o.material); m.name = o.name; m.frustumCulled = false; dress(m); this.root.add(m); m.updateMatrixWorld(true); m.bind(skel, m.matrixWorld); this.meshes.push(m)
    }
    // 骨の最初の姿勢は会場の座標で書き出してあるので、まとめたあとの骨組みでもそのまま合う
    this.act = null; this.cur = {W: V(), q: Q()}; this.place()
  }
  // 左の手首に腕時計を付ける。fit は手の骨の座標での位置と大きさ
  wearWatch(geometry, material, fit) { const m = new T.Mesh(geometry, material); fit.decompose(m.position, m.quaternion, m.scale); m.frustumCulled = false; m.name = 'MyWatch'; this.arm.L.b.RightHand.add(m); this.watch = m }
  // 前の動きの途中から次を始める時は、今の手の形から
  begin(a) { if (this.act) { const b = this.arm.L.b; a.h0 = {W: this.cur.W.clone(), q: this.cur.q.clone(), f: Object.fromEntries(Object.keys(this.rest.L).map(k => [k, b[k].quaternion.clone()]))} } return this.act = a }
  offset(s, x, y, z) { this.arm[s].off.set(x, y, z) }
  // 指先から手首までのおおよその範囲(重なり調べ用)
  points(s) { this.root.updateMatrixWorld(true); return ['RightForeArm', 'RightHand', 'RightHandMiddle3', 'RightHandPinky3', 'RightHandThumb3'].map(k => V().setFromMatrixPosition(this.arm[s].b[k].matrixWorld)) }

  // ---- 腕を置く ----
  // W 手首の場所(会場)、q 手の向き。slide は待機姿勢。動作時のみ山の高さを考慮する。
  solve(a, W, q, slide = false) {
    const {b} = a; if (a.m < 0) { this.cur.W.copy(W); this.cur.q.copy(q) }
    // Table coordinates. Start at the shoulder, allow a small forward lean
    // only at reach, then intersect the two fixed-length bone spheres.
    const d=v1, S=v0, E=v2, K=this.K
    const target=t0.copy(W)
    target.y-=FLOOR
    target.multiplyScalar(K)
    const upper=a.L1*K, lower=a.L2*K
    S.set(a.m*2.16,1.30,8.36)
    d.subVectors(target,S)
    const span=d.length(), limit=(upper+lower)*.975
    d.divideScalar(span)
    const excess=span-limit
    const lean=(excess+Math.sqrt(excess*excess+.0144))*.5
    S.addScaledVector(d,lean)
    const D=span-lean
    const along=(upper*upper-lower*lower+D*D)/(2*D)
    const radius=Math.sqrt(Math.max(0,upper*upper-along*along))
    E.set(a.m*1.2,-.5,.65)
    E.addScaledVector(d,-E.dot(d)).normalize().multiplyScalar(radius)
    E.addScaledVector(d,along).add(S)
    // During a double tap the elbow stays supported at its resting height.
    if (a.m>0 && slide && this.tap?.on && E.y<.96) {
      const height = Math.min(.96-target.y,lower*.9)
      E.sub(target)
      E.y=0
      E.setLength(Math.sqrt(lower*lower-height*height)).add(target)
      E.y=target.y+height
    }
    // Resolve the table contact on the forearm, preserving the upper length.
    const base=shoulderBase.copy(S)
    overRail(target,E,S,THICK,a.m,slide?null:this.act?.near)
    S.subVectors(base,E).setLength(upper).add(E)
    for(const v of [E,S]) v.multiplyScalar(1/K).y+=FLOOR
    b.RightArm.position.copy(S); const y1 = d.copy(E).sub(S).normalize(); q0.setFromUnitVectors(a.se, y1).multiply(a.qa); b.RightArm.quaternion.copy(q0)
    const y2 = v0.copy(W).sub(E).normalize(); q1.setFromUnitVectors(a.ew, y2).multiply(a.qf)
    // 手首のねじれは、半分を前腕に受け持たせる(袖口がねじ切れて見えないように)
    q2.copy(q1).invert().multiply(q).multiply(bq.copy(a.rel).invert()); let tw = 2 * Math.atan2(q2.y, q2.w); if (tw > Math.PI) tw -= 2 * Math.PI; else if (tw < -Math.PI) tw += 2 * Math.PI; q1.multiply(q2.setFromAxisAngle(FWD, tw * 0.55))
    a.roll.quaternion.setFromAxisAngle(FWD, -.43*tw)
    // 親の回転を取り除いてローカル回転だけを更新。肩→肘→手首の長さは固定。
    b.RightForeArm.quaternion.copy(b.RightArm.quaternion).invert().multiply(q1)
    b.RightHand.quaternion.copy(q1.invert()).multiply(q)
  }
  // 束の上の面の真ん中 p(卓の単位)と向き q から、手首
  wrist(s, g, p, q, W, hq) { const k = g[s]; hq.copy(q).multiply(k.q); W.copy(k.p).applyQuaternion(hq).multiplyScalar(-this.unit).add(p); W.divideScalar(this.K).y += FLOOR; return W }
  fingers(s, A, B, o, w, from = null) { const b = this.arm[s].b, r = from || this.rest[s]; for (const k in r) { const t = b[k].quaternion.copy(A[s][k]); if (B && o > 0) t.slerp(B[s][k], o); if (w < 1) { q0.copy(r[k]).slerp(t, w); t.copy(q0) } } }
  // 右手と伏せ札は同じ時刻・接点を使う。放した後は手だけを戻す。
  discard(now) {
    if (this.tap?.on || this.discarding) return null
    return this.discarding = {t0:now,release:0.36,point(t,p) {
      const u=clamp((t-.22)/.14)
      return p.set(.24-.32*u*u,.03+.085*u*u,4.18-.52*u*u)
    }}
  }
  discardPose(a) {
    const m=this.discarding,t=(this.rightTime-m.t0)/1000
    if(t>=.78){this.discarding=null;return false}
    // Continue along the release tangent. The cards and hand move at the
    // same velocity at release, then the hand brakes before returning.
    const duration=.105, u=clamp((t-m.release)/duration), follow=smooth(u)
    const w=smooth(t/.22)*(1-smooth((t-m.release-duration)/(.78-m.release-duration)))
    const trail=duration*u*(1-u)*(1-u)*2/.14
    m.point(t,W1)
    W1.x+=.51-.32*trail+.13*follow
    W1.z+=.68-.52*trail-.075*follow
    W1.y+=.301+.085*trail+.22*follow+.24*Math.sin(Math.PI*clamp(t/.22))**2
    W1.divideScalar(this.K); W1.y+=FLOOR
    W1.lerp(W2.copy(a.W).add(a.off),1-w)
    HQ.copy(a.qh).slerp(a.contact,w).premultiply(yaw((.035+.075*follow)*w))
    this.solve(a,W1,HQ,t<=0)
    this.fingers('R',this.wall,null,0,w*(1-follow))
    return true
  }
  // 何もしていない時・のぞく・トントン: 置いてある形のまま、ずらすだけ
  place(sides = ['R', 'L']) { for (const s of sides) { const a = this.arm[s]; if (s === 'R' && this.discarding && this.discardPose(a)) continue; if (s === 'R' && this.tap?.on) { this.tapPose(a, this.tap.out); continue } this.solve(a, W1.copy(a.W).add(a.off), a.qh, true); for (const k in this.rest[s]) a.b[k].quaternion.copy(this.rest[s][k]) } }

  // ---- チェックで卓を2回叩く(geki/knock.mjs)。右手を、置いてある形から動かして、また戻す ----
  knock(onTap) {
    const a = this.arm.R; this.tap ??= new CheckMotionController(); this.tap.onTap = n => { this.root.updateMatrixWorld(true); onTap(n, V().setFromMatrixPosition(a.b.RightHandMiddle2.matrixWorld)) }
    if (this.ground == null) {   // 叩く形で、いちばん低い指の関節が布に着くまで、手首を動かす量(1度だけ測る)
      this.ground = 0; this.tapPose(a, {lift: 0, wrist: 0, pitch: 0, reach: 1}); this.root.updateMatrixWorld(true); let low = 9; for (const f of FINGERS) for (const i of [1, 2, 3]) low = Math.min(low, v0.setFromMatrixPosition(a.b['RightHand' + f + i].matrixWorld).y); this.ground = (0.062 - low) / this.K; this.place(['R'])
    }
    this.tap.play(); return true
  }
  tapPose(a, o) {
    HQ.copy(QA.setFromAxisAngle(v0.set(1, 0, 0), (o.wrist + (o.pitch + 5.4) * o.reach) * DEG)).multiply(a.qh); W2.copy(a.W).add(a.off); // Move over the felt before lowering the knuckles.
    W2.z -= .42 * o.reach / this.K; W2.y += this.ground * o.reach + o.lift * SIZE; this.solve(a, W2, HQ, true)
    for (const k in this.rest.R) a.b[k].quaternion.copy(this.rest.R[k]).slerp(this.fist[k], o.reach)
  }

  // ---- チップを放る ----
  // 手の向き(まっすぐ前が0、内側が正)から、束の +z の向き(親指 → 人さし指)へ
  axis(g, face) { return -face - Math.PI - this.lead(g) } lead(g) { if (g.lead == null) { const d = v0.set(0, 1, 0).applyQuaternion(q0.copy(g.L.q)); g.lead = Math.atan2(d.x, d.z) } return g.lead }
  // from: [{x,y,z}] 今ある場所(チップの底)、to: {x,z}、near: まわりの山 [{x,z,h}]。返すのは chip(i, 行き先, 向き, 種) で各チップの動きを作れるもの
  toss(from, to, near, now) {
    const n = from.length, g = this.grip[clamp(n, 1, 6)], cols = new Map(); from.forEach((p, i) => { const k = [...cols.keys()].find(c => Math.hypot(c.x - p.x, c.z - p.z) < R) || p; (cols.get(k) || cols.set(k, []).get(k)).push(i) })
    // いちばん多く取る山で挟む。ほかの山のチップは、手が届くまでにその上へ寄せる
    const main = [...cols.values()].sort((a, b) => b.length - a.length || from[b[0]].z - from[a[0]].z)[0], low = Math.min(...main.map(i => from[i].y)), c = from[main[0]], order = [...main].sort((a, b) => from[a].y - from[b].y); for (const l of cols.values()) if (l !== main) order.push(...[...l].sort((a, b) => from[a].y - from[b].y))
    const slot = []; order.forEach((i, j) => { slot[i] = j }); const G = V(c.x, low + n * H, c.z), dx = to.x - c.x, dz = to.z - c.z, L = Math.hypot(dx, dz) || 1, d = V(dx / L, 0, dz / L), others = near.filter(o => Math.hypot(o.x - c.x, o.z - c.z) > R)
    // 掴む向き: 指が、となりの山に当たりにくい向き。離す向き: 親指と人さし指の間から、チップが前へ抜ける向き
    const clash = f => { const a = this.axis(g, f); let e = Math.abs(f - .68) * 0.02; for (const [r0, w] of [[Math.PI, 1], [0.25, 1], [-0.25, 1], [-0.75, 0.7]]) { const x = c.x + Math.sin(a + r0) * (R + 0.05), z = c.z + Math.cos(a + r0) * (R + 0.05); for (const o of others) if (o.h > G.y - 0.09) e += w * Math.max(0, R + 0.045 - Math.hypot(o.x - x, o.z - z)) } return e }
    let f0 = TURN[0], best = 1e9; for (let f = TURN[0]; f <= TURN[1]; f += 0.09) { const e = clash(f); if (e < best) { best = e; f0 = f } }
    // となりの山が高くて指が入らない時は、束を空いている方へ少しずらしながら挟む
    { const s = V(); for (let r = 0; r < 4; r++) for (const [r0, w] of [[Math.PI, 1], [0.3, 1], [-0.1, 1], [-0.6, 1]]) { const ang = this.axis(g, f0) + r0, x = G.x + s.x + Math.sin(ang) * (R + 0.065), z = G.z + s.z + Math.cos(ang) * (R + 0.065); for (const o of others) if (o.h > G.y - 0.08) { const ox = x - o.x, oz = z - o.z, l = Math.hypot(ox, oz) || 1, e = R + .17 - l; if (e > 0) { s.x += ox / l * e * 0.6 * w; s.z += oz / l * e * 0.6 * w } } } const l = s.length(); if (l > 0.24) s.multiplyScalar(0.24 / l); G.add(s) }
    let f1 = Math.atan2(d.z, -d.x) ; f1 = -(f1 + Math.PI + this.lead(g)); f1 = Math.atan2(Math.sin(f1), Math.cos(f1)); { const alt = Math.atan2(Math.sin(f1 + Math.PI), Math.cos(f1 + Math.PI)); if (Math.abs(alt - 0.3) < Math.abs(f1 - 0.3)) f1 = alt } f1 = clamp(f1, -0.05, 0.6)
    const top = Math.max(0, ...others.map(o => o.h)), hi = clamp(Math.max(G.y + 0.12, top + n * H + 0.06), 0.52, 0.95), P1 = G.clone().addScaledVector(d, -0.16).setY(Math.max(G.y + 0.2, hi - 0.04)), P2 = G.clone().addScaledVector(d, 0.42).setY(hi)
    const a = {kind: 'toss', near, n, g, G, P1, P2, d, f0, f1, t0: now, k: Q().setFromAxisAngle(UP, 0), lean: V(-d.z, 0, d.x), from, slot, dur: MY_RELEASE + MY.follow + MY.back}
    { const mid = P2.clone().setY(P2.y - n * H / 2), go = letGo(mid, {p: mid, q: this.tilt(a, MY_RELEASE, Q())}, 0, {x: to.x, y: 0, z: to.z}, 0, 1), p = go.at(0, {}), q = go.at(0.008, {}); a.vel = V(q.x - p.x, clamp(q.y - p.y, -0.004, 0.012), q.z - p.z).divideScalar(0.008) } a.v1 = P2.clone().sub(G).multiplyScalar(1.6); a.P3 = P2.clone().addScaledVector(a.vel, MY.follow * 0.25); a.P3.y = P2.y + 0.28
    a.chip = (i, dst, ry, seed) => this.tossed(a, i, dst, ry, seed); return this.begin(a)
  }
  // 束の道すじ: 上の面の真ん中。離したあとは、手だけの道すじ
  path(a, t, o) {
    if (t <= GRIPPED) return o.copy(a.G); t -= GRIPPED; if (t < MY.lift) return herm(o, a.G, ZERO, a.P1, a.v1, MY.lift, t / MY.lift); t -= MY.lift
    if (t < MY.swing) return herm(o, a.P1, a.v1, a.P2, a.vel, MY.swing, t / MY.swing); t -= MY.swing; return herm(o, a.P2, a.vel, a.P3, ZERO, MY.follow, Math.min(1, t / MY.follow))
  }
  // 傾き: 引く時に前を少し下げ、放る時に前を起こす
  nose(t) { t -= GRIPPED; if (t <= 0) return 0; if (t < MY.lift) return -9 * smooth(t / MY.lift); t -= MY.lift; if (t < MY.swing) return lerp(-9, 11, smooth(t / MY.swing)); return lerp(11, 24, smooth((t - MY.swing) / MY.follow)) }
  tilt(a, t, o) { return o.setFromAxisAngle(a.lean, this.nose(t) * DEG) }
  face(a, t) { const u = smooth((t - GRIPPED) / (MY.lift + MY.swing)); return lerp(a.f0, a.f1, u) + 0.22 * smooth((t - MY_RELEASE) / MY.follow) }
  tossed(a, i, dst, ry, seed) {
    const src = V(a.from[i].x, a.from[i].y, a.from[i].z), j = a.slot[i], turn = yaw(ry), g0 = V(a.G.x, a.G.y - (a.n - j) * H, a.G.z), far = Math.hypot(src.x - g0.x, src.z - g0.z), p = V(), q = Q(), up = V()
    const hold = t => { this.path(a, t, p); this.tilt(a, t, q); up.set(0, 1, 0).applyQuaternion(q); p.addScaledVector(up, -(a.n - j) * H); q.multiply(q2.setFromAxisAngle(UP, -(this.face(a, Math.min(t, MY_RELEASE)) - a.f0))).multiply(turn) }
    hold(MY_RELEASE); const go = letGo(V(a.P2.x, a.P2.y - a.n * H / 2, a.P2.z), {p: p.clone(), q: q.clone()}, j, dst, ry, seed)
    const put = o => { o.x = p.x; o.y = p.y; o.z = p.z; o.qx = q.x; o.qy = q.y; o.qz = q.z; o.qw = q.w; return o }
    return {kind: 'hand', dur: MY_RELEASE + go.dur, at: (t, o) => {
      if (t >= MY_RELEASE) return go.at(t - MY_RELEASE, o); if (t >= GRIPPED) { hold(t); return put(o) }
      const u = smooth((t - 0.03) / (MY.reach - 0.09)); p.copy(src).lerp(g0, u); p.y += Math.sin(u * Math.PI) * Math.min(0.12, far * 0.2); q.copy(turn); return put(o)
    }}
  }

  // ---- 押す ----
  // run: オールイン(geki/fall.mjs)の手の速さ。山と同じ速さで押して、急に止める
  push(from, to, now, run = null, end = null) {
    const n = from.length, C0 = from.reduce((s, p) => s.add(V(p.x, 0, p.z)), V()).divideScalar(n), C1 = V((end || to).x, 0, (end || to).z), d = C1.clone().sub(C0), D = d.length() || 1; d.divideScalar(D)
    const T2 = 0.5 + 0.12 * clamp(D / U / 500), until = run ? run.until : 0.62 * T2
    return this.begin({kind: 'push', t0: now, from: from.map(p => V(p.x, p.y, p.z)), C0, d, D, T2, run, until, dur: PUSH_AT + until + 0.06 + MY.back})
  }

  // ---- 指で掴んで動かす ----
  hold(now, n) { return this.begin({kind: 'hold', t0: now, n, g: this.grip[clamp(n, 1, 6)], p: V(), q: Q(), end: null, dur: Infinity}) }
  // 今の束の上の面と傾き(卓の単位)。pose: いちばん上のチップ {x,y,z,qx..qw}(底)
  carry(pose) { const a = this.act; if (a?.kind !== 'hold') return; const u = v0.set(0, 1, 0).applyQuaternion(q0.set(pose.qx, pose.qy, pose.qz, pose.qw)); a.q.setFromUnitVectors(UP, u); a.p.set(pose.x, pose.y, pose.z).addScaledVector(u, H); a.has = true }
  // 離した: until まで付いていき、指を開く
  drop(until) { const a = this.act; if (a?.kind === 'hold' && a.end == null) { a.end = until; a.dur = (until - a.t0) / 1000 + 0.1 + MY.back } }

  // ---- 1コマ。動いていれば true ----
  step(now) {
    const a = this.act; if (!a) return false; const t = (now - a.t0) / 1000, L = this.arm.L; if (t >= a.dur) { this.act = null; this.place(['L']); return false } if (t < 0) return true; if (a.piles) { a.near = a.piles(); a.piles = null }   // 残りのチップを並べ直したあとの山
    const home = W0.copy(L.W).add(L.off), H0 = a.h0?.W || home, q9 = a.h0?.q || L.qh
    if (a.kind === 'toss') {
      const back = smooth((t - MY_RELEASE - MY.follow) / MY.back), u = Math.min(1, t / MY.reach), w = smooth((u - 0.1) / 0.9), top = this.path(a, t, P0); if (u < 1) top.y += 0.26 * (1 - smooth((u - 0.72) / 0.28))
      const q = this.tilt(a, t, QA).multiply(q0.setFromAxisAngle(UP, this.axis(a.g, this.face(a, t)))); this.wrist('L', a.g, top, q, W1, HQ); if (w < 1) { const y = lerp(H0.y, W1.y, smooth(u * 2.4)); W1.lerpVectors(H0, W2.copy(W1), w).y = y + Math.sin(u * Math.PI) ** 2 * 0.052 }   // 先に上げてから、上から下ろす(となりの山に当たらない)
      if (back > 0) { W1.lerp(home, back); W1.y += Math.sin(back * Math.PI) * 0.03 } const k = Math.min(w, 1 - back); if (k < 1) HQ.copy(QB.copy(back > 0 ? L.qh : q9).slerp(HQ, smooth(k * 1.15))); this.solve(L, W1, HQ)
      const open = t < GRIPPED ? 1 - smooth((t - MY.reach) / MY.close) : smooth((t - MY_RELEASE) / 0.023); this.fingers('L', a.g.f, a.g.o, open, Math.min(smooth(t / 0.14), 1 - back), back > 0 ? null : a.h0?.f)
    } else if (a.kind === 'push') {
      const s = clamp(t - PUSH_AT, 0, a.until), u = smooth(t / PUSH_AT), back = smooth((t - PUSH_AT - a.until - 0.06) / MY.back), w = a.run ? a.run.w(s) : pushWay(s, a.T2), c = P0.copy(a.C0).addScaledVector(a.d, w * a.D); this.blade(a, w, c, W1, HQ)
      if (u < 1) W1.lerpVectors(H0, W2.copy(W1), u).y += Math.sin(u * Math.PI) * 0.05; if (back > 0) { W1.lerp(home, back); W1.y += Math.sin(back * Math.PI) * 0.05 } const k = Math.min(u, 1 - back); if (k < 1) HQ.copy(QB.copy(back > 0 ? L.qh : q9).slerp(HQ, k)); this.solve(L, W1, HQ); this.fingers('L', this.wall, null, 0, k, back > 0 ? null : a.h0?.f)
    } else {
      const u = smooth(t / 0.15), e = a.end == null ? -1 : (now - a.end) / 1000, back = smooth((e - 0.09) / MY.back); if (!a.has) return true
      const top = P0.copy(a.p); top.y += 0.16 * (1 - u); if (e > 0) top.y += 0.22 * smooth(e / 0.16)
      const q = QA.copy(a.q).multiply(q0.setFromAxisAngle(UP, this.axis(a.g, clamp(0.34 + (top.x + 1.2) * 0.09, 0.2, 0.62)))); this.wrist('L', a.g, top, q, W1, HQ); const k = Math.min(u, 1 - back); if (k < 1) { W1.lerpVectors(back > 0 ? home : H0, W2.copy(W1), k); if (back > 0) W1.y += Math.sin(back * Math.PI) * 0.03; HQ.copy(QB.copy(back > 0 ? L.qh : q9).slerp(HQ, k)) }
      this.solve(L, W1, HQ); this.fingers('L', a.g.f, a.g.o, e > 0 ? smooth(e / 0.06) : 1 - smooth((t - 0.05) / 0.1), k, back > 0 ? null : a.h0?.f)
    }
    return true
  }
  // 手のひらを進む向きへ立てた「壁」。山の後ろにぴったり付ける
  blade(a, w, c, W, hq) {
    // 手の向き: 指は前、手のひらは進む向き(手首が曲がりすぎない範囲で)
    // 横へ押す時: 指を前へ向け、手のひらを進む向きへ。まっすぐ前へ押す時: 指を立て、手のひらを前へ
    const f = a.face ??= Math.atan2(a.d.z, a.d.x), up = f < -0.75, g = clamp(f + 0.1, -0.25, 0.75), F = up ? v0.set(-a.d.z * 0.42, 0.9, a.d.x * 0.42).normalize() : v0.set(Math.sin(g), -0.1, -Math.cos(g)).normalize(), pn = up ? v1.copy(a.d) : v1.set(Math.cos(g), 0, Math.sin(g)), Z = v2.copy(pn).negate(), X = W2.copy(F).cross(Z); M.makeBasis(X, F, Z); hq.setFromRotationMatrix(M)
    let back = -9; for (let i = 0; i < a.from.length; i++) { const p = a.from[i], e = a.run ? null : a.dst?.[i], x = e ? lerp(p.x, e.x, w) - c.x : p.x - a.C0.x, z = e ? lerp(p.z, e.z, w) - c.z : p.z - a.C0.z; back = Math.max(back, -(x * pn.x + z * pn.z)) }
    W.copy(c).addScaledVector(pn, -(back + R + 0.075)).addScaledVector(F, -0.13 * this.unit); W.y = up ? 0.24 : 0.27; W.divideScalar(this.K).y += FLOOR; return W
  }
}
const t0 = V(), ZERO = V(), W0 = V(), W1 = V(), W2 = V(), P0 = V(), HQ = Q(), QA = Q(), QB = Q(), bq = Q(), M = new T.Matrix4()
