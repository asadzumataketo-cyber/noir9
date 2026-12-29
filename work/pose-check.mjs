import fs from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {TableHands} from './geki/three/hands.mjs'
import {BONES,solve} from './avatar/poses.mjs'
import {seatView} from './seat-view.mjs'
import {K_CLUB} from './spots.mjs'
import {CLUB_SCALE} from './avatar/noir-rig.mjs'
const buf=fs.readFileSync(new URL('./avatars/anim.glb',import.meta.url))
const anim=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'')
const hands=new TableHands({anim,unit:K_CLUB*CLUB_SCALE}),t=hands.th
let n=0,error=0,max={}
for(let me=0;me<9;me++)for(let k=1;k<=8;k++){
 const {x,z,yaw}=seatView(me).pose(k),root=new T.Group()
 root.position.set(x,0,z);root.rotation.y=yaw;root.translateZ(.24*K_CLUB)
 for(const action of ['fold','one','back','side','clasp','cheek'])for(const m of [-1,1]){
  t.rest(0)
  const s=solve(hands,root,action,m)
  s.q.forEach((q,i)=>{assert(Math.abs(q.length()-1)<1e-5);t.b[BONES[i]].quaternion.copy(q)})
  t.root.updateMatrixWorld(true)
  for(const a of ['Right','Left']){
   const [p,e,w,f]=['Arm','ForeArm','Hand','HandMiddle1'].map(b=>t.wp(a+b))
   const {L1,L2}=t.arm[a[0]]
   error=Math.max(error,Math.abs(p.distanceTo(e)-L1),Math.abs(e.distanceTo(w)-L2))
   const angle=w.clone().sub(e).angleTo(f.sub(w))*180/Math.PI
   max[action]=Math.max(max[action]||0,angle)
   assert(angle<(action==='cheek'?54.01:34.01),action+' '+angle)
  }
  n++
 }
}
assert(error<1e-6);console.log({n,error,max})
