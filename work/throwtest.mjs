globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:1,height:1})
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {HeroArms,MY_RELEASE,GRIPPED} from './geki/three/heroarms.mjs'
import {K_CLUB,MUCK} from './spots.mjs'
const {scene}=await new GLTFLoader().parseAsync(fs.readFileSync('work/art/noir-arms.glb').buffer,'')
const arms=new HeroArms(scene,K_CLUB)
const a=arms.toss([{x:-1.6,y:.05,z:4}],{x:0,z:2},[],0)
const mv=a.chip(0,{x:0,y:.05,z:2},0,1)
for(let t=0;t<a.dur;t+=1/60){
 arms.step(t*1000)
 const point=mv.at(t,{})
 assert.ok(Number.isFinite(point.y))
 if(t>GRIPPED && t<MY_RELEASE) assert.ok(point.y>0)
}
arms.step(2000)
const cards=[-.4,.4].map(x=>({p:new T.Vector3(x,.85,5),q:new T.Quaternion()}))
const fold=arms.foldCards(cards,MUCK,2100)
for(let i=0;i<2;i++){
 const p=new T.Vector3(),q=new T.Quaternion()
 for(let j=0;j<=36;j++){
   const t=j*fold.release/36
   if(!i) arms.step(2100+1000*t)
   fold.hold.at(i,t,p,q)
   assert.ok(Number.isFinite(p.x+p.z)&&p.y>0&&Math.abs(q.length()-1)<1e-5)
   if(j===0) assert.ok(p.equals(cards[i].p))
 }
 assert.ok(p.z<4 && p.y>.3)
}
assert.equal(arms.step(4000),false)
console.log('throw OK')
