import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {simple} from './fx.mjs'
import {renderScale,onQuality,asset,level} from './mobile.mjs'
let room,mask,suit,look=0,renderer,angle=0,wake=0
export function react(x=0){look=x;wake=performance.now()}
export function pose(){return {look,wake}}
export function roomAngle(v){angle=[0,-.11,.12][v]}
function canvasTex(w,h,fn,srgb=true){let c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'));let t=new T.CanvasTexture(c);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
function buildRoom(scene){
 const TZ=5,AP=12,FLOOR=-3.2,CEIL=10.2,H=CEIL-FLOOR,S=2*AP*Math.tan(Math.PI/8)
 const ebony=canvasTex(512,512,c=>{c.fillStyle='#1b130e';c.fillRect(0,0,512,512)
 for(let i=0;i<500;i++){c.strokeStyle=Math.random()<.5?'rgba(0,0,0,.25)':'rgba(120,80,50,.12)';c.lineWidth=.5+Math.random()*1.5;let x=Math.random()*512;c.beginPath();c.moveTo(x,0);c.bezierCurveTo(x+4,170,x-4,340,x+2,512);c.stroke()}
 for(let x=0;x<512;x+=64){c.fillStyle='#070403';c.fillRect(x,0,6,512);c.fillStyle='rgba(200,150,90,.18)';c.fillRect(x+6,0,2,512)}})
 ebony.wrapS=ebony.wrapT=T.RepeatWrapping;ebony.repeat.set(S/4,1)
 const panel=new T.MeshStandardMaterial({map:ebony,roughness:.42,metalness:.05}),brass=new T.MeshStandardMaterial({color:0xc99a52,roughness:.28,metalness:.85})
 const night=canvasTex(512,320,c=>{let g=c.createLinearGradient(0,0,0,320);g.addColorStop(0,'#05081a');g.addColorStop(.6,'#101a3a');g.addColorStop(1,'#2a1622');c.fillStyle=g;c.fillRect(0,0,512,320)
 for(let x=0;x<512;){let w=18+Math.random()*46,h=60+Math.random()*190;c.fillStyle='#04050c';c.fillRect(x,320-h,w,h)
 for(let y=320-h+6;y<316;y+=9)for(let xx=x+4;xx<x+w-4;xx+=7)if(Math.random()<.35){c.fillStyle=Math.random()<.75?'#ffcf7a':'#a9cfff';c.fillRect(xx,y,3,4)}x+=w+2}
 c.globalCompositeOperation='lighter';for(let i=0;i<40;i++){let x=Math.random()*512,y=140+Math.random()*180,r=6+Math.random()*16,gr=c.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,Math.random()<.7?'rgba(255,190,110,.45)':'rgba(150,190,255,.4)');gr.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=gr;c.fillRect(x-r,y-r,2*r,2*r)}})
 const emblem=canvasTex(512,512,c=>{c.translate(256,256);let oct=(r)=>{c.beginPath();for(let i=0;i<8;i++){let a=Math.PI/8+i*Math.PI/4;c[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}c.closePath()}
 oct(250);c.fillStyle='#0b0a0c';c.fill();c.lineWidth=14;c.strokeStyle='#d6a85a';c.stroke();oct(222);c.lineWidth=3;c.stroke()
 c.fillStyle='#e2b766';c.textAlign='center';c.font='200px Georgia';c.fillText('♠',0,40);c.font='600 54px Georgia';c.fillText('N O I R',0,150)})
 const room=new T.Group();room.position.z=TZ;scene.add(room)
 for(let i=0;i<8;i++){
 let a=i*Math.PI/4,w=new T.Group();w.rotation.y=a;room.add(w)   // i=0: 正面(奥)の壁、1と7・3と5: 斜めの壁
 let wall=new T.Mesh(new T.PlaneGeometry(S,H),panel);wall.position.set(0,FLOOR+H/2,-AP);w.add(wall)
 for(let y of [FLOOR+.25,CEIL-.35,FLOOR+H*.18]){let b=new T.Mesh(new T.BoxGeometry(S,.12,.12),brass);b.position.set(0,y,-AP+.06);w.add(b)}
 let post=new T.Mesh(new T.CylinderGeometry(.09,.09,H,12),brass);post.position.set(S/2,FLOOR+H/2,-AP+.1);w.add(post)
 if(i%2){let pw=S*.62,ph=H*.42,p=new T.Mesh(new T.PlaneGeometry(pw,ph),new T.MeshBasicMaterial({map:night}));p.position.set(0,FLOOR+H*.52,-AP+.05);w.add(p)
 for(let [bw,bh,x,y] of [[pw+.24,.12,0,ph/2],[pw+.24,.12,0,-ph/2],[.12,ph,pw/2,0],[.12,ph,-pw/2,0]]){let f=new T.Mesh(new T.BoxGeometry(bw,bh,.14),brass);f.position.set(x,FLOOR+H*.52+y,-AP+.08);w.add(f)}}
 if(i===0){let e=new T.Mesh(new T.PlaneGeometry(6.2,6.2),new T.MeshStandardMaterial({map:emblem,transparent:true,roughness:.35,metalness:.5,emissive:0xffffff,emissiveMap:emblem,emissiveIntensity:.25}));e.position.set(0,4.4,-AP+.12);w.add(e)}
 }
 let floor=new T.Mesh(new T.CircleGeometry(AP/Math.cos(Math.PI/8),8),new T.MeshStandardMaterial({color:0x140c0c,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.rotation.z=Math.PI/8;floor.position.y=FLOOR;room.add(floor)
 let ceil=new T.Mesh(new T.CircleGeometry(AP/Math.cos(Math.PI/8),8),new T.MeshStandardMaterial({color:0x0d0a0b,roughness:.8}));ceil.rotation.x=Math.PI/2;ceil.rotation.z=Math.PI/8;ceil.position.y=CEIL;room.add(ceil)
 // 3段の吊照明: 真鍮の輪と、暖色に光るガラスの帯
 const glass=new T.MeshBasicMaterial({color:new T.Color(0xffc77a).multiplyScalar(1.4),transparent:true,opacity:.85,side:T.DoubleSide})
 ;[[3.9,7.6],[3.1,7.15],[2.3,6.7]].forEach(([rr,y])=>{let ring=new T.Mesh(new T.TorusGeometry(rr,.08,10,64),brass);ring.rotation.x=Math.PI/2;ring.position.y=y+.25;room.add(ring)
 let band=new T.Mesh(new T.CylinderGeometry(rr,rr,.45,64,1,true),glass);band.position.y=y;room.add(band)})
 let rod=new T.Mesh(new T.CylinderGeometry(.06,.06,CEIL-8,8),brass);rod.position.y=(CEIL+8)/2;room.add(rod)
 let glow=new T.PointLight(0xffc988,60,0,1.6);glow.position.set(0,6.8,0);room.add(glow)
}
export function hall(){
 const main=document.querySelector('main')
 try{
 renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'})
 const canvas=renderer.domElement;canvas.id='hall';main.prepend(canvas)
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.1,70)
 scene.background=new T.Color(0x100a13)
 scene.add(new T.HemisphereLight(0xffefdb,0xb48594,1.6))
 function light(x,y,z,c,p){let o=new T.PointLight(c,p);o.position.set(x,y,z);scene.add(o);return o}
 light(-3,6,4,0xffd9a2,110);light(3,4,3,0xadc9ff,68);light(0,6,-1,0xffa03d,96)
 for(let f of [-1,1])light(f*3.9,4,-.4,0xff7919,52)
 let key=new T.DirectionalLight(0xffddae,2.15);key.position.set(1,4,6);scene.add(key)
 // 会場(設計図 Noir-A01): 内法7.2mの八角形の部屋。黒檀調パネルと真鍮の見切り、斜め4面に夜景パネル、
 // 正面壁にスペードとNOIRの紋章、円卓の上に3段の吊照明。ジャッカルのディーラーは円卓の奥に立つ。
 // 寸法はジャッカルの大きさに合わせた比率(円卓の中心 TZ、壁までの内法 AP)。
 buildRoom(scene)
 let last=-Infinity,oldMode,oldAspect,breathe=0
 function resize(){let w=main.clientWidth,h=main.clientHeight;let k=Math.min(1.6,renderScale(simple));renderer.setSize(Math.min(1750,w*k),Math.min(1250,h*k),false);camera.aspect=w/h;oldMode=null}
 new ResizeObserver(resize).observe(main);resize();onQuality(resize)
 const lobby=document.getElementById('home'),gallery=document.getElementById('gallery')
 function loop(now){
 requestAnimationFrame(loop)
 if(!room||document.hidden)return
 let playing=!lobby||lobby.hidden&&gallery.hidden,wide=camera.aspect>1,mode=playing?1:0
 if(playing&&main.classList.contains('venue'))return   // 対戦中は卓の側で会場とディーラーを描く
 if(!playing&&lobby?.classList.contains('studio')&&!lobby.hidden)return   // 新しいホームは会場の絵を背景にするので、ロビーの3Dは描かない
 // 画質「低」で遊んでいる間: 誰かが動いてディーラーが顔を向ける約2.6秒だけ描く。あとは止めた絵のまま(卓のほかに毎秒20回描き続けていた)
 let still=playing&&level()==='low';if(still&&oldMode===mode&&camera.aspect===oldAspect&&now-wake>2700)return
 if(oldMode===mode&&(simple&&now-last<500||now-last<(playing?50:34)))return
 last=now
 let t=simple||still?0:now*.001,dt=Math.max(0,(now-wake)/1000)
 if(mode!==oldMode||camera.aspect!==oldAspect){
 camera.clearViewOffset()
 let h=playing?(wide?24:19):wide?7.35:19.5
 let w=h*camera.aspect,dx=wide&&!playing?.253:0,dy=wide&&!playing?0:playing?(wide?.402:.368):.32
 camera.setViewOffset(1000*camera.aspect,1000,dx*1000*camera.aspect,dy*1000,1000*camera.aspect,1000)
 camera.position.z=h/(2*Math.tan(17*Math.PI/180))
 camera.updateProjectionMatrix();oldMode=mode;oldAspect=camera.aspect
 }
 let orbit=(playing?angle:0)+Math.sin(t*.46)*.055
 camera.position.x=orbit*camera.position.z;camera.position.y=3.46+Math.sin(t*.66)*.10;camera.lookAt(0,3.42,0)
 mask.rotation.y=Math.sin(t*.72)*.10+(simple?0:look*.29*Math.exp(-dt*.65))
 mask.rotation.x=.05+Math.sin(t*1.3)*.041+(simple?0:.14*Math.sin(Math.min(Math.PI,dt*5)))
 mask.rotation.z=.028*Math.sin(t*.55)
 mask.position.y=2.37+.032*Math.sin(t*1.6)
 suit.scale.y=.24+.0035*Math.sin(t*1.6)
 key.intensity=2.15+.18*Math.sin(t*.9)
 renderer.render(scene,camera)
 }
 new GLTFLoader().load(asset('club.glb'),g=>{
 room=g.scene;scene.add(room);mask=room.getObjectByName('Mask');suit=room.getObjectByName('Jacket')
 room.traverse(o=>{if(o.isMesh){o.material.side=T.DoubleSide;o.material.metalness=Math.min(.5,o.material.metalness)}})
 room.getObjectByName('Hall').visible=false
 main.classList.add('real');requestAnimationFrame(loop)
 },undefined,()=>canvas.remove())
 }catch(e){console.warn(e)}
}
hall()

