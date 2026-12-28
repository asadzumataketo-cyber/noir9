import {athleticStudy} from './avatar/athletic.mjs'
import {fitBody} from './avatar/mannequin.mjs'
import {seatMotion} from './avatar/seat-motion.mjs'
import {HeroArms} from './geki/three/heroarms.mjs'
import {K_CLUB as K,columnsAt,seatSpots} from './spots.mjs'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {createRig} from './avatar/noir-rig.mjs'
const el=id=>document.getElementById(id)
async function start(){
const loader=new GLTFLoader(), data={}
await Promise.all(Object.entries(window.assets).map(async ([k,s])=>data[k]=await loader.parseAsync(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer,'')))
window.assets=null
const rig=createRig(data,'jackal','suit'),sc=new T.Scene(),cam=new T.PerspectiveCamera(31,1,.02,10),r=new T.WebGLRenderer({antialias:true,alpha:true})
r.setPixelRatio(Math.min(2,devicePixelRatio));el('stage').append(r.domElement)
const light=(x,y,z,c,n)=>{const l=new T.DirectionalLight(c,n);l.position.set(x,y,z);sc.add(l)}
sc.add(rig.root,new T.HemisphereLight(0xffeedb,0x968273,1.9))
light(3,4,2,0xffedd8,2.7);light(-3,1,2,0xc2d9ff,1.6);light(0,3,-3,0xffca81,3.5)
const marks=[]
for(let side of ['Right','Left']){
 const bs=['Arm','ForeArm','Hand'].map(n=>rig.bones['mixamorig'+side+n]),color=side==='Right'?0xffd586:0x76efe0
 const dots=bs.map(b=>new T.Mesh(new T.SphereGeometry(.012,16,10),new T.MeshBasicMaterial({color,depthTest:false})))
 const line=new T.Line(new T.BufferGeometry().setFromPoints(dots.map(m=>m.position)),new T.LineBasicMaterial({color,depthTest:false}))
 for(let o of [...dots,line]){o.renderOrder=30;sc.add(o)}
 marks.push(()=>{dots.forEach((m,i)=>{bs[i].getWorldPosition(m.position);m.visible=el('bones').checked});line.visible=el('bones').checked;line.geometry.setFromPoints(dots.map(m=>m.position));line.frustumCulled=false})
}
let yaw=.79,pitch=.135,down,active=false,last=0
function draw(){
 const w=el('stage').clientWidth,h=el('stage').clientHeight
 if(!w||!h)return
 if(cam.aspect!==w/h||last!==w){cam.aspect=w/h;cam.updateProjectionMatrix();r.setSize(w,h);last=w}
 if(el('profile').checked){drawProfile(w/h);return}
 if(el('fp').checked){
   camFP.aspect=w/h;camFP.fov=Math.max(45,2*Math.atan(1.01/camFP.aspect)*180/Math.PI)
   camFP.updateProjectionMatrix();camFP.position.set(0,3.02,7.04);camFP.lookAt(0,.36,4.32)
   r.render(sceneFP,camFP);return
 }
 body.furniture.visible=el('desk').checked
 const full=el('full').checked,y=full?.69:1.035,d=(full?3.12:2.15)*Math.max(1,(full?.69:.98)/cam.aspect)
 cam.position.set(Math.sin(yaw)*Math.cos(pitch)*d,y+d*Math.sin(pitch),.16+Math.cos(yaw)*Math.cos(pitch)*d);cam.lookAt(0,y,.16)
 rig.root.updateMatrixWorld(true);study(el('wear').value==='athletic');marks.forEach(fn=>fn());r.render(sc,cam)
}
const cv=r.domElement
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);down=[e.clientX,e.clientY,yaw,pitch]}
cv.onpointermove=e=>{if(down){yaw=down[2]-(e.clientX-down[0])*.01;pitch=T.MathUtils.clamp(down[3]+(e.clientY-down[1])*.008,-.32,1.38);draw()}}
cv.onlostpointercapture=()=>down=null
for(let id of ['bones','full','desk'])el(id).onchange=draw
el('wear').onchange=()=>{const form=['form','athletic'].includes(el('wear').value);rig.wear(form?null:'jackal',form?null:el('wear').value);body.set(form);pose.fitClothes();wear();pose();draw()}
rig.mixer.update(.05)
const body=fitBody(rig,sc)
const study=athleticStudy(rig,sc)
const hero=new HeroArms(data.arms.scene,K)
const pose=seatMotion(rig,hero,body.scale)
const stacks=columnsAt('S',seatSpots(0).stack,4)
function wear(){
 const color=el('wear').value==='jacket'?0x25384b:0x303137
 rig.color(color)
 for(const m of hero.meshes)if(m.material.name==='Dye_suit')m.material.color.set(color)
}
wear()
const sceneFP=new T.Scene(),camFP=new T.PerspectiveCamera(49,1,.04,24)
sceneFP.add(hero.root,...sc.children.filter(x=>x.isLight).map(x=>x.clone()))
const profile=new T.OrthographicCamera(-3,3,1.5,-1.5,.1,9)
const markers=new T.Group()
const gold=new T.MeshBasicMaterial({color:0xffce79,depthTest:false,depthWrite:false})
const joints=['RightArm','RightForeArm','RightHand'].map((name,i)=>{
 const dot=new T.Mesh(new T.SphereGeometry(i===1?.079:.052,16,10),gold)
 markers.add(dot);dot.renderOrder=22
 return {name,dot}
})
const path=new T.Line(new T.BufferGeometry().setFromPoints(joints.map(j=>j.dot.position)),new T.LineBasicMaterial({color:0xffdaa1,depthTest:false,depthWrite:false}))
path.frustumCulled=false;path.renderOrder=21;markers.add(path);sceneFP.add(markers)
function drawProfile(aspect){
 const arm=hero.arm[action==='Bet'?'L':'R']
 const sign=arm.m
 const half=Math.max(1.32,2.78/aspect)
 profile.left=-half*aspect;profile.right=half*aspect;profile.top=half;profile.bottom=-half
 profile.position.set(9*sign,.94,5.77);profile.lookAt(0,.94,5.77);profile.updateProjectionMatrix()
 markers.visible=el('bones').checked
 for(const {name,dot} of joints)arm.b[name].getWorldPosition(dot.position)
 path.geometry.setFromPoints(joints.map(j=>j.dot.position))
 r.render(sceneFP,profile)
 markers.visible=false
}
markers.visible=false
const felt=new T.Mesh(new T.BoxGeometry(14,.1,6),new T.MeshStandardMaterial({color:0x124937}))
felt.position.set(0,-.05,2.75);sceneFP.add(felt)
const rail=new T.Mesh(new T.BoxGeometry(13,.4,.76),new T.MeshStandardMaterial({color:0x161315}))
rail.position.set(0,.18,6.05);sceneFP.add(rail)
const chipGeo=new T.CylinderGeometry(.255,.255,.045,32)
const held=[]
stacks.forEach((p,k)=>{
 for(let i=0;i<[9,6,7,9][k];i++){
   const m=new T.Mesh(chipGeo,new T.MeshStandardMaterial({color:i%2?0xffdda2:[0xf2efda,0x813738,0x2c4450,0xb27d30][k]}))
   m.position.set(p.x,i*.046+.023,p.z);sceneFP.add(m)
   if(k===0&&i>=6)held.push(m)
 }
})
const card=new T.Group()
for(const sign of [-1,1]){
 const c=new T.Mesh(new T.BoxGeometry(.67,.012,1.01),new T.MeshStandardMaterial({color:0x17100e}))
 c.position.set(.22*sign,sign*.007,0);c.rotation.y=.13*sign
 c.add(new T.LineSegments(new T.EdgesGeometry(c.geometry),new T.LineBasicMaterial({color:0xbd994e})))
 card.add(c)
}
sceneFP.add(card)
let action='Bet',startAt=0
function sample(ms){
 hero.act=null;hero.discarding=null;hero.tap?.stop();hero.place()
 card.position.set(.24,.03,4.18)
 held.forEach(m=>m.quaternion.identity())
 held.forEach((m,i)=>m.position.set(stacks[0].x,(6+i)*.046+.023,stacks[0].z))
 if(action==='Bet'){
   const from=held.map(m=>({x:m.position.x,y:m.position.y-.023,z:m.position.z})).reverse()
   const toss=hero.toss(from,{x:1.4,z:3},[],0)
   hero.step(ms)
   held.forEach((m,i)=>{
     const dst={x:1.4,y:(2-i)*.046,z:3}
     const mv=hero.tossed(toss,2-i,dst,0,i+1),p=mv.at(Math.min(mv.dur,ms/1000),{})
     m.position.set(p.x,p.y+.023,p.z);m.quaternion.set(p.qx,p.qy,p.qz,p.qw)
   })
 } else if(action==='Fold'){
   const fold=hero.discard(0);hero.rightTime=ms;hero.place()
   fold.point(ms/1000,card.position)
   const f=Math.min(1,Math.max(0,(ms-360)/450))
   card.position.z-=2.3*f*(2-f);card.position.y=card.position.y*(1-f)+.018*f
 } else {
   hero.knock(()=>{});for(let i=0;i<ms;i+=40)hero.tap.update(Math.min(ms-i,40)/1000)
   hero.place()
 }
 pose()
 rig.root.updateMatrixWorld(true)
 const dims=[]
 for(const side of ['Left','Right']){
   const points=['Arm','ForeArm','Hand'].map(n=>rig.bones['mixamorig'+side+n].getWorldPosition(new T.Vector3()))
   dims.push([points[0].distanceTo(points[1]),points[1].distanceTo(points[2])])
 }
 const [upper,lower]=dims[0].map(v=>(100*v).toFixed(1))
 el('dimensions').textContent='肩〜肘 '+upper+' cm　肘〜手首 '+lower+' cm'
 el('dimensions').dataset.lengths=JSON.stringify(dims)
}
function tick(t){
 if(!active)return
 const ms=Math.min(1250,(t-startAt)*.65)
 el('time').value=ms;sample(ms);draw()
 if(ms<1250)requestAnimationFrame(tick);else active=false
}
for(let b of document.querySelectorAll('[data-clip]'))b.onclick=()=>{
 action=b.dataset.clip;startAt=performance.now()
 if(!active)requestAnimationFrame(tick)
 active=true
}
el('time').oninput=()=>{active=false;sample(+el('time').value);draw()}
el('fp').onchange=()=>{el('profile').checked=false;draw()}
el('profile').onchange=()=>{el('fp').checked=false;draw()}
el('side').onclick=()=>{el('fp').checked=false;el('profile').checked=false;yaw=Math.PI/2;pitch=0;draw()}
el('front').onclick=()=>{el('fp').checked=false;el('profile').checked=false;yaw=0;pitch=.22;draw()}
el("wear").onchange();sample(0);draw();el('loading').remove();new ResizeObserver(draw).observe(el('stage'))
}
start().catch(e=>el('loading').textContent=e.message)
