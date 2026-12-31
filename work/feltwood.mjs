// 卓の布(ラシャ)とニス塗りの木の質感(本人 Dec 25 の資料: Blender の Principled BSDF の数値)を Three.js で作り直す。
// 起動時に1回だけシームレスなノイズ・FBMテクスチャ(256x256 RGBA、ミップマップ付き)をベイクし、
// フラグメントシェーダーでの毎ピクセル3D FBM計算を省いてモバイルGPU負荷と発熱を抑える。
//   布: ほぼつや消し、斜めから白っぽく見える起毛(sheen)、大きな擦れムラ(色とつや)、近くで見える細かい繊維のざらつき
//   木: 引き伸ばした木目、木目の凹凸は木の層だけ、その上に厚いニス(clearcoat)。ニスの面は凹凸なしでなめらかに光り、拭き跡でつやが少し揺れる
// 切り替え: localStorage.noirFelt = 'deep'(資料の深い緑、本人の選択 Dec 25、既定) / 'now'(前の色のまま) / 'off'(質感なし)
//          localStorage.noirFeltProc = '1' で旧プロシージャル版(比較用)
// 本人の会場(noir-club.glb)の材質名で探す: Baize = 卓の布、Walnut = 木の部分
import * as T from 'three'
import {LOOK} from './look.mjs'
import {A} from './spots.mjs'
import {cloth} from './season/gear.mjs'

const PROC = typeof localStorage !== 'undefined' && localStorage.noirFeltProc === '1'

// ---- 起動時ベイク用シームレス2Dノイズ(256x256 RGBA) ----
// R: 5オクターブ大ムラFBM / G: 位相ずらし4オクターブ艶ムラFBM / B: 中周波布目 / A: 高周波微細繊維
let bakedTex = null
function getBakedNoise() {
 if (bakedTex) return bakedTex
 const N = 512, data = new Uint8Array(N * N * 4)
 const hash = (x, y, s) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)
  n = (n ^ (n >>> 13)) * 1274126177
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
 }
 const tileN = (u, v, p, s) => {
  const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y)
  let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
  const x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s)
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
 }
 const fbm = (u, v, baseP, oct, s) => {
  let amp = .5, sum = 0, norm = 0, p = baseP
  for (let k = 0; k < oct; k++) { sum += amp * tileN(u, v, p, s + k * 19); norm += amp; p *= 2; amp *= .58 }
  return sum / norm
 }
 for (let y = 0; y < N; y++) {
  const v = y / N
  for (let x = 0; x < N; x++) {
   const u = x / N, o = (y * N + x) * 4
   data[o]     = Math.round(fbm(u, v, 4, 5, 11) * 255)
   data[o + 1] = Math.round(fbm(u, v, 4, 4, 73) * 255)
   data[o + 2] = Math.round((tileN(u, v, 32, 131) * .65 + tileN(u, v, 64, 197) * .35) * 255)
   data[o + 3] = Math.round((tileN(u, v, 64, 251) * .6 + tileN(u, v, 128, 307) * .4) * 255)
  }
 }
 const tex = new T.DataTexture(data, N, N, T.RGBAFormat)
 tex.wrapS = tex.wrapT = T.RepeatWrapping
 tex.minFilter = T.LinearMipmapLinearFilter
 tex.magFilter = T.LinearFilter
 tex.anisotropy = 8
 tex.generateMipmaps = true
 tex.needsUpdate = true
 return bakedTex = tex
}

const NOISE_COMMON=`
// 木目の波(0〜1)。前は fract で、1 から 0 へ切れる所が黒い点々に見えていた。急に下がる所をなめらかにつなぐ
float fwW(float x){float f=fract(x);return ${LOOK?'smoothstep(0.,.74,f)*(1.-smoothstep(.74,1.,f))':'f'};}
// 高さ h の細かい凹凸で法線を曲げる(画面上の変化から求める。UV がいらない)
vec3 fwBump(vec3 N,vec3 pos,float h,float k){vec3 dx=dFdx(pos),dy=dFdy(pos);vec3 r1=cross(dy,N),r2=cross(N,dx);float det=dot(dx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k;return normalize(abs(det)*N-g);}
`
const NOISE_PROC=`
float fwH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fwN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(fwH(i),fwH(i+vec3(1,0,0)),f.x),mix(fwH(i+vec3(0,1,0)),fwH(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(fwH(i+vec3(0,0,1)),fwH(i+vec3(1,0,1)),f.x),mix(fwH(i+vec3(0,1,1)),fwH(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fwF(vec3 p,int o){float a=.5,s=0.,n=0.;for(int k=0;k<6;k++){if(k>=o)break;s+=a*fwN(p);n+=a;p=p*2.03+vec3(1.7,9.2,3.1);a*=.6;}return s/n;}
`
const NOISE = (PROC ? NOISE_PROC : 'uniform sampler2D fwTex;\n') + NOISE_COMMON

function inject(m,{vert=true,head='',color='',rough='',normal='',coat='',metal=''}){
 m.onBeforeCompile=s=>{
  if(!PROC)s.uniforms.fwTex={value:getBakedNoise()}
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 fwP;').replace('#include <project_vertex>','#include <project_vertex>\nfwP=(modelMatrix*vec4(transformed,1.)).xyz;')
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 fwP;'+NOISE+head)
   .replace('#include <color_fragment>','#include <color_fragment>\n'+color)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+rough)
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+metal)
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+normal)
   .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n'+coat)}
 m.customProgramCacheKey=()=>'fw'+(PROC?'P':'B')+m.name
 return m}

function felt(base,deep){
 // 今の色: 会場の布の色(少し明るくしたもの)を中心に、明るい側と暗い側のムラ。深い緑: 資料の #104938 と #092e25
 let a=deep?new T.Color('#104938'):base.clone().multiplyScalar(1.12),b=deep?new T.Color('#092e25'):base.clone().multiplyScalar(.78)
 {let c=cloth();if(c){a=new T.Color(c[0]);b=new T.Color(c[1])}}   // シーズンの報酬の布
 let own=cloth(),sheen=own?new T.Color(own[2]):deep?new T.Color('#3f6b55'):base.clone().lerp(new T.Color(1,1,1),.22)
 let m=new T.MeshPhysicalMaterial({name:'feltwood-felt',color:0xffffff,roughness:.9,metalness:0,specularIntensity:.3,sheen:.34,sheenRoughness:.72,sheenColor:sheen,envMapIntensity:.3})
 m.userData.fw={a,b}
 const sampleM = PROC ? 'fwF(fwP*.55,5)' : 'texture2D(fwTex,fwP.xz*.075).r'
 const sampleN = PROC ? 'fwN(fwP*vec3(34.,29.,18.))' : 'texture2D(fwTex,fwP.xz*vec2(.95,.82)).b'
 const sampleR = PROC ? 'fwF(fwP*.55+vec3(5.),4)' : 'texture2D(fwTex,fwP.xz*.075+vec2(.31,.17)).g'
 const sampleH = PROC ? '{vec3 q=fwP*vec3(140.,140.,140.);float h=fwN(q)*.6+fwN(q*2.3)*.4;' : '{float h=texture2D(fwTex,fwP.xz*2.1).a*.65+texture2D(fwTex,fwP.xz*4.6).b*.35;'
 return inject(m,{
  head:`uniform vec3 fwA;uniform vec3 fwB;`,
  // 大きな擦れムラ(資料の Scale 4 に当たる大きさ)。色を2色の間で動かす
  color:`float fwM=${sampleM};float fwS=smoothstep(.2,.8,fwM);diffuseColor.rgb=mix(fwB,fwA,fwS);${LOOK?'{float e=length(vec2(fwP.x/'+A.toFixed(2)+',(fwP.z+.4)/5.25));diffuseColor.rgb*=mix(1.62,.49,smoothstep(.0,1.02,e))*(1.+.30*('+sampleN+'-.5)*(1.-smoothstep(.012,.04,length(fwidth(fwP)))));'+(own?.[3]?'float w=max(fwidth(e),.0012);float g=max(1.-smoothstep(.0045,.0045+w,abs(e-.795)),1.-smoothstep(.0016,.0016+w,abs(e-.82)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.50,.20),g);':'')+'}':''}`,
  // つやのムラ: 0.82〜0.95
  rough:`roughnessFactor=mix(.82,.95,${sampleR})-.025*(1.-smoothstep(0.,3.,length(fwP.xz)));`,
  // 細かい繊維: 近くだけ(遠いと細かすぎてちらつくので消す)
  normal:`${sampleH}float fade=1.-smoothstep(.002,.012,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0045);}`,
 })}

const GRAIN_FN = PROC
 ? `float fwGrain(vec3 p){float r=length(p.xz),u=atan(p.z,p.x)*max(r,1.);vec3 q=vec3(u*.35,r*5.,p.y*5.);return fwF(q,5);}`
 : `float fwGrain(vec3 p){float r=length(p.xz),u=atan(p.z,p.x)*max(r,1.);return texture2D(fwTex,vec2(u*.135,r*1.15+p.y*.85)).r;}`
const WOOD_N = PROC ? 'fwN(fwP*2.)' : 'texture2D(fwTex,fwP.xz*.68).b'
const COAT_N = PROC ? 'fwF(fwP*2.2,4)' : 'texture2D(fwTex,fwP.xz*.82).g'

function wood(base){
 let m=new T.MeshPhysicalMaterial({name:'feltwood-wood',color:0xffffff,roughness:.42,metalness:0,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1})
 return inject(m,{
  head:`uniform vec3 fwW0;uniform vec3 fwW1;uniform vec3 fwW2;\n${GRAIN_FN}`,
  color:`float fwG=fwGrain(fwP);float fwL=fwW(fwG*4.+${WOOD_N}*.6);vec3 fwC=mix(fwW0,fwW1,smoothstep(.0,.6,fwL));fwC=mix(fwC,fwW2,smoothstep(.75,1.,fwL)*.8);diffuseColor.rgb=fwC;`,
  // 木の層だけ凹凸(導管)。ニスの面(clearcoat)には入れない
  normal:`{float h=fwW(fwGrain(fwP)*4.);float fade=1.-smoothstep(.003,.024,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0052);}`,
  // ニスの拭き跡: つや 0.04〜0.14
  coat:`material.clearcoatRoughness=mix(.04,.14,${COAT_N});`,
 })}

// 卓の縁(本人の会場では壁と同じ Onyx の材質)。卓のまわりの輪の部分だけをニス塗りの木にし、壁などは今の黒のまま
const RING={a:A,b:5.25,in:.955,out:1.32,top:1.2}   // 卓の布の楕円(spots.mjs の A,B)に対する比で、縁の範囲
function rail(orig){
 let m=new T.MeshPhysicalMaterial({name:'feltwood-rail',color:0xffffff,roughness:.42,metalness:0,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:.95})
 let oc=orig.color.clone(),or=orig.roughness??.28,om=orig.metalness??.18
 m.userData.fw={oc,or,om}
 return inject(m,{
  head:`uniform vec3 fwW0;uniform vec3 fwW1;uniform vec3 fwW2;uniform vec3 fwOC;uniform vec3 fwOR;uniform vec4 fwRing;
   ${GRAIN_FN}
   float fwMask(vec3 p){float e=length(vec2(p.x/fwRing.x,p.z/fwRing.y));return step(fwRing.z,e)*step(e,fwRing.w)*step(p.y,`+RING.top.toFixed(2)+`);}`,
  color:`float fwK=fwMask(fwP);float fwG=fwGrain(fwP);float fwL=fwW(fwG*4.+${WOOD_N}*.6);vec3 fwC=mix(fwW0,fwW1,smoothstep(.0,.6,fwL));fwC=mix(fwC,fwW2,smoothstep(.75,1.,fwL)*.8);diffuseColor.rgb=mix(fwOC,fwC,fwK);`,
  rough:`roughnessFactor=mix(fwOR.x,.42,fwK);`,
  normal:`if(fwK>.5){float h=fwW(fwGrain(fwP)*4.);float fade=1.-smoothstep(.003,.024,length(fwidth(fwP)));normal=fwBump(normal,-vViewPosition,h*fade,.0052);}`,
  coat:`material.clearcoat=fwK;material.clearcoatRoughness=mix(.04,.14,${COAT_N});`,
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
