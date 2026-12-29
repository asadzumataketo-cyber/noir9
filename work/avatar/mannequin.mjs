import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Metres. Reconstruct standing stature from the seated leg links and crown.
export function fitBody(rig,scene){
 const p=n=>rig.bones['mixamorig'+n].getWorldPosition(new T.Vector3())
 const hip=p('RightUpLeg'), knee=p('RightLeg'), ankle=p('RightFoot')
 const height=ankle.y+ankle.distanceTo(knee)+knee.distanceTo(hip)+1.369-hip.y
 const scale=1.75/height
 rig.root.scale.multiplyScalar(scale)
 const tilt=T.MathUtils.degToRad(10)
 rig.bones.mixamorigSpine.rotateOnWorldAxis(new T.Vector3(1,0,0),tilt)
 rig.bones.mixamorigNeck.rotateOnWorldAxis(new T.Vector3(1,0,0),-tilt)
 rig.root.updateMatrixWorld(true)
 // Adjust upper chest and shoulder girdle together while preserving crown height.
 const neck=p('Neck')
 for(const [name,goal] of [['Spine2',p('Spine2').add(new T.Vector3(0,.039,.012))],['Neck',neck]]){
  const bone=rig.bones['mixamorig'+name]
  bone.position.copy(bone.parent.worldToLocal(goal))
  rig.root.updateMatrixWorld(true)
 }
 const stone=new T.MeshStandardMaterial({color:0x8d999e,roughness:.74})
 const dark=new T.MeshStandardMaterial({color:0x414b54,roughness:.65})
 const original=new Map()
 rig.root.traverse(o=>{if(o.isSkinnedMesh&&!o.userData.part)original.set(o,o.material)})
 const furniture=new T.Group()
 scene.add(furniture)
 function box(x,y,z,w,h,d,color,r=.008){
  const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,3,r),new T.MeshStandardMaterial({color}))
  mesh.position.set(x,y,z);furniture.add(mesh)
  return mesh
 }
 const leather=0x272021,brass=0xb68848
 box(0,.41,0,.49,.08,.45,leather,.035)
 box(0,.36,0,.47,.02,.43,brass)
 box(0,.716,-.189,.47,.66,.078,leather,.036).rotation.x=-.12
 for(let x of [-.19,.19])for(let z of [-.17,.17]){
  box(x,.185,z,.035,.35,.035,leather)
  box(x,.018,z,.035,.036,.035,brass)
 }
 box(0,.705,.517,.94,.052,.55,0x452518)
 box(0,.73,.517,.94,.005,.55,brass)
 box(0,.74,.55,.94,.02,.49,0x114438)
 box(0,.739,.276,.94,.037,.085,0x19181b,.018)
 box(0,.75,.45,.934,.001,.003,brass)
 return {scale,furniture,set(form){
  for(const [o,m] of original)o.material=form?(/Legs|Trousers/.test(o.parent.name)?dark:stone):m
 }}
}
