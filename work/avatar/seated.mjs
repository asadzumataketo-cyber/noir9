import {motionTracks} from './seated-clips.mjs'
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
  if (r.act || r.p.now !== 'Idle') {
    if (m.started) r.motion=null
    else { m.end+=now-m.start; m.start=now }
    return
  }
  m.started=true
  const t = (now - m.start)/1000
  const w = ease(t/.78) * ease((m.end-now)/950)
  const {root,bones:b} = r.p, side = m.side
  const clip=motionTracks(m.kind,side)
  const basis=new Quaternion(),delta=new Quaternion(),inverse=new Quaternion()
  const world=root.getWorldQuaternion(new Quaternion())
  for(const {name,sample} of clip.tracks){
    const bone=b[name]
    if(!bone) continue
    save(r,bone)
    basis.copy(bone.parent.getWorldQuaternion(inverse)).invert().multiply(world)
    delta.fromArray(sample.evaluate(t)).normalize()
    if(name==='mixamorigSpine') delta.multiply(inverse.setFromAxisAngle(new Vector3(1,0,0),.009*Math.sin(t*1.65+m.phase)*w))
    inverse.copy(basis).invert()
    bone.quaternion.premultiply(basis.multiply(delta).multiply(inverse))
  }
  if(m.kind==='elbow'){
    for(const [sign,prefix] of [[1,'mixamorigLeft'],[-1,'mixamorigRight']]){
      const fore=b[prefix+'ForeArm'], wrist=b[prefix+'Hand']
      if(!fore || !wrist) continue
      const goal=root.localToWorld(new Vector3(sign*.135,.80,.385))
      goal.y=Math.max(.16,sit(goal.x,goal.z,.155))
      point(r,fore,wrist,goal,w)
      point(r,wrist,b[prefix+'HandMiddle4'],root.localToWorld(new Vector3(sign*.075,.755,.54)),w)
    }
  }
  const pre = 'mixamorig'+(side>0?'Left':'Right')
  const arm=b[pre+'Arm'], elbow=b[pre+'ForeArm'], hand=b[pre+'Hand']
  if (!arm || !elbow || !hand) return
  if (m.kind==='think') {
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
