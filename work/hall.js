import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {simple} from './fx.mjs'
import {renderScale,onQuality,asset} from './mobile.mjs'
let room,mask,suit,look=0,renderer,angle=0,wake=0
export function react(x=0){look=x;wake=performance.now()}
export function roomAngle(v){angle=[0,-.11,.12][v]}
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
 const golden=new T.MeshStandardMaterial({color:0xd09a52,roughness:.3,metalness:.42})
 for(let f of [-1,1])for(let j=0;j<30;j++){
 let q=new T.Mesh(new T.BoxGeometry(.046,16,.09),golden);q.position.set(f*(5+j*.35),3,-2.2);scene.add(q)
 }
 let last=-Infinity,oldMode,oldAspect,breathe=0
 function resize(){let w=main.clientWidth,h=main.clientHeight;let k=Math.min(1.6,renderScale(simple));renderer.setSize(Math.min(1750,w*k),Math.min(1250,h*k),false);camera.aspect=w/h;oldMode=null}
 new ResizeObserver(resize).observe(main);resize();onQuality(resize)
 const lobby=document.getElementById('home'),gallery=document.getElementById('gallery')
 function loop(now){
 requestAnimationFrame(loop)
 if(!room||document.hidden)return
 let playing=!lobby||lobby.hidden&&gallery.hidden,wide=camera.aspect>1,mode=playing?1:0
 if(oldMode===mode&&(simple&&now-last<500||now-last<(playing?50:34)))return
 last=now
 let t=simple?0:now*.001,dt=Math.max(0,(now-wake)/1000)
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
 for(let f of [-1,1]){
 let wing=room.getObjectByName('Hall').clone();wing.scale.x=1.78;wing.position.x=f*14.2;wing.position.z=-.7;scene.add(wing)
 }
 main.classList.add('real');requestAnimationFrame(loop)
 },undefined,()=>canvas.remove())
 }catch(e){console.warn(e)}
}
hall()

