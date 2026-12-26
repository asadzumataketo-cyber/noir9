// ラウンジの人物と椅子の質感。本人の NOIR9-Rig は色が単色の1枚絵なので、材質の名前ごとに、布・ベルベット・革・金属・磁器として作り直す。
// 織り目・しわ・革のしぼは、着席の元の形の位置(m)から計算するので、絵の読み込みは増えず、動いても模様がずれない。
import * as T from 'three'
import { armColor } from '../season/gear.mjs'

// 台帳の色は画面で見る色なので、灯りの下で同じ濃さに見えるよう、布は少し沈め、灯りの赤みを引く
const deep = c => { const x = new T.Color(c); return new T.Color(x.r * .62, x.g * .68, x.b * .78) }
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
// 服の折りじわ: 腕と脇に寄る細長いしわを、向きを変えて2重に
const FOLD = `{vec3 q=vB*vec3(8.,20.,11.)+fN(vB*6.)*2.4;float a=smoothstep(.12,.24,abs(vB.x));float h=(fN(q)*.7+fN(q*2.3+7.)*.3)*mix(.35,1.,a);normal=fBump(normal,-vViewPosition,h,.032);}`

const CLOTH = {
  wool: c => shade(P(deep(c), { roughness: .92, sheen: .35, sheenRoughness: .42, sheenColor: tint(c, .5, .012) }), 'wool', {
    color: `{float k=fFade(900.),j=fFade(300.);diffuseColor.rgb*=1.+(fN(vB*vec3(900.,900.,900.))-.5)*.7*k+(fN(vB*vec3(260.,420.,260.))-.5)*.35*j;}`,
    normal: FOLD + `{float h=fN(vB*640.);normal=fBump(normal,-vViewPosition,h,.00055*fFade(640.));}` }),
  velvet: c => shade(P(new T.Color(c).multiplyScalar(.30), { roughness: 1, specularIntensity: .12, envMapIntensity: .35, sheen: 1, sheenRoughness: .38, sheenColor: tint(c, .85, .006) }), 'velvet', {
    color: `{float n=fN(vB*vec3(24.,15.,24.)+fN(vB*9.)*2.);diffuseColor.rgb*=.5+.9*n;}`,
    normal: FOLD.replace('.045', '.022') + `{float h=fN(vB*vec3(30.,18.,30.));normal=fBump(normal,-vViewPosition,h,.0025);}` }),
  tweed: c => shade(P(deep(c), { roughness: .96, sheen: .5, sheenRoughness: .7, sheenColor: tint(c, .5, .03) }), 'tweed', {
    color: `{float z=abs(fract(vB.x*70.)-.5)*2.;float s=step(.5,fract((vB.y+vB.z*.6)*190.+z*1.6));diffuseColor.rgb*=mix(1.,.62+.76*s,fFade(150.))*(.8+.4*fN(vB*330.));diffuseColor.rgb+=step(.965,fN(vB*520.))*vec3(.10,.07,.04)*fFade(260.);}`, normal: FOLD }),
  stripe: c => shade(P(deep(c), { roughness: .9, sheen: .5, sheenRoughness: .55, sheenColor: tint(c, .4, .012) }), 'stripe', {
    color: `{float s=abs(fract(vB.x*46.+.5)-.5)/46.;float w=max(fwidth(vB.x),.0004);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.41,.38),(1.-smoothstep(.0002,.0002+w,s))*.42*step(.35,fN(vB*vec3(1.,1500.,1500.))+.2));}`, normal: FOLD }),
  leather: c => LEATHER(c, 1),
  cotton: c => shade(P(c, { roughness: .93, sheen: .3, sheenRoughness: .6, sheenColor: tint(c, .4, .02) }), 'cotton', {
    color: `{float r=sin(vB.x*1500.);diffuseColor.rgb*=1.+r*.05*fFade(480.)+(fN(vB*500.)-.5)*.14*fFade(500.);}`, normal: FOLD }),
}
function tint(c, k, add) { const x = new T.Color(c); return new T.Color(x.r * k + add, x.g * k + add, x.b * k + add) }
// 革: しぼ(細かい網目)と、使い込んだ所だけ少しつやが出るむら
export const LEATHER = (c, fold = 0, o = {}) => shade(P(c, { roughness: .5, clearcoat: .12, clearcoatRoughness: .5, ...o }), 'leather' + fold, {
  color: `diffuseColor.rgb*=.78+.44*fN(vB*vec3(26.,19.,26.));`,
  rough: `roughnessFactor=clamp(roughnessFactor+(fN(vB*38.)-.5)*.26,.3,1.);`,
  normal: (fold ? FOLD : '') + `{float h=fN(vB*340.)*.6+fN(vB*620.)*.4;normal=fBump(normal,-vViewPosition,h,.0011*fFade(520.));}` })
export const FELT = c => shade(P(c, { roughness: .97, sheen: .5, sheenRoughness: .8, sheenColor: tint(c, .6, .01) }), 'felt', { color: `diffuseColor.rgb*=.72+.36*fN(vB*2400.)+.22*fN(vB*170.);` })
export const METAL = (c, r = .3) => shade(new T.MeshStandardMaterial({ color: c, metalness: 1, roughness: r, envMapIntensity: 1.7 }), 'metal', { rough: `roughnessFactor=clamp(roughnessFactor+(fN(vB*90.)-.5)*.22+(fN(vB*vec3(700.,60.,700.))-.5)*.1,.12,1.);` })

// Rig の材質の名前 → 質感
const PART = {
  Champagne: () => METAL('#d79a45', .27), 'Pale gold': () => METAL('#f0cd86', .24), 'Antique bronze': () => METAL('#a8683a', .34),
  'Black enamel': () => P('#0a0c10', { roughness: .24, clearcoat: 1, clearcoatRoughness: .12 }),
  Satin: () => shade(P('#0b0b0e', { roughness: .42, sheen: .5, sheenRoughness: .3, sheenColor: new T.Color(.05, .05, .06) }), 'satin', { rough: `roughnessFactor+=(fN(vB*vec3(500.,30.,500.))-.5)*.16;` }),
  Cotton: () => shade(P('#d9d2c4', { roughness: .9 }), 'shirt', { color: `{float d=length(fwidth(vB));float pl=abs(fract(vB.x*95.+.5)-.5)*2.;diffuseColor.rgb*=mix(1.,.80+.22*pl,(1.-smoothstep(.09,.11,abs(vB.x)))*(1.-smoothstep(.002,.006,d)));}` }),
  Cuff: () => LEATHER('#121317', 0, { roughness: .6 }), Kidskin: () => LEATHER('#0f1013', 0, { roughness: .46 }),
  // ズボン: 上着の黒や茶になじむ、落ち着いた炭色。細かい綾織りで、しわは形(tailor.py)に任せる
  Graphite: () => shade(P('#1b1c1e', { roughness: .95, envMapIntensity: 1.5, sheen: .25, sheenRoughness: .6, sheenColor: new T.Color(.05, .047, .042) }), 'trouser', {
    color: `{float s=abs(fract((vB.x+vB.z*.6+vB.y)*420.)-.5)*2.;diffuseColor.rgb*=1.+(s-.5)*.34*fFade(420.);}` }),
  Umber: () => shade(P('#8a5a40', { roughness: .56, sheen: .35, sheenRoughness: .5, sheenColor: new T.Color(.20, .06, .03) }), 'skin', { color: `diffuseColor.rgb*=.9+.2*fN(vB*45.);`, normal: `{float h=fN(vB*520.);normal=fBump(normal,-vViewPosition,h,.0004*fFade(520.));}` }),
  // 仮面: 漆、磁器、磨いた革
  Espresso: () => shade(P('#3a2013', { roughness: .4, clearcoat: .75, clearcoatRoughness: .22 }), 'horse', { color: `{float g=fN(vB*vec3(60.,14.,26.)+fN(vB*8.)*2.5);diffuseColor.rgb*=.55+.8*g;}`, rough: `roughnessFactor+=(fN(vB*50.)-.5)*.2;` }),
  Jet: () => shade(P('#0b0d12', { metalness: .35, roughness: .34, clearcoat: .9, clearcoatRoughness: .18 }), 'jet', { rough: `roughnessFactor+=(fN(vB*70.)-.5)*.2;` }),
  Oxblood: () => shade(P('#5c0b12', { metalness: .2, roughness: .36, clearcoat: .85, clearcoatRoughness: .2 }), 'ox', { color: `diffuseColor.rgb*=.75+.5*fN(vB*vec3(24.,18.,24.));` }),
  Garnet: () => P('#7a0a16', { roughness: .1, clearcoat: 1, emissive: '#2a0004' }),
  Porcelain: () => shade(P('#d8ceb9', { roughness: .46, clearcoat: .45, clearcoatRoughness: .3 }), 'porcelain', { color: `{float n=fN(vB*30.)*.6+fN(vB*75.)*.4;float v=1.-smoothstep(0.,.022,abs(n-.5));diffuseColor.rgb*=(1.-.16*v)*(.9+.16*fN(vB*11.));}` }),
}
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
    return once('Kidskin' + l + r, () => shade(P('#ffffff', { roughness: .5, clearcoat: .1, clearcoatRoughness: .5 }), 'glove' + l + r, { color: `diffuseColor.rgb*=(vB.x>0.?${hex(l || '#0f1013')}:${hex(r || '#0f1013')})*(.78+.44*fN(vB*vec3(26.,19.,26.)));`, normal: `{float h=fN(vB*340.)*.6+fN(vB*620.)*.4;normal=fBump(normal,-vViewPosition,h,.0011*fFade(520.));}` }))
  }
  const c = n === 'Cotton' && armColor(n, 'R', g); if (!c) return
  return once('Cotton' + c, () => shade(P('#d9d2c4', { roughness: .9 }), 'shirt' + c, { color: `if(vB.z>.2)diffuseColor.rgb=${hex(c)};` }))
}
export function dress(root, cloth, color, tank, gear = {}) {
  const kind = tank ? 'cotton' : cloth, dye = once('Dye_' + kind + color, () => CLOTH[kind](color))
  root.traverse(o => {
    if (!o.isMesh) return
    const n = o.userData.mat ??= o.material.name
    const m = n.startsWith('Dye') ? dye : gearPart(n, gear, o.parent?.name === 'Hands') || PART[n] && once(n, PART[n]); if (m) o.material = m
  })
}
export function chairStyle(root) {
  root.traverse(o => {
    if (!o.isMesh) return
    const n = o.material.name
    o.material = n === 'Leather' ? Object.assign(LEATHER('#092318', 0, { vertexColors: true, roughness: .5, clearcoat: .16, clearcoatRoughness: .46, envMapIntensity: .95 }), { name: n }) : n === 'Brass' ? METAL('#b9873f', .32) : P('#1d0f08', { roughness: .35, clearcoat: .6 })
    o.castShadow = o.receiveShadow = true
  })
}
