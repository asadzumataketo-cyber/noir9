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
export function seatMotion(rig,hero,scale=1){
  const flip=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI)
  // Distinct skin joints lengthen the garment without scaling the hand
  // or propagating a nonuniform scale into the elbow rotation.
  const garmentBones=new Map()
  function resize(parent,child,length){
    const skin=new T.Bone()
    skin.name=parent.name+'Sleeve'
    skin.scale.y=length/child.position.length()
    parent.add(skin)
    garmentBones.set(parent,skin)
    child.position.setLength(length)
  }
  function fitClothes(){
    rig.root.traverse(obj=>{
      if(!obj.isSkinnedMesh || obj.userData.part?.startsWith('mask_'))return
      const sk=obj.skeleton
      for(let i=0;i<sk.bones.length;i++){
        const replacement=garmentBones.get(sk.bones[i])
        if(replacement)sk.bones[i]=replacement
      }
    })
  }
  const links=['Left','Right'].map(side=>{
    const get=n=>rig.bones['mixamorig'+side+n]
    const arm=get('Arm'),fore=get('ForeArm'),hand=get('Hand')
    const src=hero.arm[side[0]].b,driver=src.RightHand
    const shoulder=pos(arm),elbow=pos(fore),rest=pos(hand)
    const a=hero.arm[side[0]].L1*hero.K/hero.unit
    const b=hero.arm[side[0]].L2*hero.K/hero.unit
    resize(arm,fore,a/scale)
    resize(fore,hand,b/scale)
    rest.set(Math.sign(shoulder.x)*.165,.802,.425)
    const base=pos(driver),origin=rot(driver).invert(),home=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/30).multiply(rot(hand))
    const pole=elbow.clone().sub(shoulder)
    pole.x=Math.sign(shoulder.x)*.137
    const neutral=[arm,fore,hand].map(bone=>bone.quaternion.clone())
    const fingers=Object.entries(src).filter(([name])=>/^RightHand.+[123]$/.test(name)).map(([name,bone])=>{
      const target=get(name.slice(5))
      return {target,bone,inv:bone.quaternion.clone().invert(),rest:target.quaternion.clone()}
    })
    const glove=rig.root.getObjectByName('Hands').children.find(m=>m.isSkinnedMesh)
    const samples=[],v=new T.Vector3()
    if(glove){
      const attr=glove.geometry.attributes.position
      for(let i=0;i<attr.count;i++){
        v.fromBufferAttribute(attr,i).applyMatrix4(glove.bindMatrix)
        if(v.x*shoulder.x>0)samples.push(i)
      }
    }
    const sign=Math.sign(shoulder.x)
    const presets={
      near:[.058,.802,.458,.105,-.21,.048,-.23,.02,.96],
      think:sign===1?[.069,.994,.272,.048,-.25,.145,-.25,.93,-.36]:null,
      cross:[-.037,sign>0?.936:.864,sign>0?.328:.353,.03,-.20,.20,-1,sign>0?-.18:.20,-.34],
      open:sign<0?[.246,.811,.441,.22,-.19,.07,-.52,-.04,.85]:[.073,.807,.395,.07,-.23,.045,-.67,0,.74]
    }
    return (lift=0,style)=>{
      arm.quaternion.copy(neutral[0]);fore.quaternion.copy(neutral[1]);hand.quaternion.copy(neutral[2])
      const delta=pos(driver).sub(base).applyQuaternion(flip).multiplyScalar(.72/hero.unit)
      // At an inward reach the wrist also travels forward across the felt.
      delta.z+=Math.abs(delta.x)*.50
      delta.y+=lift
      const preset=presets[style]
      const goal=rest.clone().add(delta),bend=pole.clone()
      if(preset){
        const [x,y,z,i,j,k]=preset
        goal.set(x*sign,y+lift,z);bend.set(i*sign,j,k)
      }
      const ray=goal.sub(shoulder)
      const len=T.MathUtils.clamp(ray.length(),Math.abs(a-b)+.002,a+b-.003)
      ray.normalize()
      const along=(a*a-b*b+len*len)/(2*len)
      const sideward=bend.addScaledVector(ray,-bend.dot(ray)).normalize()
      const target=ray.clone().multiplyScalar(along).addScaledVector(sideward,Math.sqrt(Math.max(0,a*a-along*along)))
      aim(arm,fore,target.clone().normalize())
      aim(fore,hand,ray.multiplyScalar(len).sub(target).normalize())
      orient(hand,flip.clone().multiply(rot(driver)).multiply(origin).multiply(flip.clone().invert()).multiply(home))
      if(preset){
        const forward=new T.Vector3(sign*preset[6],preset[7],preset[8]).normalize()
        const direction=unit(pos(hand),pos(get('HandMiddle1')))
        orient(hand,new T.Quaternion().setFromUnitVectors(direction,forward).multiply(rot(hand)))
      }
      for(const f of fingers) f.target.quaternion.copy(f.rest).multiply(f.inv).multiply(f.bone.quaternion)
      if(style==='think' && sign>0){
        for(const name of ['Index','Middle','Ring','Pinky']){
          const bend=name==='Index'?.16:.50
          for(let i=1;i<=3;i++){
            const joint=get('Hand'+name+i)
            const turn=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-bend)
            orient(joint,turn.multiply(rot(joint)))
          }
        }
      }
      // Measure glove clearance after finger curl, then solve again at fixed link lengths.
      if(lift===0 && glove){
        arm.updateWorldMatrix(true,true)
        let min=.75
        for(const i of samples){
          glove.getVertexPosition(i,v).applyMatrix4(glove.matrixWorld)
          if(v.z>.318)min=Math.min(min,v.y)
        }
        return .75-min
      }
    }
  })
  fitClothes()
  return Object.assign(style=>links.forEach(apply=>{const lift=apply(0,style);if(lift>.0001)apply(lift+.0003,style)}),{fitClothes})
}
