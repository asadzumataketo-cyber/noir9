import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {simple} from './fx.mjs'
export function deck3d(scene,cam,el,tex,draw){
 let geo=new RoundedBoxGeometry(1,1.36,.028,2,.014)
 let mats=new Map(),pieces=new Map(),main=document.querySelector('main')
 const edge=new T.MeshStandardMaterial({color:0xf3e6cc,roughness:.6})
 function face(c){
 if(mats.has(c))return mats.get(c)
 let map=tex(256,g=>{
 g.scale(1,1/1.36)
 if(c==='?'){
 g.fillStyle='#301423';g.fillRect(0,0,256,350)
 g.strokeStyle='#a16c44';g.lineWidth=4;g.beginPath()
 for(let x=-340;x<640;x+=31){g.moveTo(x,0);g.lineTo(x+350,350);g.moveTo(x,0);g.lineTo(x-350,350)}g.stroke()
 g.strokeStyle='#ffdd96';g.lineWidth=12;g.strokeRect(6,6,244,336)
 g.fillStyle='#ffda8e';g.font='bold 154px Georgia';g.fillText('♠',50,220)
 }else{
 g.fillStyle='#fffaf0';g.fillRect(0,0,256,350)
 g.fillStyle='♥♦'.includes(c[1])?'#bc1838':'#101828'
 g.font='bold 113px Georgia';g.fillText(c[0]=='T'?'10':c[0],14,105)
 g.font='85px Georgia';g.fillText(c[1],14,190)
 g.font='148px Georgia';g.fillText(c[1],109,310)
 }
 })
 map.anisotropy=4
 // 紙の微光沢: 照明を受けつつ、暗い所でも読めるよう自己発光を少し足す
 let m=new T.MeshPhysicalMaterial({map,roughness:.55,metalness:0,specularIntensity:.22,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.32,envMapIntensity:.12});mats.set(c,m);return m
 }
 // 接地影: 角の丸いやわらかい影(縁ほど薄い)
 const soft=tex(128,g=>{g.clearRect(0,0,128,128);for(let i=0;i<14;i++){g.fillStyle='rgba(0,0,0,.06)';let m=4+i*2.6,r=18-i*.9;g.beginPath();g.roundRect(m,m,128-2*m,128-2*m,Math.max(2,r));g.fill()}})
 const shadowMat=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,opacity:.95}),shadowGeo=new T.PlaneGeometry(1.2,1.58)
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
 let o=new T.Mesh(geo,[edge,edge,edge,edge,face(c),face('?')]),shadow=new T.Mesh(shadowGeo,shadowMat)
 scene.add(o,shadow)
 let flip=p&&p.c==='?'&&c!=='?'
 p={o,shadow,c,el:e,id,i,flip,peel:!!e.dataset.peel&&!simple,start:now+(simple?-900:Math.min(450,count++*65))}
 let halo=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xffdc7e,transparent:true,opacity:0,depthWrite:false}));halo.scale.set(1.095,1.065,.9);halo.position.z=-.018;o.add(halo);p.halo=halo;pieces.set(k,p)
 }
 for(let [k,p] of pieces)if(!live.has(k)){scene.remove(p.o,p.shadow);p.halo.material.dispose();pieces.delete(k)}
 request([...pieces.values()].some(p=>p.peel&&now-p.start<1500)?1700:1350)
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
 o.visible=shadow.visible=!!b.width
 let glow=e.getAnimations().some(a=>a.playState==='running'&&a.effect.getComputedTiming().progress!=null)
 p.halo.material.opacity=glow?.88:0;p.halo.visible=glow
 if(!b.width)continue
 let u=Math.max(0,Math.min(1,(now-p.start)/(p.peel?1500:500))),a=1-(1-u)**3
 let x=((b.left+b.width/2-rect.left)/rect.width-.5)*2,y=1-(b.top+b.height/2-rect.top)/rect.height*2
 v.set(x,y);ray.setFromCamera(v,cam)
 plane.constant=-(hand?.86+i*.055:mini?.63:.55)
 ray.ray.intersectPlane(plane,target)
 cv.copy(target).applyMatrix4(cam.matrixWorldInverse)
 let size=-cv.z*2*Math.tan(cam.fov*Math.PI/360)*b.height/rect.height/1.36
 if(hand||id==='enemy')size*=.94
 if(mini)size*=1.06
 let tilt=hand?.21:mini?.05:.31
 let spin=(hand||id==='enemy')?(i?-1:1)*.12:0
 let z=cam.rotation.x-tilt
 // 最後の1枚の演出(スクイーズ): 置いてから、ゆっくり端をめくって表にする
 let arc=p.peel?Math.sin(Math.min(1,u/.3)*Math.PI)*.15:Math.sin(u*Math.PI),turn=p.peel?Math.max(0,(u-.3)/.7):u,ease=turn<.7?turn*.35/.7:.35+(turn-.7)/.3*.65
 o.position.copy(target)
 if(!p.flip){o.position.x+=(.9-target.x)*(1-a);o.position.z+=(-4.1-target.z)*(1-a)}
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
