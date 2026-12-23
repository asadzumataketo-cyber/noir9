import {deck3d} from './cards'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {simple} from './fx.mjs'
import {renderScale,useShadows,onQuality} from './mobile.mjs'
import {DENOMS,columns,ledger} from './chips.mjs'
// 卓・チップ・光源・カメラ。チップは額面ごとに InstancedMesh 1つで描く。
export function setup(el){
 const r=new T.WebGLRenderer({antialias:true,alpha:true}),scene=new T.Scene(),cam=new T.PerspectiveCamera(26.42,1,.1,100)
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.08
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.shadowMap.autoUpdate=false
 el.append(r.domElement);let updateCards;const main=document.querySelector('main')
 let pitch=.67,goal=pitch,frame,last=null
 function aim(){
 cam.position.set(0,20*Math.sin(pitch),20*Math.cos(pitch));cam.lookAt(0,0,0)
 cam.setViewOffset(main.clientWidth,main.clientHeight,0,-main.clientHeight*(main.clientWidth>main.clientHeight?.125:.09),main.clientWidth,main.clientHeight);cam.updateMatrixWorld()
 }
 function size(){let w=main.clientWidth,h=main.clientHeight;if(!el.clientWidth)return;cam.aspect=w/h;cam.fov=w>h?2*Math.atan(8.9/(cam.aspect*20))*180/Math.PI:2*Math.atan(5/(cam.aspect*20))*180/Math.PI;cam.updateProjectionMatrix();let k=renderScale(simple);r.setSize(Math.min(1750,w*k),Math.min(1400,h*k),false);if(last){aim();layout(last,false)}draw()}
 function draw(){
 if(key.castShadow!==useShadows(simple)){key.castShadow=useShadows(simple);r.shadowMap.needsUpdate=true}
 aim();updateCards?.();r.render(scene,cam)
 }
 function mesh(g,m,x,y,z,parent=scene){let o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o}
 function tex(side,fn,h=side){let c=document.createElement('canvas');c.width=side;c.height=h;fn(c.getContext('2d'),c);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
 function data(side,fn,h=side){let t=tex(side,fn,h);t.colorSpace=T.NoColorSpace;return t}
 const noise=(g,w,h,amp,base=128)=>{let im=g.getImageData(0,0,w,h);for(let i=0;i<im.data.length;i+=4){let n=(Math.random()-.5)*amp;for(let k=0;k<3;k++)im.data[i+k]=Math.max(0,Math.min(255,(base<0?im.data[i+k]:base)+n))}g.putImageData(im,0,0)}

 // 環境反射: 外部HDRIは使わず、クラブの照明を模した発光面の小部屋から作る(木・金属・革・チップの反射用)
 {
 const pm=new T.PMREMGenerator(r),room=new T.Scene()
 const panel=(w,h,x,y,z,c,k,rx=0,ry=0)=>{let m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k),side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.set(rx,ry,0);room.add(m)}
 room.background=new T.Color(0x070506)
 panel(7,5,0,10,0,0xffdcad,5,Math.PI/2)
 panel(26,7,0,3,-13,0x6b1019,1.1)
 for(let f of [-1,1]){panel(1.1,2.6,f*6.5,5.5,-10,0xffb35c,7);panel(14,6,f*13,3,0,0x2b1510,.9,0,Math.PI/2)}
 panel(26,6,0,2.5,13,0x1d1314,.7)
 scene.environment=pm.fromScene(room,.03).texture;scene.environmentIntensity=.5;pm.dispose()
 }
 // 光源: 卓の真上の吊り灯(影を落とす主光)+ 手前からの弱い補助光 + 空間の回り込み
 scene.add(new T.HemisphereLight(0xffe7c8,0x1b1216,.32))
 const key=new T.SpotLight(0xffe2b6,4.2,0,.74,.72,0);key.position.set(-.7,12.5,2.4);key.target.position.set(0,0,.3);scene.add(key,key.target)
 key.shadow.mapSize.set(1024,1024);key.shadow.camera.near=7;key.shadow.camera.far=17;key.shadow.bias=-.0004;key.shadow.normalBias=.012
 const fill=new T.DirectionalLight(0xffd9b0,.38);fill.position.set(2,5,12);scene.add(fill)

 // フェルト: 中央が明るく縁が沈むベース色 + 繊維の凹凸 + 起毛の艶(sheen)
 const felt=tex(1024,c=>{
 let grad=c.createRadialGradient(512,450,0,512,512,520);grad.addColorStop(0,'#13604f');grad.addColorStop(.6,'#0a4639');grad.addColorStop(.9,'#042a22');grad.addColorStop(1,'#021712');c.fillStyle=grad;c.fillRect(0,0,1024,1024)
 noise(c,1024,1024,14,-1)
 c.translate(512,512);c.strokeStyle='#d2ad6680';c.lineWidth=2;for(let rad of [488,483,355]){c.beginPath();c.arc(0,0,rad,0,7);c.stroke()}
 c.fillStyle='#e1c58920';c.font='bold 84px Georgia';c.textAlign='center';c.fillText('♠',0,95)
 })
 const fiber=data(256,c=>{c.fillStyle='#808080';c.fillRect(0,0,256,256);noise(c,256,256,90)
 c.globalAlpha=.18;c.strokeStyle='#fff';for(let i=0;i<900;i++){let x=Math.random()*256,y=Math.random()*256,a=Math.random()*6.28;c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(a)*5,y+Math.sin(a)*5);c.stroke()}})
 fiber.wrapS=fiber.wrapT=T.RepeatWrapping;fiber.repeat.set(14,14)
 const feltMat=new T.MeshStandardMaterial({map:felt,bumpMap:fiber,bumpScale:.35,roughness:.9,envMapIntensity:.7})
 let table=mesh(new T.CylinderGeometry(6.1,6.1,.1,120),feltMat,0,-.05,0);table.scale.x=1.14;table.receiveShadow=true
 // 革のレール(シワ+縫い目)、内側の真鍮、外周のラッカー木材
 const leatherMap=tex(512,c=>{c.fillStyle='#141213';c.fillRect(0,0,512,128);noise(c,512,128,8,-1)
 c.strokeStyle='#5d4a38';c.lineWidth=2;for(let v of [30,98])for(let x=0;x<512;x+=16){c.beginPath();c.moveTo(x,v);c.lineTo(x+9,v);c.stroke()}},128)
 const leatherBump=data(512,c=>{c.fillStyle='#808080';c.fillRect(0,0,512,128);noise(c,512,128,26)
 c.globalAlpha=.35;c.strokeStyle='#303030';c.lineWidth=3;for(let i=0;i<70;i++){let x=Math.random()*512,y=Math.random()*128;c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+8,y+6,x+14,y-4,x+26,y+3);c.stroke()}
 c.globalAlpha=1;c.strokeStyle='#202020';c.lineWidth=3;for(let v of [30,98]){c.beginPath();c.moveTo(0,v);c.lineTo(512,v);c.stroke()}},128)
 for(let t of [leatherMap,leatherBump]){t.wrapS=T.RepeatWrapping;t.repeat.set(34,1)}
 const woodMap=tex(1024,c=>{let g=c.createLinearGradient(0,0,0,64);g.addColorStop(0,'#24140b');g.addColorStop(.5,'#47291a');g.addColorStop(1,'#1d1008');c.fillStyle=g;c.fillRect(0,0,1024,64)
 c.globalAlpha=.25;for(let i=0;i<60;i++){c.strokeStyle=Math.random()<.55?'#120804':'#9c7a45';c.lineWidth=.5+Math.random()*2;let y=Math.random()*64;c.beginPath();c.moveTo(0,y);for(let x=0;x<=1024;x+=64)c.lineTo(x,y+Math.sin(x*.01+i)*3);c.stroke()}},64)
 woodMap.wrapS=T.RepeatWrapping;woodMap.repeat.set(8,1)
 const brass=new T.MeshStandardMaterial({color:0xd4a95e,roughness:.27,metalness:1})
 const rails=[[6.46,.36,-.05,new T.MeshPhysicalMaterial({map:leatherMap,bumpMap:leatherBump,bumpScale:.9,roughness:.5,clearcoat:.4,clearcoatRoughness:.38,sheen:.3,sheenRoughness:.6,sheenColor:new T.Color(0x6a5a50)})],[6.1,.055,.1,brass],[6.74,.08,.14,new T.MeshPhysicalMaterial({map:woodMap,roughness:.42,clearcoat:.85,clearcoatRoughness:.2})],[6.36,.015,.31,brass]]
 for(let [rad,t,h,m] of rails){let o=mesh(new T.TorusGeometry(rad,t,24,160),m,0,h,0);o.rotation.x=-Math.PI/2;o.scale.x=1.14;o.castShadow=o.receiveShadow=true}

 // チップ: 面取りした円柱(側面+上面+底面)。額面ごとに地色・縁のインサート・中央の印字を変える。
 const R=.245,H=.054,BV=.009,GAP=.515
 const chipGeo=(()=>{let side=new T.LatheGeometry([new T.Vector2(R-BV,0),new T.Vector2(R,BV),new T.Vector2(R,H-BV),new T.Vector2(R-BV,H)],32)
 let top=new T.CircleGeometry(R-BV,32);top.rotateX(-Math.PI/2);top.translate(0,H,0);let bot=new T.CircleGeometry(R-BV,12);bot.rotateX(Math.PI/2)
 return mergeGeometries([side,top,bot],true)})()
 const looks=[['#ebe3cf','#203560','#203560',4,0],['#a51a32','#f3e7c9','#a51a32',6,0],['#1a1a20','#d9b56c','#1a1a20',8,0],['#4d2b75','#f1e4c3','#4d2b75',6,1],['#cf9d3b','#16120c','#6b4710',12,0],['#22573e','#f1e4c3','#22573e',8,1],['#b4522a','#f6e7c8','#7a3014',10,1]]
 const chipMats=looks.map(([body,spot,ink,n,double],d)=>{
 let label=DENOMS[d]>=1000?DENOMS[d]/1000+'K':String(DENOMS[d])
 let face=(c,bump)=>{c.translate(128,128);c.fillStyle=bump?'#8a8a8a':body;c.beginPath();c.arc(0,0,128,0,7);c.fill()
 c.fillStyle=bump?'#9a9a9a':spot;for(let j=0;j<n;j++){c.save();c.rotate(j*Math.PI*2/n);if(double){c.fillRect(-15,96,9,32);c.fillRect(6,96,9,32)}else c.fillRect(-(n>8?8:13),96,n>8?16:26,32);c.restore()}
 c.strokeStyle=bump?'#5a5a5a':spot;c.lineWidth=4;c.beginPath();c.arc(0,0,88,0,7);c.stroke()
 c.fillStyle=bump?'#6c6c6c':'#f4ecd8';c.beginPath();c.arc(0,0,78,0,7);c.fill()
 c.fillStyle=bump?'#7a7a7a':ink;c.textAlign='center';c.font='bold '+(label.length>2?50:62)+'px Georgia';c.fillText(label,0,22)
 c.font='600 15px Georgia';c.fillText('NOIR',0,-38);c.fillText('♠',0,50)}
 let top=tex(256,c=>face(c,false)),bump=data(256,c=>face(c,true))
 let rim=tex(256,c=>{c.fillStyle=body;c.fillRect(0,0,256,16);c.fillStyle=spot;for(let j=0;j<n;j++){let x=(j+.5)*256/n;if(double){c.fillRect(x-7,0,4,16);c.fillRect(x+3,0,4,16)}else c.fillRect(x-(n>8?4:7),0,n>8?8:14,16)}},16)
 let faceMat=new T.MeshStandardMaterial({map:top,bumpMap:bump,bumpScale:1.4,roughness:.42,envMapIntensity:.8})
 return [new T.MeshStandardMaterial({map:rim,roughness:.52,envMapIntensity:.8}),faceMat,faceMat]
 })
 const CAP=700,inst=chipMats.map(m=>{let o=new T.InstancedMesh(chipGeo,m,CAP);o.count=0;o.frustumCulled=false;scene.add(o);return o})
 // 影を落とすのは山ごとの軽い円柱(画面には描かない)。チップ1枚ずつより影の計算がずっと軽い
 const casterGeo=new T.CylinderGeometry(R*.96,R*.96,1,14);casterGeo.translate(0,.5,0)
 const casters=new T.InstancedMesh(casterGeo,new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}),CAP);casters.count=0;casters.castShadow=true;casters.frustumCulled=false;scene.add(casters)
 // 接地影: 山ごとのやわらかい丸い影(影なしのシンプルモードでも残る)
 const blob=tex(128,c=>{let g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(0,0,0,.78)');g.addColorStop(.42,'rgba(0,0,0,.55)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(0,0,128,128)})
 const shadowGeo=new T.PlaneGeometry(1,1);shadowGeo.rotateX(-Math.PI/2)
 const blobs=new T.InstancedMesh(shadowGeo,new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),CAP);blobs.count=0;blobs.frustumCulled=false;blobs.renderOrder=1;scene.add(blobs)

 // ディーラーボタン: 厚い真鍮の縁 + 白いパール調の面(月桂樹の縁取りと DEALER の刻印)
 const pearl=tex(256,c=>{let g=c.createRadialGradient(108,98,8,128,128,128);g.addColorStop(0,'#fffdf8');g.addColorStop(.6,'#efe9e0');g.addColorStop(1,'#d8cfc2');c.fillStyle=g;c.fillRect(0,0,256,256)
 c.globalAlpha=.13;for(let i=0;i<46;i++){c.strokeStyle=i%2?'#b7c4d9':'#ead3c8';c.lineWidth=5+Math.random()*10;c.beginPath();c.arc(128+Math.random()*40-20,128+Math.random()*40-20,26+Math.random()*92,Math.random()*6,Math.random()*6+2);c.stroke()}
 c.globalAlpha=1;c.translate(128,128);c.strokeStyle='#b48d46';c.lineWidth=3;for(let rr of [112,76]){c.beginPath();c.arc(0,0,rr,0,7);c.stroke()}
 c.fillStyle='#b48d46';for(let j=0;j<32;j++){c.save();c.rotate(j*Math.PI*2/32);c.beginPath();c.ellipse(5,-94,3.4,9,.55,0,7);c.fill();c.beginPath();c.ellipse(-5,-94,3.4,9,-.55,0,7);c.fill();c.restore()}
 c.fillStyle='#2b2218';c.textAlign='center';c.font='bold 38px Georgia';c.fillText('DEALER',0,13)})
 const puck=new T.Group(),pearlMat=new T.MeshPhysicalMaterial({map:pearl,roughness:.22,clearcoat:1,clearcoatRoughness:.08,iridescence:.35,iridescenceIOR:1.35,envMapIntensity:.6,emissive:0xffffff,emissiveMap:pearl,emissiveIntensity:.25})
 {let body=new T.Mesh(new T.CylinderGeometry(.4,.4,.12,72),[brass,pearlMat,brass]);body.position.y=.06;let rim=new T.Mesh(new T.TorusGeometry(.395,.024,14,72),brass);rim.rotation.x=-Math.PI/2;rim.position.y=.12
 for(let o of [body,rim]){o.castShadow=o.receiveShadow=true;puck.add(o)}}
 puck.rotation.y=Math.PI/2;puck.visible=false;scene.add(puck)
 // ALL-IN トライアングル: 面取りした金の枠 + 艶のある黒曜石調の面 + 金文字
 const tri=k=>{let sh=new T.Shape(),a=.56*k;sh.moveTo(0,a);sh.lineTo(-a*.866,-a/2);sh.lineTo(a*.866,-a/2);sh.closePath();return sh}
 const frameGeo=new T.ExtrudeGeometry(tri(1),{depth:.045,bevelEnabled:true,bevelThickness:.016,bevelSize:.024,bevelSegments:3});frameGeo.rotateX(-Math.PI/2)
 const coreGeo=new T.ExtrudeGeometry(tri(.7),{depth:.02,bevelEnabled:true,bevelThickness:.006,bevelSize:.01,bevelSegments:2});coreGeo.rotateX(-Math.PI/2);coreGeo.translate(0,.05,0)
 const gold=new T.MeshStandardMaterial({color:0xe0b45e,roughness:.34,metalness:1}),obsidian=new T.MeshPhysicalMaterial({color:0x08080a,roughness:.07,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.4})
 const allinText=tex(256,c=>{c.clearRect(0,0,256,80);c.fillStyle='#f3d27e';c.textAlign='center';c.font='bold 62px Georgia';c.fillText('ALL IN',128,62)},80)
 const textGeo=new T.PlaneGeometry(.62,.194);textGeo.rotateX(-Math.PI/2);textGeo.translate(0,.083,.1)
 const textMat=new T.MeshBasicMaterial({map:allinText,transparent:true,depthWrite:false})
 const markers=[],marker=i=>{while(markers.length<=i){let g=new T.Group(),f=new T.Mesh(frameGeo,gold),c=new T.Mesh(coreGeo,obsidian);f.castShadow=c.castShadow=true;f.receiveShadow=true;g.add(f,c,new T.Mesh(textGeo,textMat));scene.add(g);markers.push(g)}return markers[i]}

 // 置き場所: 各席の表示位置から卓上へ光線を落として決める(視点や画面サイズが変わっても席に付いてくる)
 const floor=new T.Plane(new T.Vector3(0,1,0),0),ray=new T.Raycaster(),v2=new T.Vector2(),A=6.1*1.14*.86,B=6.1*.86
 function ground(x,y){let rect=el.getBoundingClientRect();v2.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);ray.setFromCamera(v2,cam);let p=new T.Vector3();return ray.ray.intersectPlane(floor,p)?p:null}
 function clampIn(p,k=1){let e=Math.hypot(p.x/A,p.z/B)/k;if(e>1)p.multiplyScalar(1/e);return p}
 function screen(p){let q=p.clone().project(cam),rect=el.getBoundingClientRect();return [rect.left+(q.x+1)/2*rect.width,rect.top+(1-q.y)/2*rect.height]}
 function box(e){let b=e.getBoundingClientRect(),u={l:b.left,t:b.top,r:b.right,b:b.bottom};for(let k of e.querySelectorAll('em,.mini')){let c=k.getBoundingClientRect();if(c.width){u.l=Math.min(u.l,c.left);u.t=Math.min(u.t,c.top);u.r=Math.max(u.r,c.right);u.b=Math.max(u.b,c.bottom)}}return u}
 // 画面上の文字・ボタン・他の席と重ならない場所を、席から中央へ向かう方向を中心に探す
 function rectOf(e){let b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom}}
 function obstacles(skip,loose){let list=[],$=id=>document.getElementById(id)
 for(let id of ['banner','pot','board','hand','hero','street','status','info','actions','next','top','flash']){if(loose&&(id==='status'||id==='info'))continue;let e=$(id);if(e&&!e.hidden&&e.getBoundingClientRect().width)list.push(rectOf(e))}
 for(let e of document.querySelectorAll('#seats .seat,#seat'))if(e!==skip&&e.getBoundingClientRect().width)list.push(box(e))
 return list}
 const hit=(a,list)=>list.some(b=>a.l<b.r&&a.r>b.l&&a.t<b.b&&a.b>b.t)
 function spot(p,wu,hu){if(!p)return null;let [x,y]=screen(p),[x2]=screen(p.clone().add(new T.Vector3(1,0,0))),px=Math.abs(x2-x),w=wu*px,h=hu*px;return {l:x-w/2,r:x+w/2,t:y-h*.75,b:y+h*.35}}
 function search(sx,sy,start,list,wu,hu,taken){
 let [cx,cy]=screen(new T.Vector3(0,0,-.3)),base=Math.atan2(cy-sy,cx-sx)
 let cand=[];for(let t of start)for(let da of [0,.3,-.3,.6,-.6,.9,-.9,1.2,-1.2,1.5,-1.5])cand.push([t+Math.abs(da)*55,t,da]);cand.sort((x,y)=>x[0]-y[0])
 for(let [,t,da] of cand){
 let a=base+da,p=ground(sx+Math.cos(a)*t,sy+Math.sin(a)*t);if(!p)continue;clampIn(p,1.08)
 let f=spot(p,wu,hu);if(f&&!hit(f,list)&&!hit(f,taken)){taken.push(f);return p}
 }
 return null}
 function fromBox(e,taken,wu){
 let u=box(e),sx=(u.l+u.r)/2,sy=(u.t+u.b)/2,list=obstacles(null)
 let half=Math.max(u.r-u.l,u.b-u.t)/2,steps=[0,8,16,26,38,52,70].map(d=>half*.55+d)
 let p=search(sx,sy,steps,list,wu,wu*.8,taken)
 if(p)return p
 let [cx,cy]=screen(new T.Vector3(0,0,0)),dx=cx-sx,dy=cy-sy,len=Math.hypot(dx,dy)||1;dx/=len;dy/=len
 let t=Math.min(Math.abs(dx)>1e-3?(u.r-u.l)/2/Math.abs(dx):1e9,Math.abs(dy)>1e-3?(u.b-u.t)/2/Math.abs(dy):1e9)+8
 p=ground(sx+dx*t,sy+dy*t);return p&&clampIn(p,1.08)
 }
 function near(p,taken,wu,from=[1.15,.85,1.45,.6,1.75]){
 let list=obstacles(null),[sx,sy]=screen(p),[cx,cy]=screen(new T.Vector3(0,0,-.3)),d=Math.hypot(cx-sx,cy-sy)||1,[x1]=screen(p.clone().add(new T.Vector3(1,0,0))),px=Math.abs(x1-sx)
 let q=search(sx,sy,from.map(k=>k*px),list,wu,wu*.8,taken)
 return q||p.clone().addScaledVector(new T.Vector3(-p.x,0,-.6-p.z).normalize(),1.15)
 }
 function frame3(p,toward){let rad=new T.Vector3().subVectors(toward,p).setY(0);if(rad.lengthSq()<1e-4)rad.set(0,0,-1);rad.normalize();return {pos:p,rad,tan:new T.Vector3(-rad.z,0,rad.x)}}
 function anchors(s){
 let a={},center=new T.Vector3(0,0,-.6),$=id=>document.getElementById(id)
 let seatEl=p=>{let i=((p.seat-s.me)%9+9)%9;return $('seats')?.children[i-1]}
 if(s.seats){
 taken=[];let su=GAP*2.6,bu=GAP*2.1
 let pot=$('pot').getBoundingClientRect(),q=pot.width&&search(pot.right+.06*el.clientWidth,pot.top+pot.height*.55,[0,14,28,44],obstacles(null),GAP*3.2,GAP*2.2,taken)
 a.P={pos:q||new T.Vector3(3.1,0,-3.4),rad:new T.Vector3(0,0,1),tan:new T.Vector3(1,0,0)}
 let order=[...s.seats].sort((x,y)=>(x.seat===s.me)-(y.seat===s.me))
 for(let p of order){
 let st
 if(p.seat===s.me){let h=$('hand').getBoundingClientRect(),hero=$('hero').getBoundingClientRect();st=h.width?search(h.left-.02*el.clientWidth,h.bottom-.04*innerHeight,[0,14,28,44,62],obstacles(null),su,su*.8,taken):null;st=st||ground(hero.left-20,hero.top)}
 else{let e=seatEl(p);st=e&&fromBox(e,taken,su)}
 if(!st)continue
 clampIn(st,1.08);let f=frame3(st,center);a['S'+p.seat]=f
 if(p.bet&&s.phase!=='end')a['B'+p.seat]=frame3(near(st,taken,bu),center)
 }
 // ディーラーボタンは席の表示のすぐ横に置く
 let be=s.button==null||s.button<0?null:s.button===s.me?$('hero'):seatEl({seat:s.button})
 if(be&&be.getBoundingClientRect().width){let u=box(be),w=(u.r-u.l)/2;let q=search((u.l+u.r)/2,(u.t+u.b)/2,[w+10,w+22,w+36,w+52,w+70],obstacles(null),GAP*1.6,GAP*1.4,taken);if(!q&&s.button===s.me){let h=$('hand').getBoundingClientRect();if(h.width)q=search(h.right+.05*el.clientWidth,h.bottom-.075*innerHeight,[0,8,16,26],obstacles(null,true),GAP*1.3,GAP*1.1,taken)}
 if(!q&&s.button===s.me&&a['S'+s.me])q=a['S'+s.me].pos.clone().add(new T.Vector3(-GAP*2.4,0,GAP*.25))
 if(q)a.D=q}
 }else{
 // AI練習・友達対戦(2人)
 let hero=$('hero'),opp=$('seat'),mk=(e,fb)=>{let p=e?.getBoundingClientRect().width?fromBox(e,[],GAP*2.6):null;return frame3(p||fb,center)}
 a.Sme=mk(hero,new T.Vector3(4.3,0,1.2));a.Sthem=mk(opp,new T.Vector3(-4.3,0,-1.4))
 a.Bme=frame3(a.Sme.pos.clone().addScaledVector(a.Sme.rad,1.2),center);a.Bthem=frame3(a.Sthem.pos.clone().addScaledVector(a.Sthem.rad,1.2),center)
 a.P={pos:new T.Vector3(2.6,0,-3.45),rad:new T.Vector3(0,0,1),tan:new T.Vector3(1,0,0)}
 }
 return a
 }
 function amounts(s){
 if(s.seats)return ledger(s)
 let end=s.end,b={Sme:s.me,Sthem:s.them},bm=end?0:s.bet||0,bt=end?0:s.other||0
 if(bm)b.Bme=bm;if(bt)b.Bthem=bt;let c=end?0:s.pot-bm-bt;if(c>0)b.P=c;return b
 }
 // 1列ずつ六方に詰めて並べる。低い山を手前(中央側)に置く。
 const pattern=[[0,0],[1,0],[-1,0],[.5,-.87],[-.5,-.87],[1.5,-.87],[-1.5,-.87],[2,0],[-2,0],[0,-1.74],[1,-1.74],[-1,-1.74],[2.5,-.87],[-2.5,-.87],[3,0],[-3,0],[2,-1.74],[-2,-1.74]]
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)/4294967296}
 let piles=[],taken=[],chips=new Map(),money={},shots=[],motion=false,prevAn={}
 function layout(s,animate){
 let amt=amounts(s),an=anchors(s),was=prevAn,now=performance.now(),next=new Map(),targets=[],heights=[]
 let down=Object.keys(money).filter(k=>(amt[k]||0)<money[k]&&chips.size)
 let fresh={},src=k=>{
 if(k[0]==='B'){let own='S'+k.slice(1);if(down.includes(own))return own}
 let pool=k==='P'?down.filter(x=>x[0]==='B'):k[0]==='S'?down.filter(x=>x==='P'||x[0]==='B'):down
 if(!pool.length)pool=down.filter(x=>x!==k)
 return pool.length?pool[Math.floor(hash(k+(fresh[k]||0))*pool.length)]:null
 }
 const max=k=>k==='P'?12:k[0]==='B'?7:9
 for(let [k,n] of Object.entries(amt)){
 let f=an[k];if(!f||n<=0)continue;let cols=columns(n,max(k)),grow=n>(money[k]||0)
 cols.forEach((col,ci)=>{
 let [px,pz]=pattern[ci%pattern.length],jx=(hash(k+ci)-.5)*.05,jz=(hash(k+'z'+ci)-.5)*.05
 let base=f.pos.clone().addScaledVector(f.tan,px*GAP+jx).addScaledVector(f.rad,pz*GAP+jz)
 targets.push(base);heights.push({at:base,h:col.h*H})
 for(let j=0;j<col.h;j++){
 let id=k+':'+col.d+':'+(col.first+j),old=chips.get(id)
 let to=new T.Vector3(base.x+(hash(id+'x')-.5)*.022,j*H*1.004,base.z+(hash(id+'y')-.5)*.022),c={d:col.d,to,ry:hash(id)*6.28,start:0,from:null}
 if(old){let at=old.cur||old.to;if(animate&&at.distanceToSquared(to)>1e-5){c.from=at.clone();c.start=now;c.lift=.12}}
 else if(animate&&grow){let s0=src(k);fresh[k]=(fresh[k]||0)+1
 let sa=s0&&(an[s0]||was[s0]);if(sa){c.from=sa.pos.clone().add(new T.Vector3((hash(id+'a')-.5)*.3,.05,(hash(id+'b')-.5)*.3));c.start=now+Math.min(420,(fresh[k]-1)*22)+(k[0]==='S'?260:0);c.lift=.55}
 else if(money[k]!=null){c.from=to.clone().setY(to.y+.9);c.start=now+Math.min(300,j*20);c.lift=0}}
 next.set(id,c)
 }
 })
 }
 // ディーラーボタンとオールインの印
 let extra=[],btn=s.seats?an['S'+s.button]:an[s.dealer?'Sme':'Sthem']
 puck.visible=!!btn
 let side=(f,k)=>{let [sx,sy]=screen(f.pos),[x1]=screen(f.pos.clone().add(new T.Vector3(1,0,0))),px=Math.abs(x1-sx);return search(sx,sy,[1.3,1.7,2.1,2.6].map(t=>t*px),obstacles(null),GAP*k,GAP*k*.9,taken)||f.pos.clone().addScaledVector(f.rad,GAP*1.5)}
 if(btn){puck.position.copy(an.D||side(btn,1.7));extra.push(puck.position)}
 let mi=0
 if(s.seats&&s.phase!=='end')for(let p of s.seats)if(p.label==='ALL IN'&&!p.fold){let st=an['S'+p.seat],f=an['B'+p.seat]||st;if(!f)continue;let m=marker(mi++);m.position.copy(st&&!p.cash?st.pos:side(f,2.3));m.visible=true;extra.push(m.position)}
 for(let i=mi;i<markers.length;i++)markers[i].visible=false
 targets.push(...extra)
 chips=next;money=amt;prevAn=an;piles=heights;shots=targets;el.dataset.chips=Object.values(amt).reduce((t,n)=>t+n,0)
 write(now)
 }
 const m4=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),one=new T.Vector3(1,1,1),tmp=new T.Vector3(),blobScale=new T.Vector3(R*2.9,1,R*2.9)
 function write(now){
 let n=DENOMS.map(()=>0);motion=false
 for(let c of chips.values()){
 let p=c.to,tilt=0
 if(c.from){let dur=c.lift>.3?500:320,u=(now-c.start)/dur
 if(u>=1){c.from=null;c.cur=null}
 else{motion=true;u=Math.max(0,u);let a=u<.5?2*u*u:1-(-2*u+2)**2/2;p=tmp.lerpVectors(c.from,c.to,a);p.y+=Math.sin(u*Math.PI)*c.lift;tilt=Math.sin(u*Math.PI)*(c.lift>.3?.35:0);c.cur=p.clone()}}
 if(n[c.d]>=CAP)continue
 q.setFromEuler(e.set(tilt,c.ry,0));m4.compose(p,q,one);inst[c.d].setMatrixAt(n[c.d]++,m4)
 }
 inst.forEach((o,d)=>{o.count=n[d];o.instanceMatrix.needsUpdate=true});r.shadowMap.needsUpdate=true
 let k=0;q.identity();for(let b of shots){if(k>=CAP)break;m4.compose(tmp.set(b.x+.035,.003,b.z+.045),q,blobScale);blobs.setMatrixAt(k++,m4)}
 blobs.count=k;blobs.instanceMatrix.needsUpdate=true
 k=0;for(let c of piles){if(k>=CAP)break;m4.compose(c.at,q,tmp.set(1,c.h,1));casters.setMatrixAt(k++,m4)}
 casters.count=k;casters.instanceMatrix.needsUpdate=true
 }
 function tick(now){
 cancelAnimationFrame(frame);let more=Math.abs(goal-pitch)>.001;pitch+=(goal-pitch)*.14
 if(motion){write(now);more=true}
 draw();if(more)frame=requestAnimationFrame(tick)
 }
 el.classList.add('fulltable');updateCards=deck3d(scene,cam,el,tex,draw);new ResizeObserver(size).observe(el);size();onQuality(size)
 // シェーダーを先にまとめて用意する(初めてALL-IN印などが出た瞬間に止まらないように)
 {let m=marker(0),keep=[puck.visible,m.visible];puck.visible=m.visible=true;key.castShadow=true;inst.forEach(o=>o.count=1);casters.count=1;blobs.count=1
 let done=()=>{write(performance.now());draw()}
 try{let p=r.compileAsync(scene,cam);puck.visible=keep[0];m.visible=false;p.then(done,done)}catch{puck.visible=keep[0];m.visible=false;done()}}
 return {angle(v){goal=[.67,.82,.59][v];tick(performance.now());setTimeout(()=>{if(last){aim();layout(last,false);draw()}},700)},update(s,fly){
 last=s;aim();layout(s,!simple&&fly!==0&&chips.size>0);cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}}
}
