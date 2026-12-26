// 卓の質感と人の見え方(本人 Dec 26「あとは全体的な質感。人もまだ改善できる」)。
//   部屋: 壁の灯りのまわりを暖かく照らし、灯りににじみを付ける。奥のぼかしは「部屋」だけに掛け、人・札・チップはぼかさない
//   人: 平らに光らせるのをやめ、頭の上の灯り・卓の布の照り返し・後ろからの縁の光で立体に見せる。布はつや消し、首の下と卓に近い所は影で沈める
//   自分の腕: 本人の NOIR9-Rig から切り出した手袋・カフス・袖(art/noir-arms.glb、作り方は tools/arms.mjs)
// 外の画像は使わない。切り替え: localStorage.noirLook='0' で前の見た目(比べる用)。人の光と部屋の光は画質「高」だけ
import * as T from 'three'
import {Pass, FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {K_CLUB, A} from './spots.mjs'

export const LOOK = typeof localStorage === 'undefined' || localStorage.noirLook !== '0'
const K = K_CLUB, FLOOR = 1.103                      // 会場 1m が卓の何単位か、会場の卓面の高さ(m)
export const breath = {value: 0}                      // ディーラーの呼吸(0〜1)。骨が無いので、胸と肩の頂点をわずかに動かす
const lit = {value: 1}, far = {value: 0}             // lit: 演出で明かりが落ちる分。far: 奥をぼかす処理が動いている時だけ 1
const lamps = []                                     // 壁の灯りとにじみ。演出で暗くなる時は一緒に落とす
export function frame({key, base, dof}) { lit.value = Math.min(1.2, key.intensity / base); far.value = dof ? 1 : 0; for (const [m, c] of lamps) m.color.copy(c).multiplyScalar(Math.min(1, .25 + .75 * lit.value)) }

const NOISE = `
float lkH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float lkNo(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(lkH(i),lkH(i+vec3(1,0,0)),f.x),mix(lkH(i+vec3(0,1,0)),lkH(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(lkH(i+vec3(0,0,1)),lkH(i+vec3(1,0,1)),f.x),mix(lkH(i+vec3(0,1,1)),lkH(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 lkBump(vec3 N,vec3 pos,float h,float k){vec3 dx=dFdx(pos),dy=dFdy(pos);vec3 r1=cross(dy,N),r2=cross(N,dx);float det=dot(dx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k;return normalize(abs(det)*N-g);}
`
function hook(m, key, f) {
  const old = m.onBeforeCompile, k0 = m.customProgramCacheKey?.() || ''
  m.onBeforeCompile = (s, r) => { old?.call(m, s, r); f(s) }
  m.customProgramCacheKey = () => k0 + key
  m.needsUpdate = true
  return m
}
const VARY = 'varying vec3 lkP;varying vec3 lkB;'
const vert = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VARY).replace('#include <project_vertex>', '#include <project_vertex>\nlkP=(modelMatrix*vec4(transformed,1.)).xyz;lkB=position;') }
const frag = (s, a, b) => { s.fragmentShader = s.fragmentShader.replace(a, b) }

// ---- 部屋 ----
// 会場の壁の灯りは、奥と手前の壁(z=±6.44m)に 2m おき(x=±2,4,6,8)。いちばん近い1つだけを計算する
const LAMP = {step: 2 * K, y: (2.5 - FLOOR) * K, z: 6.3 * K}
function roomMat(m, {gain = 1, mask = true} = {}) {
  return hook(m, 'lkroom' + gain, s => {
    s.uniforms.lkLit = lit; s.uniforms.lkFar = far; vert(s)
    frag(s, '#include <common>', '#include <common>\n' + VARY + 'uniform float lkLit,lkFar;')
    frag(s, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{vec3 N=inverseTransformDirection(normal,viewMatrix);float n=max(1.,floor(abs(lkP.x)/${LAMP.step.toFixed(3)}+.5));
 vec3 d=vec3((lkP.x<0.?-1.:1.)*n*${LAMP.step.toFixed(3)},${LAMP.y.toFixed(3)},(lkP.z<0.?-1.:1.)*${LAMP.z.toFixed(3)})-lkP;float dd=dot(d,d);
 float a=max(dot(N,d/sqrt(dd))*.65+.35,0.)/(1.+dd*.085);
 vec3 u=vec3(0.,10.,0.)-lkP;float ud=dot(u,u);float b=max(dot(N,u/sqrt(ud))*.6+.4,0.)/(1.+ud*.011);
 totalEmissiveRadiance+=lkLit*${gain.toFixed(2)}*(diffuseColor.rgb*(vec3(1.,.56,.24)*a*3.4+vec3(1.,.74,.48)*b*1.05)+vec3(1.,.5,.18)*a*.016);}`)
    if (mask) frag(s, '#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=1.-lkFar;')
  })
}
// 三角形を条件で2つに分ける(同じ頂点を使い回すので、絵の量は増えない)
function split(o, test, name) {
  const g = o.geometry, ix = g.index?.array; if (!ix) return null
  const p = g.attributes.position, a = [], b = [], v = [0, 1, 2].map(() => new T.Vector3())
  for (let i = 0; i < ix.length; i += 3) { for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(p, ix[i + c]).applyMatrix4(o.matrixWorld); (test(v) ? b : a).push(ix[i], ix[i + 1], ix[i + 2]) }
  if (!b.length) return null
  const h = new T.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(b); g.setIndex(a)
  const n = new T.Mesh(h, o.material); n.name = name; n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.scale.copy(o.scale); o.parent.add(n); n.updateMatrixWorld(true)
  return n
}
const E = v => Math.hypot(v.x / A, v.z / 5.25)     // 卓の布の楕円に対する比(1 が布の端)
// 会場に作り込まれていた、各席の黒い飾りチップの山を取り除く(本物のチップと紛らわしく、人の手と胸を隠す)
export function clearDeco(root) {
  let cut = 0; root.updateMatrixWorld(true)
  root.traverse(o => {
    if (!o.isMesh || !o.geometry.index) return; const n = o.userData.fwFrom || o.material.name
    if (!['Onyx', 'Brushed brass', 'Walnut', 'Slate', 'Oxblood', 'Alabaster'].includes(n)) return
    const p = o.geometry.attributes.position, ix = o.geometry.index.array, v = new T.Vector3(), out = []
    const on = i => { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); return v.y > -.06 && v.y < 2 && E(v) < .985 }
    for (let i = 0; i < ix.length; i += 3) if (on(ix[i]) && on(ix[i + 1]) && on(ix[i + 2])) cut++; else out.push(ix[i], ix[i + 1], ix[i + 2])
    if (out.length !== ix.length) o.geometry.setIndex(out)
  })
  return cut
}
// 画質「高」と「中」: 会場のうち部屋の部分に印(アルファ 0)を付けて、奥のぼかしを部屋だけに掛ける。「高」では灯りで照らす
const maskOnly = s => { s.uniforms.lkFar = far; frag(s, '#include <common>', '#include <common>\nuniform float lkFar;'); frag(s, '#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=1.-lkFar;') }
export function dressRoom(root, high) {
  root.updateMatrixWorld(true); const list = []; root.traverse(o => { if (o.isMesh) list.push(o) })
  for (const o of list) {
    const n = o.userData.fwFrom || o.material.name
    if (n === 'Baize') continue
    if (n === 'Foil') {   // 卓の金の線はそのまま。正面の壁の「NOIR 9」の文字は、ディーラーの頭の後ろで光って邪魔なので暗くする
      const sign = split(o, v => v.every(p => p.z < -5.5 * K), 'sign'); if (sign) { sign.material = o.material.clone(); sign.material.color.set(0x120a05); hook(sign.material, 'lkmask', maskOnly) }
      continue
    }
    let r = o
    if (n === 'Onyx' || n === 'Brushed brass' || n === 'Walnut') {   // 卓の縁と、それ以外(壁・柱)に分ける
      r = split(o, v => !v.every(p => { const e = E(p); return e < 1.36 && p.y < 1.25 && p.y > -4 }), o.name + '_room')
      if (!r) continue
      if (n === 'Onyx' && o.userData.fwOld) r.material = o.userData.fwOld.clone()
      else r.material = r.material.clone()
    } else r.material = r.material.clone()
    r.material.name = 'look-' + n
    if (n === 'Alabaster') {
      r.material = new T.MeshBasicMaterial({name: 'look-lamp', color: new T.Color(1, .42, .11).multiplyScalar(1.35)}); hook(r.material, 'lklamp', maskOnly); lamps.push([r.material, r.material.color.clone()]); continue }
    const hi = roomMat(r.material.clone(), {gain: n === 'Oxblood' ? .5 : n === 'Brushed brass' ? .55 : 1})
    hook(r.material, 'lkmask', maskOnly)
    r.userData.lk = {hi, mid: r.material}; if (high) r.material = hi
  }
}
// 画質が変わった時に、重い材質と軽い材質を入れ替える
export function swapLook(root, high) { root?.traverse(o => { const l = o.userData.lk; if (l) o.material = high ? l.hi : l.mid }) }
// 壁の灯りのにじみ
export function lampGlow(scene) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.12, 'rgba(255,255,255,.5)'); r.addColorStop(.35, 'rgba(255,255,255,.16)'); r.addColorStop(.7, 'rgba(255,255,255,.035)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128)
  const at = []; for (const z of [-1, 1]) for (const x of [-6, -4, -2, 2, 4, 6]) at.push([x * K, LAMP.y, z * (LAMP.z - .25)])
  const m = new T.InstancedMesh(new T.PlaneGeometry(9, 11), new T.MeshBasicMaterial({map: new T.CanvasTexture(c), color: new T.Color(1, .5, .16).multiplyScalar(.62), transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor}), at.length)
  const M = new T.Matrix4(); at.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(...p))); m.frustumCulled = false; m.renderOrder = 2; m.name = 'look-glow'; lamps.push([m.material, m.material.color.clone()]); scene.add(m); return m
}

// ---- 人 ----
// 部品ごとの質感(画質「高」だけ)。模様はすべて着席の元の形の位置から計算するので、絵の読み込みは増えず、動いてもずれない。1画素より細かい模様は消してちらつきを防ぐ
const PART = `
int lkId=-1;
float lkFade(vec3 p,float freq){return 1.-smoothstep(.35,.9,length(fwidth(p))*freq);}
float lkGl(vec3 N,vec3 H,float r){float p=min(2./max(r*r*r*r,.0008)-2.,900.);return pow(max(dot(N,H),0.),p)*(p+8.)*.02;}
`
const WEAVE = {
  wool: `{float j=lkFade(lkb,280.);diffuseColor.rgb*=.9+.2*lkNo(lkb*vec3(30.,22.,30.));if(j>.02)diffuseColor.rgb*=1.+(lkNo(lkb*vec3(240.,390.,240.))-.5)*.5*j;}`,
  velvet: `{lkN1=lkNo(lkb*vec3(22.,14.,22.)+sin(lkb.yzx*21.)*.6);diffuseColor.rgb*=.45+.75*lkN1;}`,
  rib: `{float q=sin(lkb.x*1400.);diffuseColor.rgb*=(.88+.24*lkNo(lkb*vec3(26.,18.,26.)))*(1.+q*.08*lkFade(lkb,450.)+(lkNo(lkb*480.)-.5)*.18*lkFade(lkb,480.));}`
}
// 服の折りじわ: 腕と脇に寄る細長いしわ(形に付いているしわに、弱く重ねる)
const CREASE = `{vec3 q=lkb*vec3(8.,20.,11.)+sin(lkb.zxy*15.)*.7;float el=smoothstep(.12,.24,abs(lkb.x));float h=lkNo(q)*mix(.35,1.,el);normal=lkBump(normal,-vViewPosition,h,.02);}`
// 1枚絵のますの番号: 0 黒い漆 1 肌 2 手袋の口 3 金 4 古い銅 5 手袋 7 黒いジャッカル 8 淡い金 9 磁器 10 赤い漆 11 赤い石 12 馬の革 13 サテン 15 シャツ
const PARTC = `if(lkId==1)diffuseColor.rgb*=vec3(1.03,.97,.94)*(.9+.2*lkNo(lkb*42.));
else if(lkId==9){float n=lkNo(lkb*30.)*.6+lkNo(lkb*75.)*.4;diffuseColor.rgb*=vec3(.95,.92,.86)*(.88+.18*lkNo(lkb*14.))*(1.-.14*(1.-smoothstep(0.,.022,abs(n-.5)))*lkFade(lkb,60.));}
else if(lkId==10)diffuseColor.rgb*=.62+.6*lkNo(lkb*vec3(22.,16.,22.));
else if(lkId==12){float g=lkNo(lkb*vec3(60.,14.,26.)+lkNo(lkb*8.)*2.5);diffuseColor.rgb*=.6+.7*g;}
else if(lkId==15){float d=length(fwidth(lkb)),l=abs(fract(lkb.x*95.+.5)-.5)*2.;diffuseColor.rgb*=mix(1.,.82+.2*l,(1.-smoothstep(.09,.11,abs(lkb.x)))*(1.-smoothstep(.002,.006,d)));}`
const PARTR = `{float w=lkNo(lkb*46.),c=.5;if(lkId==3||lkId==4||lkId==8||lkId==13)c=lkNo(lkb*vec3(620.,60.,620.))*lkFade(lkb,500.);
if(lkId==3||lkId==4||lkId==8){metalnessFactor=1.;roughnessFactor=clamp(.34+(w-.5)*.22+(c-.5)*.2,.24,.55);}
else if(lkId==0||lkId==7||lkId==11)roughnessFactor=clamp(.2+(w-.5)*.16,.12,.4);
else if(lkId==10)roughnessFactor=clamp(.26+(w-.5)*.2,.14,.45);
else if(lkId==9)roughnessFactor=clamp(.3+(w-.5)*.16,.18,.5);
else if(lkId==12)roughnessFactor=clamp(.4+(w-.5)*.26,.24,.6);
else if(lkId==1)roughnessFactor=clamp(.5+(w-.5)*.16,.38,.62);
else if(lkId==13)roughnessFactor=.42+(c-.5)*.16;
else if(lkId==5||lkId==2)roughnessFactor=clamp(.5+(w-.5)*.24,.34,.7);}`
const PARTN = `if((lkId==1||lkId==12||lkId==5)&&lkFade(lkb,430.)>.02)normal=lkBump(normal,-vViewPosition,lkNo(lkb*430.),.0010*lkFade(lkb,430.));`
// 光の計算は世界の向きで行う。b は「着席の元の形」での位置(m、卓面 0.744)で、動いても影の場所がずれない
// cloth: 布の強さ(0 で布の質感なし)。fold: しわの凹凸(もとの形にしわが無いディーラー用)
// kind: 布の種類(wool 毛織 / velvet ベルベット / rib 綿)。atlas: 1枚絵(5×5の色のます)の材質で、ますの番号から仮面・金・肌・シャツを見分ける
export function person(m, {cloth = 0, fold = 0, at = null, gain = 1, rough = null, kind = '', atlas = false} = {}) {
  const key = 'lkman' + [cloth, fold, at ? at.join('_') : '', gain, rough, kind, atlas].join('|')
  if (m.emissiveMap) { m.emissiveMap = null; m.emissive.setScalar(0) }
  return hook(m, key, s => {
    s.uniforms.lkLit = lit; vert(s)
    if (at) { s.uniforms.lkBreath = breath; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float lkBreath;').replace('#include <begin_vertex>', `#include <begin_vertex>
{vec3 b=((modelMatrix*vec4(position,1.)).xyz-vec3(0.,0.,${at[0].toFixed(2)}))/${at[1].toFixed(3)}+vec3(0.,.744,0.);float c=smoothstep(.84,.98,b.y)*smoothstep(.34,.2,abs(b.x));transformed+=normal*(.005*lkBreath*c*smoothstep(1.16,1.05,b.y))+inverse(mat3(modelMatrix))*vec3(0.,${(.0045 * K).toFixed(4)}*lkBreath*c,0.);}`) }
    frag(s, '#include <common>', '#include <common>\n' + VARY + 'uniform float lkLit;' + NOISE + PART)
    const B = at ? `(lkP-vec3(0.,0.,${at[0].toFixed(2)}))/${at[1].toFixed(3)}+vec3(0.,.744,0.)` : 'lkB'
    frag(s, '#include <color_fragment>', `#include <color_fragment>
vec3 lkb=${B};float lkSh=1.,lkAO=1.;
{float neck=smoothstep(.19,.05,length(vec2(lkb.x*.85,(lkb.y-1.10)*1.25)))*smoothstep(1.16,1.12,lkb.y);lkSh-=.72*neck;lkAO-=.34*neck;
 lkAO*=mix(.5,1.,smoothstep(.735,.9,lkb.y));
 lkAO*=1.-.42*smoothstep(.05,.0,abs(abs(lkb.x)-.195))*smoothstep(1.06,.94,lkb.y)*smoothstep(.29,.2,lkb.z);}
lkId=${atlas ? 'int(floor(vMapUv.y*5.)*5.+floor(vMapUv.x*5.)+.5)' : '-1'};float lkN1=1.;
${kind ? WEAVE[kind] : cloth ? `{float w=lkNo(lkb*vec3(420.,420.,420.))*.72+lkNo(lkb*vec3(95.,130.,95.))*.28;diffuseColor.rgb*=1.+(w-.5)*${(cloth * .55).toFixed(3)};}` : ''}
${atlas ? PARTC : ''}`)
    if (cloth || rough != null) frag(s, '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=${rough != null ? rough.toFixed(2) : `mix(roughnessFactor,.88,${cloth.toFixed(2)})`};`)
    if (atlas) { frag(s, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + PARTR); frag(s, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + PARTN) }
    if (kind) frag(s, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + CREASE)
    if (fold) frag(s, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{vec3 q=lkb*vec3(9.,17.,9.)+vec3(lkNo(lkb*7.)*1.6);float h=lkNo(q)*.65+lkNo(q*2.1)*.35;float el=smoothstep(.13,.3,abs(lkb.x))*.8+.35;normal=lkBump(normal,-vViewPosition,h*el,${fold.toFixed(3)});}`)
    if (atlas || kind) s.fragmentShader = s.fragmentShader.replace('void main() {', `vec3 lkSpecOf(vec3 N,vec3 V,vec3 D,float f,vec3 P,float r,float mt,vec3 base){
 vec3 A=normalize(normalize(vec3(-6.35,4.6,19.)-P)+V),B=normalize(normalize(vec3(6.35,4.6,19.)-P)+V),C=normalize(normalize(vec3(0.,8.5,1.2)-P)+V);
 float w=min(1.,r*2.1),g=lkGl(N,A,r)+lkGl(N,B,r)+lkGl(N,C,r)*1.3+(lkGl(N,A,w)+lkGl(N,B,w)+lkGl(N,C,w))*1.3*(1.-mt);vec3 F=mix(vec3(.045+.5*pow(f,4.)),base,mt);${atlas ? 'if(lkId==5||lkId==2||lkId==13)g*=.45;else if(lkId==1)g*=.35;else if(lkId==4)g*=.3;' : ''}return min(F*vec3(1.,.8,.55)*g*${kind ? '.3' : '1.5'},vec3(${kind ? '.2' : '1.1'}));}
void main() {`)
    frag(s, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#define lkSpec(N,V,D,f) lkSpecOf(N,V,D,f,lkP,max(roughnessFactor,.12),metalnessFactor,diffuseColor.rgb)*lkSh
{vec3 N=inverseTransformDirection(normal,viewMatrix),V=normalize(cameraPosition-lkP),L=vec3(0.,8.5,1.2)-lkP;L=normalize(L);
 float a=max(dot(N,L)*.62+.38,0.);a*=a*lkSh${kind ? '*mix(.62,1.12,clamp(N.y*.6+.5,0.,1.))' : ''};
 vec3 G=normalize(vec3(-lkP.x,-3.2,-lkP.z));float g=max(dot(N,G)*.6+.4,0.);g*=g*exp(-max(lkP.y,0.)*.5);
 float f=1.-max(dot(N,V),0.);vec3 R=normalize(vec3(lkP.x*.6+sign(lkP.x)*2.,5.,lkP.z*1.1));float r=f*f*f*max(dot(N,R)*.75+.25,0.);
 vec3 D=diffuseColor.rgb*(1.-.55*metalnessFactor);
 totalEmissiveRadiance+=lkLit*${gain.toFixed(2)}*(D*(vec3(1.,.83,.62)*a*1.12+vec3(.32,.62,.42)*g*.42+vec3(.10,.09,.12))${atlas || kind ? ' + lkSpec(N,V,D,f)' : ''}${kind === 'velvet' ? ' + (D*2.6+.006)*vec3(1.,.82,.72)*f*f*lkN1*.55' : ''}${atlas ? ' + (lkId==1?D*vec3(1.,.30,.16)*smoothstep(.0,.16,a)*smoothstep(.55,.16,a)*.22:vec3(0.))' : ''}
  +(D*1.6+.045)*vec3(1.,.6,.3)*r*1.5${cloth ? `+(D*1.1+.004)*vec3(1.,.9,.78)*f*f*.22*${cloth.toFixed(2)}` : ''});}`)
    frag(s, '#include <opaque_fragment>', 'outgoingLight*=lkAO;\n#include <opaque_fragment>')
  })
}

// ---- 仕上げ(奥のぼかしと同じ1回の処理の中) ----
// アルファ 0 の所(部屋)だけをぼかす。ぼかす時に人の色を拾わないので、輪郭がにじまない
export const FINISH = `uniform sampler2D tDiffuse;uniform vec2 px;uniform float from,to,amount;varying vec2 vUv;
 const vec2 P[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
 float gr(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){vec4 c=texture2D(tDiffuse,vUv);float t=1.-clamp(c.a,0.,1.);
 if(t>.02&&amount>.01){float g=gr(gl_FragCoord.xy)*6.2832,cs=cos(g),sn=sin(g);mat2 M=mat2(cs,sn,-sn,cs);vec3 s=c.rgb*.02;float w=.02;for(int i=0;i<12;i++){vec4 q=texture2D(tDiffuse,vUv+M*P[i]*amount*1.1*px);float k=step(q.a,.04);s+=q.rgb*k;w+=k;}c.rgb=mix(c.rgb,s/w,t);}
 vec2 d=(vUv-vec2(.5,.52))*vec2(1.02,1.12);c.rgb*=1.-.34*smoothstep(.16,.62,dot(d,d)*1.55);
 c.rgb+=c.rgb*(gr(gl_FragCoord.xy)-.5)*.035+(gr(gl_FragCoord.xy+7.)-.5)*.0009;
 gl_FragColor=vec4(c.rgb,1.);}`


// ---- 動かない部屋の使い回し ----
// 席に座っている間は視点が動かないので、壁・カーテン・灯り・椅子(部屋の部分)は毎回同じ絵になる。1度だけ描いてぼかし、その絵を下に敷いて、
// 人・卓・札・チップだけを描く。見回している間、寄っている間、演出の間は、今までどおり全部描く
const ROOM = 1                                        // 部屋の部分だけが入る描画の層
const CLEAN = `uniform sampler2D tDiffuse;uniform vec2 px;uniform float amount;varying vec2 vUv;
 const vec2 P[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
 float gr(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){vec4 c=texture2D(tDiffuse,vUv);float t=1.-clamp(c.a,0.,1.);
 if(t>.02){float g=gr(gl_FragCoord.xy)*6.2832,cs=cos(g),sn=sin(g);mat2 M=mat2(cs,sn,-sn,cs);vec3 s=c.rgb*.02;float w=.02;for(int i=0;i<12;i++){vec4 q=texture2D(tDiffuse,vUv+M*P[i]*amount*1.1*px);float k=step(q.a,.04);s+=q.rgb*k;w+=k;}c.rgb=mix(c.rgb,s/w,t);}
 gl_FragColor=vec4(c.rgb,1.);}`
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
export class RoomPass extends Pass {
  constructor(scene, cam, blur, rest) {
    super(); this.needsSwap = false; Object.assign(this, {scene, cam, blur, rest, key: [], same: 0, ready: false, room: false})
    this.bg = new T.WebGLRenderTarget(2, 2, {type: T.HalfFloatType, depthBuffer: false})
    this.soft = new FullScreenQuad(new T.ShaderMaterial({uniforms: {tDiffuse: {value: null}, px: blur.uniforms.px, amount: blur.uniforms.amount}, vertexShader: VS, fragmentShader: CLEAN, depthTest: false, depthWrite: false, blending: T.NoBlending}))
    this.copy = new FullScreenQuad(new T.ShaderMaterial({uniforms: {tDiffuse: {value: this.bg.texture}}, vertexShader: VS, fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 vUv;void main(){gl_FragColor=texture2D(tDiffuse,vUv);}', depthTest: false, depthWrite: false, blending: T.NoBlending}))
  }
  // root: 会場。部屋の部分(アルファ 0 の印が付く材質)と、灯りのにじみを部屋の層へ移す
  take(root, glow) {
    root.traverse(o => { if (o.isMesh && /^look-/.test(o.material.name)) o.layers.set(ROOM) }); glow?.layers.set(ROOM)
    this.scene.traverse(o => { if (o.isLight) o.layers.enableAll() }); this.cam.layers.enable(ROOM); this.room = true
  }
  again() { this.ready = false; this.same = 0 }
  setSize(w, h) { if (w === this.bg.width && h === this.bg.height) return; this.bg.setSize(w, h); this.again() }
  render(r, write, read) {
    const {scene, cam} = this, old = r.autoClear; let use = false
    if (this.room && this.rest()) {
      const k = [...cam.matrixWorld.elements, ...cam.projectionMatrix.elements, lit.value, this.blur.uniforms.amount.value]; let eq = k.length === this.key.length
      for (let i = 0; eq && i < k.length; i++) if (Math.abs(k[i] - this.key[i]) > 1e-4) eq = false
      if (!eq) { this.key = k; this.again() } else if (++this.same >= 1) use = true
    } else this.again()
    r.autoClear = false
    if (use && !this.ready) {
      const a = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; cam.layers.set(ROOM); r.setRenderTarget(read); r.clear(); r.render(scene, cam); r.shadowMap.needsUpdate = a
      this.soft.material.uniforms.tDiffuse.value = read.texture; r.setRenderTarget(this.bg); this.soft.render(r); this.ready = true
    }
    r.setRenderTarget(read); r.clear()
    if (use) { this.copy.render(r); cam.layers.set(0) } else cam.layers.enable(0)
    r.render(scene, cam); cam.layers.enable(0); cam.layers.enable(ROOM); r.autoClear = old
  }
}
