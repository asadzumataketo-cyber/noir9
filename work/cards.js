import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {simple} from './fx.mjs'
import {asset} from './mobile.mjs'
// spot(k): 名前の枠 k 番目の人の伏せた手札を置く卓の上の位置(NOIR-Club で対戦相手が座っている時だけ。なければ名前の枠の所に浮かべる)
export function deck3d(scene,cam,el,tex,draw,spot){
 // 実物のカード(63×88mm、角の丸み3mm)の比: 幅1に対して高さ1.397、角の丸み0.048。表・裏・側面を別のマテリアルにする
 const ASP=88/63
 let geo=(()=>{let w=.5,h=ASP/2,r=3/63,d=.028,sh=new T.Shape();sh.moveTo(-w+r,-h);sh.lineTo(w-r,-h);sh.quadraticCurveTo(w,-h,w,-h+r);sh.lineTo(w,h-r);sh.quadraticCurveTo(w,h,w-r,h);sh.lineTo(-w+r,h);sh.quadraticCurveTo(-w,h,-w,h-r);sh.lineTo(-w,-h+r);sh.quadraticCurveTo(-w,-h,-w+r,-h)
 let front=new T.ShapeGeometry(sh,5),back=new T.ShapeGeometry(sh,5)
 for(let g of [front,back]){let uv=g.attributes.uv,p=g.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,(p.getX(i)+w)/(2*w),(p.getY(i)+h)/(2*h))}
 front.translate(0,0,d/2);back.rotateY(Math.PI);back.translate(0,0,-d/2)
 // 側面: ExtrudeGeometry の groups は 0=ふた, 1=側面。側面の三角形だけを取り出す
 let ex=new T.ExtrudeGeometry(sh,{depth:d,bevelEnabled:false,curveSegments:5});ex.translate(0,0,-d/2);ex=ex.index?ex.toNonIndexed():ex
 let sg=ex.groups.find(g=>g.materialIndex===1),side=new T.BufferGeometry()
 for(let k of ['position','normal','uv']){let at=ex.attributes[k],n=at.itemSize;side.setAttribute(k,new T.BufferAttribute(at.array.slice(sg.start*n,(sg.start+sg.count)*n),n))}
 return mergeGeometries([side,front.toNonIndexed(),back.toNonIndexed()],true)})()
 // まとめ画像(13列×5行、行は♠♥♦♣と裏面、列は A23456789TJQK)を1枚読み、カードごとに切り出す
 const atlas=new T.TextureLoader().load(asset('art/cards.webp'),()=>{for(let m of mats.values()){let t=m.userData.art;if(!t)continue;t.needsUpdate=true;m.map=m.emissiveMap=t;m.needsUpdate=true}draw()},undefined,()=>{})
 atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4
 function cut(t,c){let col,row;if(c==='?'){col=0;row=4}else{col='A23456789TJQK'.indexOf(c[0]);row='♠♥♦♣'.indexOf(c[1])}if(col<0||row<0)return false
 t.repeat.set(1/13,1/5);t.offset.set(col/13,1-(row+1)/5);return true}
 let mats=new Map(),pieces=new Map(),main=document.querySelector('main')
 const edge=new T.MeshStandardMaterial({color:0xf3e6cc,roughness:.6})
 function face(c){
 if(mats.has(c))return mats.get(c)
 let map=tex(256,g=>{
 g.scale(1,1/ASP)
 if(c==='?'){
 // 写真と同じ赤い裏面: 白い縁取りと細かい菱形の格子
 g.fillStyle='#f6f1e7';g.fillRect(0,0,256,350);g.fillStyle='#a8202f';g.fillRect(16,16,224,318)
 g.save();g.beginPath();g.rect(22,22,212,306);g.clip();g.strokeStyle='#e6a3a8';g.lineWidth=1.6;g.beginPath()
 for(let x=-340;x<640;x+=11){g.moveTo(x,0);g.lineTo(x+350,350);g.moveTo(x,0);g.lineTo(x-350,350)}g.stroke();g.restore()
 g.strokeStyle='#f6f1e7';g.lineWidth=2;g.strokeRect(22,22,212,306)
 }else{
 g.fillStyle='#f8f4ea';g.fillRect(0,0,256,350);g.globalAlpha=.05;for(let i=0;i<2600;i++){g.fillStyle=i%2?'#7a6a50':'#fff';g.fillRect(Math.random()*256,Math.random()*350,1,1)}g.globalAlpha=1
 g.fillStyle='♥♦'.includes(c[1])?'#bc1838':'#101828'
 g.font='bold 113px Georgia';g.fillText(c[0]=='T'?'10':c[0],14,105)
 g.font='85px Georgia';g.fillText(c[1],14,190)
 g.font='148px Georgia';g.fillText(c[1],109,310)
 }
 })
 map.anisotropy=4
 // デザインの画像があればそちらを使う(読み込み前は下のCanvasの絵、読み込み後に差し替え)
 let art=atlas.clone(),ok=cut(art,c),ready=ok&&atlas.image;if(ready)map=art
 // 紙の微光沢: 照明を受けつつ、暗い所でも読めるよう自己発光を少し足す
 let m=new T.MeshPhysicalMaterial({alphaTest:.5,map,roughness:.55,metalness:0,specularIntensity:.22,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.48,envMapIntensity:.12});m.userData.art=ok&&!ready?art:null;mats.set(c,m);return m
 }
 // 接地影: 角の丸いやわらかい影(縁ほど薄い)
 const soft=tex(128,g=>{g.clearRect(0,0,128,128);for(let i=0;i<14;i++){g.fillStyle='rgba(0,0,0,.06)';let m=4+i*2.6,r=18-i*.9;g.beginPath();g.roundRect(m,m,128-2*m,128-2*m,Math.max(2,r));g.fill()}})
 const shadowMat=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,opacity:.95}),shadowGeo=new T.PlaneGeometry(1.2,1.2*ASP+.06)
 let raf,until=0
 function sync(){
 let live=new Set(),now=performance.now(),count=0
 for(let e of main.querySelectorAll('#board .card,#hand .card,#enemy .card,.mini span')){
 let c=e.dataset.card||'?',box=e.closest('#hand,#enemy,#board,.mini'),i=Array.from(box.children).indexOf(e)
 let id=box.classList.contains('mini')?'seat'+Array.from(box.parentNode.parentNode.children).indexOf(box.parentNode):box.id
 let k=id+'-'+i
 live.add(k)
 let p=pieces.get(k)
 if(p&&p.c===c){p.el=e;continue}
 if(p){scene.remove(p.o,p.shadow);p.halo.material.dispose()}
 let o=new T.Mesh(geo,[edge,face(c),face('?')]),shadow=new T.Mesh(shadowGeo,shadowMat)
 scene.add(o,shadow)
 let flip=p&&p.c==='?'&&c!=='?'
 p={o,shadow,c,el:e,id,i,flip,peel:!!e.dataset.peel&&!simple,start:now+(simple?-900:Math.min(spot?2000:450,count++*(spot?110:65)))}
 let halo=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xffdc7e,transparent:true,opacity:0,depthWrite:false}));halo.scale.set(1.095,1.065,.9);halo.position.z=-.018;o.add(halo);p.halo=halo;pieces.set(k,p)
 }
 for(let [k,p] of pieces)if(!live.has(k)){scene.remove(p.o,p.shadow);p.halo.material.dispose();pieces.delete(k)}
 request(spot?3300:1700)   // 配札は1枚ずつずらすので、最後の1枚が置かれるまで描き続ける
 }
 function request(ms){
 until=Math.max(until,performance.now()+ms)
 cancelAnimationFrame(raf);raf=requestAnimationFrame(step)
 }
 function step(t){draw();if(t<until)raf=requestAnimationFrame(step)}
 const plane=new T.Plane(new T.Vector3(0,1,0),-.13),ray=new T.Raycaster(),v=new T.Vector2(),target=new T.Vector3(),cv=new T.Vector3()
 function update(){
 let rect=el.getBoundingClientRect()
 if(!rect.width)return
 cam.updateMatrixWorld()
 let now=performance.now()
 for(let p of pieces.values()){
 let {el:e,o,shadow,c,i,id}=p
 let b=e.getBoundingClientRect(),hand=id==='hand',mini=id.startsWith('seat')
 let on=mini&&spot?spot(+id.slice(4)+1):null
 o.visible=shadow.visible=!!b.width
 let glow=e.getAnimations().some(a=>a.playState==='running'&&a.effect.getComputedTiming().progress!=null)
 p.halo.material.opacity=glow?.88:0;p.halo.visible=glow
 if(!b.width)continue
 let u=Math.max(0,Math.min(1,(now-p.start)/(p.peel?1500:500))),a=1-(1-u)**3
 // 配る元: NOIR-Club ではディーラーの手元(卓の奥の中央)、それ以外は従来どおり右奥
 let ox=spot?.2:.9,oz=spot?-5.7:-4.1
 if(on){
 // 対戦相手の手札: 卓の上に伏せて置く(2枚を少しずらす)。表になったら(ショーダウン)表向きに寝かせる
 let yaw=Math.atan2(on.x,on.z),tx=Math.cos(yaw),tz=-Math.sin(yaw),sz=.78
 target.set(on.x+tx*(i?.28:-.28),on.y,on.z+tz*(i?.28:-.28))
 o.position.copy(target)
 if(p.flip){
 // ショーダウン: 置いた場所でその場に持ち上げて表に返す
 o.position.y+=Math.sin(u*Math.PI)*.45+.01*i
 o.rotation.set(Math.PI/2-a*Math.PI,0,yaw+(i?-.08:.08),'XYZ')
 }else{
 o.position.x+=(ox-target.x)*(1-a);o.position.z+=(oz-target.z)*(1-a);o.position.y+=Math.sin(u*Math.PI)*.9+.01*i
 o.rotation.set(c==='?'?Math.PI/2:-Math.PI/2,0,yaw+(i?-.08:.08)-(1-a)*1.2,'XYZ')}
 o.scale.set(sz,sz,sz)
 shadow.visible=true;shadow.position.set(target.x+.03,.015,target.z+.05);shadow.rotation.set(-Math.PI/2,0,yaw);shadow.scale.set(sz,sz,1)
 continue}
 let x=((b.left+b.width/2-rect.left)/rect.width-.5)*2,y=1-(b.top+b.height/2-rect.top)/rect.height*2
 v.set(x,y);ray.setFromCamera(v,cam)
 plane.constant=-(hand?.86+i*.055:mini?.63:.55)
 ray.ray.intersectPlane(plane,target)
 cv.copy(target).applyMatrix4(cam.matrixWorldInverse)
 let size=-cv.z*2*Math.tan(cam.fov*Math.PI/360)*b.height/rect.height/ASP
 if(hand||id==='enemy')size*=.94
 if(mini)size*=1.06
 let tilt=hand?.21:mini?.05:.31
 let spin=(hand||id==='enemy')?(i?-1:1)*.12:0
 let z=cam.rotation.x-tilt
 // 最後の1枚の演出(スクイーズ): 置いてから、ゆっくり端をめくって表にする
 let arc=p.peel?Math.sin(Math.min(1,u/.3)*Math.PI)*.15:Math.sin(u*Math.PI),turn=p.peel?Math.max(0,(u-.3)/.7):u,ease=turn<.7?turn*.35/.7:.35+(turn-.7)/.3*.65
 o.position.copy(target)
 if(!p.flip){o.position.x+=(ox-target.x)*(1-a);o.position.z+=(oz-target.z)*(1-a)}
 o.position.y+=arc*.79+.018
 o.rotation.set(z+arc*.25,c==='?'?Math.PI:(1-(p.peel?ease:u))*Math.PI,spin+arc*.15,'XYZ')
 o.scale.set(size,size*(hand||mini?1:1.03),size)
 shadow.position.set(o.position.x+.026,.02,o.position.z+.07);shadow.rotation.set(-Math.PI/2,0,spin);shadow.scale.set(size,size,1)
 if(mini)shadow.visible=false
 }
 }
 let observer=new MutationObserver(sync)
 for(let id of ['hand','board','enemy','seats']){let e=document.getElementById(id);if(e)observer.observe(e,{childList:true,subtree:true})}
 main.classList.add('card3d')
 main.addEventListener('noirfx',e=>request(e.detail))
 sync()
 return update
}
