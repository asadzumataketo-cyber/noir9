// 卓の布(ラシャ)とニス塗りの木の質感(本人 Dec 25 の資料: Blender の Principled BSDF の数値)を Three.js で作り直す。
// 外の画像は使わず、場所から計算する模様(プロシージャル)で描く。
//   布: ほぼつや消し、斜めから白っぽく見える起毛(sheen)、大きな擦れムラ(色とつや)、近くで見える細かい繊維のざらつき
//   木: 引き伸ばした木目、木目の凹凸は木の層だけ、その上に厚いニス(clearcoat)。ニスの面は凹凸なしでなめらかに光り、拭き跡でつやが少し揺れる
// 切り替え: localStorage.noirFelt = 'deep'(資料の深い緑、本人の選択 Dec 25、既定) / 'now'(前の色のまま) / 'off'(質感なし)
// 本人の会場(noir-club.glb)の材質名で探す: Baize = 卓の布、Walnut = 木の部分
import * as T from 'three'
import {LOOK} from './look.mjs'
import {A} from './spots.mjs'
import {cloth} from './season/gear.mjs'

const NOISE=`
float fwH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fwN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(fwH(i),fwH(i+vec3(1,0,0)),f.x),mix(fwH(i+vec3(0,1,0)),fwH(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(fwH(i+vec3(0,0,1)),fwH(i+vec3(1,0,1)),f.x),mix(fwH(i+vec3(0,1,1)),fwH(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fwF(vec3 p,int o){float a=.5,s=0.,n=0.;for(int k=0;k<6;k++){if(k>=o)break;s+=a*fwN(p);n+=a;p=p*2.03+vec3(1.7,9.2,3.1);a*=.6;}return s/n;}
// 木目の波(0〜1)。前は fract で、1 から 0 へ切れる所が黒い点々に見えていた。急に下がる所をなめらかにつなぐ
float fwW(float x){float f=fract(x);return ${LOOK?'smoothstep(0.,.74,f)*(1.-smoothstep(.74,1.,f))':'f'};}
// 高さ h の細かい凹凸で法線を曲げる(画面上の変化から求める。UV がいらない)
vec3 fwBump(vec3 N,vec3 pos,float h,float k){vec3 dx=dFdx(pos),dy=dFdy(pos);vec3 r1=cross(dy,N),r2=cross(N,dx);float det=dot(dx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k;return normalize(abs(det)*N-g);}
`
function inject(m,{vert=true,head='',color='',rough='',normal='',coat='',metal=''}){
 m.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 fwP;').replace('#include <project_vertex>','#include <project_vertex>\nfwP=(modelMatrix*vec4(transformed,1.)).xyz;')
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 fwP;'+NOISE+head)
   .replace('#include <color_fragment>','#include <color_fragment>\n'+color)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+rough)
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+metal)
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+normal)
   .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n'+coat)}
 m.customProgramCacheKey=()=>'fw'+m.name
 return m}

function felt(base,deep){
 // 今の色: 会場の布の色(少し明るくしたもの)を中心に、明るい側と暗い側のムラ。深い緑: 資料の #104938 と #092e25
 let a=deep?new T.Color('#104938'):base.clone().multiplyScalar(1.12),b=deep?new T.Color('#092e25'):base.clone().multiplyScalar(.78)
 {let c=cloth();if(c){a=new T.Color(c[0]);b=new T.Color(c[1])}}   // シーズンの報酬の布
 let own=cloth(),sheen=own?new T.Color(own[2]):deep?new T.Color('#3f6b55'):base.clone().lerp(new T.Color(1,1,1),.22)
 let m=new T.MeshPhysicalMaterial({name:'feltwood-felt',color:0xffffff,roughness:.9,metalness:0,specularIntensity:.3,sheen:.34,sheenRoughness:.72,sheenColor:sheen,envMapIntensity:.3})
 m.userData.fw={a,b}
 return inject(m,{
  head:`uniform vec3 fwA;uniform vec3 fwB;`,
  // 大きな擦れムラ(資料の Scale 4 に当たる大きさ)。色を2色の間で動かす
  color:`float fwM=fwF(fwP*.55,5);float fwS=smoothstep(.2,.8,fwM);diffuseColor.rgb=mix(fwB,fwA,fwS);${LOOK?'{float e=length(vec2(fwP.x/'+A.toFixed(2)+',(fwP.z+.4)/5.25));diffuseColor.rgb*=mix(1.62,.49,smoothstep(.0,1.02,e))*(1.+.30*(fwN(fwP*vec3(34.,29.,18.))-.5)*(1.-smoothstep(.012,.04,length(fwidth(fwP)))));'+(own?.[3]?'float w=max(fwidth(e),.0012);float g=max(1.-smoothstep(.0045,.0045+w,abs(e-.795)),1.-smoothstep(.0016,.0016+w,abs(e-.82)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.50,.20),g);':'')+'}':''}`,
  // つやのムラ: 0.82〜0.95
  rough:`roughnessFactor=mix(.82,.95,fwF(fwP*.55+vec3(5.),4))-.025*(1.-smoothstep(0.,3.,length(fwP.xz)));`,
  // 細かい繊維: 近くだけ(遠いと細かすぎてちらつくので消す)
  normal:`{vec3 q=fwP*vec3(140.,140.,140.);float h=fwN(q)*.6+fwN(q*2.3)*.4;float fade=1.-smoothstep(.002,.012,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0045);}`,
 })}

function wood(base){
 let m=new T.MeshPhysicalMaterial({name:'feltwood-wood',color:0xffffff,roughness:.42,metalness:0,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1})
 return inject(m,{
  head:`uniform vec3 fwW0;uniform vec3 fwW1;uniform vec3 fwW2;
   // 木目の座標: 卓の中心まわりの向きにそって長く伸ばす(卓の縁では縁にそって木目が流れる)
   float fwGrain(vec3 p){float r=length(p.xz),u=atan(p.z,p.x)*max(r,1.);vec3 q=vec3(u*.35,r*5.,p.y*5.);float w=fwF(q,5);return w;}`,
  color:`float fwG=fwGrain(fwP);float fwL=fwW(fwG*4.+fwN(fwP*2.)*.6);vec3 fwC=mix(fwW0,fwW1,smoothstep(.0,.6,fwL));fwC=mix(fwC,fwW2,smoothstep(.75,1.,fwL)*.8);diffuseColor.rgb=fwC;`,
  // 木の層だけ凹凸(導管)。ニスの面(clearcoat)には入れない
  normal:`{float h=fwW(fwGrain(fwP)*4.);float fade=1.-smoothstep(.004,.03,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0035);}`,
  // ニスの拭き跡: つや 0.04〜0.14
  coat:`material.clearcoatRoughness=mix(.04,.14,fwF(fwP*2.2,4));`,
 })}

// 卓の縁(本人の会場では壁と同じ Onyx の材質)。卓のまわりの輪の部分だけをニス塗りの木にし、壁などは今の黒のまま
const RING={a:A,b:5.25,in:.955,out:1.32,top:1.2}   // 卓の布の楕円(spots.mjs の A,B)に対する比で、縁の範囲
function rail(orig){
 let m=new T.MeshPhysicalMaterial({name:'feltwood-rail',color:0xffffff,roughness:.42,metalness:0,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:.9})
 let oc=orig.color.clone(),or=orig.roughness??.28,om=orig.metalness??.18
 m.userData.fw={oc,or,om}
 return inject(m,{
  head:`uniform vec3 fwW0;uniform vec3 fwW1;uniform vec3 fwW2;uniform vec3 fwOC;uniform vec3 fwOR;uniform vec4 fwRing;
   float fwGrain(vec3 p){float r=length(p.xz),u=atan(p.z,p.x)*max(r,1.);vec3 q=vec3(u*.35,r*5.,p.y*5.);return fwF(q,5);}
   float fwMask(vec3 p){float e=length(vec2(p.x/fwRing.x,p.z/fwRing.y));return step(fwRing.z,e)*step(e,fwRing.w)*step(p.y,`+RING.top.toFixed(2)+`);}`,
  color:`float fwK=fwMask(fwP);float fwG=fwGrain(fwP);float fwL=fwW(fwG*4.+fwN(fwP*2.)*.6);vec3 fwC=mix(fwW0,fwW1,smoothstep(.0,.6,fwL));fwC=mix(fwC,fwW2,smoothstep(.75,1.,fwL)*.8);diffuseColor.rgb=mix(fwOC,fwC,fwK);`,
  rough:`roughnessFactor=mix(fwOR.x,.42,fwK);`,
  normal:`if(fwK>.5){float h=fwW(fwGrain(fwP)*4.);float fade=1.-smoothstep(.004,.03,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0035);}`,
  coat:`material.clearcoat=fwK;material.clearcoatRoughness=mix(.04,.14,fwF(fwP*2.2,4));`,
  metal:`metalnessFactor=mix(fwOR.y,0.,fwK);`,
 })}

// 布の色(画質「中」「低」でも同じ色にそろえるため table.js が使う)。深い緑のときだけ値を返す
export const feltLook=()=>localStorage.noirFelt||'deep'
// Project the existing mipmapped fibre map in club space once, before the
// seat transform. The nap and pool of light stay on the cloth during pans.
export function dressBaize(o,fiber,base,K){
 const pos=o.geometry.attributes.position,uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
 const v=new T.Vector3()
 for(let i=0;i<pos.count;i++){
   v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).multiplyScalar(K)
   uv.setXY(i,v.x/A,v.z/5.25)
 }
 o.geometry.setAttribute('uv',uv)
 const m=new T.MeshStandardMaterial({map:fiber,color:base,roughness:.97,envMapIntensity:.2})
 m.onBeforeCompile=s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
     vec2 nap=vMapUv/14.;
     float falloff=smoothstep(.03,1.14,dot(nap,nap));
     float fibre=texture2D(map,vMapUv*vec2(.64,.35)).r;
     diffuseColor.rgb*=mix(1.58,.49,falloff)*(.68+.64*fibre);
   `)
 }
 o.material=m;o.receiveShadow=true
}
export const feltBase=()=>cloth()?new T.Color(cloth()[0]).lerp(new T.Color(cloth()[1]),.5):feltLook()==='deep'?new T.Color('#104938').lerp(new T.Color('#092e25'),.5):null   // 画質「中」: 2色の中間の1色
export const lowTint=()=>cloth()?((n,d)=>new T.Color(1.17*n.r/d.r,.52*n.g/d.g,.40*n.b/d.b))(feltBase(),new T.Color('#104938').lerp(new T.Color('#092e25'),.5)):feltLook()==='deep'?new T.Color(1.17,.52,.40):null   // 画質「低」の作った卓(明るい緑の絵)に掛けて深い緑に寄せる

export function dressClub(root){
 let look=feltLook();if(look==='off')return 0
 let n=0,deep=look==='deep',dbg=localStorage.noirMatDebug
 root.traverse(o=>{if(!o.isMesh)return;let name=o.userData.fwFrom||o.material.name
  if(dbg&&name===dbg){o.material=new T.MeshBasicMaterial({color:0xff00ff});return}
  if(name==='Baize'){let base=o.material.color.clone().multiplyScalar(1.6),m=felt(base,deep);setU(m,{fwA:m.userData.fw.a,fwB:m.userData.fw.b});o.userData.fwFrom=name;o.material=m;o.receiveShadow=true;n++}
  else if(name==='Onyx'){o.userData.fwOld=o.material;let m=rail(o.material),u=m.userData.fw;setU(m,{fwW0:new T.Color('#4A2511'),fwW1:new T.Color('#241108'),fwW2:new T.Color('#1A0B05'),fwOC:u.oc,fwOR:new T.Vector3(u.or,u.om,0),fwRing:new T.Vector4(RING.a,RING.b,RING.in,RING.out)});o.userData.fwFrom=name;o.material=m;n++}
  else if(name==='Walnut'&&localStorage.noirFeltWalls==='1'){let m=wood();setU(m,{fwW0:new T.Color('#4A2511'),fwW1:new T.Color('#241108'),fwW2:new T.Color('#1A0B05')});o.userData.fwFrom=name;o.material=m;n++}})
 return n}
function setU(m,u){let old=m.onBeforeCompile;m.onBeforeCompile=s=>{for(let k in u)s.uniforms[k]={value:u[k]};old(s)}}
