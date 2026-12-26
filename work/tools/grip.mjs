// 指の形さがし: 実際の手の面(頂点)が、チップの束の側面にちょうど触れて、めり込まない曲げ方を計算で決める
// node tools/grip.mjs me(自分の手)か guest(相手の手) three と esbuild のある node_modules [書き出すJSON]。出てきた数値を geki/three/grips.mjs に写す
import fs from 'node:fs';import {createRequire} from 'node:module'
import os from 'node:os';import path from 'node:path'
const W=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),[,,which='me',modsArg,outFile]=process.argv,mods=path.resolve(modsArg||W+'/node_modules'),tmp=fs.mkdtempSync(os.tmpdir()+'/grip-')
createRequire(mods+'/x.js')('esbuild').buildSync({stdin:{contents:`export * from '${W}/geki/three/thrower.mjs';export * as T from 'three';export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';export * from '${W}/geki/core/const.mjs'`,resolveDir:W},bundle:true,format:'esm',outfile:tmp+'/b.mjs',nodePaths:[mods]})
const L=await import(tmp+'/b.mjs');const {T,GLTFLoader}=L
const rd=f=>{const b=fs.readFileSync(f);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')}
const anim=await rd(W+'/avatars/anim.glb'),arms=(await rd(W+'/art/noir-arms.glb')).scene
arms.updateMatrixWorld(true)
const SIZE=1.103/.744*1.1,B={},FN=['Thumb','Index','Middle','Ring','Pinky'];arms.traverse(o=>{if(o.isBone)B[o.name.slice(9)]=o})
// 指の向きを入れて、骨の場所を更新する
function hand(fingers){for(const n in fingers)B[n].quaternion.copy(fingers[n]);arms.updateMatrixWorld(true)}
const U=.255/19.5,DEG=Math.PI/180
const unit=1.103/.744*6.1/1.92*(which==='me'?1.1:1),R=19.5*U*1000/unit,H=3.3*U*1000/unit,g=new L.Thrower({anim,z:0,size:{card:{W:78,L:110,T:.3},chip:{D:2*R,H}}}),G0=g.grip.chip
// 指ごとの頂点(手首の座標)と重み。基準は bind(曲げ0)
const zero={};for(const f of FN)Object.assign(zero,Object.fromEntries(g.finger('Right',f,[0,0,0],0,0)));hand(zero)
const inv=B.RightHand.matrixWorld.clone().invert(),V={},M0={};for(const f of FN)for(const i of [1,2,3])M0[f+i]=inv.clone().multiply(B['RightHand'+f+i].matrixWorld)
{const v=new T.Vector3();arms.traverse(m=>{if(!m.isSkinnedMesh||!/Kidskin|enamel/.test(m.material.name))return;const p=m.geometry.attributes.position,J=m.geometry.attributes.skinIndex,W=m.geometry.attributes.skinWeight;m.skeleton.update();for(let i=0;i<p.count;i++){let b=0,bw=0;const w={};for(let c=0;c<4;c++){const q=W.getComponent(i,c),n=m.skeleton.bones[J.getComponent(i,c)].name.slice(9);if(q){w[n]=(w[n]||0)+q;if(q>bw){bw=q;b=n}}}if(/Arm/.test(b))continue;const f=FN.find(f=>b.includes(f))||'Palm'
 m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);(V[f]||(V[f]=[])).push({p:v.clone(),k:+b.slice(-1)||0,w:[0,1,2,3].map(k=>k?w['RightHand'+f+k]||0:1-[1,2,3].reduce((t,k)=>t+(w['RightHand'+f+k]||0),0))})}})}
const jl={};for(const f of FN)jl[f]=[1,2,3].map(i=>{const b=B['RightHand'+f+i],up=i===1?B.RightHand:B['RightHand'+f+(i-1)];return {pos:up.worldToLocal(b.getWorldPosition(new T.Vector3()))}})
const one=new T.Vector3(1,1,1),X=new T.Vector3()
function pts(f,x){const q=Object.fromEntries(g.finger('Right',f,x.slice(0,3),x[3]||0,x[4]||0)),M=[];let P=new T.Matrix4();for(const i of [1,2,3]){P=P.clone().multiply(new T.Matrix4().compose(jl[f][i-1].pos,q['RightHand'+f+i],one));M.push(P.clone().multiply(M0[f+i].clone().invert()))}
 return V[f].map(v=>{const o=new T.Vector3().addScaledVector(v.p,v.w[0]);for(let i=0;i<3;i++)if(v.w[i+1])o.addScaledVector(X.copy(v.p).applyMatrix4(M[i]),v.w[i+1]);return {p:o.multiplyScalar(1/SIZE*1000),k:v.k}})}
const lim={Thumb:[[-30,45],[-5,55],[-5,60],[-45,55],[-85,85]],Index:[[-15,60],[5,75],[0,45],[-8,12]],Middle:[[-15,60],[5,75],[0,45],[-8,8]],Ring:[[-15,60],[5,75],[0,45],[-10,6]],Pinky:[[-15,60],[5,75],[0,45],[-16,4]]}
const pref={Thumb:[15,16,16,20,-20],Index:[14,24,14,3],Middle:[14,26,15,0],Ring:[16,28,16,-3],Pinky:[18,28,16,-8]}
const place=s=>{const q=new T.Quaternion().setFromEuler(new T.Euler(s[3]*DEG,s[4]*DEG,s[5]*DEG)).premultiply(G0.socket.q),p=new T.Vector3(s[0],s[1],s[2]);return {p,q,qi:q.clone().invert()}}
// 1本の指の評価。h 束の厚み。上の面の中心が座標の原点(socket は束の上の面で持つ)
// 側面の帯(上から mid の深さ)までの、指先の節のすき間
const midOf=h=>-Math.min(h/2,DEEP),DEEP=+(process.env.DEEP||13)
function look(f,x,S,h){let gap=1e9,gat=null;const mid=midOf(h);let min=1e9,deep=0,at=null,low=0;const y=new T.Vector3();for(const v of pts(f,x)){y.copy(v.p).sub(S.p).applyQuaternion(S.qi);const r=Math.hypot(y.x,y.z)-R,t=y.y>0?y.y:y.y<-h?-h-y.y:-Math.min(-y.y,y.y+h),d=r>0&&t>0?Math.hypot(r,t):Math.max(r,t);if(d<min){min=d;at={x:y.x,y:y.y,z:y.z,k:v.k,side:r>t}}if(d<0)deep+=d*d;low=Math.min(low,y.y+h);if(v.k===3){const b=Math.max(0,Math.abs(y.y-mid)-2),e=Math.hypot(r,b);if(e<gap){gap=e;gat={x:y.x,y:y.y,z:y.z}}}}return {min,deep,at,low,gap,gat}}
const need={Thumb:0,Index:0,Middle:0,Ring:0,Pinky:null}
function cost(f,x,S,h){const o=look(f,x,S,h),c=need[f];let e=o.deep*6+Math.min(0,o.low+.2)**2*4;if(c!=null)e+=Math.max(0,o.gap-.3)**2*(f==='Ring'?1:4);else e+=Math.max(0,3-o.min)**2+Math.max(0,o.min-14)**2*.05
 x.forEach((v,i)=>e+=((v-pref[f][i])/(i===4?50:28))**2*(i===3?1.4:1));if(f!=='Thumb')e+=((x[2]-x[1]*.58)/14)**2+Math.max(0,x[1]*.2-x[0]-10)**2*.01;return e}
function best(f,x,S,h,s0=10){let c=cost(f,x,S,h);for(let s=s0;s>.12;s*=.6)for(let k=0;k<3;k++){let any=false;for(let i=0;i<x.length;i++)for(const d of [s,-s]){const u=[...x];u[i]=Math.max(lim[f][i][0],Math.min(lim[f][i][1],u[i]+d));const e=cost(f,u,S,h);if(e<c-1e-6){c=e;x=u;any=true}}if(!any)break}return [x,c]}
const palm=(S,h)=>{let e=0,y=new T.Vector3();for(const v of V.Palm){y.copy(v.p).multiplyScalar(1000/SIZE).sub(S.p).applyQuaternion(S.qi);const r=Math.hypot(y.x,y.z)-R;if(r<4&&y.y<7)e+=(7-y.y)**2*.02}return e}
function all(s,F,h,s0){const S=place(s),o={};let c=palm(S,h);for(const f of FN){const [x,e]=best(f,F[f],S,h,s0);o[f]=x;c+=e}
 // 親指は、人さし指と中指の間の向かい側
 const a=f=>{const l=look(f,o[f],S,h).gat;return Math.atan2(l.x,l.z)};let m=(Math.atan2(Math.sin(a('Index'))+Math.sin(a('Middle')),Math.cos(a('Index'))+Math.cos(a('Middle')))-a('Thumb'))/DEG;m=((m%360)+360)%360-180;c+=(m/14)**2;const sp=Math.abs(a('Index')-a('Middle'))*R;c+=Math.max(0,17-sp)**2*.1
 return [c,o,m]}
const out={},n0=new T.Vector3();let F=Object.fromEntries(FN.map(f=>[f,[...pref[f]]])),s=[...G0.socket.p.toArray().map(x=>x*1000),0,0,0];s[2]+=8;s=[s[0],s[1],s[2],0,0,0]
let rnd=1;const r=()=>(rnd=(rnd*16807)%2147483647)/2147483647-.5
for(const n of [1,2,3,4,5,6]){const h=H*n;let [c,o,m]=all(s,F,h,14);F=o;for(const sc of n===1?[24,16,10,6,3,1.5]:[9,5,2.5,1.2])for(let k=0;k<(n===1?60:40);k++){const u=s.map((x,i)=>x+r()*2*sc*(i<3?1:1.1)*(r()>-.1?1:0));const t=all(u,F,h,sc>4?6:2.5);if(t[0]<c){[c,o,m]=t;F=o;s=u}}
 const S=place(s);out[n]={s:{p:s.slice(0,3).map(v=>+(v/1000).toFixed(5)),q:S.q.toArray().map(v=>+v.toFixed(4))},f:Object.fromEntries(FN.map(f=>[f,F[f].map(v=>+v.toFixed(1))]))}
 console.log(which,n,'評価',c.toFixed(1),'向かい合いのずれ',m.toFixed(0)+'度',FN.map(f=>{const l=look(f,F[f],S,h);return `${f} 最小${l.min.toFixed(1)} すき間${l.gap.toFixed(1)} @${[l.gat.x,l.gat.y,l.gat.z].map(v=>v.toFixed(0))} [${F[f].map(v=>v.toFixed(0))}]`}).join(' | '))}
// ---- 向きをそろえる(親指 → 人さし指・中指 が +z)、離した時の形、書き出し ----
const bake={};for(const n of [1,2,3,4,5,6]){const h=H*n,g1=out[n],S={p:new T.Vector3(...g1.s.p).multiplyScalar(1000),q:new T.Quaternion(...g1.s.q)};S.qi=S.q.clone().invert()
 const a=f=>look(f,g1.f[f],S,h).gat,t=a('Thumb'),i=a('Index'),m=a('Middle'),yaw=Math.atan2((i.x+m.x)/2-t.x,(i.z+m.z)/2-t.z);S.q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw));S.qi=S.q.clone().invert()
 const F=g1.f,CLR=15,op=Object.fromEntries(FN.map(f=>{const c0=x=>{const o=look(f,x,S,h);return Math.max(0,CLR-o.min)**2*.6+Math.min(0,o.low+.2)**2+x.reduce((t,v,i)=>t+((v-F[f][i]+(i<3&&f!=='Thumb'?[8,9,7][i]:0))/(i===4?60:14))**2,0)};let x=[...F[f]],c=c0(x);for(let s=12;s>.3;s*=.7)for(let k=0;k<6;k++)for(let i=0;i<x.length;i++)for(const d of [s,-s]){const u=[...x];u[i]=Math.max(lim[f][i][0]-(i<1?12:0),Math.min(lim[f][i][1],u[i]+d));const e=c0(u);if(e<c){c=e;x=u}}return [f,x]}))
 const wr=S.p.clone().negate().applyQuaternion(S.qi),d=new T.Vector3(0,1,0).applyQuaternion(S.qi)
 bake[n]={p:S.p.toArray().map(v=>+(v/1000).toFixed(5)),q:S.q.toArray().map(v=>+v.toFixed(5)),f:FN.map(f=>F[f].map(v=>+v.toFixed(1))),o:FN.map(f=>op[f].map(v=>+v.toFixed(1)))}
 console.log(which,n,'手首',wr.toArray().map(v=>v.toFixed(0)).join(','),'手の向き',(Math.atan2(d.x,d.z)/DEG).toFixed(0)+'度','下向き',(Math.asin(-d.y)/DEG).toFixed(0)+'度','| 開いた時の最小すき間',FN.map(f=>f[0]+look(f,op[f],S,h).min.toFixed(1)).join(' '))}
fs.rmSync(tmp,{recursive:true,force:true});outFile?fs.writeFileSync(outFile,JSON.stringify(bake)):console.log(JSON.stringify(bake))
