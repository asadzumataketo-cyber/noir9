import {made,results} from './hand-mark.mjs'
import {settledPots} from './runout.mjs'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {simple} from './fx.mjs'
import {asset,level} from './mobile.mjs'
import {backArt} from './season/gear.mjs'
import {sfxAt,clayHit,dealMode} from './audio.mjs'
// 装備スキンの受け取り口(カード動作)。spin: フォールドの回転 rad/s(通常 6、ブーメラン 22)、curve: カーブ強度(通常 0、ブーメラン 3.5)
export const cardSkin={spin:6,curve:0}
import {muckMove} from './geki/moves.mjs'
import {foldHold} from './geki/three/hands.mjs'
import {handPeek} from './geki/peekhand.mjs'
import {Swipe} from './flick.mjs'
// spot(k): 名前の枠 k 番目の人の伏せた手札を置く卓の上の位置(NOIR-Club で対戦相手が座っている時だけ。なければ名前の枠の所に浮かべる)
export function deck3d(scene,cam0,el,tex,draw,hooks={},spot){
 // 実物のカード(63×88mm、角の丸み3mm)の比: 幅1に対して高さ1.397、角の丸み0.048。表・裏・側面を別のマテリアルにする
 const ASP=88/63
 let geo=(()=>{let w=.5,h=ASP/2,r=3/63,d=.032,C=10
 // 一人称で卓に寝た札を斜めから見ても「板」に見えないよう、表裏を細かい格子にして
 // 短辺方向へ自然な反り(中央が卓に接地し縁が約1mm浮く)を付ける。角は本物の円弧(3mm)で、表・裏・側面の輪郭は完全に一致
 let ys=[],mid=h-r
 for(let k=6;k>=1;k--)ys.push(-mid-r*Math.sin(k*Math.PI/12))
 for(let k=0;k<=16;k++)ys.push(-mid+2*mid*k/16)
 for(let k=1;k<=6;k++)ys.push(mid+r*Math.sin(k*Math.PI/12))
 const xm=y=>Math.abs(y)<=mid?w:(w-r)+Math.sqrt(Math.max(0,r*r-(Math.abs(y)-mid)**2))
 const pt=(j,i)=>[xm(ys[j])*(2*i/C-1),ys[j]]
 function cap(z,flip){let P=[],U=[],N=[];const put=(j,i)=>{let [x,y]=pt(j,i);if(flip)x=-x;P.push(x,y,z);U.push((x*(flip?-1:1)+w)/(2*w),(y+h)/(2*h));N.push(0,0,flip?-1:1)}
  for(let j=0;j<ys.length-1;j++)for(let i=0;i<C;i++){put(j,i);put(j,i+1);put(j+1,i+1);put(j,i);put(j+1,i+1);put(j+1,i)}
  let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));return g}
 // 側面: 表裏と同じ輪郭を反時計回りにたどり、外向きの法線で帯を張る(プラスチックの白い断面)
 let L=ys.length-1,loop=[]
 for(let j=0;j<=L;j++)loop.push(pt(j,C))
 for(let i=C-1;i>=0;i--)loop.push(pt(L,i))
 for(let j=L-1;j>=0;j--)loop.push(pt(j,0))
 for(let i=1;i<C;i++)loop.push(pt(0,i))
 let n=loop.length,nv=loop.map((p,k)=>{let a=loop[(k+n-1)%n],b=loop[(k+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;return [dy/l,-dx/l]})
 let len=[0];for(let k=1;k<=n;k++)len.push(len[k-1]+Math.hypot(loop[k%n][0]-loop[k-1][0],loop[k%n][1]-loop[k-1][1]))
 let P=[],N=[],U=[];const sv=(k,z)=>{let p=loop[k%n],q=nv[k%n];P.push(p[0],p[1],z);N.push(q[0],q[1],0);U.push(len[k]/len[n],z>0?1:0)}
 for(let k=0;k<n;k++){sv(k,-d/2);sv(k+1,-d/2);sv(k+1,d/2);sv(k,-d/2);sv(k+1,d/2);sv(k,d/2)}
 let side=new T.BufferGeometry();side.setAttribute('position',new T.Float32BufferAttribute(P,3));side.setAttribute('normal',new T.Float32BufferAttribute(N,3));side.setAttribute('uv',new T.Float32BufferAttribute(U,2))
 let all=mergeGeometries([side,cap(d/2,false),cap(-d/2,true)],true)
 // 反り: z += K·x²。中央は卓面に接地したまま縁が自然に反り上がり、法線も逆転置で曲げてエッジに光沢を流す
 const K=.068,pa=all.attributes.position,na=all.attributes.normal
 for(let i=0;i<pa.count;i++){let x=pa.getX(i),f=2*K*x;pa.setZ(i,pa.getZ(i)+K*x*x);let nx=na.getX(i)-f*na.getZ(i),ny=na.getY(i),nz=na.getZ(i),l=Math.hypot(nx,ny,nz)||1;na.setXYZ(i,nx/l,ny/l,nz/l)}
 all.computeBoundingSphere();all.computeBoundingBox()
 return all})()
 // まとめ画像(13列×5行、行は♠♥♦♣と裏面、列は A23456789TJQK)を1枚読み、カードごとに切り出す
 const atlas=new T.TextureLoader().load(asset('art/cards.webp'),()=>{for(let m of mats.values()){let t=m.userData.art;if(!t)continue;t.needsUpdate=true;m.map=m.emissiveMap=t;m.needsUpdate=true}hooks.upload?.(atlas);draw()},undefined,()=>{})
 atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=8
 function cut(t,c){let col,row;if(c==='?'){col=0;row=4}else{col='A23456789TJQK'.indexOf(c[0]);row='♠♥♦♣'.indexOf(c[1])}if(col<0||row<0)return false
 t.repeat.set(1/13,1/5);t.offset.set(col/13,1-(row+1)/5);return true}
 const fresh=[]   // 読み込めた札の絵。1コマに1枚ずつ差し替える(ショーダウンで何枚も一度に届いても、動きが止まらないように)
 let mats=new Map(),pieces=new Map(),main=document.querySelector('main')
 const result=document.createElement('div')
 result.setAttribute('role','status')
 result.style.cssText='position:absolute;z-index:30;left:50%;transform:translateX(-50%);top:2%;max-width:66%;max-height:17%;overflow:auto;background:#100f0aed;color:#fff7df;border-block:1px solid #ceae69;padding:1cqh 2cqw;text-align:center;font:500 clamp(12px,3.6cqh,23px)/1.35 var(--n-ja,sans-serif)'
 result.hidden=true
 document.getElementById('game').append(result)
 let previous,signature,mark
 function markCards(state,board,hand,club){
  const me=state?.seats?.find(p=>p.seat===state.me)
  const end=state?.phase==='end',live=me?.active&&!me.fold&&state.phase==='play'
  const key=board.join('')+'/'+hand.join('')
  if(previous!==state||signature!==key){
   previous=state;signature=key
   const groups=end?settledPots(state.seats):[]
   const won=board.length===5&&groups.some(g=>g.rank&&g.seats.includes(me))
   mark=(live||won)&&board.length>=3&&hand.length===2?made([...board,...hand]):null
   const rows=end&&(board.length===5||groups.every(g=>!g.rank))?results(groups,board,state.me):[]
   result.hidden=!rows.length
   result.replaceChildren()
   result.scrollTop=0
   for(const row of rows){
    const line=document.createElement('div'),role=document.createElement('strong')
    role.style.cssText='color:#ffdc85;font-size:1.32em;margin:0 1em;white-space:nowrap'
    role.textContent=row.role
    line.append(row.who,role,row.cards)
    result.append(line)
   }
  }
  if(!mark?.marked.size)return
  for(const p of pieces.values()){
   if(p.id!=='board'&&(p.id!=='hand'||club&&!simple&&peek.amt<.999))continue
   if(p.ready&&mark.marked.has(p.c)){
    p.halo.visible=true
    p.halo.material.opacity=.98
   }
  }
 }

 const edge=new T.MeshPhysicalMaterial({color:0xf3efe4,roughness:.36,metalness:0,specularIntensity:.55,clearcoat:.28,clearcoatRoughness:.32,envMapIntensity:.45})
 const getLinen=()=>{const l=mats._linen||(mats._linen=tex(128,g=>{g.fillStyle='#808080';g.fillRect(0,0,128,128);for(let y=0;y<128;y+=4)for(let x=0;x<128;x+=4){const v=((x+y)%8===0?148:112)+((Math.random()-.5)*18)|0;g.fillStyle='rgb('+v+','+v+','+v+')';g.fillRect(x,y,2,2)}},128));if(!l._ready){l._ready=true;l.colorSpace=T.NoColorSpace;l.wrapS=l.wrapT=T.RepeatWrapping;l.repeat.set(9,13);l.anisotropy=hooks.aniso||8}return l}
 // 高精細カードテクスチャ化: 非2のべき乗(504×704)を POT 1024×1024 へ高品質展開＋軽いアンシャープマスクで
 // 斜め角度のフロップ(場札)でも文字・スートの輪郭がボヤけず、ハードウェア異方性ミップマップ(16x)が最大限に効くようにする
 function sharpenCard(img){
  if(!img?.width||!img?.height)return null
  const W=1024,H=1024,cv=document.createElement('canvas');cv.width=W;cv.height=H
  const ctx=cv.getContext('2d',{willReadFrequently:true});if(!ctx)return null
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,0,0,W,H)
  try{
   const id=ctx.getImageData(0,0,W,H),src=id.data,out=new Uint8ClampedArray(src.length),amt=.52
   for(let y=1;y<H-1;y++){
    const row=y*W
    for(let x=1;x<W-1;x++){
     const i=(row+x)<<2,u=((row-W)+x)<<2,d=((row+W)+x)<<2,l=(row+x-1)<<2,r=(row+x+1)<<2
     for(let c=0;c<3;c++){
      const v=src[i+c],blur=(src[u+c]+src[d+c]+src[l+c]+src[r+c])*.25
      let s=v+(v-blur)*amt
      // インク(暗部)を締めて紙の白飛びを抑え、スポットライト下のフロップでも数字・スートがくっきり読めるようにする
      s=s<170?s*.88:170*.88+(s-170)*.94
      out[i+c]=s
     }
     out[i+3]=src[i+3]
    }
   }
   // 外周1pxは元画像を維持
   for(let x=0;x<W;x++){const t=x<<2,b=((H-1)*W+x)<<2;for(let c=0;c<4;c++){out[t+c]=src[t+c];out[b+c]=src[b+c]}}
   for(let y=0;y<H;y++){const l=(y*W)<<2,r=(y*W+W-1)<<2;for(let c=0;c<4;c++){out[l+c]=src[l+c];out[r+c]=src[r+c]}}
   id.data.set(out);ctx.putImageData(id,0,0)
  }catch{}
  const t=new T.CanvasTexture(cv)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=Math.min(16,hooks.aniso||16)
  t.minFilter=T.LinearMipmapLinearFilter
  t.magFilter=T.LinearFilter
  t.generateMipmaps=true
  t.needsUpdate=true
  return t
 }
 const publicFaces=new Map()
 // 場札(フロップ・ターン・リバー)も手札と同じスキン(face(c))を共有しつつ、
 // 斜め遠距離でのリネンバンプによるモアレとスポットライトの白飛びを抑え、文字・スートをくっきり保つ専用マテリアル
 function boardFace(c){
   if(c==='?')return face(c)
   if(publicFaces.has(c))return publicFaces.get(c)
   const base=face(c)
   const m=new T.MeshPhysicalMaterial({alphaTest:.5,map:base.map,bumpMap:getLinen(),bumpScale:.0016,roughness:.46,metalness:0,specularIntensity:.32,clearcoat:.14,clearcoatRoughness:.38,emissive:0xffffff,emissiveMap:base.map,emissiveIntensity:.20,envMapIntensity:.22})
   m.userData.art=base.userData.art
   publicFaces.set(c,m)
   return m
 }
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
 map.anisotropy=Math.min(16,hooks.aniso||8)
 // まとめ画像は最初に1回だけ端末へ送り、写し(clone)では送り直さない(ショーダウンで約10MBを送り直して止まっていた)
 // デザインの画像があればそちらを使う(読み込み前は下のCanvasの絵、読み込み後に差し替え)
 let ver=atlas.source.version,art=atlas.clone();atlas.source.version=ver;let ok=cut(art,c),ready=ok&&atlas.image;if(ready)map=art
 // 紙の微光沢・100%プラスチックのリネンエンボス加工: 照明を受けつつ、暗い所でも読めるよう自己発光を少し足す
 // 高画質: 1枚ずつの札の画像(504×704)を読み込み、POT 1024×1024＋鮮鋭化して差し替える。画質「低」では読まない
 if(!simple){let f=c==='?'?(localStorage.noirBack==='green'?'back-green':'back'):c[0]+({'♠':'s','♥':'h','♦':'d','♣':'c'})[c[1]];new T.TextureLoader().load(c==='?'&&backArt()||asset('art/cards/'+f+'.webp'),t=>{let put=()=>{const hi=sharpenCard(t.image)||t;if(hi!==t)t.dispose();else{t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(16,hooks.aniso||16)}let m=mats.get(c);if(m){m.userData.art=null;m.map=m.emissiveMap=hi;m.needsUpdate=true}let bm=publicFaces.get(c);if(bm){bm.userData.art=null;bm.map=bm.emissiveMap=hi;bm.needsUpdate=true}};(t.image.decode?.()??Promise.resolve()).catch(()=>{}).then(()=>{fresh.push(put);draw()})},undefined,()=>{})}
 const linen=getLinen()
 let m=new T.MeshPhysicalMaterial({alphaTest:.5,map,bumpMap:linen,bumpScale:.0065,roughness:.42,metalness:0,specularIntensity:.45,clearcoat:.28,clearcoatRoughness:.36,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.42,envMapIntensity:.28});m.userData.art=ok&&!ready?art:null;mats.set(c,m);return m
 }
 // 接地影: 角の丸いやわらかい影(縁ほど薄い)
 const soft=tex(128,g=>{g.clearRect(0,0,128,128);for(let i=0;i<14;i++){g.fillStyle='rgba(18,11,5,.085)';let m=3+i*.82,r=10-i*.34;g.beginPath();g.roundRect(m,m,128-2*m,128-2*m,Math.max(2,r));g.fill()}})
 const shadowMat=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,opacity:.95}),shadowGeo=new T.PlaneGeometry(1.16,1.16*ASP)
 let raf,until=0
 function sync(){
 let live=new Set(),now=performance.now(),count=0,dealt=[]
 for(let e of main.querySelectorAll('#board .card,#hand .card,#enemy .card,.mini span')){
 let c=e.dataset.card||'?',box=e.closest('#hand,#enemy,#board,.mini'),i=Array.from(box.children).indexOf(e)
 let id=box.classList.contains('mini')?'seat'+Array.from(box.parentNode.parentNode.children).indexOf(box.parentNode):box.id
 let k=id+'-'+i+'-'+(main.dataset.hand||'')
 live.add(k)
 let p=pieces.get(k)
 if(p&&p.c===c){p.el=e;continue}
 if(p){scene.remove(p.o,p.shadow);p.halo.material.dispose()}
 let o=new T.Mesh(geo,[edge,id==='board'?boardFace(c):face(c),face('?')]),shadow=new T.Mesh(shadowGeo,shadowMat)
 scene.add(o,shadow)
 let flip=p&&p.c==='?'&&c!=='?'
 p={o,shadow,c,el:e,id,i,flip,no:main.dataset.hand,peel:!!e.dataset.peel&&!simple,start:now+(simple?-900:Math.min(spot?2000:450,count++*(spot?110:65)))}
 let halo=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xffbf38,toneMapped:false,transparent:true,opacity:0,depthWrite:false}));halo.scale.set(1.11,1.08,.9);halo.position.z=-.018;o.add(halo);p.halo=halo;pieces.set(k,p)
 if(!flip&&!simple&&spot&&(id==='hand'||id.startsWith('seat')||id==='board'))dealt.push(p)
 }
 club=!!spot&&(hooks.canPeek?.()||[...main.querySelectorAll('#seats .seat')].some((s,n)=>spot(n+1)))
 if(club&&dealt.some(p=>p.id==='hand')&&peek.key!==main.dataset.hand){peek.key=main.dataset.hand;peek.amt=peek.goal=0}
 if(club&&main.dataset.phase==='end')peek.goal=1
 main.classList.toggle('peekwait',club&&!simple&&peek.goal<.05&&peek.key===main.dataset.hand&&!!main.querySelector('#hand .card'))
 main.classList.toggle('peekable',club&&!simple)
 dealMode.perCard=club&&!simple
 if(club&&dealt.length)schedule(dealt,now)
 let toss=new Map()   // 同じ人の2枚は一緒に捨てる
 for(let [k,p] of pieces)if(!live.has(k)){pieces.delete(k)
 if(club&&!simple&&(p.o.visible||p.id==='hand'&&p.base)&&(p.id==='hand'||p.id.startsWith('seat'))){let g=toss.get(p.id)||[];g.push(p);toss.set(p.id,g);continue}
 // NOIR-Club: 消える札(フォールド・ハンドの終わり)はディーラーの方へ回りながら滑らせ、速さを落として止めてから消す
 if(club&&!simple&&p.o.visible&&p.id!=='enemy'){gone.push({p,t:now+(p.id==='board'?120:0),from:p.o.position.clone(),ry:p.o.rotation.z,rx:p.o.rotation.x,sx:p.o.scale.x});continue}
 scene.remove(p.o,p.shadow);p.halo.material.dispose()}
 for(let g of toss.values()){g.sort((a,b)=>a.i-b.i);let n=gone.filter(x=>x.mv).length>>1,s=1+Math.floor(now)%9973,act=g[0].id==='hand'?null:hooks.fold?.(+g[0].id.slice(4)+1);
 if(g[0].id==='hand'&&g.length===2&&g.every(p=>p.no===main.dataset.hand)){
   const a=hooks.discard?.(now)
   if(a){
     const end=a.point(a.release,new T.Vector3()),mv=muckMove(g.map(()=>({x:end.x,z:end.z,yaw:.15})),MUCK,.78,s,n)
     g.forEach((p,i)=>{
       const start=p.o.position.clone(),q=p.o.quaternion.clone(),flat=new T.Quaternion().setFromEuler(new T.Euler(Math.PI/2,0,i?.10:-.07))
       const hold={yaw:.15,at(_,t,pos,rot){
         // 指先が手札に届くまで札を動かさない
         const u=Math.min(1,Math.max(0,(t-.15)/.07)),w=u*u*(3-2*u)
         a.point(t,pos);pos.x+=(i?1:-1)*.085;pos.y+=i*.009;pos.lerp(start,1-w);rot.copy(q).slerp(flat,w)
       }}
       gone.push({p,i,mv,hold,act:a,t:now+a.release*1000,from:start.clone(),q0:q.clone(),sx:p.o.scale.x,hero:true})
     });continue
   }
 }
 if(act&&(act.cards||now-act.t0>400))act=null   // その人が札を掴む動きを始めたところなら、手に付いていく
 if(act){act.cards=1;let h=foldHold(act,g.map(p=>({p:p.o.position.clone(),q:p.o.quaternion.clone()}))),r0=act.rel.p,mv=muckMove(g.map((p,i)=>({x:r0.x,z:r0.z,yaw:h.yaw})),MUCK,.78,s,n);g.forEach((p,i)=>gone.push({p,i,mv,hold:h,act,t:act.t0+act.release*1000,from:p.o.position.clone(),q0:p.o.quaternion.clone(),sx:p.o.scale.x}));continue}
 let mv=muckMove(g.map(p=>({x:p.o.position.x,z:Math.min(p.o.position.z,EDGE_Z),yaw:p.id==='hand'?0:p.o.rotation.z})),MUCK,.78,s,n);g.forEach((p,i)=>gone.push({p,i,mv,t:now,from:p.o.position.clone(),q0:p.o.quaternion.clone(),sx:p.o.scale.x}))}
 request(spot?3300:1700)   // 配札は1枚ずつずらすので、最後の1枚が置かれるまで描き続ける
 }
 // NOIR-Club の配り方: ディーラーの左から時計回りに1枚ずつ、2周。1枚ごとに腕を振って音を鳴らす
 // 場札はフロップの3枚を続けて、ターン・リバーは1枚
 let club=false,gone=[]
 const BOARD_TILT=+(localStorage.noirBoardTilt??.62),size0=b=>b.w
 const MUCK=hooks.muck?new T.Vector3(hooks.muck.x,.012,hooks.muck.z):new T.Vector3(-.5,.012,-3.3)   // 捨て札置き場(spots.mjs と同じ)
 // 札を捨てる(本人が選んだ Claude 版): はじいて低く飛び、フェルトをすべって止まる。フォールドした札は次のハンドまで置いておく
 const mk={},qf=new T.Quaternion(0,1,0,0),qm=new T.Quaternion(),vm=new T.Vector3()
 function muckStep3(g,now){let {p}=g,t=(now-g.t)/1000,w=Math.min(1,t/.16);
 if(t<0||g.hold&&!g.off){g.hold.at(g.i,(now-g.act.t0)/1000,g.from,g.q0);if(t>=0)g.off=true
  else{p.o.position.copy(g.from);p.o.quaternion.copy(g.q0);p.o.visible=true;p.halo.visible=false;p.shadow.visible=true;p.shadow.position.set(g.from.x+.03+g.from.y*.25,.013,g.from.z+.05+g.from.y*.35);p.shadow.rotation.set(-Math.PI/2,0,g.hold.yaw);return true}}
w=g.hero?1-(1-Math.min(1,t/.085))**2:w*w*(3-2*w)
 if(t>g.mv.dur+.15&&p.no!==main.dataset.hand){scene.remove(p.o,p.shadow);p.halo.material.dispose();return false}
 g.mv.at(g.i,Math.min(t,g.mv.dur),mk);p.o.position.copy(g.from).lerp(vm.set(mk.x,mk.y+.016,mk.z),w);p.o.quaternion.copy(g.q0).slerp(qm.set(mk.qx,mk.qy,mk.qz,mk.qw).multiply(qf),w);let s=g.sx+(.78-g.sx)*w;p.o.scale.set(s,s,s);p.o.visible=true
 p.halo.visible=false;p.shadow.visible=g.hero||t>.16;p.shadow.position.set(p.o.position.x+.02,.013,p.o.position.z+.03);p.shadow.rotation.set(-Math.PI/2,0,Math.atan2(2*(p.o.quaternion.w*p.o.quaternion.y+p.o.quaternion.x*p.o.quaternion.z),1-2*(p.o.quaternion.y**2+p.o.quaternion.x**2)));p.shadow.scale.set(s,s,1)
 return true}
 function muckStep(now){let moving=false;gone=gone.filter(g=>{if(g.mv){let k=muckStep3(g,now);if(k&&(now-g.t)/1000<g.mv.dur+.2)moving=true;return k}moving=true;let {p}=g,u=(now-g.t)/500;if(u>=1){scene.remove(p.o,p.shadow);p.halo.material.dispose();return false}u=Math.max(0,u);let a=1-(1-u)**3
 p.o.position.lerpVectors(g.from,MUCK,a);p.o.position.y=g.from.y*(1-a)+MUCK.y*a+Math.sin(u*Math.PI)*.04
 p.o.rotation.set(Math.PI/2,0,g.ry+a*2.4,'XYZ');let s=g.sx*(1-a*.15);p.o.scale.set(s,s,s);p.shadow.visible=false;p.halo.visible=false
 if(u>.8)p.o.scale.multiplyScalar(1-(u-.8)/.2);return true});return moving}
 // ピーク(NOIR-Club): 自分の手札は伏せたまま届き、上へドラッグした分だけめくれる。タップで一気に開く/閉じる。ショーダウンでは自動で開く
 const peek={amt:0,goal:0,key:'',drag:false,bias:0},hand3=handPeek(scene,c=>face(c).map)
 window.__noirPeekAmt=()=>peek.amt   // 試験用
 // カードプロテクター: 手札を開き終えたら、金のコインを2枚の上に「チャッ」と置く(新しいハンド・フォールドで消える)
 const guard=new T.Group()
 {let rim=new T.Mesh(new T.CylinderGeometry(.24,.24,.05,40),new T.MeshPhysicalMaterial({color:0xd8b056,metalness:.94,roughness:.22,clearcoat:.55,clearcoatRoughness:.12,envMapIntensity:1.45}))
 let face=new T.Mesh(new T.CircleGeometry(.19,40),new T.MeshPhysicalMaterial({map:tex(128,g=>{g.fillStyle='#1b1712';g.fillRect(0,0,128,128);g.strokeStyle='#d9b45e';g.lineWidth=5;g.beginPath();g.arc(64,64,54,0,7);g.stroke();g.fillStyle='#e6c477';g.font='bold 64px Georgia';g.textAlign='center';g.textBaseline='middle';g.fillText('N',64,68)}),metalness:.55,roughness:.30,clearcoat:.85,clearcoatRoughness:.08,envMapIntensity:1.25}))
 face.rotation.x=-Math.PI/2;face.position.y=.026;guard.add(rim,face);rim.castShadow=true;guard.visible=false;scene.add(guard)}
 let guardAt=0,guardKey=''
 const gn=new T.Vector3(),gu=new T.Vector3(),gc=new T.Vector3(),gt=new T.Vector3()
 function guardStep(now,handPieces){
 let open=club&&!simple&&peek.amt>.98&&peek.goal===1&&peek.key===main.dataset.hand&&handPieces.length===2&&handPieces.every(p=>p.o.visible)
 if(!open){guard.visible=false;guardKey='';return false}
 if(guardKey!==peek.key){guardKey=peek.key;guardAt=now+250;sfxAt('chip',.25+.25,.5,0,1.35)}
 let a=handPieces[0].o.position,b=handPieces[1].o.position,u=Math.min(1,Math.max(0,(now-guardAt)/250))
 let o0=handPieces[0].o,s=o0.scale.x,lift=(.09+(1-u)**2*1.2+Math.abs(Math.sin(u*Math.PI*2))*(1-u)*.1)*s
 gn.set(0,0,1).applyQuaternion(o0.quaternion);gu.set(0,1,0).applyQuaternion(o0.quaternion)
 gc.set((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);if(gn.dot(gt.copy(cam0.position).sub(gc))<0)gn.negate()
 {let f=Math.max(a.dot(gn),b.dot(gn));gc.addScaledVector(gn,f-gc.dot(gn))}   // 手前側の札の面より前に置く
 guard.visible=u>0;guard.scale.setScalar(s*1.05);guard.position.copy(gc).addScaledVector(gn,lift).addScaledVector(gu,-ASP*.22*s)
 guard.quaternion.setFromUnitVectors(gt.set(0,1,0),gn)
 return u<1}
 function peekStep(){if(peek.amt>.6)peek.seen=main.dataset.hand;let d=peek.goal-peek.amt;if(Math.abs(d)<.002){peek.amt=peek.goal;return false};peek.amt+=d*(peek.drag?.55:.22);return true}
 {let hand=document.getElementById('hand'),sy=0,sx=0,id=null,g0=0,moved=false,swipeDy=0,sw=null,seen=false
 if(hand){hand.addEventListener('pointerdown',e=>{if(!club||simple)return;id=e.pointerId;sy=e.clientY;sx=e.clientX;g0=peek.goal;moved=false;swipeDy=0;sw=hooks.flickOn?.()?new Swipe(sx,sy,performance.now()):null;seen=peek.seen===main.dataset.hand;peek.drag=true;hand.setPointerCapture?.(id);e.preventDefault()})
 hand.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;sw?.add(e.clientX,e.clientY,performance.now());let dy=sy-e.clientY,dx=Math.abs(e.clientX-sx);swipeDy=dy;if(Math.hypot(dy,dx)>6)moved=true;if(!moved)return;main.classList.remove('peekwait');let h=(hand.getBoundingClientRect().height||120)*1.1;peek.bias=Math.max(-1,Math.min(1,(dx-dy)/(dx+Math.abs(dy)+1)));peek.goal=Math.max(0,Math.min(1,g0+Math.max(dy,dx*.5)/h));request(400)})
 let up=e=>{if(e.pointerId!==id)return;id=null;peek.drag=false;if(sw){if(moved&&e.type==='pointerup'&&hooks.flickFold?.(sw,performance.now(),seen)){peek.goal=g0>.5?1:0;request(1600);return}}else if(moved&&g0>.75&&swipeDy>75&&hooks.onSwipeFold?.()){return}peek.goal=moved?(peek.goal>.55?1:0):(g0>.5?0:1);main.classList.toggle('peekwait',club&&peek.goal<1&&peek.key===main.dataset.hand);request(900)}
 hand.addEventListener('pointerup',up);hand.addEventListener('pointercancel',up)}}
 const GAP=130,FLY=390,EDGE_Z=4.3   // EDGE_Z: 自分の手札がまず滑ってくる卓の手前の位置
 function aimOf(p){if(p.id==='hand')return {x:0,z:6};if(p.id==='board')return hooks.board?.(p.i)??{x:(p.i-2)*1.6,z:0};let s=spot(+p.id.slice(4)+1);return s?{x:s.x,z:s.z}:null}
 function schedule(list,now){
 let items=list.map(p=>({p,t:aimOf(p)})).filter(q=>q.t)
 items.forEach(q=>{q.a=Math.atan2(q.t.x,q.t.z)})
 items.sort((a,b)=>a.p.id==='board'||b.p.id==='board'?a.p.i-b.p.i:a.p.i-b.p.i||b.a-a.a)
 let base=now+(items.some(q=>q.p.id!=='board')?300:100),boardGap=items.length===3&&items.every(q=>q.p.id==='board')?82:105
 items.forEach((q,j)=>{let isBoard=q.p.id==='board',gap=isBoard?boardGap:GAP,at=base+j*gap,pan=Math.max(-.7,Math.min(.7,q.t.x/8)),rate=.94+((j*3)%5)*.03
 q.p.start=at;q.p.at=at;q.p.deal=true;q.p.dx=q.t.x
 q.p.o0=hooks.flick?.(at-now,q.t.x,q.t.z,gap,at)||null;if(!q.p.o0)hooks.flick?.(at-now-60,q.t.x)   // o0: ディーラーの手から離れる場所
 sfxAt('deal',(at-now)/1000,.55+((j*7)%5)*.03,pan,rate)
 // 1.75g プラスチック札が地面効果を抜けてフェルトへ接地・滑走する瞬間の空間音
 clayHit('card',isBoard?.48:.36,pan,(at-now+FLY*.54)/1000,rate*1.04)})
 request(base-now+items.length*GAP+FLY+1700)
 }
 function request(ms){
 until=Math.max(until,performance.now()+ms)
 cancelAnimationFrame(raf);raf=requestAnimationFrame(step)
 }
 function step(t){draw(t,t<until);if(t<until){cancelAnimationFrame(raf);raf=requestAnimationFrame(step)}}   // 描いている間に request() が次を予約していることがある。二重に回さない
 const qb=new T.Quaternion(),qh=new T.Quaternion(),AX=new T.Vector3(1,0,0),hinge=new T.Vector3()
 const heroSeat=!!main.querySelector("#game")
 const plane=new T.Plane(new T.Vector3(0,1,0),-.13),ray=new T.Raycaster(),v=new T.Vector2(),target=new T.Vector3(),cv=new T.Vector3()
 function update(){
 if(fresh.length){fresh.shift()();if(fresh.length)draw()}
 let rect=el.getBoundingClientRect()
 if(!rect.width)return
 let cam=hooks.cam||cam0;cam.updateMatrixWorld()
 let now=performance.now()
 if(hooks.muck)MUCK.set(hooks.muck.x,.012,hooks.muck.z)
 const deck=hooks.deck?.()
 if(peekStep())request(120)
 if(gone.length&&muckStep(now))request(120)
 let hp=[...pieces.values()].filter(p=>p.id==='hand');if(guardStep(now,hp))request(120)
 // 札の枠の場所と、光っている札を、先にまとめて読む
 const revealed=[]
 let rects=new Map(),els=new Set(),lit=new Set();for(let p of pieces.values()){rects.set(p,p.el.getBoundingClientRect());els.add(p.el)}
 for(let a of main.getAnimations({subtree:true})){let f=a.effect;if(f?.target&&!f.pseudoElement&&a.playState==='running'&&els.has(f.target)&&f.getComputedTiming().progress!=null)lit.add(f.target)}
 for(let p of pieces.values()){
 let {el:e,o,shadow,c,i,id}=p
 let b=rects.get(p),hand=id==='hand',mini=id.startsWith('seat')
 let on=mini&&spot?spot(+id.slice(4)+1):null
 o.visible=shadow.visible=!!b.width
 if(id==='board'&&hooks.hide?.has(c)){o.visible=shadow.visible=false;continue}   // 演出が自分で描いている札
 let glow=lit.has(e)&&id!=='board'&&!hand
 p.halo.material.opacity=glow?.88:0;p.halo.visible=glow
 if(!b.width)continue
 let t0=p.start,F=null
 // 配る元: NOIR-Club ではディーラーの右手(NOIR-Nine の DealArm の指先)、それ以外は従来どおり右奥
 let ox=p.o0?p.o0.x:deck?.x??(spot?.67:.9),oy=spot?.59:0,oz=p.o0?p.o0.z:deck?.z??(spot?-4.42:-4.1)
 if(p.deal&&!p.flip){
 // 1枚目の動き: 手元を離れたカードが回りながら低く卓の上を滑り、速さを落として止まる
 let u1=(now-p.start)/FLY
 if(u1<0){o.visible=shadow.visible=false
 if(p.o0&&hooks.palm?.(p.at,now,cv)){o.visible=true;o.position.set(cv.x,cv.y+.012,cv.z);o.rotation.set(Math.PI/2,0,0);o.scale.set(.78,.78,.78)}   // 離すまでは、伏せたまま手の下にある
 continue}
 let tx,tz,ty,yaw,sz
 if(on){yaw=on.yaw??Math.atan2(on.x,on.z);let ax=Math.cos(yaw),az=-Math.sin(yaw);tx=on.x+ax*(i?.25:-.25);tz=on.z+az*(i?.25:-.25);ty=on.y+.004*i;sz=.78}
 else if(hand){let x=((b.left+b.width/2-rect.left)/rect.width-.5)*2;tx=x*1.1;tz=EDGE_Z-.35*i;ty=.01+.004*i;yaw=0;sz=.8}
 if(on||hand){
 if(u1<1||on){
 let u=Math.min(1,u1),dir=i?1:-1,tf=.56,prog,yPos,bank=0,pitchTilt=0,spinLeft
 if(u<tf){
  let s=u/tf;prog=.68*(s-.08*s*s)
  let rawY=ty+(oy-ty)*(1-s)**2+.085*Math.sin(s*Math.PI)
  // 1.75g プラスチック札の地面効果エアクッション: 着地直前(s>0.68)でふわりと水平化
  let flare=s>.68?Math.sin((s-.68)/.32*Math.PI)*.032:0
  yPos=rawY+flare;bank=Math.sin(s*Math.PI)*.085*dir;pitchTilt=(1-s)*.11
  spinLeft=1-.66*s
 }else{
  let s=(u-tf)/(1-tf);prog=.68+.32*(2*s-s*s)
  yPos=ty;bank=(1-s)*(1-s)*.018*dir;pitchTilt=0
  spinLeft=.34*(1-s)*(1-s)
 }
 o.position.set(ox+(tx-ox)*prog,yPos,oz+(tz-oz)*prog)
 o.rotation.set(Math.PI/2+pitchTilt,bank,yaw+(i?-.08:.08)+spinLeft*Math.PI*1.75*dir,'XYZ');o.scale.set(sz,sz,sz)
 shadow.visible=true;shadow.position.set(o.position.x+.03+o.position.y*.25,.015,o.position.z+.05+o.position.y*.35);shadow.rotation.set(-Math.PI/2,0,o.rotation.z);shadow.scale.set(sz,sz,1)
 continue}
 // 自分の手札: 手前に滑ってきたカードを、指で持ち上げて手元で表にする
 F={x:tx,z:tz};t0=p.start+FLY+140}
 }
 let u=Math.max(0,Math.min(1,(now-t0)/(p.peel?1500:F?620:450))),a=1-(1-u)**3
 if(on){
 // 対戦相手の手札: 卓の上に伏せて置く(2枚を少しずらす)。表になったら(ショーダウン)表向きに寝かせる
 let yaw=on.yaw??Math.atan2(on.x,on.z),tx=Math.cos(yaw),tz=-Math.sin(yaw),sz=.78
 target.set(on.x+tx*(i?.25:-.25),on.y,on.z+tz*(i?.25:-.25))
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
 if(hand||id==='enemy')size*=hand&&club?1.01:.94
 if(mini)size*=1.06
 let tilt=hand?.21:mini?.05:.31
 let spin=(hand||id==='enemy')?(i?-1:1)*.12:0
 let z=cam.rotation.x-tilt
 if(hand&&club&&!simple){
   // 伏せた時は寝かせ、めくるほど元の角度に戻す
   const w=Math.max(0,1-peek.amt*3)
   const flat=w*w*(3-2*w)
   z+=(-Math.PI/2+.055-z)*flat
   spin*=1-.6*flat
   // 閉じた札の中心は卓面に固定。開く時だけ画面基準の位置へ移る。
   if(heroSeat){
     const k=flat*(u*u*(3-2*u))
     target.lerp(cv.set(i?.18:-.54,.031+i*.006,4.36),k)
     size+=(.744-size)*k
   }
 }
 let bAt=id==='board'&&hooks.board?hooks.board(i):null
 // 場の札: 卓の中央に一列。低い目線では寝かせると細い線にしか見えないので、手前の辺を卓に付けたまま奥の辺を BOARD_TILT だけ起こす
 if(bAt){let h=size0(bAt)*ASP/2,th=BOARD_TILT;size=bAt.w;target.set(bAt.x,.012+h*Math.sin(th),bAt.z+h-h*Math.cos(th));z=-Math.PI/2+th}
 // 最後の1枚の演出(スクイーズ): 置いてから、ゆっくり端をめくって表にする。通常ボードは低い弾道で滑ってきて着地直前にスッと表へ返る
 let lift=F?.30:p.deal?.12:.85,arc=p.peel?Math.sin(Math.min(1,u/.3)*Math.PI)*.14:Math.sin(u*Math.PI)*lift,turn=p.peel?Math.max(0,(u-.3)/.7):p.deal&&!F?Math.max(0,(u-.48)/.52):u,ease=turn<.7?turn*.35/.7:.35+(turn-.7)/.3*.65
 let settle=id==='board'&&p.deal&&u>.84&&u<1?Math.sin((u-.84)/.16*Math.PI)*.012:0
 o.position.copy(target)
 if(F){o.position.x+=(F.x-target.x)*(1-a);o.position.z+=(F.z-target.z)*(1-a);o.position.y+=(.01-target.y)*(1-a)}
 else if(!p.flip){o.position.x+=(ox-target.x)*(1-a);o.position.z+=(oz-target.z)*(1-a);if(p.deal)o.position.y+=(oy-target.y)*(1-a)**2}
 o.position.y+=arc*.76+.018+settle
 let fl=p.peel?ease:p.deal&&!F?turn*turn*(3-2*turn):u
 p.ready=u>=1
 if(id==="board"&&p.ready&&c!=="?")revealed[i]=c
 let pk=0
 if(hand&&club&&!simple){let q=peek.amt;fl=q<.5?q*.6:.3+(q-.5)*1.4;pk=Math.sin(Math.min(1,q)*Math.PI)}   // めくっている途中は手前を少し持ち上げる
 if(hand&&club&&!simple&&c!=='?'){
 // ピーク: 奥の辺を支点に、手前の辺を持ち上げるようにめくる(途中は少し浮かせて光を受ける)
 let th=(1-fl)*Math.PI
 o.rotation.set(F?z*a+(-Math.PI/2)*(1-a)+arc*.25:z+arc*.25,0,spin+arc*.15,'XYZ');o.scale.setScalar(size)
 if(u>=1&&hand)(p.base||(p.base={p:new T.Vector3(),q:new T.Quaternion()})),p.base.p.copy(o.position),p.base.q.copy(o.quaternion),p.base.s=size;else p.base=null
 qb.copy(o.quaternion);qh.setFromAxisAngle(AX,th);o.quaternion.multiply(qh)
 hinge.set(0,ASP*.15*size,0);let h1=hinge.clone().applyQuaternion(qb),h2=hinge.applyQuaternion(o.quaternion);o.position.add(h1.sub(h2));   // 伏せている時は半枚ぶん奥、開くと元の位置
 o.position.y+=pk*.04
 }else{
 o.rotation.set((F?z*a+(-Math.PI/2)*(1-a)+arc*.25:z+arc*.25)-pk*.35,c==='?'?Math.PI:(1-fl)*Math.PI,spin+arc*.15+pk*.06*(i?-1:1),'XYZ')
 if(pk)o.position.y+=pk*.05}
 o.scale.setScalar(size)
 shadow.position.set(o.position.x+.026,.02,o.position.z+.07);shadow.rotation.set(-Math.PI/2,0,spin);shadow.scale.set(size,size,1)
 if(mini)shadow.visible=false
 }
 if(club&&!simple&&peek.key===main.dataset.hand){hand3.update(hp,peek.amt,peek.bias);hooks.onPeek?.(peek.amt)}else{hand3.hide();hooks.onPeek?.(0)}
 const gap=revealed.findIndex(c=>!c)
 markCards(hooks.state?.(),gap<0?revealed:revealed.slice(0,gap),hp.map(p=>p.c),club)
 hooks.after?.([...pieces.values()])   // 演出(work/geki)が札を動かす口
 }
 // 試験用: 札(自分の手札・場の札)が画面のどこに見えているか。peek は、のぞいている量(0=伏せたまま 1=開いた)
 window.__noirPeek=v=>{peek.goal=peek.amt=v;peek.key=main.dataset.hand;request(200)}
 window.__noirCards=()=>{let out=[],q=new T.Vector3(),R=el.getBoundingClientRect(),c=hooks.cam||cam0,add=(o,id)=>{if(!o.visible)return;o.updateWorldMatrix(true,true);let g=o.geometry||null,b=[1e9,1e9,-1e9,-1e9];o.traverse(m=>{let p=m.geometry?.attributes.position;if(!p)return;for(let i=0;i<p.count;i++){q.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(c);let x=R.left+(q.x+1)/2*R.width,y=R.top+(1-q.y)/2*R.height;b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)]}});out.push({id,b:b.map(Math.round)})}
 for(let p of pieces.values())add(p.o,p.id);hand3.each?.(m=>add(m,'hand'));if(guard.visible)add(guard,'hand');return out}
 hooks.warm=()=>hand3.warm()   // のぞく動きの材質を先に用意する
 hooks.open=()=>{let now=performance.now(),t=0;for(let p of pieces.values())if(p.id==='board')t=Math.max(t,p.start+(p.peel?1500:450)-now);return t}   // 場の札が全部開くまでの残り(ミリ秒)
 main.boardOpenIn=hooks.open   // 試験(leaktest.mjs)からも見る
 hooks.map=c=>face(c).map;hooks.tilt=BOARD_TILT
 let observer=new MutationObserver(sync)
 for(let id of ['hand','board','enemy','seats']){let e=document.getElementById(id);if(e)observer.observe(e,{childList:true,subtree:true})}
 main.classList.add('card3d')
 main.addEventListener('noirfx',e=>request(e.detail))
 sync()
 return update
}
