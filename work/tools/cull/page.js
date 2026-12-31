import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {moveChairs} from '/home/claude/noir9/work/seats.mjs'
import {clearDeco} from '/home/claude/noir9/work/look.mjs'
import {TABLE_W} from '/home/claude/noir9/work/spots.mjs'
window.go=async()=>{
 const K=6.1/1.92,W=2400,H=1800,r=new T.WebGLRenderer();r.setSize(W,H);const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,W/H,.1,100)
 const g=await new Promise((a,b)=>new GLTFLoader().load('/noir-club.glb',a,null,b)),root=g.scene
 const ms=[];root.traverse(o=>{if(o.isMesh){o.userData.src=o.geometry.index.array.slice();ms.push(o)}})
 moveChairs(root);root.scale.setScalar(K);root.position.y=-1.103*K;scene.add(root);root.updateMatrixWorld(true)
 // 元の三角形の番号を、頂点を増やした図形に焼き込む
 let id=1;const info=[],mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,side:T.DoubleSide,vertexShader:'precision highp float;in vec3 position;in vec4 c;uniform mat4 modelViewMatrix,projectionMatrix;flat out vec4 v;void main(){v=c;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'precision highp float;flat in vec4 v;out vec4 o;void main(){o=v;}'})
 const cut=clearDecoIdx(root)
 for(const o of ms){const ix=o.userData.src,p=o.geometry.attributes.position,n=ix.length/3,P=new Float32Array(n*9),C=new Uint8Array(n*12);for(let t=0;t<n;t++,id++){for(let c=0;c<3;c++){const i=ix[t*3+c],k=t*9+c*3;if(!o.userData.dead?.[t]){P[k]=p.getX(i);P[k+1]=p.getY(i);P[k+2]=p.getZ(i)}const q=(t*3+c)*4;C[q]=id&255;C[q+1]=id>>8&255;C[q+2]=id>>16&255;C[q+3]=255}}
  const h=new T.BufferGeometry();h.setAttribute('position',new T.BufferAttribute(P,3));h.setAttribute('c',new T.BufferAttribute(C,4,true));info.push({name:o.material.name,start:id-n,n});o.geometry=h;o.material=mat;o.frustumCulled=false}
 const seen=new Uint8Array(id),rt=new T.WebGLRenderTarget(W,H),px=new Uint8Array(W*H*4),d0=5.75,z0=1.94,w0=6.16*1.22
 cam.fov=2*Math.atan(w0*1.04/(cam.aspect*d0))*180/Math.PI;cam.updateProjectionMatrix();let views=0,hist=[]
 const shot=(pit,fx,fz,yaw,lp)=>{const L=Math.hypot(fx,fz),d=d0*(1-.05*Math.min(1,L/.6));cam.position.set(fx,d*Math.sin(pit),z0+fz+d*Math.cos(pit));cam.lookAt(fx,0,z0+fz);cam.setViewOffset(W,H,0,-H*.07,W,H);cam.rotateOnWorldAxis(new T.Vector3(0,1,0),yaw);cam.rotateX(lp);cam.updateMatrixWorld()
  r.setRenderTarget(rt);r.setClearColor(0,0);r.clear();r.render(scene,cam);r.readRenderTargetPixels(rt,0,0,W,H,px);let a=0;for(let i=0;i<px.length;i+=4){const k=px[i]|px[i+1]<<8|px[i+2]<<16;if(!seen[k]){seen[k]=1;a++}}views++;hist.push(a)}
 for(const [pit,fx,fz] of [[.28,0,0],[.391,0,0],[.33,0,0],[.21,0,-.3],[.25,0,-.85],[.28,.55,0],[.28,-.55,0],[.28,0,-.55]])for(let y=-3;y<=3;y++)for(const lp of [0,-.32,.38])shot(pit,fx,fz,y*.35,lp)
 // 1つ隣まで残す(同じ場所の頂点を共有する三角形)
 const keep=[];let tot=0,kept=0;const out=[];ms.forEach((o,m)=>{const {start,n,name}=info[m],ix=o.userData.src,vis=new Uint8Array(o.userData.nv);let s0=0;for(let t=0;t<n;t++)if(seen[start+t]){s0++;for(let c=0;c<3;c++)vis[ix[t*3+c]]=1}
  const k=[];for(let t=0;t<n;t++)if(!o.userData.dead?.[t]&&(vis[ix[t*3]]||vis[ix[t*3+1]]||vis[ix[t*3+2]]))k.push(t);tot+=n;kept+=k.length;out.push({name,n,seen:s0,keep:k})})
 return {views,hist:hist.join(),tot,kept,out}
 function clearDecoIdx(root){ // 飾りのチップと左手前の山(ゲームの中で消している三角形)も、初めから外す
  for(const o of ms){o.userData.nv=o.geometry.attributes.position.count;const src=o.userData.src,g2=o.geometry;const key=(a,b,c)=>a+'_'+b+'_'+c;o.geometry.setIndex([...src]);o.userData.key=key}
  clearDeco(root);const w=new T.Vector3();let c0=0
  for(const o of ms){const left=new Set(),a=o.geometry.index.array;for(let i=0;i<a.length;i+=3)left.add(o.userData.key(a[i],a[i+1],a[i+2]));const s=o.userData.src,n=s.length/3,dead=new Uint8Array(n),p=o.geometry.attributes.position
   for(let t=0;t<n;t++){if(!left.has(o.userData.key(s[t*3],s[t*3+1],s[t*3+2])))dead[t]=1;if(dead[t])c0++}o.userData.dead=dead}
  return c0}
}
