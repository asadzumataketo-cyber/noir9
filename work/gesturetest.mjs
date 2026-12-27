import {clearRail} from './geki/three/rail.mjs'
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:1,height:1})
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import fs from 'node:fs'
const glb=async n=>new GLTFLoader().parseAsync(fs.readFileSync('work/avatars/'+n+'.glb').buffer,'')
const {scene:r}=await glb('body_lod'),a=await glb('anim'),m=new T.AnimationMixer(r)
m.clipAction(a.animations.find(c=>c.name==='Idle')).play();m.update(.2)
let b={};r.traverse(o=>{if(o.isBone)b[o.name]=o})
import assert from 'node:assert/strict'
import {seated} from './avatar/seated.mjs'
r.scale.setScalar(4.71);r.position.set(0,-.744*4.71,-6.67)
const rig={p:{root:r,bones:b,now:'Idle'}}
const original=Object.values(b).map(o=>o.quaternion.clone())
for(const side of [-1,1]) for(const kind of ['think','back','elbow','tap','upright']){
  const finger=b['mixamorig'+(side===1?'Left':'Right')+'HandIndex4']
  let low,high
  rig.motion={kind,side,start:0,end:4000,phase:1}
  for(const t of [0,500,1030,1200,1800,3200,4000]){
    rig.keep=[]
    const fingers=seated(rig,t)
    clearRail(b,()=>({fix:0,pinch:0,busy:0}),bone=>{if(!rig.keep.some(x=>x[0]===bone)) rig.keep.push([bone,bone.quaternion.clone()])},{})
    fingers?.()
    if(t===1030) low=finger.getWorldPosition(new T.Vector3()).y
    if(t===1200) high=finger.getWorldPosition(new T.Vector3()).y
    if(t===1800&&kind==="think") assert.ok(finger.getWorldPosition(new T.Vector3()).distanceTo(b.mixamorigHead.getWorldPosition(new T.Vector3()))<1.1)
    if(t===1800) assert.ok(rig.keep.length>=3)
    for(const [bone,q] of rig.keep){
      assert.ok(Math.abs(bone.quaternion.length()-1)<.00001)
      bone.quaternion.copy(q)
    }
    Object.values(b).forEach((o,i)=>assert.ok(o.quaternion.equals(original[i])))
  }
  if(kind==='tap') assert.ok(high>low)
  assert.equal(rig.motion,null)
}
for(const action of ['Bet','Peek','Fold','Check','Win','Lose','Idle']){
  rig.keep=[]
  rig.act=action==='Idle'?{}:null
  rig.p.now=action
  rig.motion={kind:'think',side:1,start:0,end:3000,phase:0}
  seated(rig,1500)
  assert.equal(rig.keep.length,0)
}
console.log('seated OK')
