import { Vector3, Quaternion, MathUtils } from 'three'
import { sit } from '../geki/three/rail.mjs'

const pos = b => b.getWorldPosition(new Vector3())
const ease = t => MathUtils.smoothstep(t, 0, 1)
function save(r, b) {
  r.keep ??= []
  if (!r.keep.some(x => x[0] === b)) r.keep.push([b, b.quaternion.clone()])
}
function point(r, b, tip, goal, w) {
  if (!b || !tip || !w) return
  const origin = pos(b), inv = b.parent.getWorldQuaternion(new Quaternion()).invert()
  const dir = v => v.sub(origin).applyQuaternion(inv).normalize()
  const delta = new Quaternion().setFromUnitVectors(dir(pos(tip)), dir(goal))
  save(r,b)
  b.quaternion.slerp(delta.multiply(b.quaternion), w)
}

// 卓の縁の補正より先に姿勢を作る。次のコマで既存の put が元に戻す。
export function seated(r, now) {
  const m = r.motion
  if (!m || now < m.start) return
  if (now >= m.end) { r.motion = null; return }
  if (r.act || r.p.now !== 'Idle') { m.start = now; return }
  const t = (now - m.start)/1000
  const w = ease(t/.78) * ease((m.end-now)/950)
  const {root,bones:b} = r.p, side = m.side
  const tilt = {back:-.19, think:.21, elbow:.14, tap:.045, upright:-.075}[m.kind]
  const breath = .009*Math.sin(t*1.65 + m.phase)
  for (const [name, share] of [['Spine',.55],['Spine1',.3],['Spine2',.15]]) {
    const bone = b['mixamorig'+name]
    if (!bone) continue
    const axis = new Vector3(1,0,m.kind==='think' ? -.28*side : 0).normalize()
      .applyQuaternion(root.getWorldQuaternion(new Quaternion()))
      .applyQuaternion(bone.parent.getWorldQuaternion(new Quaternion()).invert())
    save(r,bone)
    bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis,(tilt+breath)*share*w))
  }
  const pre = 'mixamorig'+(side>0?'Left':'Right')
  const arm=b[pre+'Arm'], elbow=b[pre+'ForeArm'], hand=b[pre+'Hand']
  if (!arm || !elbow || !hand) return
  if (m.kind==='think' || m.kind==='elbow') {
    const target=root.localToWorld(new Vector3(side*.21,.85,.19))
    target.y=Math.max(.19,sit(target.x,target.z,.19))
    point(r,arm,elbow,target,w)
    if (m.kind==='think' && b.mixamorigHead) {
      const lift = ease((t-.24)/.86)*ease((m.end-now-150)/850)
      const cheek = root.localToWorld(root.worldToLocal(pos(b.mixamorigHead)).add(new Vector3(side*.116,.038,.087)))
      point(r,elbow,hand,cheek.clone().add(new Vector3(0,-.22,.26).applyQuaternion(root.quaternion)),lift)
      point(r,hand,b[pre+'HandMiddle4'],cheek,lift)
    }
  }
  if (m.kind==='tap') return () => {
    const tip=b[pre+'HandIndex4']
    if (!tip) return
    const target=pos(tip)
    const beat=Math.min(...[1.03,1.36,1.89].map(x=>Math.abs(t-x)))
    target.y=Math.max(.045,sit(target.x,target.z,.045))+.085*ease(beat/.13)
    point(r,b[pre+'HandIndex1'],tip,target,w)
  }
}
