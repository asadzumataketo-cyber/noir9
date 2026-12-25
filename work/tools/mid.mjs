// 手前から見える席の人物用に、本人の NOIR9-Rig(細かい版)の衣装と仮面を軽くする。絵は卓用(_lod)の1枚を使い回すので入れない。
// node mid.mjs avatars のフォルダー 名前 目標の割合 ゆるす誤差(m)
import fs from 'node:fs';import {createRequire} from 'node:module'
const {MeshoptSimplifier:S}=createRequire(process.cwd()+'/')('meshoptimizer');await S.ready
const [,,dir,name,ratio='.4',err='.002']=process.argv,b=fs.readFileSync(`${dir}/${name}.glb`),L=b.readUInt32LE(12),j=JSON.parse(b.slice(20,20+L)),bin=b.subarray(28+L)
const CT={5120:[1,Int8Array],5121:[1,Uint8Array],5122:[2,Int16Array],5123:[2,Uint16Array],5125:[4,Uint32Array],5126:[4,Float32Array]},N={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const raw=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],es=CT[a.componentType][0]*N[a.type],st=v.byteStride||es,o=(v.byteOffset||0)+(a.byteOffset||0),out=Buffer.alloc(es*a.count);for(let k=0;k<a.count;k++)bin.copy(out,k*es,o+k*st,o+k*st+es);return {a,es,out}}
const typed=r=>new (CT[r.a.componentType][1])(r.out.buffer.slice(r.out.byteOffset,r.out.byteOffset+r.out.length))
const views=[],accs=[],chunks=[];let off=0
const add=(buf,meta,target)=>{while(off%4){chunks.push(Buffer.alloc(1));off++}views.push({buffer:0,byteOffset:off,byteLength:buf.length,...(target?{target}:{})});chunks.push(buf);off+=buf.length;accs.push({...meta,bufferView:views.length-1,byteOffset:undefined});return accs.length-1}
let t0=0,t1=0;const mats=[{name:'NOIR_Atlas'}],mi={}
for(const m of j.meshes)for(const p of m.primitives){
 const at={};for(const [k,i] of Object.entries(p.attributes))if(['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0'].includes(k))at[k]=raw(i)
 const pos=typed(at.POSITION),nor=typed(at.NORMAL),ix=Uint32Array.from(typed(raw(p.indices))),mn=j.materials[p.material].name
 if(at.POSITION.a.componentType!==5126||at.NORMAL.a.componentType!==5126)throw Error('形式 '+at.POSITION.a.componentType)
 const goal=Math.max(12,Math.floor(ix.length*ratio/3)*3),size=S.getScale(pos,3);let [out]=ix.length<120?[ix]:S.simplifyWithAttributes(ix,pos,3,nor,3,[.35,.35,.35],null,goal,+err/size,['LockBorder'])
 t0+=ix.length/3;t1+=out.length/3
 const map=new Map(),idx=new (out.length&&pos.length/3>65535?Uint32Array:Uint16Array)(out.length);out.forEach((v,i)=>{let n=map.get(v);if(n==null)map.set(v,n=map.size);idx[i]=n})
 const A={};for(const [k,r] of Object.entries(at)){const o=Buffer.alloc(r.es*map.size);for(const [v,n] of map)r.out.copy(o,n*r.es,v*r.es,v*r.es+r.es);const meta={...r.a,count:map.size};if(k==='POSITION'){const f=new Float32Array(o.buffer.slice(o.byteOffset,o.byteOffset+o.length)),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];f.forEach((x,i)=>{lo[i%3]=Math.min(lo[i%3],x);hi[i%3]=Math.max(hi[i%3],x)});meta.min=lo;meta.max=hi}A[k]=add(o,meta,34962)}
 p.attributes=A;p.indices=add(Buffer.from(idx.buffer),{componentType:idx.BYTES_PER_ELEMENT===4?5125:5123,count:idx.length,type:'SCALAR'},34963);delete p.targets
 if(mn.startsWith('Dye')){if(mi[mn]==null){mats.push({name:mn,pbrMetallicRoughness:{baseColorFactor:j.materials[p.material].pbrMetallicRoughness.baseColorFactor}});mi[mn]=mats.length-1}p.material=mi[mn]}else p.material=0}
for(const m of j.meshes)delete m.weights
for(const s of j.skins||[])if(s.inverseBindMatrices!=null){const r=raw(s.inverseBindMatrices);s.inverseBindMatrices=add(r.out,{...r.a})}
const J={asset:j.asset,scene:j.scene,scenes:j.scenes,nodes:j.nodes,meshes:j.meshes,skins:j.skins,materials:mats,accessors:accs,bufferViews:views,buffers:[{byteLength:0}]};let B=Buffer.concat(chunks);if(B.length%4)B=Buffer.concat([B,Buffer.alloc(4-B.length%4)]);J.buffers[0].byteLength=B.length
let js=Buffer.from(JSON.stringify(J));if(js.length%4)js=Buffer.concat([js,Buffer.alloc(4-js.length%4,32)])
const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+js.length+B.length,8);h.writeUInt32LE(js.length,12);h.write('JSON',16);const h2=Buffer.alloc(8);h2.writeUInt32LE(B.length,0);h2.writeUInt32LE(0x004E4942,4)
fs.writeFileSync(`${dir}/${name}_seat.glb`,Buffer.concat([h,js,h2,B]));console.log(name,t0,'→',t1,(28+js.length+B.length)/1024|0,'KB')
