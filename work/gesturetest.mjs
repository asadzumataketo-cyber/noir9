import {motionTracks} from './avatar/seated-clips.mjs'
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
  const {duration,tracks}=motionTracks(kind,side)
  const end=duration*1000
  for(const track of tracks) assert.ok(b[track.name],track.name)
  rig.motion={kind,side,start:0,end,phase:1}
  for(const t of [...Array.from({length:Math.round(duration*30)},(_,i)=>i*1000/30),end]){
    rig.keep=[]
    const fingers=seated(rig,t)
    if(t===end) assert.equal(rig.keep.length,0)
    clearRail(b,()=>({fix:0,pinch:0,busy:0}),bone=>{if(!rig.keep.some(x=>x[0]===bone)) rig.keep.push([bone,bone.quaternion.clone()])},{})
    fingers?.()
    if(Math.abs(t-1030)<5) low=finger.getWorldPosition(new T.Vector3()).y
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

// 8席の左右。手首を引きすぎて肘が鋭角に折れるのを検出する。
import {GUEST_AT,K_CLUB as K,facing} from './spots.mjs'
import {SEAT_LIFT} from './seats.mjs'
for(const a of GUEST_AT.slice(1)){
  r.scale.setScalar(1.103/.744*K)
  r.position.set(a[0]*K,(-1.103+SEAT_LIFT)*K,a[1]*K)
  r.rotation.y=facing(a)
  r.translateZ(.24*K)
  const saved=new Map()
  clearRail(b,()=>({fix:0,pinch:0,busy:0}),o=>saved.set(o,o.quaternion.clone()),{})
  for(const side of ['Left','Right']){
    const [shoulder,elbow,wrist]=['Arm','ForeArm','Hand'].map(n=>b['mixamorig'+side+n].getWorldPosition(new T.Vector3()))
    const angle=T.MathUtils.radToDeg(shoulder.sub(elbow).angleTo(wrist.sub(elbow)))
    assert.ok(angle>75 && angle<115,side+' '+angle)
  }
  for(const [o,q] of saved)o.quaternion.copy(q)
}
