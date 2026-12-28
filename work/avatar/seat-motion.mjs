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
  // Pelvis stays on the chair. Values are incremental degrees relative to seated rest.
  const body=n=>rig.bones['mixamorig'+n]
  const bind=new Map(['Spine','Spine1','Spine2','Neck','Head','LeftShoulder','RightShoulder'].map(n=>[body(n),body(n).quaternion.clone()]))
  const rad=T.MathUtils.degToRad
  function turn(b,x,y,z){
    const q=new T.Quaternion().setFromEuler(new T.Euler(rad(x),rad(y),rad(z),'YXZ'))
    orient(b,q.multiply(rot(b)))
  }
  // lower back, thoracic flexion, yaw, lateral tilt, head tilt
  const balance={idle:[-2,3,-2,1,-2],near:[1,5,3,-1,2],think:[-11,3,3,-3,-6],
    cross:[-8,7,12,2,-3],open:[4,4,-7,4,-3],reference:[-10,0,0,0,0]}
  function torso(style){
    for(const [b,q] of bind)b.quaternion.copy(q)
    const [low,round,yaw,lean,tilt]=balance[style]||balance.idle
    turn(body('Spine'),low,yaw*.35,lean*.55)
    turn(body('Spine1'),round*.6,yaw*.4,lean*.3)
    turn(body('Spine2'),round*.4,yaw*.25,lean*.15)
    turn(body('Neck'),-(low+round)*.72,-yaw*.5,tilt*.5)
    turn(body('Head'),style==='think'?6:0,-yaw*.25,tilt*.5)
  }
  const headRest=pos(body('Head'))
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
      think:sign===1?[.069,.994,.272,.048,-.25,.145,-.25,.93,-.36]:[.144,.798,.374,.14,-.23,.08,-.18,-.16,.98],
      cross:[-.035,sign>0?.936:.864,sign>0?.328:.353,.03,-.20,.20,-1,sign>0?-.18:.20,-.34],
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
      const collar=get('Shoulder')
      collar.quaternion.copy(bind.get(collar))
      const aPose=style==='reference'
      const lead=style==='think'&&sign>0
      const support=style==='open'&&sign<0
      const advance=style==='cross'?10:lead?9:style==='near'?8:style==='open'?5:2
      const raise=lead?6:support?5:style==='cross'?1:-3
      const reach=T.MathUtils.clamp(delta.z*60,0,9)
      turn(collar,0,-sign*(advance+reach),sign*(raise+reach*.3))
      shoulder.copy(pos(arm))
      if(style==='cross'){
        goal.sub(new T.Vector3(0,.94,.08)).applyAxisAngle(new T.Vector3(0,1,0),rad(12)).add(new T.Vector3(0,.94,.065))
      }
      if(lead)goal.add(pos(body('Head')).sub(headRest))
      if(aPose){
        const dir=new T.Vector3(sign*Math.sin(rad(40)),-Math.cos(rad(40)),0)
        goal.copy(shoulder).addScaledVector(dir,a+b*Math.cos(rad(8)))
        goal.z+=b*Math.sin(rad(8))
        bend.copy(dir)
      }
      const ray=goal.sub(shoulder)
      const len=T.MathUtils.clamp(ray.length(),Math.abs(a-b)+.002,a+b-.0002)
      ray.normalize()
      const along=(a*a-b*b+len*len)/(2*len)
      const sideward=bend.addScaledVector(ray,-bend.dot(ray)).normalize()
      const target=ray.clone().multiplyScalar(along).addScaledVector(sideward,Math.sqrt(Math.max(0,a*a-along*along)))
      aim(arm,fore,target.clone().normalize())
      aim(fore,hand,ray.multiplyScalar(len).sub(target).normalize())
      orient(hand,flip.clone().multiply(rot(driver)).multiply(origin).multiply(flip.clone().invert()).multiply(home))
      if(aPose)orient(hand,new T.Quaternion().setFromUnitVectors(unit(pos(hand),pos(get('HandMiddle1'))),unit(pos(fore),pos(hand))).multiply(rot(hand)))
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
      // Curl progressively toward the little finger, in the local palm frame.
      if(!lead&&!aPose){
        const across=unit(pos(get('HandPinky1')),pos(get('HandIndex1'))).multiplyScalar(-sign)
        const normal=new T.Vector3().crossVectors(across,unit(pos(hand),pos(get('HandMiddle1')))).normalize()
        const strength=style==='cross'?.20:.064
        for(const [j,name] of ['Index','Middle','Ring','Pinky'].entries()){
          for(let i=1;i<=3;i++){
            const joint=get('Hand'+name+i)
            const q=new T.Quaternion().setFromAxisAngle(across,strength*(.45+.35*j)*[0,1,.82,.4][i])
            if(i===1)q.premultiply(new T.Quaternion().setFromAxisAngle(normal,sign*[.04,.011,-.008,-.052][j]))
            orient(joint,q.multiply(rot(joint)))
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
  return Object.assign(style=>{torso(style);links.forEach(apply=>{const lift=apply(0,style);if(lift>.0001)apply(lift+.0003,style)})},{fitClothes})
}
