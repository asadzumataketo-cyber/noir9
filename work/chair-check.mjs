import fs from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {moveChairs} from './seats.mjs'
import {GUEST_AT,facing} from './spots.mjs'
async function scan(file){
 const buf=fs.readFileSync(new URL(file,import.meta.url))
 const {scene}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'')
 moveChairs(scene); scene.updateMatrixWorld(true)
 const cushions=[]
 scene.traverse(o=>{if(o.material?.name==='Oxblood')cushions.push(o)})
 const samples=[]
 for(const g of GUEST_AT.slice(1)){
  const a=facing(g),s=Math.sin(a),c=Math.cos(a)
  for(const x of [-.15,0,.15])for(const z of [-.1,0,.1,.2]){
   const ray=new T.Raycaster(new T.Vector3(g[0]+c*x+s*z,1.15,g[1]+c*z-s*x),new T.Vector3(0,-1,0))
   const hit=ray.intersectObjects(cushions,false)[0]
   assert(hit && hit.point.y>.72 && hit.point.y<.9,file+' missing seat '+g)
   samples.push(hit.point.y)
  }
 }
 return samples
}
const ref=await scan('noir-club.glb'),lite=await scan('art/noir-club-seat.glb')
const max=Math.max(...ref.map((y,i)=>Math.abs(y-lite[i])))
assert(max<.001)
console.log('chair samples',ref.length,'max error',max)
