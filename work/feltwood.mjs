// 卓の布(ラシャ)とニス塗りの木の質感(本人 Dec 25 の資料: Blender の Principled BSDF の数値)を Three.js で作り直す。
// 外の画像は使わず、場所から計算する模様(プロシージャル)で描く。
//   布: ほぼつや消し、斜めから白っぽく見える起毛(sheen)、大きな擦れムラ(色とつや)、近くで見える細かい繊維のざらつき
//   木: 引き伸ばした木目、木目の凹凸は木の層だけ、その上に厚いニス(clearcoat)。ニスの面は凹凸なしでなめらかに光り、拭き跡でつやが少し揺れる
// 切り替え: localStorage.noirFelt = 'deep'(資料の深い緑、本人の選択 Dec 25、既定) / 'now'(前の色のまま) / 'off'(質感なし)
// 本人の会場(noir-club.glb)の材質名で探す: Baize = 卓の布、Walnut = 木の部分
import * as T from 'three'
import {LOOK} from './look.mjs'
import {A,TABLE_W} from './spots.mjs'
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
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform mat4 fwLocal; varying vec3 fwP;').replace('#include <project_vertex>','#include <project_vertex>\nfwP=(fwLocal*vec4(transformed,1.)).xyz;')
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 fwP;'+NOISE+head)
   .replace('#include <color_fragment>','#include <color_fragment>\n'+color)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+rough)
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+metal)
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+normal)
   .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n'+coat)}
 m.customProgramCacheKey=()=>'fw'+m.name
 return m}

function felt(base,deep){
 // 今の色: 会場の布の色(少し明るくしたもの)を中心に、明るい側と暗い側のムラ。深い緑: 資料の #20432a と #0b291b
 let a=deep?new T.Color('#20432a'):base.clone().multiplyScalar(1.12),b=deep?new T.Color('#0b291b'):base.clone().multiplyScalar(.78)
 {let c=cloth();if(c){a=new T.Color(c[0]);b=new T.Color(c[1])}}   // シーズンの報酬の布
 let own=cloth(),sheen=own?new T.Color(own[2]):deep?new T.Color('#3f6b55'):base.clone().lerp(new T.Color(1,1,1),.22)
 let m=new T.MeshPhysicalMaterial({name:'feltwood-felt',color:0xffffff,roughness:.9,metalness:0,specularIntensity:.3,sheen:.28,sheenRoughness:.55,sheenColor:sheen,envMapIntensity:.3})
 m.userData.fw={a,b}
 return inject(m,{
  head:`uniform vec3 fwA;uniform vec3 fwB;`,
  // 大きな擦れムラ(資料の Scale 4 に当たる大きさ)。色を2色の間で動かす
  color:`float fwM=fwF(fwP*.55,5);float fwS=smoothstep(.2,.8,fwM);diffuseColor.rgb=mix(fwB,fwA,fwS);
   float lint=fwN(fwP*vec3(110.,1.,42.))+.65*fwN(fwP*vec3(47.,1.,146.))-.825;
   diffuseColor.rgb*=1.+.52*lint*(1.-smoothstep(.004,.018,length(fwidth(fwP))));${LOOK?'{float e=length(vec2(fwP.x/'+A.toFixed(2)+',(fwP.z+.4)/5.25));diffuseColor.rgb*=mix(1.5,.52,smoothstep(.0,1.02,e))*(1.+.30*(fwN(fwP*29.)-.5)*(1.-smoothstep(.012,.04,length(fwidth(fwP)))));'+(own?.[3]?'float w=max(fwidth(e),.0012);float g=max(1.-smoothstep(.0045,.0045+w,abs(e-.795)),1.-smoothstep(.0016,.0016+w,abs(e-.82)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.50,.20),g);':'')+'}':''}`,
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
   float fwGrain(vec3 p){
    vec3 q=vec3(p.x*.86,p.y*3.,p.z*4.);
    return fwF(q,4)*3.+fwN(p*1.8)*.65+fwN(q*5.)*.15;
   }`,
  color:`vec2 rp=fwP.xz/vec2(${(9.235+A*(1-1/TABLE_W)).toFixed(4)},6.08);
   float dist=(length(rp)-1.)*6.08;
   float fwK=step(-.53,dist)*step(dist,.52)*step(-.65,fwP.y)*step(fwP.y,.55);
   float leather=1.-smoothstep(.162,.171,dist);
   float grain=fwGrain(fwP);
   vec3 timber=mix(fwW1,fwW0,.26+.74*fwW(grain));
   timber*=.81+.36*fwW(grain*6.);
   float pebble=fwN(fwP*42.)+.42*fwN(fwP*97.);
   float thread=atan(rp.y,rp.x)*112.;
   float stitch=(1.-smoothstep(.005,.011,abs(dist+.18)))*smoothstep(-.65,-.15,cos(thread*6.))*step(.22,fwP.y);
   vec3 hide=mix(vec3(.009,.0078,.0072)*(.62+.55*pebble),vec3(.25,.157,.072),stitch);
   diffuseColor.rgb=mix(fwOC,mix(timber,hide,leather),fwK);`,
  rough:`roughnessFactor=mix(fwOR.x,mix(.32,.47+.09*pebble,leather),fwK);`,
  normal:`float relief=mix(fwW(grain*3.)*.24,pebble+stitch,leather);
   normal=fwBump(normal,-vViewPosition,relief,.0022*fwK*(1.-smoothstep(.007,.04,length(fwidth(fwP)))));`,
  coat:`material.clearcoat=fwK*mix(.85,.11,leather);material.clearcoatRoughness=mix(.11,.42,leather);`,
  metal:`metalnessFactor=mix(fwOR.y,0.,fwK);`,
 })}

// 布の色(画質「中」「低」でも同じ色にそろえるため table.js が使う)。深い緑のときだけ値を返す
export const feltLook=()=>localStorage.noirFelt||'deep'
export const feltBase=()=>cloth()?new T.Color(cloth()[0]).lerp(new T.Color(cloth()[1]),.5):feltLook()==='deep'?new T.Color('#20432a').lerp(new T.Color('#0b291b'),.5):null   // 画質「中」: 2色の中間の1色
export const lowTint=()=>cloth()?((n,d)=>new T.Color(1.17*n.r/d.r,.52*n.g/d.g,.40*n.b/d.b))(feltBase(),new T.Color('#20432a').lerp(new T.Color('#0b291b'),.5)):feltLook()==='deep'?new T.Color(1.17,.52,.40):null   // 画質「低」の作った卓(明るい緑の絵)に掛けて深い緑に寄せる

export function dressClub(root){
 let look=feltLook();if(look==='off')return 0
 let n=0,deep=look==='deep',dbg=localStorage.noirMatDebug
 // Store club-space coordinates once so changing the seat cannot slide the grain.
 root.updateMatrixWorld(true)
 const k=6.1/1.92
 const local=new T.Matrix4().makeScale(k,k,k).setPosition(0,-1.103*k,0).multiply(root.matrixWorld.clone().invert())
 root.traverse(o=>{if(!o.isMesh)return;let name=o.userData.fwFrom||o.material.name
  if(dbg&&name===dbg){o.material=new T.MeshBasicMaterial({color:0xff00ff});return}
  if(name==='Baize'){let base=o.material.color.clone().multiplyScalar(1.6),m=felt(base,deep);setU(m,{fwLocal:local.clone().multiply(o.matrixWorld),fwA:m.userData.fw.a,fwB:m.userData.fw.b});o.userData.fwFrom=name;o.material=m;o.receiveShadow=true;n++}
  else if(name==='Onyx'){o.userData.fwOld=o.material;let m=rail(o.material),u=m.userData.fw;setU(m,{fwLocal:local.clone().multiply(o.matrixWorld),fwW0:new T.Color('#4A2511'),fwW1:new T.Color('#241108'),fwW2:new T.Color('#1A0B05'),fwOC:u.oc,fwOR:new T.Vector3(u.or,u.om,0),fwRing:new T.Vector4(RING.a,RING.b,RING.in,RING.out)});o.userData.fwFrom=name;o.material=m;n++}
  else if(name==='Walnut'&&localStorage.noirFeltWalls==='1'){let m=wood();setU(m,{fwLocal:local.clone().multiply(o.matrixWorld),fwW0:new T.Color('#4A2511'),fwW1:new T.Color('#241108'),fwW2:new T.Color('#1A0B05')});o.userData.fwFrom=name;o.material=m;n++}})
 return n}
function setU(m,u){let old=m.onBeforeCompile;m.onBeforeCompile=s=>{for(let k in u)s.uniforms[k]={value:u[k]};old(s)}}
