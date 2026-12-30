// ラウンジの人物と椅子の質感。本人の NOIR9-Rig は色が単色の1枚絵なので、材質の名前ごとに、布・ベルベット・革・金属・磁器として作り直す。
// 織り目・しわ・革のしぼは、着席の元の形の位置(m)から計算するので、絵の読み込みは増えず、動いても模様がずれない。
import * as T from 'three'
import { armColor } from '../season/gear.mjs'

// 台帳の色は画面で見る色なので、灯りの下で同じ濃さに見えるよう、布は少し沈め、灯りの赤みを引く
const deep = c => { const x = new T.Color(c); return new T.Color(x.r * .50, x.g * .53, x.b * .58) }
const NOISE = `
varying vec3 vB;
float fH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(fH(i),fH(i+vec3(1,0,0)),f.x),mix(fH(i+vec3(0,1,0)),fH(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(fH(i+vec3(0,0,1)),fH(i+vec3(1,0,1)),f.x),mix(fH(i+vec3(0,1,1)),fH(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 fBump(vec3 N,vec3 pos,float h,float k){vec3 dx=dFdx(pos),dy=dFdy(pos);vec3 a=cross(dy,N),b=cross(N,dx);float d=dot(dx,a);
 vec3 g=sign(d)*(dFdx(h)*a+dFdy(h)*b)*k;return normalize(abs(d)*N-g);}
// 1画素より細かい模様は、ちらつかないように薄める
float fFade(float freq){return 1.-smoothstep(.35,.9,length(fwidth(vB))*freq);}
`
function shade(m, key, { color = '', rough = '', normal = '' }) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
  }
  m.customProgramCacheKey = () => 'fab-' + key
  return m
}
const P = (color, o = {}) => new T.MeshPhysicalMaterial({ color, metalness: 0, specularIntensity: o.clearcoat ? 1 : .55, envMapIntensity: o.clearcoat ? 1.25 : .7, ...o })
// 布は、磨いた絹のように光がすべる面にする(本人 2026-12-30「もっとツルツルに」)。しわは形(tailor.py)の浅い折り目だけで、質感では荒らさない
const SILK = { roughness: .44, envMapIntensity: .62, specularIntensity: .5 }

const CLOTH = {
  // 絹をまぜた細い綾織り。斜めの筋は、寄った時だけ見える
  wool: c => shade(P(deep(c), { ...SILK, sheen: .4, sheenRoughness: .35, sheenColor: tint(c, .7, .004) }), 'wool', {
    color: `{float s=abs(fract((vB.x+vB.y*.9+vB.z*.5)*620.)-.5)*2.;diffuseColor.rgb*=1.+(s-.5)*.30*fFade(620.);}` }),
  velvet: c => shade(P(new T.Color(c).multiplyScalar(.30), { roughness: .46, specularIntensity: .7, envMapIntensity: .75, sheen: .7, sheenRoughness: .22, sheenColor: tint(c, .8, .004) }), 'velvet', {}),
  tweed: c => shade(P(deep(c), { roughness: .5, envMapIntensity: .55, sheen: .3, sheenRoughness: .4, sheenColor: tint(c, .5, 0) }), 'tweed', {
    color: `{float z=abs(fract(vB.x*70.)-.5)*2.;float s=step(.5,fract((vB.y+vB.z*.6)*190.+z*1.6));diffuseColor.rgb*=mix(1.,.74+.52*s,fFade(150.));}` }),
  stripe: c => shade(P(deep(c), { ...SILK, sheen: .4, sheenRoughness: .4, sheenColor: tint(c, .5, .015) }), 'stripe', {
    color: `{float s=abs(fract(vB.x*46.+.5)-.5)/46.;float w=max(fwidth(vB.x),.0004);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.52,.46),(1.-smoothstep(.0003,.0003+w,s))*.62);}` }),
  leather: c => LEATHER(c, 1),
  cotton: c => shade(P(c, { roughness: .6, clearcoat: .2, clearcoatRoughness: .4, sheen: .3, sheenRoughness: .6, sheenColor: tint(c, .4, .02) }), 'cotton', {}),
}
function tint(c, k, add) { const x = new T.Color(c); return new T.Color(x.r * k + add, x.g * k + add, x.b * k + add) }
// エナメル革: しぼを消し、映り込みがそのまま見えるまで磨く
export const LEATHER = (c, fold = 0, o = {}) => shade(P(c, { roughness: .34, clearcoat: 1, clearcoatRoughness: .07, ...o }), 'leather' + fold, {})
export const FELT = c => shade(P(c, { roughness: .97, sheen: .5, sheenRoughness: .8, sheenColor: tint(c, .6, .01) }), 'felt', { color: `diffuseColor.rgb*=.50+.30*fN(vB*2400.)+.22*fN(vB*170.);` })
export const METAL = (c, r = .2) => new T.MeshStandardMaterial({ color: c, metalness: 1, roughness: r, envMapIntensity: 1.5 })

// Rig の材質の名前 → 質感。仮面・手袋・靴は、漆を何層も塗って磨いた面
const LACQUER = (c, o = {}) => P(c, { roughness: .26, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1.35, ...o })
const PART = {
  Champagne: () => METAL('#e0a550', .17), 'Pale gold': () => METAL('#f3d08a', .14), 'Antique bronze': () => METAL('#c98a4a', .2),
  'Black enamel': () => LACQUER('#07080b'),
  Satin: () => P('#0b0b0f', { roughness: .30, clearcoat: .8, clearcoatRoughness: .16, envMapIntensity: 1.2 }),
  Cotton: () => shade(P('#ece7dc', { roughness: .55, clearcoat: .25, clearcoatRoughness: .35 }), 'shirt', { color: `{float pl=abs(fract(vB.x*70.+.5)-.5)*2.;diffuseColor.rgb*=mix(1.,.80+.24*smoothstep(.0,.35,pl),(1.-smoothstep(.040,.046,abs(vB.x)))*fFade(70.));}` }),
  Cuff: () => LEATHER('#0c0d10', 0, { roughness: .3 }), Kidskin: () => LEATHER('#0b0c0f', 0, { roughness: .32, clearcoatRoughness: .1 }),
  // ズボン: 上着の黒になじむ炭色。中央の折り目(tailor.py)に光の筋が通る
  Graphite: () => shade(P('#0f1013', { ...SILK, roughness: .62, sheen: .25, sheenRoughness: .5, sheenColor: new T.Color(.02, .02, .023) }), 'trouser', {
    color: `{float s=abs(fract((vB.x+vB.z*.6+vB.y)*520.)-.5)*2.;diffuseColor.rgb*=1.+(s-.5)*.26*fFade(520.);}` }),
  Umber: () => P('#8a5a40', { roughness: .42, clearcoat: .5, clearcoatRoughness: .25 }),
  Espresso: () => LACQUER('#4a2110', { roughness: .3 }), Jet: () => LACQUER('#08090d', { metalness: .3, roughness: .2 }),
  Oxblood: () => LACQUER('#7d0c16', { metalness: .25, roughness: .22 }), Garnet: () => P('#8f0c1a', { roughness: .06, clearcoat: 1, emissive: '#3a0006' }),
  Porcelain: () => LACQUER('#ece6d8', { roughness: .34 }),
}
const ONE = new Set(['Graphite', 'Cuff', 'Kidskin', 'Cotton'])   // 閉じた形なので、表だけ描けばよい物
const made = new Map(), once = (k, f) => { if (!made.has(k)) { const m = f(); m.name = k; made.set(k, m) } return made.get(k) }

// 衣装の台帳から布の種類を決める
export function clothKind(id = '', look = {}) {
  if (look.pattern === 'stripe') return 'stripe'
  if (/leather/.test(id)) return 'leather'
  if (/tweed/.test(id)) return 'tweed'
  if (/velvet|smoking|royal-noir|crown/.test(id)) return 'velvet'
  return 'wool'
}
// 人物の部品すべてを、作り直した質感に替える
// gear: 手袋と袖口の報酬。左右で違う手袋もある(色は卓と同じ season/gear.mjs)
const hex = c => { const x = new T.Color(c); return `vec3(${[x.r, x.g, x.b].map(v => v.toFixed(4))})` }
function gearPart(n, g, hand) {
  if (n === 'Kidskin' && hand) {
    const [l, r] = ['L', 'R'].map(s => armColor(n, s, g)); if (!l && !r) return
    return once('Kidskin' + l + r, () => shade(P('#ffffff', { roughness: .34, clearcoat: 1, clearcoatRoughness: .08 }), 'glove' + l + r, { color: `diffuseColor.rgb*=(vB.x>0.?${hex(l || '#0f1013')}:${hex(r || '#0f1013')});` }))
  }
  const c = n === 'Cotton' && armColor(n, 'R', g); if (!c) return
  return once('Cotton' + c, () => shade(P('#d9d2c4', { roughness: .9 }), 'shirt' + c, { color: `if(vB.z>.2)diffuseColor.rgb=${hex(c)};` }))
}
export function dress(root, cloth, color, tank, gear = {}) {
  const kind = tank ? 'cotton' : cloth, dye = once('Dye_' + kind + color, () => CLOTH[kind](color))
  root.traverse(o => {
    if (!o.isMesh) return
    const n = o.userData.mat ??= o.material.name
    const m = n.startsWith('Dye') ? dye : gearPart(n, gear, o.parent?.name === 'Hands') || PART[n] && once(n, () => Object.assign(PART[n](), ONE.has(n) ? {} : { side: T.DoubleSide })); if (m) o.material = m   // 左右で裏返しに作られた部品(片方のえり・耳)も見えるように、両面を描く
  })
}
// 革のボタン留め(ひし形のふくらみ): 1ます分の傾きと溝の暗さを小さな表に計算しておき、画素では表を1回引くだけにする。
// 式と寸法は armchair.py の tuft / back / arm と同じ。形の面の向きで光らせると折り目がぎざぎざになるので、傾きは必ずこの表から取る
function tuftMap(n = 256) {
  const f = (a, b) => { const s = q => Math.sqrt(Math.sin(Math.PI * q) ** 2 + .012) - .1, m = Math.max(s(a) * s(b), 0), r = (a - Math.round(a)) ** 2 + (b - Math.round(b)) ** 2, dip = Math.exp(-r / .0169); return [Math.sqrt(m + .02) - .141 - .45 * dip, Math.min(1, Math.max(0, .36 + .72 * m ** .3)) * (1 - .45 * dip)] }
  const d = new Uint16Array(n * n * 4), h = T.DataUtils.toHalfFloat, e = .004
  for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i += 4) { const a = (k + .5) / n, b = (j + .5) / n; d[i] = h((f(a + e, b)[0] - f(a - e, b)[0]) / e / 2); d[i + 1] = h((f(a, b + e)[0] - f(a, b - e)[0]) / e / 2); d[i + 2] = h(f(a, b)[1]); d[i + 3] = h(1) }
  const t = new T.DataTexture(d, n, n, T.RGBAFormat, T.HalfFloatType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t
}
const tufted = m => {
  const map = { value: tuftMap() }
  m.onBeforeCompile = s => {
    s.uniforms.tMap = map
    // vT: 面の上の座標(ひし形の数で)、vE: 端での薄まり×高さ、vU / vV: 面の上の2つの向き(1ひし形あたり)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;varying vec3 vE,vU,vV;').replace('#include <begin_vertex>', `#include <begin_vertex>
{vec3 p=position*1.5;vec2 c,d;vec3 U,V;float e=0.,k=0.;float part=color.a;c=d=vec2(1.);U=V=vec3(0.);
 if(part<.25){float v=.5,h=.4;for(int i=0;i<4;i++){h=.335+.075*smoothstep(.25,.9,v);float u=clamp(p.x/h,-1.,1.);v=clamp((p.y-.46)/(.9-.075*pow(abs(u)+1e-4,2.2)),0.,1.);}
  e=(1.-smoothstep(.84,1.,abs(p.x)/h))*(1.-smoothstep(.9,1.,v));c=vec2(p.x,p.y-.72);d=vec2(.135,.17);U=vec3(1.,0.,0.);V=vec3(0.,1.,0.);k=.030;}
 else if(part<.75){float x=abs(p.x),S=p.y-.38;V=vec3(0.,1.,0.);if(p.y>.655||x>.36){float t=atan(p.y-.655,x-.403);S=.2754+.073*(3.14159265-t);V=vec3(sin(t)*sign(p.x),-cos(t),0.);}
  e=(1.-smoothstep(.285,.325,p.z))*smoothstep(0.,.05,S)*(1.-smoothstep(.483,.542,S));c=vec2(p.z+.03,S-.24);d=vec2(.125,.150);U=vec3(0.,0.,1.);k=.020;}
 vT=c/d;vE=vec3(e,part<.75?1.:0.,0.);vU=normalMatrix*U*k*e/d.x;vV=normalMatrix*V*k*e/d.y;}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMap;varying vec2 vT;varying vec3 vE,vU,vV;')
      .replace('#include <color_fragment>', 'vec3 tu=texture2D(tMap,vec2(vT.x+vT.y,vT.x-vT.y)).xyz;diffuseColor.rgb*=vColor.rgb*(1.-(1.-tu.z)*vE.x);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(vE.y>.5){vec3 g=(tu.x+tu.y)*vU+(tu.x-tu.y)*vV;normal=normalize(normal-g+dot(g,normal)*normal);}')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=normal;')
  }
  m.customProgramCacheKey = () => 'tuft'; return m
}
export function chairStyle(root) {
  root.traverse(o => {
    if (!o.isMesh) return
    const n = o.material.name
    o.material = n === 'Leather' ? Object.assign(tufted(P('#04271a', { vertexColors: true, roughness: .36, clearcoat: 1, clearcoatRoughness: .09, envMapIntensity: 1.1 })), { name: n }) : n === 'Brass' ? METAL('#d29a48', .18) : LACQUER('#0d0806')
    o.renderOrder = 1   // 人のあとに描く(人に隠れる所の革を、描かずに済む)
    o.castShadow = o.receiveShadow = true
  })
}
