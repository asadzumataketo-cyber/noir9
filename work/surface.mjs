// Reuse the existing albedo for selective highlights. One shared paper height tile.
import * as T from 'three'
let paper
export function paperFinish(m,back){
 if(!paper){
  const pixels=new Uint8Array(256*256)
  let seed=17
  for(let i=0;i<pixels.length;i++){seed=Math.imul(seed,1664525)+1013904223|0;pixels[i]=seed>>>24}
  paper=new T.DataTexture(pixels,256,256,T.RedFormat)
  paper.generateMipmaps=true;paper.minFilter=T.LinearMipmapLinearFilter;paper.magFilter=T.LinearFilter;paper.needsUpdate=true
 }
 m.bumpMap=paper;m.bumpScale=.00033;m.emissiveIntensity=back?.09:.38
 if(back){
  m.customProgramCacheKey=()=> 'noir-foil-v1'
  m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nfloat foil=smoothstep(.12,.48,diffuseColor.r)*smoothstep(.025,.18,diffuseColor.r-diffuseColor.b);metalnessFactor=.68*foil;roughnessFactor=mix(.58,.27,foil);')}
 }
 return m
}
export function clayFinish(m){
 m.roughness=.68
 m.customProgramCacheKey=()=> 'noir-clay-v1'
 m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat edge=abs(vMapUv.y-.5)*2.;diffuseColor.rgb*=1.-.31*smoothstep(.64,1.,edge);diffuseColor.rgb*=.98+.04*fract(sin(dot(floor(vMapUv*vec2(430.,10.)),vec2(12.99,78.23)))*436.52);')}
 return m
}
