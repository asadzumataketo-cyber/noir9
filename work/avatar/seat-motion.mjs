// Transfer a table-space wrist displacement to a seated rig. The seated model
// faces +Z. Never change bind offsets to reach a target outside the arm span.
import * as T from 'three'
const pos = o => o.getWorldPosition(new T.Vector3())
const rot = o => o.getWorldQuaternion(new T.Quaternion())
const unit = (a,b) => b.clone().sub(a).normalize()
function orient(b,q) {
  b.quaternion.copy(rot(b.parent).invert().multiply(q))
  b.updateWorldMatrix(true,false)
}
function aim(b,child,dir){
  const before=unit(pos(b),pos(child))
  orient(b,new T.Quaternion().setFromUnitVectors(before,dir).multiply(rot(b)))
}
export function seatMotion(rig,hero){
  const flip=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI)
  const links=['Left','Right'].map(side=>{
    const get=n=>rig.bones['mixamorig'+side+n]
    const arm=get('Arm'),fore=get('ForeArm'),hand=get('Hand')
    const src=hero.arm[side[0]].b,driver=src.RightHand
    const shoulder=pos(arm),elbow=pos(fore),rest=pos(hand)
    const a=shoulder.distanceTo(elbow),b=rest.distanceTo(elbow)
    const base=pos(driver),origin=rot(driver).invert(),home=rot(hand)
    const pole=elbow.clone().sub(shoulder)
    const neutral=[arm,fore,hand].map(bone=>bone.quaternion.clone())
    const fingers=Object.entries(src).filter(([name])=>/^RightHand.+[123]$/.test(name)).map(([name,bone])=>{
      const target=get(name.slice(5))
      return {target,bone,inv:bone.quaternion.clone().invert(),rest:target.quaternion.clone()}
    })
    return ()=>{
      arm.quaternion.copy(neutral[0]);fore.quaternion.copy(neutral[1]);hand.quaternion.copy(neutral[2])
      const delta=pos(driver).sub(base).applyQuaternion(flip).multiplyScalar(.72/hero.unit)
      // At an inward reach the wrist also travels forward across the felt.
      delta.z+=Math.abs(delta.x)*.50
      const ray=rest.clone().add(delta).sub(shoulder)
      const len=T.MathUtils.clamp(ray.length(),Math.abs(a-b)+.002,a+b-.003)
      ray.normalize()
      const along=(a*a-b*b+len*len)/(2*len)
      const sideward=pole.clone().addScaledVector(ray,-pole.dot(ray)).normalize()
      const target=ray.clone().multiplyScalar(along).addScaledVector(sideward,Math.sqrt(Math.max(0,a*a-along*along)))
      aim(arm,fore,target.clone().normalize())
      aim(fore,hand,ray.multiplyScalar(len).sub(target).normalize())
      orient(hand,flip.clone().multiply(rot(driver)).multiply(origin).multiply(flip.clone().invert()).multiply(home))
      for(const f of fingers) f.target.quaternion.copy(f.rest).multiply(f.inv).multiply(f.bone.quaternion)
    }
  })
  return ()=>links.forEach(apply=>apply())
}
