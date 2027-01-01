import {salon,lightDealer} from './salon.mjs'
import {deck3d} from './cards'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js'
import {ShaderPass} from 'three/examples/jsm/postprocessing/ShaderPass.js'
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {setupClubEnvironment} from './env.mjs'
// 設計図 Noir-A01 の円卓は Ø2200 の正円(1単位 ≈ 180mm、半径6.1)。席の中心は半径1490mm ≈ 8.3
// 卓は本人の NOIR-Club の楕円(横5.84m×奥3.84m)に合わせて横長。会場が読めない時の自前の卓も同じ形
const SX=1.52*TABLE_W,SEAT_R=8.3
// NOIR-Nine の対戦相手 Guest 01〜08 の立ち位置と、卓の上の置き場所(手札・チップ・ポット・場の札・ボタン)は spots.mjs にまとめた
import {GUEST_AT,SEAT_GAP,K_CLUB,facing,columnsAt,maxHeight,A,B,TABLE_W} from './spots.mjs'
import {moveGuest,moveChairs} from './seats.mjs'
import {seatView} from './seat-view.mjs'
const DLOOK=+(localStorage.noirDealerLook??1)   // ディーラーの見た目。本人の選択で 1(白い上着と金の仮面、札なし)。0 今まで、2 札だけ、3 両方は比べる用に残す
const HAND={k:+(localStorage.noirHandK||.8),out:+(localStorage.noirHandOut||.16),back:+(localStorage.noirHandBack||-.06)}   // 自分の手の大きさ・左右の開き・手前への引き(NOIR-Club の単位)
import {on as fxOn,opts as fxOpts,simple} from './fx.mjs'
import {sfxAt,clayHit} from './audio.mjs'
import {setQuality,scenePixels,reducedCamera,useShadows,onQuality,onPause,onResume,level,asset,frameSample,fps,haptic} from './mobile.mjs'
import {CheckMotionController} from './geki/knock.mjs'
import {CHIP,PUSH,UNIT_PER_MM as MM} from './geki/core/const.mjs'
import {planPush} from './geki/core/push.mjs'
import {pose} from './hall'
import {tableRigs} from './avatar/table-rigs.mjs'
import {DENOMS,breakdown,columns,columnsOf,ledger,take} from './chips.mjs'
import {MyGrab,settleMove} from './geki/three/mygrab.mjs'
import {FlickHand} from './geki/three/flickhand.mjs'
import {markSpot} from './flick.mjs'
import {A as EDGE_A,B as EDGE_B} from './spots.mjs'
import {chipKind,chipMove} from './geki/moves.mjs'
import {planThrow} from './geki/heavy.mjs'
import {handChip,PUSH_AT} from './geki/three/hands.mjs'
import {DYES as suitDyes} from './avatar/noir-rig.mjs'
import {HeroArms,tint,SIZE as ARM_SIZE} from './geki/three/heroarms.mjs'
import {GATHER,planFall} from './geki/fall.mjs'
import {buttonAside,goalOf,keepOut} from './geki/keep.mjs'
import {DealerHand} from './geki/three/dealer.mjs'
import {dressClub,dressBaize,feltBase,lowTint} from './feltwood.mjs'
import {chipEdge,armColor,watchGlb} from './season/gear.mjs'
import {watchMesh,watchFit} from './avatar/trinkets.mjs'
import {light,putAt,sendAt,sendBones} from './light.mjs'
import {LOOK,FINISH,frame as lookFrame,clearDeco,dressRoom,lampGlow,person,swapLook,RoomPass} from './look.mjs'
// 卓・チップ・光源・カメラ。チップは額面ごとに InstancedMesh 1つで描く。
export function setup(el){
 let view=seatView(4),BOARD_AT=view.board,pendant=null
 const MUCK={...view.muck},seatSpots=k=>view.spots[k]
 const toRoom=(o,z=0)=>{if(!o)return;o.rotation.y=-view.yaw
   const p=view.point({x:0,z});o.position.x=p.x;o.position.z=p.z;o.updateMatrixWorld(true)}
 function alignGuests(){
   if(!guests)return
   for(let k=1;k<9;k++){
     const g=guests[k];if(!g)continue
     const pose=view.pose(k)
     g.userData.originalQ??=g.quaternion.clone()
     g.quaternion.copy(g.userData.originalQ)
     g.rotateOnWorldAxis(new T.Vector3(0,1,0),pose.yaw-facing(GUEST_AT[9-k]))
     g.position.x=pose.x/K_CLUB;g.position.z=pose.z/K_CLUB
     g.userData.pov=view.index
   }
   guestRoot.updateMatrixWorld(true)
 }
 function setSeat(s){
   const me=Number.isInteger(s.me)&&s.me>=0&&s.me<9?s.me:4
   const seat=(me+5)%9
   main.dataset.pov=String(me+1)
   if(view.index===seat)return false
   view=seatView(me);BOARD_AT=view.board;Object.assign(MUCK,view.muck)
   Object.assign(look,{yaw:0,pitch:0,gy:0,gp:0,drag:null});hp=null
   foc.set(0,0,0);focGoal.set(0,0,0)
   for(const e of document.querySelectorAll('#seats .seat'))e.style.removeProperty('opacity')
   if(clubOn){toRoom(clubRoom);toRoom(dealer);toRoom(pendant,-5.3);alignGuests()}
   roomPass.again?.();r.shadowMap.needsUpdate=true
   return true
 }

 // 画質「高」「中」は composer の中で輪郭をなめらかにするので、画面そのものの4倍の下描きは作らない(見た目は同じで、使うメモリが減る)
 const AA=simple||level()==='low'||localStorage.noirFull==='1',r=new T.WebGLRenderer({antialias:AA,alpha:true,powerPreference:'high-performance'}),scene=new T.Scene(),cam=new T.PerspectiveCamera(26.42,1,.1,100)
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.04
 // 斜めから見る札やチップの模様がぼけないよう、異方性フィルタを端末の上限(最大16)まで使う
 const ANISO=Math.min(16,r.capabilities.getMaxAnisotropy?.()||4)
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.shadowMap.autoUpdate=false
 el.append(r.domElement);let updateCards;const main=document.querySelector('main')
 // 奥のぼけ: 画面の上(卓の奥)ほど強くぼかす1回の処理。手元・場札・操作部はぼかさない。シンプルモードでは使わない
 const composer=new EffectComposer(r,new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:4})),blur=new ShaderPass({uniforms:{tDiffuse:{value:null},px:{value:new T.Vector2(1,1)},from:{value:.64},to:{value:.92},amount:{value:3.2},drama:{value:0}},
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:LOOK?FINISH:`uniform sampler2D tDiffuse;uniform vec2 px;uniform float from,to,amount;varying vec2 vUv;
 const vec2 P[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
 void main(){float t=smoothstep(from,to,vUv.y);vec4 c=texture2D(tDiffuse,vUv);if(t<.01){gl_FragColor=c;return;}
 vec2 r=px*amount*t;vec4 s=c;for(int i=0;i<12;i++)s+=texture2D(tDiffuse,vUv+P[i]*r);gl_FragColor=s/13.;}`})
 const outP=new OutputPass();const roomPass=LOOK&&localStorage.noirFull!=='1'?new RoomPass(scene,cam,blur,()=>!look.yaw&&!look.pitch&&Math.abs(turnYawGoal-turnYaw)<.002&&!shakes.length&&!window.__noirView&&blur.uniforms.amount.value>.01,()=>light.on&&!window.__noirView&&blur.uniforms.amount.value>.01):new RenderPass(scene,cam)
 r.domElement.addEventListener('webglcontextrestored',()=>roomPass.again?.())   // 端末が絵を捨てた時は、部屋を描き直す
 composer.addPass(roomPass);composer.addPass(blur);composer.addPass(outP)
 if(!AA){let w=composer.writeBuffer;w.samples=0;w.depthBuffer=false}   // 仕上げの1枚(四角を1つ描くだけ)には、4倍の下描きも奥行きもいらない
 main.classList.toggle('dof',!simple)
 // 低い着席目線: 自分の席の少し上から卓を見る。相手の番にはその席の方へ少しだけ寄る(foc)
 // 一人称の視点: 本人の NOIR-Club.blend のカメラ(卓の手前の席、床から2.32m・卓面から1.22m、下向き22.4°、縦の画角52.8°)を卓の単位に直したもの
 // d=目から卓面の注視点までの距離、z=注視点の奥行き、w=その距離での横の半分の幅。視点ボタンの残り2つは少し高い・低い
 // 本人が選んだ「案B」: 卓面から0.5(NOIR-Club の単位)の座った目線。卓の手前の縁から0.4ほど後ろ、下向き16°。
 // 視点ボタンの2つ目は NOIR-Club のカメラそのもの(卓面から1.22)、3つ目はその中間
 const PITCHES=[.31,.391,.35],EYE={d:11.25,z:-1.51,w:12.35}
 // 画角の広さ(1 が前の画角。目線の高さは変えない)
 const tableHalfWidth=Math.tan(85*Math.PI/360)
 const customWidth=+localStorage.noirWide, WIDE=Math.min(1.4,Math.max(.8,customWidth||1.28))
 // ディーラーの配る腕(NOIR-Nine の DealArm)。カードを1枚出すたびに手首を返すように小さく振る(配る先の方へ少し向く)
 let dealArm=null,flicks=[],dealHand=null
 const qa=new T.Quaternion(),ea=new T.Euler()
 // 札を手で引き出して配る(geki/three/dealer.mjs)。重いとき・画質「低」では、下の腕を振るだけの動きにする
 const dealOn=()=>!!dealHand&&!simple&&dealer?.visible&&rigsT.hands
 function dealFlick(delay,x,z,gap,at){if(!dealArm||simple)return null;if(z!=null)return dealOn()?view.point(dealHand.add(at,view.inverse({x,z}),gap)):null;flicks.push({t:performance.now()+delay,yaw:Math.max(-1,Math.min(1,x/9))*.26})}
 function dealStep(){
 if(!dealArm)return
 dealHand?.step(performance.now())
 let now=performance.now(),rx=0,ry=0
 flicks=flicks.filter(f=>{let u=(now-f.t)/270;if(u>1)return false;if(u<0)return true;let w=u<.35?u/.35:1-(u-.35)/.65;w=w*w*(3-2*w);rx+=-.12*w;ry+=f.yaw*w;return true})
 dealArm.o.quaternion.copy(dealArm.q).multiply(qa.setFromEuler(ea.set(rx,ry,0)))}
 // ドラッグで見回す(座ったまま首を回す)。指を離すと正面へ戻る
 const camL=cam.clone(),UP=new T.Vector3(0,1,0),look={yaw:0,pitch:0,gy:0,gp:0,drag:null};let turnYaw=0,turnYawGoal=0
 let pitch=PITCHES[0],goal=pitch,frame,tickAt=0,inTick=false,last=null,foc=new T.Vector3(),focGoal=new T.Vector3(),focusSeat=null,camCue=null
 function pulseCam(x,z,pitchOff=-.02,ms=1100){if(reducedCamera()||localStorage.noirMotion==='off'||simple)return;camCue={x,z,pitchOff,until:performance.now()+ms};aimGoal()}
 function aim(neutral){
 const seated=clubOn&&level()!=='low'
 const focusTable=seated&&!customWidth&&cam.aspect>1
 const side=seated&&view.corner
 const lean=seated?view.lean:0
 const f=neutral||reducedCamera()||localStorage.noirMotion==="off"?0:1,tx=foc.x*f,tz=EYE.z+foc.z*f,d=EYE.d*(1-.05*f*Math.min(1,foc.length()/.6)-.035*f*dramaVal)
 if(side){
   // Move the eye in front of the near shoulder. Keep all three height
   // settings relative to the same resting pitch and retain the zoom cue.
   const delta=pitch-PITCHES[0],z=(focusTable?9.15:7.8)+(d-EYE.d)+foc.z*f
   const y=(focusTable?3.62:2.75)+7*Math.sin(delta)
   cam.position.set(tx+lean,y,z)
   cam.lookAt(tx+lean*.5,y-5*Math.tan(.407+delta),z-5)
 }else{
   cam.position.set(tx+lean,d*Math.sin(pitch),tz+d*Math.cos(pitch)-(lean ? .55 : 0))
   const reach=cam.position.z-4.35
   cam.lookAt(tx+lean*(1-(cam.position.z-tz)/reach),0,tz)
 }
 if(focusTable){
   cam.position.z+=side?.96:lean?1.06:.60
   cam.position.y+=.06
   cam.rotateX(side?-.016:-.072)
   cam.rotateOnWorldAxis(UP,-BOARD_AT[2].x*.021)
 }
 let w=main.clientWidth,h=main.clientHeight;cam.setViewOffset(w,h,0,-h*(w>h?-.01:.09),w,h);cam.updateMatrixWorld()
 // 見回し: 配置やカードの位置合わせは正面の向き(camL)で行い、描く時だけ首を回した向きにする
 camL.copy(cam,false);camL.updateMatrixWorld()   // false: 演出の飾り(cam の子)まで写さない。写すと毎コマ増え続け、遊ぶほど重くなる
 if(!neutral&&!reducedCamera()&&localStorage.noirMotion!=='off'&&!simple&&!window.__noirView){
  const br=Math.sin(performance.now()*.00145)
  cam.position.y+=br*.009-peekVal*.11;cam.position.z-=peekVal*.18;cam.rotateX(br*.0012-peekVal*.026);cam.updateMatrixWorld()
 }
 if(!neutral&&window.__noirView){let v=window.__noirView;cam.clearViewOffset();cam.position.set(...v.p);cam.lookAt(...v.t);cam.fov=v.f;cam.updateProjectionMatrix();cam.updateMatrixWorld()}   // 試験用: 寄った画像を撮る視点
 if(!neutral&&!reducedCamera()&&localStorage.noirMotion!=='off'&&!simple&&!window.__noirView&&!look.drag&&Math.abs(turnYaw)>.0005){cam.rotateOnWorldAxis(UP,turnYaw);cam.updateMatrixWorld()}
 if(!neutral&&(look.yaw||look.pitch)){cam.rotateOnWorldAxis(UP,look.yaw);cam.rotateX(look.pitch);cam.updateMatrixWorld()}
 if(!neutral&&shakes.length){let now=performance.now(),k=0;shakes=shakes.filter(t0=>{let u=(now-t0)/140;if(u>1)return false;if(u>0)k+=Math.sin(u*Math.PI)*(1-u);return true});if(k){if(localStorage.noirShake==="half")k*=.5;cam.position.y-=k*.035;cam.rotateX(-k*.006);cam.updateMatrixWorld()}}
 }
 let baseBlur=3.2,peekAmt=0,peekVal=0
 function size(){let w=main.clientWidth,h=main.clientHeight;if(!el.clientWidth||!w||!h)return;cam.aspect=w/h;cam.fov=w>h?2*Math.atan((clubOn&&level()!=="low"&&!customWidth ? tableHalfWidth : EYE.w*WIDE/EYE.d)/cam.aspect)*180/Math.PI:2*Math.atan(5/(cam.aspect*20))*180/Math.PI;cam.updateProjectionMatrix();r.setSize(...scenePixels(w,h,simple),false);let bw=r.domElement.width,bh=r.domElement.height;composer.setSize(bw,bh);blur.uniforms.px.value.set(1/bw,1/bh);baseBlur=3.2*bw/w;blur.uniforms.amount.value=baseBlur*(1+peekVal*.55);if(last){aim();layout(last,false)}if(!inTick)draw()}   // 画質が下がって卓の輪の途中で呼ばれた時は、輪の終わりで1回だけ描く
 // 演出(work/geki)をつなぐ口。描く直前と直後、毎コマ、札の位置を決めた直後に呼ぶ
 let fxl=null;const deckHooks={state:()=>last,canPeek:()=>!simple&&level()!=='low',onPeek:v=>{peekAmt=v},onSwipeFold:()=>mine?.fold?.(),flickFold:(sw,t,seen)=>mine?.flick?.()?mine.flickFold(sw,t,seen):null,flickOn:()=>!!mine?.flick?.(),upload:t=>r.initTexture(t),flick:dealFlick,cam:camL,aniso:ANISO,board:i=>clubOn&&level()!=='low'?BOARD_AT[i]:null,muck:MUCK,hide:new Set(),discard:now=>myHands()?.discard(now),fold:k=>rigsT.actOf(k,'card'),deck:()=>view.point({x:.67,z:-4.42}),palm:(at,now,out)=>{
   if(!dealHand?.palm(at,now,out))return null
   const p=view.point({x:out.x,z:out.z});out.x=p.x;out.z=p.z;return out
 }}
 // 奥のぼけ(重い)は画質「高」と「中」だけ。低とシンプルモードは普通に描く
 const useDof=()=>localStorage.noirDof!=='off'&&!reducedCamera()&&!simple&&level()!=='low'
 let dramaVal=0
 function draw(){
 if(key.castShadow!==useShadows(simple)){key.castShadow=useShadows(simple);r.shadowMap.needsUpdate=true}
 // 勝負所(ALL IN / ショーダウン / リバー)で頭上スポットを絞り、RDR2風の卓上スポットライトと暗部コントラストを深める
 const dramaTarget=last&&!simple&&level()!=='low'?(last.phase==='end'||last.seats?.some(p=>!p.fold&&p.label==='ALL IN')?1:last.board?.length>=5?.45:0):0
 dramaVal+=(dramaTarget-dramaVal)*.14;if(Math.abs(dramaTarget-dramaVal)<.005)dramaVal=dramaTarget
 const peekTarget=last&&!simple&&level()!=='low'?(my?.act?.kind==='peek'?Math.max(peekAmt,.85):peekAmt):0
 peekVal+=(peekTarget-peekVal)*.18;if(Math.abs(peekTarget-peekVal)<.005)peekVal=peekTarget
 if(blur.uniforms.drama)blur.uniforms.drama.value=dramaVal
 blur.uniforms.amount.value=baseBlur*(1+peekVal*.55)
 key.angle=.63-.11*dramaVal;key.penumbra=.72+.14*dramaVal;fill.intensity=.26*(1-.38*dramaVal)
 aim();dealStep();updateCards?.();fxl?.before();let d=useDof();if(LOOK)lookFrame({key,base:4.4,dof:d});main.classList.toggle('dof',d)
 if(light.on){scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false}let sent=sendBones(r,scene)
 if(d)composer.render();else if(AA)r.render(scene,cam);else{let b=composer.readBuffer;r.setRenderTarget(b);r.clear();r.render(scene,cam);r.setRenderTarget(null);outP.renderToScreen=true;outP.render(r,composer.writeBuffer,b)}
 scene.matrixWorldAutoUpdate=true;sent?.();fxl?.after()
 }
 window.__noirQ=setQuality;window.__noirLookTo=y=>{look.gy=y;look.drag=y?true:null;if(!frame)frame=requestAnimationFrame(tick)};window.__noirLookSet=(y,p)=>{look.yaw=look.gy=y;look.pitch=look.gp=p}
 window.__noirParts=()=>({r,composer,scene,cam,blur,key,light,roomPass})   // 試験用(重さの計測)
 window.__noirDraw=()=>{r.shadowMap.needsUpdate=true;if(!window.__noirView)size();else draw()}
 function mesh(g,m,x,y,z,parent=scene){let o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o}
 function tex(side,fn,h=side){let c=document.createElement('canvas');c.width=side;c.height=h;fn(c.getContext('2d'),c);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANISO;return t}
 function data(side,fn,h=side){let t=tex(side,fn,h);t.colorSpace=T.NoColorSpace;return t}
 const noise=(g,w,h,amp,base=128)=>{let im=g.getImageData(0,0,w,h);for(let i=0;i<im.data.length;i+=4){let n=(Math.random()-.5)*amp;for(let k=0;k<3;k++)im.data[i+k]=Math.max(0,Math.min(255,(base<0?im.data[i+k]:base)+n))}g.putImageData(im,0,0)}

 // 環境反射: 高精細プロシージャル・クラブ HDR IBL を既定適用し、?hdri= / localStorage.noirHdri / window.__noirLoadHdri で外部 .hdr/.exr も取り込み可能
 const clubEnv=setupClubEnvironment(r,scene,{preset:'club',intensity:.62,onUpdate:()=>redraw()})
 // 光源: 卓の真上の吊り灯(影を落とす主光)+ 手前からの弱い補助光 + 空間の回り込み
 const salonOn=LOOK&&localStorage.noirSalon!=='0'
 scene.add(new T.HemisphereLight(0xffedd6,0x1d352b,salonOn?.40:.24))
 const key=new T.SpotLight(0xffe2be,3.32,0,.63,.72,0);key.position.set(-.7,12.5,2.4);key.target.position.set(0,0,.3);scene.add(key,key.target)
 key.shadow.mapSize.set(2048,2048);key.shadow.camera.near=7;key.shadow.camera.far=17;key.shadow.bias=-.00025;key.shadow.normalBias=.008
 const fill=new T.DirectionalLight(0xffe3c4,.26);fill.position.set(2,5,12);scene.add(fill)

 // フェルト: 中央が明るく縁が沈むベース色 + 繊維の凹凸 + 起毛の艶(sheen)
 const felt=tex(1024,c=>{
 let grad=c.createRadialGradient(512,450,0,512,512,520);grad.addColorStop(0,'#0c6147');grad.addColorStop(.55,'#084834');grad.addColorStop(.88,'#052d20');grad.addColorStop(1,'#031a12');c.fillStyle=grad;c.fillRect(0,0,1024,1024)
 noise(c,1024,1024,14,-1)
 c.translate(512,512);c.strokeStyle='#d2ad6680';c.lineWidth=2;for(let rad of [488,483,355]){c.beginPath();c.arc(0,0,rad,0,7);c.stroke()}
 c.fillStyle='#e1c58920';c.font='bold 84px Georgia';c.textAlign='center';c.fillText('♠',0,95)
 })
 const fiber=data(512,c=>{c.fillStyle='#808080';c.fillRect(0,0,512,512);noise(c,512,512,90)
 c.globalAlpha=.18;c.strokeStyle='#fff';for(let i=0;i<2400;i++){let x=Math.random()*512,y=Math.random()*512,a=Math.random()*6.28;c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(a)*7,y+Math.sin(a)*7);c.stroke()}})
 fiber.wrapS=fiber.wrapT=T.RepeatWrapping;fiber.repeat.set(14,14)
 const feltMat=new T.MeshStandardMaterial({map:felt,bumpMap:fiber,bumpScale:.55,roughness:.95,envMapIntensity:.5})
 {let t=lowTint();if(t)feltMat.color.copy(t)}   // 布の色を深い緑にそろえる(work/feltwood.mjs)
 let table=mesh(new T.CylinderGeometry(6.1,6.1,.1,120),feltMat,0,-.05,0);table.scale.x=SX;table.receiveShadow=true
 // 革のレール(シワ+縫い目)、内側の真鍮、外周のラッカー木材
 const leatherMap=tex(1024,c=>{c.fillStyle='#141213';c.fillRect(0,0,1024,256);noise(c,1024,256,8,-1)
 c.strokeStyle='#5d4a38';c.lineWidth=3;for(let v of [60,196])for(let x=0;x<1024;x+=32){c.beginPath();c.moveTo(x,v);c.lineTo(x+18,v);c.stroke()}},256)
 const leatherBump=data(1024,c=>{c.fillStyle='#808080';c.fillRect(0,0,1024,256);noise(c,1024,256,26)
 c.globalAlpha=.35;c.strokeStyle='#303030';c.lineWidth=4;for(let i=0;i<160;i++){let x=Math.random()*1024,y=Math.random()*256;c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+14,y+10,x+26,y-8,x+48,y+6);c.stroke()}
 c.globalAlpha=1;c.strokeStyle='#202020';c.lineWidth=4;for(let v of [60,196]){c.beginPath();c.moveTo(0,v);c.lineTo(1024,v);c.stroke()}},256)
 for(let t of [leatherMap,leatherBump]){t.wrapS=T.RepeatWrapping;t.repeat.set(34,1)}
 const woodMap=tex(2048,c=>{let g=c.createLinearGradient(0,0,0,128);g.addColorStop(0,'#24140b');g.addColorStop(.5,'#47291a');g.addColorStop(1,'#1d1008');c.fillStyle=g;c.fillRect(0,0,2048,128)
 c.globalAlpha=.25;for(let i=0;i<110;i++){c.strokeStyle=Math.random()<.55?'#120804':'#9c7a45';c.lineWidth=1+Math.random()*3;let y=Math.random()*128;c.beginPath();c.moveTo(0,y);for(let x=0;x<=2048;x+=64)c.lineTo(x,y+Math.sin(x*.005+i)*5);c.stroke()}},128)
 woodMap.wrapS=T.RepeatWrapping;woodMap.repeat.set(8,1)
 const brass=new T.MeshStandardMaterial({color:0xd4a95e,roughness:.24,metalness:1,envMapIntensity:1.15})
 const rails=[[6.46,.36,-.05,new T.MeshPhysicalMaterial({map:leatherMap,bumpMap:leatherBump,bumpScale:.9,roughness:.5,clearcoat:.4,clearcoatRoughness:.38,sheen:.3,sheenRoughness:.6,sheenColor:new T.Color(0x6a5a50)})],[6.1,.055,.1,brass],[6.74,.08,.14,new T.MeshPhysicalMaterial({map:woodMap,roughness:.42,clearcoat:.85,clearcoatRoughness:.2})],[6.36,.015,.31,brass]]
 const railMeshes=[];for(let [rad,t,h,m] of rails){let o=mesh(new T.TorusGeometry(rad,t,24,160),m,0,h,0);o.rotation.x=-Math.PI/2;o.scale.x=SX;o.castShadow=o.receiveShadow=true;railMeshes.push(o)}
 // ワインレッドの椅子9脚(設計図は8脚、NOIR 9 に合わせて9脚)。座面は卓面より低く、背もたれの上が奥の席でレールの上に見える
 const chairMat=new T.MeshPhysicalMaterial({color:0x5c1020,roughness:.46,clearcoat:.3,clearcoatRoughness:.4,bumpMap:leatherBump,bumpScale:.6}),baseMat=new T.MeshStandardMaterial({color:0x17120f,roughness:.35,metalness:.6})
 const chairs=[...Array(9)].map(()=>{let g=new T.Group(),seat=new T.Mesh(new RoundedBoxGeometry(2.7,.55,2.5,3,.18),chairMat),back=new T.Mesh(new RoundedBoxGeometry(2.6,3.1,.5,3,.2),chairMat),post=new T.Mesh(new T.CylinderGeometry(.16,.2,1.9,12),baseMat),foot=new T.Mesh(new T.CylinderGeometry(1.05,1.1,.12,24),baseMat)
 seat.position.set(0,-2.05,0);back.position.set(0,-.35,1.15);back.rotation.x=-.12;post.position.y=-3.25;foot.position.y=-4.15;g.add(seat,back,post,foot);scene.add(g);return g})
 let placeChairs=function(dirs){chairs.forEach((g,i)=>{let a=dirs[i];if(a==null){g.visible=false;return}g.visible=true;g.position.set(Math.sin(a)*SEAT_R,0,Math.cos(a)*SEAT_R);g.rotation.y=a})}
 placeChairs([null,...[...Array(8)].map((_,i)=>(i+1)*Math.PI*2/9)])
 // 会場: 本人の Noir9.blend を変換した venue.glb(卓の上のカード・チップと自分の椅子は除いてある)。
 // メートル単位・卓面 0.83m なので、卓の半径 1.1m → 6.1 に合わせて拡大し、卓面を y=0 にそろえる。読めない時は上の簡易な椅子のまま
 let venue=null,dealer=null,venueOn=false
 let guests=null,guestRoot=null,heroRoot=null
 // 本人の NOIR9-Rig(骨格つきキャラ)。画質「中」以上で、会場の Guest の位置に座らせる(読めない時と「低」は今の人物のまま)
 const rigsT=tableRigs({scene,base:asset('avatars/'),K:K_CLUB,light:()=>simple||fps>0&&fps<34&&localStorage.noirHands!=='1'}),rigWanted=()=>!simple&&level()!=='low'&&localStorage.noirRig!=='0'
 const handAt=k=>seatSpots(k).hand
 window.__noirLook=()=>({yaw:look.yaw,goal:look.gy,drag:!!look.drag})   // 試験用
 window.__noirRigs=rigsT;window.__noirScene=scene;window.__noirChips=()=>[...chips.values()].map(c=>c.d+','+(c.cur||new T.Vector3().copy(flick.at(c.id)||c.to)).toArray().map(v=>v.toFixed(2)).join());window.__noirBet=()=>{let b=seatSpots(0).bet;return screen(new T.Vector3(b.x,.1,b.z))};window.__noirRects=()=>{aim(true);let r=rr=>{let b=[1e9,1e9,-1e9,-1e9];for(let v of rr){let [x,y]=screen(v);b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)]}return b.map(Math.round)},o=piles.filter(c=>!c.at.gone).map(c=>({k:c.k,b:r([-1,1].flatMap(sx=>[-1,1].flatMap(sz=>[0,c.h].map(y=>new T.Vector3(c.at.x+sx*R,y,c.at.z+sz*R)))))}));if(arms&&heroRoot?.visible)for(let k of ['L','R']){let h=new T.Box3().setFromObject(arms[k][0]);o.push({k:'腕'+k,b:r([h.min.x,h.max.x].flatMap(x=>[h.min.y,h.max.y].flatMap(y=>[h.min.z,h.max.z].map(z=>new T.Vector3(x,y,z)))))})}return o};window.__noirMine=()=>(flick.over.size?flick.cols():myCols()).map(c=>{let p=c.list[c.list.length-1],[x,y]=screen(new T.Vector3(p.x,p.y+H,p.z));return {k:c.k,d:p.d,n:c.list.length,x:Math.round(x),y:Math.round(y)}});window.__noirHeads=()=>headSpots().map(h=>h&&{k:h.k,x:Math.round(h.x),y:Math.round(h.y),top:Math.round(h.top),chin:Math.round(h.chin)});window.__noirOverlap=()=>{   // 試験用: 画面の上で、チップの山・ボタンが自分の手札(#hand)と場の札に重なっていないか
 let rb=r=>({l:Math.min(...r.map(p=>p[0])),r:Math.max(...r.map(p=>p[0])),t:Math.min(...r.map(p=>p[1])),b:Math.max(...r.map(p=>p[1]))}),P=(x,y,z)=>screen(new T.Vector3(x,y,z))
 let hb=document.getElementById('hand').getBoundingClientRect(),hand={l:hb.left,r:hb.right,t:hb.top,b:hb.bottom},th=deckHooks.tilt,out=[]
 let boards=[...document.querySelectorAll('#board .card')].map((c,i)=>{let b=BOARD_AT[i],h=b.d/2,w=b.w/2;return rb([[-w,0],[w,0]].flatMap(([dx])=>[P(b.x+dx,.012,b.z+h),P(b.x+dx,2*h*Math.sin(th),b.z+h-2*h*Math.cos(th))]))})
 let things=piles.map(c=>rb([-1,1].flatMap(sx=>[-1,1].flatMap(sz=>[P(c.at.x+sx*R,0,c.at.z+sz*R),P(c.at.x+sx*R,c.h,c.at.z+sz*R)]))))
 if(puck.visible)things.push(rb([-1,1].flatMap(sx=>[-1,1].flatMap(sz=>[P(puck.position.x+sx*.4,0,puck.position.z+sz*.4),P(puck.position.x+sx*.4,.13,puck.position.z+sz*.4)]))))
 const hit=(a,b)=>a.l<b.r-1&&a.r>b.l+1&&a.t<b.b-1&&a.b>b.t+1
 if(arms&&heroRoot?.visible){let me='S'+(last?.me??0);for(let s of ['L','R']){let hb3=my?new T.Box3().setFromPoints(my.points(s)).expandByScalar(.12):new T.Box3().setFromObject(arms[s][0]),cs=[];for(let x of [hb3.min.x,hb3.max.x])for(let y of [hb3.min.y,hb3.max.y])for(let z of [hb3.min.z,hb3.max.z])cs.push(P(x,y,z));let hr=rb(cs);piles.forEach(c=>{if(c.k===me){let pr=rb([-1,1].flatMap(sx=>[-1,1].flatMap(sz=>[P(c.at.x+sx*R,c.h,c.at.z+sz*R)])));if(hit(hr,pr))out.push((s==='L'?'左手':'右手')+'と自分のチップ')}})}}
 let names=piles.map(c=>c.k).concat(puck.visible?['ボタン']:[]);things.forEach((x,i)=>{if(hb.width&&hit(x,hand))out.push('手札と'+names[i]);boards.forEach((b,j)=>{if(hit(x,b))out.push('場の札'+j+'と'+names[i])})})
 return {n:things.length,boards:boards.length,out}};window.__noirPick=(x,y)=>{let rect=el.getBoundingClientRect();v2.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);ray.setFromCamera(v2,cam);return ray.intersectObjects(scene.children,true).slice(0,4).map(h=>{let n=[],o=h.object;while(o){n.push(o.name||o.type);o=o.parent}return n.slice(0,4).join('<')+' @'+h.point.toArray().map(v=>v.toFixed(2)).join(',')})};window.__noirInfo=()=>{r.info.autoReset=false;r.info.reset();r.render(scene,cam);r.info.autoReset=true;let o={calls:r.info.render.calls,tris:r.info.render.triangles};if(useDof())composer.render();return o}   // 試験用(描いている人数と三角形の数)
 const hideGuestMeshes=v=>guests?.forEach(g=>g?.traverse(o=>{if(o.isMesh)o.visible=!v}))
 // 自分の腕の動き(NOIR-Nine の Hero Left / Right のキーを短くしたもの)。bet=チップの山がある左の手で前へ押す、peek=両手で手札をのぞく
 let arms=null,armAnim=[],armHand=null,armBet=0,my=null   // my: 骨の入った自分の腕(geki/three/heroarms.mjs)。無い時は、腕ごとずらす今までの動き
 const myHands=()=>my&&!simple&&heroRoot?.visible&&localStorage.noirHands!=='0'?my:null
 const ARM={touch:{L:[.02,-.07,-.12],R:null,up:.3,hold:.7,down:.45},bet:{L:[.05,-.05,-.3],R:null,up:.26,hold:.14,down:.4},peek:{L:[.13,-.06,-.28],R:[-.13,-.06,-.28],up:.42,hold:.55,down:.5}}
 if(LOOK)for(let c of Object.values(ARM))for(let s of ['L','R'])if(c[s]){c[s][0]*=.8;c[s][1]=.004;c[s][2]*=.72}   // 新しい腕は手のひらが布のすぐ上にあるので、下げない(下げると卓にもぐる)
 function armCue(kind,delay=0){if(!arms||simple||!heroRoot?.visible)return;armAnim.push({kind,start:performance.now()+delay});cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
 // 手札を閉じて相手を待つ時だけ、右手を内側に休ませる。
 const turnBanner=document.getElementById('banner')
 let restProgress=0
 const waiting=()=>main.classList.contains('peekwait')&&!turnBanner?.classList.contains('mine')
 let wasWaiting=waiting()
 const watchTurn=new MutationObserver(()=>{
   const next=waiting()
   if(next!==wasWaiting){wasWaiting=next;redraw()}
 })
 for(const node of [main,turnBanner])if(node)watchTurn.observe(node,{attributes:true,attributeFilter:['class']})
 function restStep(dt){
   if(!myHands()||my.tap?.on||my.discarding)return false
   const goal=last?.phase==='play'&&wasWaiting&&!armAnim.length&&!my.act&&!reducedCamera()&&localStorage.noirMotion!=='off'?1:0
   if(restProgress===goal)return false
   const step=Math.min(dt,.05)/(goal?.48:.24)
   restProgress=goal?Math.min(1,restProgress+step):Math.max(0,restProgress-step)
   return true
 }
 function armStep(now){
 if(!arms)return false
 let off={L:[0,0,0],R:[0,0,0]},live=false
 armAnim=armAnim.filter(a=>{let c=ARM[a.kind],u=(now-a.start)/1000,tot=c.up+c.hold+c.down;if(u>=tot)return false;live=true;if(u<0)return true
 let w=u<c.up?u/c.up:u<c.up+c.hold?1:1-(u-c.up-c.hold)/c.down;w=w*w*(3-2*w)
 for(let s of ['L','R'])if(c[s])for(let i=0;i<3;i++)off[s][i]+=c[s][i]*w
 return true})
 if(my){
   const relax=restProgress*restProgress*(3-2*restProgress)
   off.R[0]-=.10*relax
   off.R[2]+=.006*relax
   for(let s of ['L','R'])my.offset(s,...off[s]);let act=my.step(now);my.rightTime=now;live ||= !!my.discarding;my.place(act?['R']:['L','R']);return live||act}
 for(let s of ['L','R']){let [o,b]=arms[s];o.position.set(b.x+off[s][0],b.y+off[s][1],b.z+off[s][2])}
 return live}
 // 手番の情報から腕を動かす: 新しいハンドで手札が来たら両手でのぞく、自分の賭けが増えたら左手で押す
 // 視線の行き先: 相手の番はその席の方へ少し、ショーダウンでは卓の中央(場札と勝者へのチップ)へ少し身を乗り出す
 let leanIn=false,cineMode=null,pitchBase=PITCHES[0]
 // 視点は動かさない(本人 Dec 25「ターン変わると画面ズレたり…が嫌」)。番の人へ寄せる・ハンドの終わりに中央へ寄る・場札で寄るのはやめた。
 // オールインの低い視点だけ残す。前の動きに戻すときは localStorage.noirCamMove='1'
 const CAM_MOVE=localStorage.noirCamMove==='1'
 function aimGoal(){let a=focusSeat==null||!CAM_MOVE?null:prevAn['S'+focusSeat],cue=camCue&&performance.now()<camCue.until?camCue:null
 if(focusSeat!=null&&last?.me!=null&&focusSeat!==last.me&&last.phase==='play'&&clubOn&&level()!=='low'){let k=((focusSeat-last.me)%9+9)%9,gp=view.pose(k);turnYawGoal=gp?Math.max(-.16,Math.min(.16,Math.atan2(-gp.x,8.8-gp.z)*.38)):0}else turnYawGoal=0
 focGoal.set(0,0,0);goal=pitchBase+(cineMode==='low'?-.07:CAM_MOVE&&cineMode==='board'?-.03:0)+(cue?cue.pitchOff:0)
 if(CAM_MOVE&&cineMode==='board')focGoal.set(0,0,-.85);else if(cineMode==='low')focGoal.set(0,0,-.3);else if(cue)focGoal.set(cue.x,0,cue.z);else if(CAM_MOVE&&leanIn)focGoal.set(0,0,-.55);else if(a)focGoal.copy(a.pos).setY(0).multiplyScalar(.09);cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
 // Use the same account dye as the seated avatar, including reconnects.
 function syncSleeves(look){
   if(!my)return
   const color=suitDyes[look?.dye]||look?.base||0x303137
   if(my.sleeveColor===color)return
   my.sleeveColor=color
   for(const mesh of my.meshes){
     const pair=mesh.userData.lk
     if(pair?.hi.name==='Dye_suit')for(const m of [pair.hi,pair.mid])m.color.set(color)
   }
 }
 function armWatch(s){
 if(!s.seats||s.me==null)return
 let me=s.seats.find(p=>p.seat===s.me),bet=me&&!me.fold?me.bet||0:0
 syncSleeves(me?.rig)
 if(s.no!==armHand){if(armHand!=null&&s.phase!=='end')armCue('peek',1300);armHand=s.no;armBet=bet;return}
 if(bet>armBet&&s.phase!=='end'&&!myHands())armCue('bet');armBet=bet}
 let clubOn=false,clubRoom=null,clubLoading=false,glow=null
 if(salonOn)salon(scene,asset('art/noir-salon.webp'),roomPass,redraw)
 function showGuests(s){if(!guests)return;let occ=new Set()
 if(s?.seats)for(let p of s.seats){let k=((p.seat-s.me)%9+9)%9;if(k)occ.add(k)}
 for(let k=1;k<9;k++)if(guests[k])guests[k].visible=occ.has(k)}
 {const K=6.1/1.1,look={Brass:[.3,.9],Walnut:[.45,0],Ebony:[.38,0],Merlot:[.5,0],Silk:[.4,.6],Midnight:[.8,0],Ink:[.5,0],Jade:[.95,0],Ivory:[.5,0]}
 const oldVenue=()=>new GLTFLoader().load(asset('venue.glb'),g=>{
 g.scene.traverse(o=>{if(!o.isMesh)return;let n=o.material.name,c=o.material.color.clone();o.geometry.computeVertexNormals()
 let m
 if(n==='Opal')m=new T.MeshBasicMaterial({color:c.multiplyScalar(1.6)})               // 吊照明の光る部分
 else if(n==='Ice'||n==='Sky')m=new T.MeshBasicMaterial({color:c.multiplyScalar(n==='Ice'?1.8:1.2)})  // 夜景の窓明かりと空
 // 会場は奥にあってぼかすので軽い材質にする(真鍮だけ金属の反射を残す)。影は受けない
 else if(n==='Brass')m=new T.MeshStandardMaterial({color:c,roughness:.3,metalness:.9})
 else m=new T.MeshLambertMaterial({color:c})
 o.material=m})
 g.scene.scale.setScalar(K);g.scene.position.y=-.83*K;scene.add(g.scene);venue=g.scene;venueOn=true
 chairs.forEach(c=>c.visible=false);placeChairs=()=>{}
 main.classList.add('venue');r.shadowMap.needsUpdate=true;redraw()},undefined,()=>{})
 // 本人の NOIR-Club(会場と楕円の卓が一体)。卓の上に作り込まれたチップとカードは外してある(noir-club.glb)。
 // 卓面(床から1.103m)を y=0、卓の奥行きの半径 1.92m を 6.1 に合わせる。自前の卓・レール・椅子は隠す。読めない時は前の会場に戻る
 main.classList.add('club')   // 名前の枠の並びは、会場があってもなくても座った目線用
 // ディーラーを見分けやすくする(本人 Dec 25「ディーラーとプレイヤーが少しややこしい」)。比べるための切り替え localStorage.noirDealerLook
 // 0=今のまま、1=ディーラーだけの見た目(白い上着と金の仮面。プレイヤーの衣装と仮面には無い色)、2=卓に「DEALER」の札、3=1と2の両方
 function dealerLook(s){if(DLOOK!==1&&DLOOK!==3)return
 s.traverse(o=>{if(!o.isMesh)return;let n=o.material.name,m=null
 if(n==='Midnight'||n==='Velvet 2')m=new T.MeshPhysicalMaterial({color:new T.Color(.82,.79,.72),roughness:.78,metalness:0,sheen:.45,sheenRoughness:.65,sheenColor:new T.Color(0xfff3dc),envMapIntensity:.65})          // 上着: 上質なアイボリーウール
 else if(n==='Onyx'&&/Mask/i.test(o.parent?.name+o.name))m=new T.MeshPhysicalMaterial({color:new T.Color(.88,.64,.24),roughness:.22,metalness:.95,clearcoat:.55,clearcoatRoughness:.10,envMapIntensity:1.55})   // 仮面: 磨き金
 if(m)o.material=m})}
 const loadClub=()=>{if(clubLoading)return;clubLoading=true;new GLTFLoader().load(asset(SEAT_GAP===5&&localStorage.noirFull!=='1'?'art/noir-club-seat.glb':'noir-club.glb'),g=>{
 const K=6.1/1.92,hi=level()!=='low'   // 「中」も本人の材質のまま(ぼかしと解像度だけ下げる)。iPhoneで見劣りしないように
 // 奥の卓上灯。発光面と真鍮の環だけで、光源やシャドウは追加しない
 const lamp=new T.Group(),rim=new T.MeshStandardMaterial({color:0xb88642,metalness:.92,roughness:.24,envMapIntensity:1.35})
 const diffuser=new T.MeshBasicMaterial({color:0xffdfaa,side:T.DoubleSide})
 const shade=new T.Mesh(new T.CylinderGeometry(2.38,2.42,.24,64,1,true),rim)
 const disc=new T.Mesh(new T.CircleGeometry(2.36,64),diffuser)
 disc.rotation.x=Math.PI/2;disc.position.y=-.09;lamp.add(shade,disc)
 for(const radius of [1.93,2.39]){
   const trim=new T.Mesh(new T.TorusGeometry(radius,.036,6,64),rim)
   trim.rotation.x=Math.PI/2;trim.position.y=-.13;lamp.add(trim)
 }
 pendant=lamp;lamp.position.set(0,5.84,-5.3);toRoom(lamp,-5.3);scene.add(lamp)
 const stays=new T.MeshStandardMaterial({color:0x8d6134,metalness:.85,roughness:.28,envMapIntensity:1.1})
 for(const x of [-1.6,1.6]){
   const wire=new T.Mesh(new T.CylinderGeometry(.027,.027,1.8,6),stays)
   wire.position.set(x,.96,0);lamp.add(wire)
 }
 g.scene.userData.chairs=moveChairs(g.scene)   // 椅子を spots.mjs の並びへ(work/seats.mjs)
 if(level()==='high')dressClub(g.scene)   // 卓の布とニス塗りの木の質感(work/feltwood.mjs)。画質「高」だけ(軽い画質は今までの材質)。下の置き換えより先に、材質の名前で探す
 g.scene.traverse(o=>{if(!o.isMesh)return;let n=o.material.name,c=o.material.color.clone();if(n.startsWith('feltwood'))return;o.userData.fwFrom=n
 if(n==='Alabaster'){o.material=new T.MeshBasicMaterial({color:new T.Color(1,.62,.32).multiplyScalar(1.5)});return}   // 照明の光る面
 if(n==="Baize"){dressBaize(o,fiber,feltBase()||c.multiplyScalar(1.6),K);return}
 if(n==='Foil'){o.material=new T.MeshStandardMaterial({color:c,roughness:.22,metalness:.92,envMapIntensity:1.45});o.receiveShadow=true;return}
 if(hi||n==='Brushed brass'){o.material.envMapIntensity=n==='Brushed brass'?1.25:.78;return}   // 画質「高」は本人の材質のまま
 o.material=new T.MeshLambertMaterial({color:c})})                     // 「中」は軽い材質
 g.scene.scale.setScalar(K);g.scene.position.y=-1.103*K;scene.add(g.scene);venue=clubRoom=g.scene;venueOn=clubOn=true
 if(LOOK){let n=clearDeco(g.scene);dressRoom(g.scene,level()==='high');glow=lampGlow(scene);glow.visible=level()==='high';g.scene.userData.deco=n;roomPass.take?.(g.scene,glow)}   // 部屋の光・奥のぼかし・飾りの黒いチップの片付け(work/look.mjs)
 // 卓の手前左に残っていた飾りのチップの山(卓と同じ3Dデータの一部)は、自分のチップの置き場所と重なり目立つので、その三角形だけ消す。
 // 卓面より上(y>0.03)で、自分の席の左手前(x≈-2.25, z≈4.35)の半径0.9に3つの頂点がすべて入る三角形が対象
 {g.scene.updateMatrixWorld(true);let w=new T.Vector3(),cut=0;g.scene.traverse(o=>{if(!o.isMesh||!o.geometry.index)return;let chipPart=/^Type036_[13]$/.test(o.name),pos=o.geometry.attributes.position,idx=o.geometry.index,arr=idx.array,inside=i=>{w.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);return w.y>(chipPart?-.05:.004)&&Math.hypot(w.x+2.25*TABLE_W,w.z-4.35)<(chipPart?1:.9)}   // 黒い山の部品(Type036_1・_3)は台の底まで消す
 for(let i=0;i<arr.length;i+=3)if(inside(arr[i])&&inside(arr[i+1])&&inside(arr[i+2])){arr[i+1]=arr[i+2]=arr[i];cut++}
 if(cut)idx.needsUpdate=true});g.scene.userData.cut=cut};toRoom(g.scene)
 table.visible=false;railMeshes.forEach(o=>o.visible=false);chairs.forEach(c=>c.visible=false);placeChairs=()=>{}
 // ディーラーの光(work/look.mjs)。相手と同じ灯り・照り返し・影にそろえる。形にしわが無いので、上着にゆるいしわの凹凸を足す
 function dealerLight(s,mask){s.updateMatrixWorld(true);let b=new T.Box3().setFromObject(mask),z=(b.min.z+b.max.z)/2-.35,k=Math.max(3,b.min.y/.386),seen=new Map()
 s.traverse(o=>{if(!o.isMesh)return;let m0=o.material,inMask=false;for(let p=o;p;p=p.parent)if(p===mask)inMask=true
 let pale=inMask&&m0.metalness<.5&&m0.color.r>.7&&m0.color.g>.7&&m0.color.b>.6;   // 仮面の面: 象牙色だと灯りの下で白く見えるので、つや消しの金にする(本人の選択「金の仮面」)
 let key=m0.uuid+inMask,hiM=seen.get(key);if(!hiM){hiM=m0.clone();if(pale){hiM.color.setRGB(.62,.35,.10);hiM.roughness=.24;hiM.metalness=.88;hiM.envMapIntensity=1.45}hiM.name=m0.name;let c=m0.color,ivory=c.r>.7&&c.g>.7&&c.b>.6&&!inMask,dark=c.r+c.g+c.b<.2;person(hiM,{at:[z,k],cloth:ivory?.62:0,fold:ivory?.045:0,gain:ivory?.44:dark?.3:inMask?.54:.8});seen.set(key,hiM);if(pale){let m=m0.clone();m.color.copy(hiM.color);m.roughness=.38;m.metalness=.62;seen.set(key+'m',m)}}
 let midM=seen.get(key+'m')||m0;
 o.userData.lk={hi:hiM,mid:midM};o.material=level()==='high'?hiM:midM})}
 // 本人の NOIR-Dealer: NOIR-Host.blend の置き方のまま、卓の奥(中心から2.31)の床に立たせる。仮面は顔を向ける動きに使う
 if(dealer){scene.remove(dealer);dealer=null}
 new GLTFLoader().load(asset('noir-dealer.glb'),d=>{let s=d.scene,mask=s.getObjectByName('Mask');if(!mask)return
 dealerLook(s)   // 軽い画質の置き換えより先に(名前で探すため)
 s.traverse(o=>{if(o.isMesh){o.castShadow=hi;if(!hi&&o.material.name!=='Brushed brass'&&o.material.name!=='Gilt'&&o.material.name!=='Alabaster')o.material=new T.MeshLambertMaterial({color:o.material.color})}})
 s.scale.setScalar(K);s.position.set(0,-1.103*K,0);if(LOOK)dealerLight(s,mask);s.userData={mask,base:mask.rotation.clone(),club:1}   // NOIR-Nine の NoirDealer(卓の奥 z=-2.31 は中に入っている)
 {let a=s.getObjectByName('DealArm');dealArm=a?{o:a,q:a.quaternion.clone()}:null;dealHand=null;if(a)try{s.updateMatrixWorld(true);dealHand=new DealerHand(a)}catch(e){console.warn('NOIR dealer',e)}}
 if(dealer)scene.remove(dealer);dealer=s;toRoom(s);scene.add(s);r.shadowMap.needsUpdate=true;warmLater();redraw()},undefined,()=>{})
 // 本人の NOIR-Nine の対戦相手8人(Guest 01〜08)。NOIR-Host と同じ置き方で、席が埋まっている所だけ出す。
 // Guest 01 は右手前、番号順に右奥→左奥→左手前。名前の枠の k 番目(左手前が1)は Guest (9-k)
 new GLTFLoader().load(asset('noir-guests.glb'),d=>{let s=d.scene;guests=[]
 for(let n=1;n<9;n++){let g=s.getObjectByName('Guest_0'+n)||s.getObjectByName('Guest 0'+n);   // three.js は名前の空白を _ に変える
 if(g){moveGuest(g,n);guests[9-n]=g}}
 s.traverse(o=>{if(o.isMesh){o.castShadow=hi;if(!hi&&!/brass|Gilt|Silver|Alabaster/i.test(o.material.name))o.material=new T.MeshLambertMaterial({color:o.material.color})}})
 s.scale.setScalar(K);s.position.set(0,-1.103*K,0);guestRoot=s;scene.add(s);alignGuests();showGuests(last);lowSwap();redraw()
 if(rigWanted())rigsT.load().then(()=>{if(!rigWanted())return;rigsT.enable(true);hideGuestMeshes(true);rigsT.update(last,guests,handAt,MUCK);warmLater();redraw()},e=>console.warn('NOIR rig',e))},undefined,()=>{})
 // 自分の腕と手袋(NOIR-Nine の Hero Left / Right)。卓の手前の縁に置いたまま
 const heroOld=()=>new GLTFLoader().load(asset('noir-hero.glb'),d=>{let s=d.scene
 s.traverse(o=>{if(o.isMesh){o.castShadow=hi;if(!hi&&!/brass|Gilt|Silver|Alabaster/i.test(o.material.name))o.material=new T.MeshLambertMaterial({color:o.material.color})}})
 s.scale.setScalar(K);s.position.set(0,(-1.103-.12)*K,-.3*K);heroRoot=s;{let l=s.getObjectByName('Hero_Left'),r=s.getObjectByName('Hero_Right')
 // 自分の手(本人 Dec 25「大きく黒い」): 0.8倍にして左右へ少し開き、手前へ引く(左手が持ちチップにかからない)。手袋は真っ黒から濃い炭色へ
 for(let [o,dx] of [[l,-HAND.out],[r,HAND.out]])if(o){o.scale.multiplyScalar(HAND.k);o.position.x+=dx;o.position.z+=HAND.back;o.traverse(m=>{if(m.isMesh&&m.material?.color&&!/brass|Gilt|Silver/i.test(m.material.name)){let c=m.material.color;if(c.r+c.g+c.b<.15){m.material=m.material.clone();m.material.color.setRGB(.075,.07,.068)}}})}
 if(l&&r)arms={L:[l,l.position.clone()],R:[r,r.position.clone()]}}   // 座った目線(案B)で手袋が手前のレールの上に見えるよう、少し前と下へ
scene.add(s);lowSwap();redraw()},undefined,()=>{})
 // 自分の腕: 本人の NOIR9-Rig から切り出した手袋・カフス・袖(art/noir-arms.glb)。読めない時は前の腕
 if(LOOK)new GLTFLoader().load(asset('art/noir-arms.glb'),d=>{let mats=new Map(),A=new HeroArms(d.scene,K,o=>{o.castShadow=hi;let m0=o.material,m=mats.get(m0);if(!m){let n=m0.name,own=['R','L'].map(k=>armColor(n,k));if(own[0]||own[1])m0=tint(o,m0,...own);if(!own[0]&&!own[1]&&(n==='Kidskin'||n==='Dye_suit')){
  m0=m0.clone()
  m0.color.set(n==='Kidskin'?0x262629:0x303137)
}
// 毛織物と革の反射を分ける。裏地、時計、金具は元の仕上げを残す。
if(n==='Dye_suit'||n==='Kidskin'){
 m0=m0.clone()
 m0.metalness=0
 m0.roughness=n==='Kidskin'?.48:.87
 m0.envMapIntensity=n==='Kidskin'?.85:.52
 if(n==='Dye_suit'&&'sheen' in m0){m0.sheen=.28;m0.sheenRoughness=.75;m0.sheenColor=new T.Color(0x555864)}
}
m=m0.clone();mats.set(o.material,m);m.userData.mid=m0;m.name=n
// 手首が動いても織り目が滑らないよう、変形前の頂点座標を使う。
person(m,n==='Dye_suit'?{cloth:.68,fold:.004,gain:1.05}:n==='Kidskin'?{fold:.011,cloth:0,leather:.85,rough:.42,gain:1.34}:{gain:.68,at:[99,4.71]})}o.userData.lk={hi:m,mid:m.userData.mid};o.material=level()==='high'?m:m.userData.mid})
 {let w=watchGlb();if(w)watchMesh(w).then(({geometry,material})=>A.wearWatch(geometry,material,watchFit(ARM_SIZE)),()=>{}).then(redraw)}   // 自分の左の手首の腕時計(着けている時だけ、描く回数が1回増える)
 let s=heroRoot=A.root;my=A;syncSleeves(last?.seats?.find(p=>p.seat===last.me)?.rig);arms={L:[s],R:[s]};scene.add(s);sleeveOn(!simple&&!!mine?.flick?.());lowSwap();warmLater();redraw()},undefined,heroOld);else heroOld()
 main.classList.add('venue');lowSwap();size();warmLater()},undefined,()=>{clubLoading=false;oldVenue()})}
 if(level()!=='low')loadClub()
 // 画質「低」(自動で下がった時も)は会場を隠し、自前の軽い卓だけにする。戻したら会場を出す(まだなら読む)
 const lowSwap=()=>{let low=level()==='low';if(!clubOn){if(!low)loadClub();return}
 clubRoom.visible=!low;if(dealer)dealer.visible=salonOn||!low;if(rigsT.loaded){let v=rigWanted();rigsT.enable(v);hideGuestMeshes(v);if(v)rigsT.update(last,guests,handAt,MUCK)}else if(rigWanted()&&guests)rigsT.load().then(()=>{if(!rigWanted())return;rigsT.enable(true);hideGuestMeshes(true);rigsT.update(last,guests,handAt,MUCK);redraw()},()=>{});if(guestRoot)guestRoot.visible=!low;if(heroRoot)heroRoot.visible=!low;table.visible=low;railMeshes.forEach(o=>o.visible=low);main.classList.toggle('venue',!low);r.shadowMap.needsUpdate=true}
 onQuality(lowSwap);if(LOOK)onQuality(()=>{let h=level()==='high';swapLook(scene,h);if(glow)glow.visible=h;roomPass.again?.()})
 // ジャッカルのディーラー: 卓の奥、05と06の椅子の間の後ろに立つ(club.glb の仮面と上着だけを使う)
 if(salonOn && level()==='low') {
   new GLTFLoader().load(asset('noir-dealer.glb'),g=>{
     if(clubOn||dealer)return
     dealerLook(g.scene)
     dealer=lightDealer(g.scene,K_CLUB)
     if(dealer){scene.add(dealer);redraw()}
   },undefined,()=>{})
 } else if(!salonOn) new GLTFLoader().load(asset('club.glb'),g=>{let mask=g.scene.getObjectByName('Mask'),suit=g.scene.getObjectByName('Jacket');if(!mask||!suit)return
 if(clubOn)return;dealer=new T.Group();dealer.add(suit,mask);g.scene.traverse(o=>{if(o.isMesh){o.material.side=T.DoubleSide;o.material.metalness=Math.min(.5,o.material.metalness);o.material.emissive?.copy(o.material.color).multiplyScalar(.12)}})  // 明かりを足すと卓全体の計算が増えるので、ほんの少し自分で光らせる
 dealer.scale.setScalar(.62);dealer.position.set(0,-3.4,-16.5);dealer.userData={mask,suit};scene.add(dealer);redraw()},undefined,()=>{})}
 // ディーラーの視線: 誰かが動いた直後の約2.5秒だけ顔を向けて描き直す。それ以外は止めて、卓全体を描き直す回数を増やさない(電池と発熱のため)
 let lastWake=-1
 setInterval(()=>{if(!dealer||simple||document.hidden||!el.offsetParent||!venueOn)return
 let now=performance.now(),{look,wake}=pose(),dt=Math.max(0,(now-wake)/1000);if(dt>2.6&&lastWake===wake)return;lastWake=wake
 let {mask,suit,base,club}=dealer.userData,nod=.14*Math.sin(Math.min(Math.PI,dt*5))
 if(club){mask.rotation.set(base.x+nod,look*.29*Math.exp(-dt*.65),0)}
 else{mask.rotation.y=look*.29*Math.exp(-dt*.65);mask.rotation.x=.05+nod;mask.position.y=2.37;suit.scale.y=.24}
 if(!frame)redraw()},50)


 // チップ: 面取りした円柱(側面+上面+底面)。額面ごとに地色・縁のインサート・中央の印字を変える。
 // 厚さは実物(直径39mm・厚さ3.3mm)の比に近づけた
 const R=.255,H=.046,BV=.008,GAP=.54
 const chipGeo=(()=>{let side=new T.LatheGeometry([new T.Vector2(R-BV,0),new T.Vector2(R,BV),new T.Vector2(R,H-BV),new T.Vector2(R-BV,H)],32)
 let top=new T.CircleGeometry(R-BV,32);top.rotateX(-Math.PI/2);top.translate(0,H,0);let bot=new T.CircleGeometry(R-BV,12);bot.rotateX(Math.PI/2)
 const geo=mergeGeometries([side,top,bot],true)
 // Shade the recessed bottom and upper lip using the existing lathe rings.
 const shade=new Float32Array(geo.attributes.position.count*3).fill(1)
 for(let i=0;i<side.attributes.position.count;i++)shade.fill([.25,.68,.97,.66][i%4],3*i,3*i+3)
 geo.setAttribute("color",new T.BufferAttribute(shade,3));return geo})()
 // 写真のクレイチップ風: 縁に白い四角のインサート8つ、その間に小さな点、内側に点線の輪。額面は控えめに中央へ
 const looks=[['#ece3cc','#1f3566'],['#a8192f','#f3ead3'],['#17171c','#d6b36a'],['#53307f','#f3ead3'],['#d09c37','#16120c'],['#127061','#f3ead3'],['#c0552a','#f6e7c8']]  // 読み込み前と失敗時の仮の絵。色は本人が選んだデザインに合わせた
 const clay=(c,w,h,a)=>{c.globalAlpha=a;for(let i=0;i<w*h/40;i++){c.fillStyle=Math.random()<.5?'#000':'#fff';c.fillRect(Math.random()*w,Math.random()*h,1,1)}c.globalAlpha=1}
 const clayMicroBump=data(256,c=>{c.fillStyle='#808080';c.fillRect(0,0,256,256);noise(c,256,256,52)})
 clayMicroBump.wrapS=clayMicroBump.wrapT=T.RepeatWrapping;clayMicroBump.repeat.set(2,2)
 const chipMats=looks.map(([body,ins],d)=>{
 let label=DENOMS[d]>=1000?DENOMS[d]/1000+'K':String(DENOMS[d])
 let face=(c,bump)=>{
 if(!bump){c.fillStyle=body;c.fillRect(0,0,256,256);clay(c,256,256,.07)}else{c.fillStyle='#808080';c.fillRect(0,0,256,256)}
 c.translate(128,128)
 c.fillStyle=bump?'#8c8c8c':ins;for(let j=0;j<8;j++){c.save();c.rotate(j*Math.PI/4);c.beginPath();c.moveTo(-17,98);c.lineTo(17,98);c.lineTo(23,130);c.lineTo(-23,130);c.closePath();c.fill()
 c.rotate(Math.PI/8);for(let k of [-6,6]){c.beginPath();c.arc(k,108,3.6,0,7);c.fill()}c.restore()}
 c.strokeStyle=bump?'#727272':ins;c.lineWidth=3.5;c.setLineDash([9,7]);c.beginPath();c.arc(0,0,80,0,7);c.stroke();c.setLineDash([])
 c.globalAlpha=bump?1:.9;c.fillStyle=bump?'#868686':ins;c.textAlign='center';c.font='bold '+(label.length>2?40:48)+'px Georgia';c.fillText(label,0,16);c.globalAlpha=1}
 let top=tex(256,c=>face(c,false)),bump=data(256,c=>face(c,true))
 let rim=tex(256,c=>{c.fillStyle=body;c.fillRect(0,0,256,16);clay(c,256,16,.08);c.fillStyle=ins;for(let j=0;j<8;j++){let x=(j+.5)*32;c.fillRect(x-8,0,16,16)}},16)
 let faceMat=new T.MeshStandardMaterial({map:top,bumpMap:bump,bumpScale:.9,roughness:.58,envMapIntensity:.55})
 return [new T.MeshStandardMaterial({map:rim,bumpMap:clayMicroBump,bumpScale:.15,vertexColors:true,roughness:.66,envMapIntensity:.55}),faceMat,faceMat]
 })
 // 本人が選んだチップのデザイン(noir9/design の画像)を読み込んで、上のCanvasの仮の絵と差し替える。読めない時は仮の絵のまま
 {const L=new T.TextureLoader(),put=(m,key,url,color)=>L.load(url,t0=>chipEdge(t0,'rim',t=>{if(color)t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANISO;let old=m[key];m[key]=t;old?.dispose();m.needsUpdate=true;redraw()}),undefined,()=>{})
 // 凹凸の画像はデザインによって無いので、上面が届いたら微細なクレイ粒子バンプへ切り替え、専用の凹凸画像があればそれを使う
 DENOMS.forEach((v,d)=>{let [rim,face]=chipMats[d],hd=level()!=='low'?'-hd':'';L.load(asset('art/chip-'+v+'-top'+hd+'.webp'),t0=>chipEdge(t0,'top',t=>{t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANISO;face.map?.dispose();face.map=t;if(!face.userData.bump){face.bumpMap?.dispose();face.bumpMap=clayMicroBump;face.bumpScale=.16}face.roughness=.64;face.envMapIntensity=.52;face.needsUpdate=true;redraw()}),undefined,()=>{})
 put(rim,'map',asset('art/chip-'+v+'-rim'+hd+'.webp'),1)})
 // ディーラーボタンも同じ作りの画像があれば差し替える(縁の真鍮の輪はそのまま)
 L.load(asset('art/button-dealer-top.webp'),t=>{t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANISO;let m=new T.MeshPhysicalMaterial({map:t,roughness:.24,clearcoat:.95,clearcoatRoughness:.10,iridescence:.28,iridescenceIOR:1.35,envMapIntensity:.85,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.14});puckBody.material=[puckBody.material[0],m,puckBody.material[2]]
  L.load(asset('art/button-dealer-rim.webp'),u=>{u.colorSpace=T.SRGBColorSpace;puckBody.material=[new T.MeshPhysicalMaterial({map:u,roughness:.32,metalness:.35,clearcoat:.5,clearcoatRoughness:.18,envMapIntensity:.95}),m,puckBody.material[2]];redraw()},undefined,()=>{});redraw()},undefined,()=>{})}
 const CAP=700,inst=chipMats.map(m=>{let o=new T.InstancedMesh(chipGeo,m,CAP);o.count=0;o.frustumCulled=false;scene.add(o);return o})
 // 本人の NOIR9-Regalia の黒曜チップ(OnyxTable.glb、直径39mm、縁に金の象嵌9つと中央の9)。高・中で使う。
 // 地の色は額面ごとに変えて見分けられるようにし、金の象嵌は全額面で共通。低画質と読み込み失敗時は今のクレイチップのまま
 // 見本の比較用に localStorage.noirChip で 'clay'(今のまま)・'onyx'(全部黒曜)・'jewel'(額面ごとの地色)を選べる
 {const style=localStorage.noirChip||'clay'   // 本人「前の色のほうかっこいい」(12/24)で既定はクレイチップに戻した
 if(style!=='clay'&&level()!=='low')new GLTFLoader().load(asset('art/onyx-chip.glb'),g=>{let parts=[];g.scene.updateMatrixWorld(true);g.scene.traverse(o=>{if(o.isMesh)parts.push(o)});if(parts.length<2)return
  // 1つのメッシュが金と黒の2つに分かれて届くので、まとめて1つの形(材質2つ)にする
  let keep=n=>{let q=parts[n].geometry.clone().applyMatrix4(parts[n].matrixWorld);for(let a of Object.keys(q.attributes))if(a!=='position'&&a!=='normal')q.deleteAttribute(a);return q}
  let geo=mergeGeometries(parts.map((p,n)=>keep(n)),true);if(!geo)return
  let k=R/.0195;geo.scale(k,k,k);geo.computeBoundingBox();geo.translate(0,-geo.boundingBox.min.y,0)
  let mats=parts.map(p=>p.material),gi=mats.findIndex(m=>/champagne/i.test(m.name)),bi=gi===0?1:0
  let gold=new T.MeshStandardMaterial({color:mats[gi]?.color||0xe8b25a,metalness:.94,roughness:.22,envMapIntensity:1.5})
  const tints=['#e8dfcc','#9a1626','#101318','#5c3796','#b5801f','#16805a','#bb4f1d']   // 10 象牙 / 50 ガーネット / 100 黒曜 / 500 アメジスト / 1000 琥珀 / 5000 マラカイト / 25000 カーネリアン
  inst.forEach((o,d)=>{let c=style==='onyx'||d===2?mats[bi].color.clone():new T.Color(tints[d]).convertSRGBToLinear()
   let body=new T.MeshStandardMaterial({color:c,metalness:d===0?0:.14,roughness:d===0?.5:.4,envMapIntensity:.8})
   o.geometry=geo;o.material=mats.map((m,n)=>n===gi?gold:body)})
  redraw()},undefined,()=>{})}
 // 影を落とすのは山ごとの軽い円柱(画面には描かない)。チップ1枚ずつより影の計算がずっと軽い
 const casterGeo=new T.CylinderGeometry(R*.96,R*.96,1,14);casterGeo.translate(0,.5,0)
 const casters=new T.InstancedMesh(casterGeo,new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}),CAP);casters.count=0;casters.castShadow=true;casters.frustumCulled=false;scene.add(casters)
 // 接地影(コンタクトAO): チップ縁の直下を濃く締め、外周へ柔らかく抜ける2段グラデーション(256px)
 const blob=tex(256,c=>{let g=c.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba(0,0,0,.95)');g.addColorStop(.26,'rgba(0,0,0,.82)');g.addColorStop(.52,'rgba(0,0,0,.40)');g.addColorStop(.80,'rgba(0,0,0,.10)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(0,0,256,256)})
 const shadowGeo=new T.PlaneGeometry(1,1);shadowGeo.rotateX(-Math.PI/2)
 const blobs=new T.InstancedMesh(shadowGeo,new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),CAP);blobs.count=0;blobs.frustumCulled=false;blobs.renderOrder=1;scene.add(blobs)

 // ディーラーボタン: 厚い真鍮の縁 + 白いパール調の面(月桂樹の縁取りと DEALER の刻印)
 const pearl=tex(256,c=>{let g=c.createRadialGradient(108,98,8,128,128,128);g.addColorStop(0,'#fffdf8');g.addColorStop(.6,'#efe9e0');g.addColorStop(1,'#d8cfc2');c.fillStyle=g;c.fillRect(0,0,256,256)
 c.globalAlpha=.13;for(let i=0;i<46;i++){c.strokeStyle=i%2?'#b7c4d9':'#ead3c8';c.lineWidth=5+Math.random()*10;c.beginPath();c.arc(128+Math.random()*40-20,128+Math.random()*40-20,26+Math.random()*92,Math.random()*6,Math.random()*6+2);c.stroke()}
 c.globalAlpha=1;c.translate(128,128);c.strokeStyle='#b48d46';c.lineWidth=3;for(let rr of [112,76]){c.beginPath();c.arc(0,0,rr,0,7);c.stroke()}
 c.fillStyle='#b48d46';for(let j=0;j<32;j++){c.save();c.rotate(j*Math.PI*2/32);c.beginPath();c.ellipse(5,-94,3.4,9,.55,0,7);c.fill();c.beginPath();c.ellipse(-5,-94,3.4,9,-.55,0,7);c.fill();c.restore()}
 c.fillStyle='#2b2218';c.textAlign='center';c.font='bold 38px Georgia';c.fillText('DEALER',0,13)})
 const puck=new T.Group(),pearlMat=new T.MeshPhysicalMaterial({map:pearl,roughness:.22,clearcoat:1,clearcoatRoughness:.08,iridescence:.35,iridescenceIOR:1.35,envMapIntensity:.6,emissive:0xffffff,emissiveMap:pearl,emissiveIntensity:.25})
 let puckBody
 {let body=puckBody=new T.Mesh(new T.CylinderGeometry(.4,.4,.12,72),[brass,pearlMat,brass]);body.position.y=.06;let rim=new T.Mesh(new T.TorusGeometry(.395,.024,14,72),brass);rim.rotation.x=-Math.PI/2;rim.position.y=.12
 for(let o of [body,rim]){o.castShadow=o.receiveShadow=true;puck.add(o)}}
 puck.rotation.y=Math.PI/2;puck.visible=false;scene.add(puck)
 // ALL-IN トライアングル: 面取りした金の枠 + 艶のある黒曜石調の面 + 金文字
 const tri=k=>{let sh=new T.Shape(),a=.56*k;sh.moveTo(0,a);sh.lineTo(-a*.866,-a/2);sh.lineTo(a*.866,-a/2);sh.closePath();return sh}
 const frameGeo=new T.ExtrudeGeometry(tri(1),{depth:.045,bevelEnabled:true,bevelThickness:.016,bevelSize:.024,bevelSegments:3});frameGeo.rotateX(-Math.PI/2)
 const coreGeo=new T.ExtrudeGeometry(tri(.7),{depth:.02,bevelEnabled:true,bevelThickness:.006,bevelSize:.01,bevelSegments:2});coreGeo.rotateX(-Math.PI/2);coreGeo.translate(0,.05,0)
 const gold=new T.MeshStandardMaterial({color:0xe0b45e,roughness:.30,metalness:1,envMapIntensity:1.35}),obsidian=new T.MeshPhysicalMaterial({color:0x08080a,roughness:.07,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.4})
 const allinText=tex(256,c=>{c.clearRect(0,0,256,80);c.fillStyle='#f3d27e';c.textAlign='center';c.font='bold 62px Georgia';c.fillText('ALL IN',128,62)},80)
 const textGeo=new T.PlaneGeometry(.62,.194);textGeo.rotateX(-Math.PI/2);textGeo.translate(0,.083,.1)
 const textMat=new T.MeshBasicMaterial({map:allinText,transparent:true,depthWrite:false})
 // 波紋(チェックで卓を叩いた所、ALL IN の着地)。使い回しの輪を8つ
 const ripples=[],ringGeo=new T.RingGeometry(.42,.5,48)
 function ripple(at,gold,delay=0){if(simple)return;let r=ripples.find(x=>!x.visible);if(!r){if(ripples.length>=8)r=ripples[0];else{r=new T.Mesh(ringGeo,new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false}));r.rotation.x=-Math.PI/2;scene.add(r);ripples.push(r)}}
 r.material.color.set(gold?0xf2c66d:0xdfe8dc);r.position.set(at.x,.02,at.z);r.userData={t:performance.now()+delay,gold};r.visible=true;r.scale.setScalar(.4)}
 // チェック: 机を2回叩く(geki/knock.mjs)。手が着いた瞬間に、音・波紋・その人の山の小さな跳ね(自分なら振動と画面の揺れも)。手の3Dが出ていない時は、手以外だけ
 let knocks=[],hops=[]
 function knock(seat,k,at){let pan=Math.max(-.7,Math.min(.7,at.x/8))
 let onTap=(n,spot)=>{spot=spot?.isVector3?spot:at;ripple(spot,false);sfxAt('check',0,n===1?.85:1,pan,n===1?.96:1.04);if(!simple)hops.push({key:'S'+seat,t:performance.now(),h:n===1?.5:.8});if(!k){haptic(n===1?'light':'medium');shake(0)}}
 if(k?!rigsT.check(k,onTap):!myHands()?.knock(onTap)){let c=new CheckMotionController({onTap});c.play();knocks.push(c)}
 if(!frame)frame=requestAnimationFrame(tick)}
 // 波紋と跳ねだけのコマでは、ほかの山と影は更新しない(write を呼ばない)。跳ねは、その人の山のチップの行列だけを書きかえる
 function knockStep(now,dt){
 if(knocks.length){for(let c of knocks)c.update(dt);knocks=knocks.filter(c=>c.on)}
 if(hops.length){let up={},on=new Set();hops=hops.filter(h=>{let u=(now-h.t)/1000,live=u<.14;up[h.key]=(up[h.key]||0)+(live?h.h*MM*Math.abs(Math.sin(u/.14*Math.PI*2))*Math.exp(-u*14):0);return live})
 for(let c of chips.values()){let y=up[c.id.slice(0,c.id.indexOf(':'))];if(y===undefined||c.mv||c.from||c.ix==null)continue;q.setFromEuler(e.set(0,c.ry,0));m4.compose(tmp.set(c.to.x,c.to.y+y,c.to.z),q,one);putAt(inst[c.d],c.ix,m4);on.add(inst[c.d])}
 let cast=false
 for(let o of on)if(sendAt(o,o.count))cast=true
 if(cast){r.shadowMap.needsUpdate=true;light.shadows++}}
 let live=false;for(let r of ripples){if(!r.visible)continue;let u=(now-r.userData.t)/650;if(u>=1){r.visible=false;continue}live=true;if(u<0){r.material.opacity=0;continue}let g=r.userData.gold,s=g?.4+u*2.6:.3+u*1.5;r.scale.set(s,s,s);r.material.opacity=(1-u)**2*(g?.9:.36)}
 return live||hops.length>0||knocks.length>0}
 let shakes=[]
 // チップシャッフル: 考え込んでいる人だけでなく、待機中にチップを弄っている席の山もときどき小さく混ざる。自分の番でない時は、自分の左手もときどき山を触る
 let focusAt=0,riffles={},lastRiffle=0,lastIdleRiffle=0
 setInterval(()=>{if(simple||document.hidden||!clubOn||level()==='low'||!last?.seats)return;let now=performance.now()
 if(focusSeat!=null&&focusSeat!==last.me&&now-focusAt>2800&&now-lastRiffle>2900){lastRiffle=now;riffle(focusSeat,now)
 if(Math.random()<.35&&last.seats.some(p=>p.seat===last.me&&!p.fold)){riffle(last.me,now+600);armCue('touch',450)}}
 // 待機席のチップ弄り連動(静かめの音でスタックをカチャッとシャッフル)
 if(now-lastIdleRiffle>3400&&last.me!=null){
  const cands=last.seats.filter(p=>p.seat!==last.me&&p.seat!==focusSeat&&!p.fold&&p.cash>0&&rigsT.fidgetOf(((p.seat-last.me)%9+9)%9)?.startsWith('chips')||p.seat!==last.me&&p.seat!==focusSeat&&!p.fold&&p.cash>0&&rigsT.fidgetOf(((p.seat-last.me)%9+9)%9)==='both')
  if(cands.length){const pick=cands[Math.floor(Math.random()*cands.length)];lastIdleRiffle=now+Math.random()*1800;riffle(pick.seat,now,true)}
 }},700)
 // 待っている間も、ときどき誰かが目線や待機仕草を変える(画質「高」だけ。落ち着かないポーカー卓の雰囲気を出す)
 let lifeAt=0;if(LOOK)setInterval(()=>{let now=performance.now();if(simple||document.hidden||!clubOn||level()!=='high'||!last?.seats||now<lifeAt)return;lifeAt=now+1800+Math.random()*2000;lifeAt+=rigsT.life()||0},400)
 function riffle(seat,t0,quiet=false){riffles[seat]=t0;let a=prevAn['S'+seat],pan=a?Math.max(-.7,Math.min(.7,a.pos.x/8)):0,vol=quiet?.45:1
 for(let [dt,g,rt] of [[.02,.2,1.3],[.2,.26,1.2],[.5,.3,1.05]])sfxAt('chip',Math.max(0,(t0-performance.now())/1000)+dt,g*vol,pan,rt)   // 分ける・はさむ・まとめる(0.16・0.30・0.18秒)
 cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
 function shake(delay){if(simple||reducedCamera()||localStorage.noirShake==="off")return;shakes.push(performance.now()+delay);cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
 const markers=[],marker=i=>{while(markers.length<=i){let g=new T.Group(),f=new T.Mesh(frameGeo,gold),c=new T.Mesh(coreGeo,obsidian);f.castShadow=c.castShadow=true;f.receiveShadow=true;g.add(f,c,new T.Mesh(textGeo,textMat));scene.add(g);markers.push(g)}return markers[i]}

 // 置き場所: 各席の表示位置から卓上へ光線を落として決める(視点や画面サイズが変わっても席に付いてくる)
 const floor=new T.Plane(new T.Vector3(0,1,0),0),ray=new T.Raycaster(),v2=new T.Vector2()
 function ground(x,y){let rect=el.getBoundingClientRect();v2.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);ray.setFromCamera(v2,cam);let p=new T.Vector3();return ray.ray.intersectPlane(floor,p)?p:null}
 function clampIn(p,k=1){let e=Math.hypot(p.x/A,p.z/B)/k;if(e>1)p.multiplyScalar(1/e);return p}
 function screenBox(){let rect=el.getBoundingClientRect(),q=new T.Vector3();return p=>{q.copy(p).project(cam);return [rect.left+(q.x+1)/2*rect.width,rect.top+(1-q.y)/2*rect.height]}}
 function screen(p){let q=p.clone().project(cam),rect=el.getBoundingClientRect();return [rect.left+(q.x+1)/2*rect.width,rect.top+(1-q.y)/2*rect.height]}
 // 名前の枠を相手の顔に重ねない: 頭(仮面の耳の先まで)の上に置く。画面の外にいる席(手前の左右)は今の場所のまま。
 // 上の帯(ボタン)にかかるときは帯のすぐ下まで。POT の文字は場の札のすぐ下へ(ディーラーの手と札に重ねない)
 // 「ディーラー」の札: 名前の枠と同じ大きさの金の縁の札を、ディーラーの頭の上に出す(画面の文字なので小さい画面でも読める)
 function dealerTag(box,barTop){if(DLOOK!==2&&DLOOK!==3)return
 let host=document.getElementById('seats');if(!host||!dealer?.userData?.mask)return
 let e=document.getElementById('dealerTag');if(!e){e=document.createElement('div');e.id='dealerTag';e.textContent='ディーラー';host.appendChild(e)}
 let hb3=new T.Box3().setFromObject(dealer.userData.mask),c=hb3.getCenter(new T.Vector3()),[x]=screen(c),[,top]=screen(c.clone().setY(hb3.max.y))
 let h=e.offsetHeight,y=Math.max(barTop+h/2,top-box.top-4-h/2);e.style.left=((x-box.left)/box.width*100).toFixed(2)+'%';e.style.top=(y/box.height*100).toFixed(2)+'%'}
 setInterval(()=>{if(!document.hidden&&last?.seats)looked()?hp=headSpots():placeNames()},600)
 // 見回している間は、名前の枠も人についていく(画面の外の人の枠は隠す)。正面へ戻ったら、いつもの場所へ
 let hp=null;const looked=()=>!!(view.index&&clubOn&&level()!=='low')||Math.abs(look.yaw)+Math.abs(look.pitch)>.05
 function followNames(){let kids=document.getElementById('seats')?.children;if(!kids||!clubOn||level()==='low'||!last?.seats)return
 if(!looked()){if(hp){hp=null;for(let e of kids){e.style.removeProperty('opacity');e.classList.remove('compact')}placeNames()}return}
 hp??=headSpots();let box=(kids[0]?.offsetParent||el).getBoundingClientRect(),top=(document.getElementById('top')?.getBoundingClientRect().bottom||0)-box.top+4,v=new T.Vector3()
 // 先に全部の枠の大きさを読み、そのあとでまとめて動かす(読むと書くを交互にすると、枠ごとに画面の並べ直しが起きる)
 for(let k=1;k<9;k++){let e=kids[k-1];if(e&&hp[k]){if(e.classList.contains('beside'))e.classList.remove('beside');if(!e.classList.contains('compact'))e.classList.add('compact')}}
 let sizes=[];for(let k=1;k<9;k++){let e=kids[k-1];sizes[k]=e&&hp[k]?[e.offsetWidth,e.offsetHeight]:null}
 const near=screenBox(),used=[],heads=[]
 const resting=Math.abs(look.yaw)+Math.abs(look.pitch)<=.05
 const labelBottom=box.height*(view.corner&&resting ? .23 : .43)
 // From the short ends the river sits high. Keep the six distant labels
 // in one row and leave the two closest players at their respective edges.
 if(resting&&!customWidth&&(view.index===3||view.index===6)&&box.width>box.height){
   const step=(box.width-12)/6
   if(sizes.every((s,k)=>!s||k===1||k===8||s[0]+3<=step)){
     for(let k=1;k<9;k++){
       if(!sizes[k])continue
       const [w,h]=sizes[k],e=kids[k-1],side=k===1||k===8
       const x=side?(k===1?w/2+6:box.width-w/2-6):6+step*(k-1.5)
       e.style.opacity=1
       e.style.setProperty('--x',x/box.width*100+'%')
       e.style.setProperty('--y',side?'49%':(top+h/2)/box.height*100+'%')
     }
     return
   }
 }
 // Project the mask separately from the bounding box of the entire rig.
 // A raised arm must not move the nameplate across somebody else's eyes.
 for(let k=1;k<9;k++){
   const h=hp[k];if(!h||!kids[k-1])continue
   v.copy(h.bone).applyMatrix4(cam.matrixWorldInverse)
   if(v.z>=-1)continue
   const [px,py]=near(h.bone)
   const x=px-box.left,y=py-box.top
   if(x<0||x>box.width)continue
   const height=Math.abs(near(v.copy(h.bone).setY(h.bone.y+1.28))[1]-py)
   heads[k]={x,y:y-height*.45,w:height*1.05,h:height*1.25}
 }
 const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)*.5+4&&Math.abs(a.y-b.y)<(a.h+b.h)*.5+3
 for(let k=1;k<9;k++){
   const e=kids[k-1],head=heads[k]
   if(!e)continue
   // Neighbours outside the resting camera still need a readable label.
   // During a drag only follow heads actually visible in the new direction.
   if(!head&&sizes[k]&&resting){
     const [w,h]=sizes[k],side=Math.min(k,9-k)
     const x=k<=4?w/2+6:box.width-w/2-6
     const y=box.height*(.57-(side-1)*.11)
     used.push({x,y,w,h})
     e.style.opacity=1
     e.style.setProperty('--x',x/box.width*100+'%')
     e.style.setProperty('--y',y/box.height*100+'%')
     continue
   }
   if(!head){e.style.opacity=0;continue}
   const [w,h]=sizes[k],lo=top+h/2,left=w/2+5,right=box.width-left
   const x=Math.max(left,Math.min(right,head.x)),up=Math.max(lo,head.y-(head.h+h)*.5-4)
   let best=null,cost=Infinity
   for(const y of [up,lo,lo+h+14,lo+2*(h+14),head.y+(head.h+h)*.5+5]){
     if(y<lo||y>labelBottom)continue
     for(const dx of [0,1,-1,1.7,-1.7]){
       const p={x:Math.max(left,Math.min(right,x+dx*((head.w+w)*.5+7))),y,w,h:h+10}
       if(used.some(b=>overlaps(p,b)))continue
       const score=Math.abs(p.x-head.x)+1.4*Math.abs(y-up)+(heads.some(b=>overlaps(p,b))?box.width:0)
       if(score<cost){cost=score;best=p}
     }
   }
   if(!best){e.style.opacity=0;continue}
   used.push(best);e.style.opacity=1
   e.style.setProperty('--x',best.x/box.width*100+'%')
   e.style.setProperty('--y',best.y/box.height*100+'%')
 }
 }
 // 画面の横の切り欠き(iPhone)がある時の幅。無ければ 0
 let notchE=null;function notch(){if(!notchE){notchE=document.createElement('i');notchE.style.cssText='position:fixed;visibility:hidden;padding-left:'+(localStorage.noirInset?+localStorage.noirInset+'px':'env(safe-area-inset-left)');document.body.appendChild(notchE)}return parseFloat(getComputedStyle(notchE).paddingLeft)||0}
 function placeNames(){
 let kids=document.getElementById('seats')?.children,box=(kids?.[0]?.offsetParent||el).getBoundingClientRect(),on=clubOn&&level()!=='low'&&!!kids&&box?.width
 if(kids)for(let e of kids){if(!on){e.style.removeProperty('--x');e.style.removeProperty('--y');e.classList.remove('compact','beside','r')}}
 // POT と場の名前(RIVER など)は、自分の手札の右・自分の賭けたチップの手前へ横に並べる。
 // 場の札と手札の間はせまく、手札は伏せている間は半枚ぶん奥にあるので、そこへ置くと数字が手札にかぶる(本人 Dec 26「ポットが手札と被るわ」)
 let pot=document.getElementById('pot'),st=document.getElementById('street');if(pot){if(on&&last?.seats){let pb=(pot.offsetParent||el).getBoundingClientRect()
 // ポットとストリートを場札の奥、中央にまとめる
 let x=(pb.width-pot.offsetWidth-(st?.offsetWidth||0)-pb.width*.01)/2,y=pb.height*.399
 if(view.index||(!customWidth&&pb.width>pb.height)){
   const b=BOARD_AT[2], [u,v]=screen(new T.Vector3(b.x,.8,b.z))
   x+=u-pb.left-pb.width/2
   y=Math.max(pb.height*.22,v-pb.top-pot.offsetHeight-10)
   if(pb.width>pb.height||view.corner||!view.index){
     const bottom=Math.max(...[BOARD_AT[0],BOARD_AT[4]].map(q=>screen(new T.Vector3(q.x,0,q.z+q.d/2))[1]))
     y=bottom-pb.top+9
   }
 }
 pot.classList.add('felt');pot.style.left=x.toFixed(0)+'px';pot.style.top=y.toFixed(0)+'px';if(st){st.style.left=(x+pot.offsetWidth+pb.width*.01).toFixed(0)+'px';st.style.top=(y+(pot.offsetHeight-st.offsetHeight)*.6).toFixed(0)+'px'}}else{for(let e of [pot,st])if(e){e.style.removeProperty('left');e.style.removeProperty('top')}pot.classList.remove('felt')}}
 if(!on)return
 if(looked())return followNames()
 // 離した並びでは左上の角に人が来るので、「○○の番」はロゴの右へ出す
 if(SEAT_GAP>=3&&box.width>box.height){let b=document.getElementById('banner'),l=document.querySelector('#top strong')?.getBoundingClientRect(),p=b?.offsetParent?.getBoundingClientRect();if(p&&l?.width){b.style.left=(l.right-p.left+8).toFixed(0)+'px';b.style.top=(l.top-p.top-2).toFixed(0)+'px'}}
 let bnE=document.getElementById('banner'),bnR=bnE&&getComputedStyle(bnE).visibility!=='hidden'&&bnE.getBoundingClientRect(),bn=bnR&&bnR.width?{l:bnR.left-box.left,r:bnR.right-box.left,t:bnR.top-box.top,b:bnR.bottom-box.top}:null
 let hs=headSpots(),barTop=(document.getElementById('top')?.getBoundingClientRect().bottom||0)-box.top+4
 dealerTag(box,barTop)
 for(let k=1;k<9;k++){let e=kids[k-1],h=hs[k];if(!e)continue
 if(!h||h.x<0||h.x>box.width+box.left){e.style.removeProperty('--x');e.style.removeProperty('--y');e.classList.remove('compact')
 if(!h&&SEAT_GAP&&k>=3&&k<=6){let g=view.pose(k),[x]=screen(new T.Vector3(g.x,1.9,g.z)),w=e.offsetWidth;e.style.setProperty('--x',(Math.max(w/2+6,Math.min(box.width-w/2-6,x-box.left))/box.width*100).toFixed(2)+'%')}   // 空いている席の枠も、椅子の場所に合わせる
 // 横の席(1・2と7・8)の人は画面の外にいて、枠だけが端に出る。もっと離した並びでは、奥の人の服にかからないよう、その席の札のすぐ上(2・7)と横(1・8)へ下げる
 if(SEAT_GAP>=3&&(k<3||k>6)&&box.width>box.height){let q=seatSpots(k).hand,f=at=>screen(new T.Vector3(q.x*at,0,q.z*at))[1]-box.top,w=e.offsetWidth,ht=e.offsetHeight,near=k===1||k===8,side=notch(),x=near?w/2+3:w/2+(side?50:16)
 // 手前の席(1・8)は札の下、奥の席(2・7)は札の上。「CALL」などの小さい札は、下でなく横に出す(札とチップにかけない)
 let c=Math.cos(q.yaw),n=Math.sin(q.yaw),low=Math.max(...[-1,1].map(u=>screen(new T.Vector3(q.x+u*c*q.w/2+n*q.d/2,0,q.z-u*n*q.w/2+c*q.d/2))[1]))-box.top,info=document.getElementById('info')?.getBoundingClientRect(),at=near?low+ht/2+1:f(1)-ht*1.65
 if(near&&info?.height)at=Math.min(at,info.top-box.top-ht/2-1)
 e.classList.add('beside');e.classList.toggle('r',k>6)
 e.style.setProperty('--x',((k<3?x:box.width-x)/box.width*100).toFixed(2)+'%');e.style.setProperty('--y',(Math.min(box.height*.8,at)/box.height*100).toFixed(2)+'%')}
 continue}
 e.classList.remove('beside','r');e.classList.add('compact')   // 頭の上の狭い所に収まるよう、名前とチップを1行に
 let w=e.offsetWidth,ht=e.offsetHeight+(e.querySelector('em')?.offsetHeight||0)*.9,x=Math.max(w/2+6,Math.min(box.width-w/2-6,h.x-box.left))
 let bottom=h.top-box.top-3,top=Math.max(barTop,bottom-ht),cy=top+e.offsetHeight/2
 // 左上の「○○の番」や役の表示と重なるときは、その右へずらす
 if(bn&&top<bn.b&&top+ht>bn.t&&x-w/2<bn.r&&x+w/2>bn.l)x=Math.min(box.width-w/2-6,bn.r+w/2+6)
 e.style.setProperty('--x',(x/box.width*100).toFixed(2)+'%');e.style.setProperty('--y',(cy/box.height*100).toFixed(2)+'%')}}
 // 相手の頭の画面上の位置(名前の枠を顔に重ねないため)。骨つきの人物は Head の骨、無ければ席の人形の上の方
 const hv=new T.Vector3(),hb=new T.Box3()
 function headSpots(){let out=[];if(!guests)return out
 for(let k=1;k<9;k++){let g=guests[k];if(!g?.visible){out[k]=null;continue}
 let bone=null,rig=rigsT.loaded&&rigsT.rigOf?.(k);(rig||g).traverse(o=>{if(!bone&&o.isBone&&/head$/i.test(o.name))bone=o})
 if(bone)bone.getWorldPosition(hv);else{hb.setFromObject(g);hv.set((hb.min.x+hb.max.x)/2,hb.max.y-.35,(hb.min.z+hb.max.z)/2)}
 let topY=hv.y+.42;if(rig){hb.setFromObject(rig);topY=hb.max.y}
 let [x,y]=screen(hv),[,top]=screen(hv.clone().setY(topY)),[,chin]=screen(hv.clone().setY(hv.y-.32));out[k]={k,x,y,top,chin,bone:hv.clone(),p:hv.clone().setY(topY)}}
 return out}
 function box(e){let b=e.getBoundingClientRect(),u={l:b.left,t:b.top,r:b.right,b:b.bottom};for(let k of e.querySelectorAll('em,.mini')){let c=k.getBoundingClientRect();if(c.width){u.l=Math.min(u.l,c.left);u.t=Math.min(u.t,c.top);u.r=Math.max(u.r,c.right);u.b=Math.max(u.b,c.bottom)}}return u}
 // 画面上の文字・ボタン・他の席と重ならない場所を、席から中央へ向かう方向を中心に探す
 function rectOf(e){let b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom}}
 function obstacles(skip,loose){let list=[],$=id=>document.getElementById(id)
 for(let id of ['banner','pot','board','hand','hero','street','status','info','actions','next','top','flash','bar','sheet']){if(loose&&(id==='status'||id==='info'))continue;let e=$(id);if(e&&!e.hidden&&e.getBoundingClientRect().width)list.push(rectOf(e))}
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
 // 椅子は各席の表示の方向に置く(自分の椅子は画面の手前の外なので出さない)
 {let kids=[...($('seats')?.children||[])],dirs=[null];for(let e of kids){let b=e.getBoundingClientRect(),p=b.width?ground(b.left+b.width/2,b.top+b.height/2):null,[cx]=screen(new T.Vector3(0,0,0))
 let a=p&&p.z<6?Math.atan2(p.x,p.z):b.width?Math.PI+(b.left+b.width/2-cx)/el.clientWidth*2.4:null;dirs.push(a)}placeChairs(dirs)}
 // 置き場所は spots.mjs の決まった場所(本物の卓と同じ並び)。画面の文字の位置には左右されないので、番が変わっても動かない
 let sp=view.table(s),V=(p,y=0)=>new T.Vector3(p.x,y,p.z),fr=(p,kind)=>({pos:V(p),rad:V(p.rad),tan:V(p.tan),kind,per:p.per})
 a.P=fr(sp.pot,'P');a.spots=sp
 for(let p of s.seats){let q=sp.seats[p.seat];if(!q)continue
 a['S'+p.seat]=fr(q.stack,'S');a['H'+p.seat]=V(q.hand);a['A'+p.seat]=V(q.allin)
 if(p.bet&&s.phase!=='end')a['B'+p.seat]=fr(q.bet,'B')}
 let bq=s.button!=null&&s.button>=0&&sp.seats[s.button];if(bq)a.D=V(bq.button)
 }else{
 // AI練習・友達対戦(2人)
 let hero=$('hero'),opp=$('seat'),mk=(e,fb)=>{let p=e?.getBoundingClientRect().width?fromBox(e,[],GAP*2.6):null;return frame3(p||fb,center)}
 a.Sme=mk(hero,new T.Vector3(4.3,0,1.2));a.Sthem=mk(opp,new T.Vector3(-4.3,0,-1.4))
 a.Bme=frame3(a.Sme.pos.clone().addScaledVector(a.Sme.rad,1.2),center);a.Bthem=frame3(a.Sthem.pos.clone().addScaledVector(a.Sthem.rad,1.2),center)
 a.P={pos:new T.Vector3(2.6,0,-3.45),rad:new T.Vector3(0,0,1),tan:new T.Vector3(1,0,0)}
 }
 return a
 }
 // 自分で置いたチップ(まだ決定していない分も)は、両替せずに置いた枚数のまま見せる。金額が変わったら普段の並べ方に戻る。{置き場所: {n 金額, c 額面ごとの枚数}}
 let mix={},pre=null,held=null
 const colsOf=(k,n,h)=>mix[k]?.n===n?columnsOf(mix[k].c,h,mix[k].o):columns(n,h),countsOf=(k,n)=>mix[k]?.n===n?mix[k].c.slice():breakdown(n).counts
 function amounts(s){
 if(s.seats)return ledger(s)
 let end=s.end,b={Sme:s.me,Sthem:s.them},bm=end?0:s.bet||0,bt=end?0:s.other||0
 if(bm)b.Bme=bm;if(bt)b.Bthem=bt;let c=end?0:s.pot-bm-bt;if(c>0)b.P=c;return b
 }
 // 1列ずつ六方に詰めて並べる。低い山を手前(中央側)に置く。
 const pattern=[[0,0],[1,0],[-1,0],[.5,-.87],[-.5,-.87],[1.5,-.87],[-1.5,-.87],[2,0],[-2,0],[0,-1.74],[1,-1.74],[-1,-1.74],[2.5,-.87],[-2.5,-.87],[3,0],[-3,0],[2,-1.74],[-2,-1.74]]
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)/4294967296}
 // ---- オールイン: 手元の山を押し出して、前へ崩す ----
 // 動かすのは見た目だけ。チップの枚数と額は手元にあった分のまま(両替しない)。使わない時: 画質「低」・シンプル・「チップの動き」オフ・重い時・枚数が合わない時は、今までの押し出し
 let falls={}
 function startFalls(s,amt,an,now){
 let sp=an.spots;if(!sp||!fxOn('chips')||fps>0&&fps<34&&localStorage.noirFall!=='1'||localStorage.noirFall==='0')return
 for(let p of s.seats){let S='S'+p.seat,B='B'+p.seat,q=sp.seats[p.seat]
 if(falls[B]||p.label!=='ALL IN'||p.fold||amt[S]||!money[S]||amt[B]!==money[S]+(money[B]||0)||!q||!an[B])continue
 let of=k=>[...chips.values()].filter(c=>c.id.startsWith(k+':')),own=of(S),laid=of(B),n=DENOMS.map(()=>0);for(let c of laid)n[c.d]++
 let had=n.slice();for(let c of own)n[c.d]++;if(n.reduce((t,x,d)=>t+x*DENOMS[d],0)!==amt[B])continue
 let at=c=>({x:(c.cur||c.to).x,y:(c.cur||c.to).y,z:(c.cur||c.to).z,ry:c.ry}),pan=Math.max(-.7,Math.min(.7,q.bet.x/8)),loud=fxOpts.soft?.55:1
 let f=planFall({own:own.map(at),laid:laid.map(at),to:goalOf(q),...keepOut(s,sp,p.seat),seed:1+Math.floor(hash(s.no+':'+p.seat)*1e6),lone:!fxOpts.soft,hear:(name,a,x,rate)=>{let pp=Math.max(-.85,Math.min(.85,(Number.isFinite(x)?x:q.bet.x)/8));clayHit(name,a*loud*(name==='felt'?.65:.82),pp,0,rate);sfxAt(name==='felt'?'check':'chip',0,a*loud*(name==='felt'?.18:.28),pp,name==='tick'?1.45*rate:name==='felt'?1.2:rate)}})
 if(!f)continue
 let ids=new Map();for(let [i,c] of own.entries())ids.set(B+':'+c.d+':'+had[c.d]++,i);for(let [i,c] of laid.entries())ids.set(c.id,own.length+i)
 mix[B]={n:amt[B],c:n};falls[B]={f,t0:now,ids}
 pulseCam(q.bet.x*.14,q.bet.z*.10-.35,-.024,1350)
 let k=((p.seat-s.me)%9+9)%9;if(!k)myHands()?.push(own.map(at),q.bet,now+(GATHER-PUSH_AT)*1000,f.reach,f.end);else rigsT.hand(k,{kind:'push',from:own.map(at),to:f.end,run:f.reach},now+(GATHER-PUSH_AT)*1000)}
 }
 const fallMove=(F,i)=>({fall:F,dur:Infinity,at:(t,o)=>F.f.pose(i,o)})
 // 通常ベット・レイズの大量押し出し(8枚以上)でたまに発動する 4 種剛体崩れ (push.mjs / Tumble)
 const pushSpillMove=(plan,i,delay=0)=>({kind:'push',dur:delay+plan.dur,at(t,o){plan.sample(i,Math.max(0,t-delay),o);o.x*=MM;o.y=Math.max(0,(o.y-CHIP.H/2)*MM);o.z*=MM;return o}})
 const playClayHits=(hits,delay=0,loud=1)=>{if(!hits?.length)return;for(let h of hits.slice(0,22)){let pan=Math.max(-.85,Math.min(.85,(h.x*MM)/8)),a=Math.min(1,.14+(h.v/1350)**.8*.82)*loud;clayHit(h.type==='felt'?'felt':h.v<320?'tick':'chip',a,pan,delay+h.t,.94+(h.v%100)/800)}}
 // 倒れて止まったチップを動かす時は、その傾きから平らへ起こす
 const fromLean=(mv,l)=>l?{...mv,at(t,o){mv.at(t,o);let u=Math.min(1,Math.max(0,t)/.22);if(u<1){u=u*u*(3-2*u);let g=l.x*o.qx+l.y*o.qy+l.z*o.qz+l.w*o.qw<0?-1:1,x=l.x*g*(1-u)+o.qx*u,y=l.y*g*(1-u)+o.qy*u,z=l.z*g*(1-u)+o.qz*u,w=l.w*g*(1-u)+o.qw*u,n=Math.hypot(x,y,z,w)||1;o.qx=x/n;o.qy=y/n;o.qz=z/n;o.qw=w/n}return o}}:mv
 let piles=[],taken=[],chips=new Map(),money={},shots=[],motion=false,prevAn={}
 function layout(s,animate){
 aim(true);showGuests(s);el.closest('main')?.classList.toggle('boardfelt',clubOn&&level()!=='low')   // 場の札を卓に置くときは、画面の空き枠(札の場所の目印)を出さない
 if(pre)s={...s,seats:s.seats.map(p=>p.seat===s.me?{...p,bet:pre.total,cash:p.cash+(p.bet||0)-pre.total}:p)}   // 前に置いて、まだ決定していない分
 let amt=amounts(s),an=anchors(s);for(let k in mix)if(mix[k].n!==amt[k])delete mix[k];aim();let was=prevAn,now=performance.now(),next=new Map(),targets=[],heights=[]
 let down=Object.keys(money).filter(k=>(amt[k]||0)<money[k]&&chips.size)
 let fresh={},src=k=>{
 if(k[0]==='B'){let own='S'+k.slice(1);if(down.includes(own))return own}
 let pool=k==='P'?down.filter(x=>x[0]==='B'):k[0]==='S'?down.filter(x=>x==='P'||x[0]==='B'):down
 if(!pool.length)pool=down.filter(x=>x!==k)
 return pool.length?pool[Math.floor(hash(k+(fresh[k]||0))*pool.length)]:null
 }
 const max=k=>k==='P'?12:k[0]==='B'?7:9,colsAt=(k,n,f)=>f.kind?colsOf(k,n,maxHeight(f.kind,n,h=>colsOf(k,n,h),f.per)):columns(n,max(k))
 // 新しい動き(work/geki/moves.mjs)に使う、動く前のチップの場所。上の段から順に渡す
 const real=animate&&clubOn&&level()!=='low',was3={},from3=(s0,k,i,n)=>{let a=was3[s0]||(was3[s0]=[...chips.values()].filter(c=>c.id.split(':')[0]===s0).map(c=>c.cur||c.to).sort((p,q)=>q.y-p.y));if(!a.length)return null;let m=Math.min(n,a.length),j=i%m;return a[chipKind(k,n)==='push'?m-1-j:j]}
 if(real&&s.seats)startFalls(s,amt,an,now)
 for(let [k,n] of Object.entries(amt)){
 let f=an[k];if(!f||n<=0)continue;let cols=colsAt(k,n,f),grow=n>(money[k]||0),at=f.kind?columnsAt(f.kind,{x:f.pos.x,z:f.pos.z,tan:f.tan,rad:f.rad,per:f.per},cols.length):null
 let fresh3=0;if(real)cols.forEach(col=>{for(let j=0;j<col.h;j++)if(!chips.has(k+':'+col.d+':'+(col.first+j)))fresh3++})
 // 賭けるチップを、その人が自分の手で掴んで放る(多いときは手で押す)。先に「どこから・何枚」を集めて、人物に頼む
 let F=falls[k];if(F&&mix[k]?.n!==n){delete falls[k];F=null}
 let act=null,list3=[];if(!F&&real&&k[0]==='B'&&s.seats&&fresh3&&rigsT.hands){let kk=((+k.slice(1)-s.me)%9+9)%9;if(kk){let i=0,kind=chipKind(k,fresh3)
  cols.forEach(col=>{for(let j=0;j<col.h;j++){let id=k+':'+col.d+':'+(col.first+j);if(chips.has(id))continue;let s0=src(k);fresh[k]=(fresh[k]||0)+1;list3.push(s0&&from3(s0,k,i,fresh3));i++}});fresh[k]=0
  if(list3.every(p=>p))act=rigsT.hand(kk,{kind:kind==='push'?'push':'chip',from:list3.map(p=>({x:p.x,y:p.y,z:p.z})),to:{x:at?at.reduce((a,p)=>a+p.x,0)/at.length:f.pos.x,z:at?at.reduce((a,p)=>a+p.z,0)/at.length:f.pos.z}},now)}}
 // 自分の賭けも、自分の左手の指先で挟んで放る(7枚からは手のひらで押す)
 if(!F&&real&&k===keyB()&&fresh3&&!held&&!soft3&&myHands()){let S=keyS();act=myBet(k,cols,at,f,fresh3,amt[S]&&an[S]?colsAt(S,amt[S],an[S]):[],now)}
 // 8枚以上の押し出しベット・レイズは、4種剛体崩れ(cascade/tilt/splash/slip)をたまに発動してリアルなクレイ音を鳴らす
 let pushSpill=null
 if(!F&&real&&k[0]==='B'&&fresh3>=PUSH.collapseMin&&chipKind(k,fresh3)==='push'&&fxOn('chips')&&!(fps>0&&fps<34)&&localStorage.noirFall!=='0'){
  let s0='S'+k.slice(1),sa=an[s0]||was[s0],toP=at?{x:at.reduce((a,p)=>a+p.x,0)/at.length,z:at.reduce((a,p)=>a+p.z,0)/at.length}:f.pos
  if(sa?.pos&&Math.hypot(toP.x-sa.pos.x,toP.z-sa.pos.z)>.8){
   let pp=planPush({from:{x:sa.pos.x/MM,z:sa.pos.z/MM},to:{x:toP.x/MM,z:toP.z/MM},n:Math.min(fresh3,24),seed:1+Math.floor(hash((s.no||0)+':'+k+':'+fresh3+':spill')*1e6),collapse:'auto'})
   if(pp.collapsed){pushSpill=pp;playClayHits(pp.hits,act?PUSH_AT:0,fxOpts.soft?.55:1);pulseCam(toP.x*.10,toP.z*.08-.20,-.014,950)}
  }
 }
 cols.forEach((col,ci)=>{
 let [px,pz]=pattern[ci%pattern.length],jx=(hash(k+ci)-.5)*.03,jz=(hash(k+'z'+ci)-.5)*.03
 let base=at?new T.Vector3(at[ci].x+jx,0,at[ci].z+jz):f.pos.clone().addScaledVector(f.tan,px*GAP+jx).addScaledVector(f.rad,pz*GAP+jz)
 if(F)base.gone=true
 targets.push(base);heights.push({at:base,h:col.h*H,k})
 for(let j=0;j<col.h;j++){
 let id=k+':'+col.d+':'+(col.first+j),old=chips.get(id)
 let to=new T.Vector3(base.x+(hash(id+'x')-.5)*.022,j*H*1.004,base.z+(hash(id+'y')-.5)*.022),c={d:col.d,to,ry:hash(id)*6.28,start:0,from:null,id}
 let hp=held&&takeHeld(k,id,col.d,!!old)
 if(F&&F.ids.has(id)){c.start=F.t0;c.mv=old?.mv?.fall===F?old.mv:fallMove(F,F.ids.get(id));c.cur=old?.cur}
 else if(hp){c.start=now;c.mv=settleMove(hp,to,c.ry);throwing?.push({c,hp,to});if(hp.id===heldTop?.id)heldTop=c}
 else if(old?.mv&&old.to.distanceToSquared(to)<1e-6){c.mv=old.mv;c.start=old.start;c.cur=old.cur}
 else if(old){let at=held?.ids.has(id)?old.to:old.cur||old.to;if(animate&&at.distanceToSquared(to)>1e-5){c.from=at.clone();c.start=now;c.lift=.12}}
 else if(animate&&grow){let s0=src(k);fresh[k]=(fresh[k]||0)+1
 let sa=s0&&(an[s0]||was[s0]),i3=fresh[k]-1,f3=real&&s0&&from3(s0,k,i3,fresh3)
 if(pushSpill&&i3<pushSpill.count){c.start=now;c.mv=pushSpillMove(pushSpill,i3,act?PUSH_AT:0)}
 else if(f3&&act?.chip){c.start=now;let g=act.src(col.d);c.mv=act.chip(g.i,to,c.ry,1+Math.floor(hash(id+'m')*1e6))}
 else if(f3&&act){c.start=now;c.mv=handChip(act,i3,f3,to,c.ry,1+Math.floor(hash(id+'m')*1e6))}
 else if(f3&&soft3&&(k===keyS()||k===keyB())){c.start=now;c.mv=settleMove({...FLAT,x:f3.x,y:f3.y,z:f3.z},to,c.ry,Math.min(.2,i3*.012))}
 else if(f3){let ck=chipKind(k,fresh3),mv=chipMove(ck,f3,to,c.ry,1+Math.floor(hash(id+'m')*1e6),i3);c.start=now;c.mv=fromLean(mv,f3.lean);if(ck==='toss'&&i3<3){let p=Math.max(-.85,Math.min(.85,to.x/8)),ld=fxOpts.soft?.5:1;clayHit('felt',.42*ld,p,mv.land,.96+i3*.04);clayHit('tick',.24*ld,p,mv.land+.08,1.02+i3*.05)}}
 else if(sa){c.from=sa.pos.clone().add(new T.Vector3((hash(id+'a')-.5)*.3,.05,(hash(id+'b')-.5)*.3));c.start=now+Math.min(420,(fresh[k]-1)*22)+(k[0]==='S'?260:0);c.lift=.55;if(clubOn&&level()!=='low'){c.lift=k[0]==='S'?.16:.05;c.slide=1}}   // NOIR-Club: 放物線で投げず、フェルトに沿って低く滑らせる
 else if(money[k]!=null){c.from=to.clone().setY(to.y+.9);c.start=now+Math.min(300,j*20);c.lift=0}}
 next.set(id,c)
 }
 })
 }
 held=null;for(let k in falls)if(!amt[k])delete falls[k]
 if(s.seats)handShift()
 // ディーラーボタンとオールインの印
 let extra=[],btn=s.seats?an['S'+s.button]:an[s.dealer?'Sme':'Sthem']
 puck.visible=!!btn
 let side=(f,k)=>{let [sx,sy]=screen(f.pos),[x1]=screen(f.pos.clone().add(new T.Vector3(1,0,0))),px=Math.abs(x1-sx);return search(sx,sy,[1.3,1.7,2.1,2.6].map(t=>t*px),obstacles(null),GAP*k,GAP*k*.9,taken)||f.pos.clone().addScaledVector(f.rad,GAP*1.5)}
 if(btn){let F=falls['B'+s.button],to=F&&an.spots?.seats[s.button]?buttonAside(an.spots.seats[s.button]):an.D||side(btn,1.7),hop=puck.userData;if(animate&&hop.no===s.no&&!!F!==!!hop.fall)hop.go={x:puck.position.x,z:puck.position.z,t:now,d:F?F.f.T*1000+80:420,h:F?1.1:.25};else if(!hop.go||hop.no!==s.no)hop.go=null;hop.no=s.no;hop.fall=!!F;puck.position.set(to.x,0,to.z);hop.at={x:to.x,z:to.z};extra.push(puck.position)}
 let mi=0
 if(s.seats&&s.phase!=='end')for(let p of s.seats)if(p.label==='ALL IN'&&!p.fold&&!(p.seat===s.me&&flick.thrown)){let st=an['S'+p.seat],f=an['B'+p.seat]||st;if(!f)continue;let m=marker(mi++),was=m.visible;m.position.copy(an['A'+p.seat]||(st&&!p.cash?st.pos:side(f,2.3)));m.userData.y0=m.position.y;if(!was&&animate&&!simple){let F=falls['B'+p.seat],late=F&&F.t0===now?F.f.T*1000-150:0;m.userData.drop=now+late;m.userData.ry=m.rotation.y;sfxAt('check',.42+late/1000,.9,0,.8);ripple(m.position,true,420+late)}m.visible=true;extra.push(m.position)}
 for(let i=mi;i<markers.length;i++)markers[i].visible=false
 targets.push(...extra)
 chips=next;money=amt;prevAn=an;piles=heights;shots=targets;el.dataset.chips=Object.values(amt).reduce((t,n)=>t+n,0)
 write(now)
 placeNames()
 }
 // ---- 自分のチップを指で掴んで、前に置く ----
 // 呼び出し側(client.js)が渡す口: may() 今掴んでよいか、lift(枚の合計, 前にあるか) 持っている間、put(置いたあとの合計) 前に置いた時。賭けが決まるのは、呼び出し側の「決定」だけ
 const AHEAD=.6,isFront=h=>h.k===keyB()?h.dz>-AHEAD:h.dz>AHEAD   // 指をこれだけ前(中央側)へ動かして離すと「前に置いた」。前のチップは、これだけ手前へ引くと戻る
 const grip=new MyGrab({cam,el,unit:R/19.5,h:H,area:(x,z)=>{let k=Math.min(1,.8/Math.max(.001,Math.hypot(x/(6.1*SX),z/6.1)));x*=k;z*=k;return [x,Math.max(1.98,z)]}})
 let base0={}   // 置き始める前の、手元と前の枚数
 let gripId=null,mine=null,liftEl=null,zone=null
 const posted=()=>last?.seats?.find(p=>p.seat===last.me)?.bet||0,keyS=()=>'S'+last.me,keyB=()=>'B'+last.me
 // 掴める山: 手元の山と、前に置いてまだ決定していない分
 function myCols(){let by=new Map();for(let c of chips.values()){let [k,d,i]=c.id.split(':');if(k!==keyS()&&!(k===keyB()&&pre))continue;let g=k+c.to.x.toFixed(1)+c.to.z.toFixed(1);if(!by.has(g))by.set(g,{k,list:[]});let p=c.to;by.get(g).list.push({id:c.id,d:c.d,x:p.x,y:p.y,z:p.z,ry:c.ry})}
 let out=[...by.values()];for(let c of out)c.list.sort((a,b)=>a.y-b.y);return out}
 function holdAt(o){let h=grip.hold;return h&&grip.pose(h.list[0].id,o)}
 const worth=list=>list.reduce((t,p)=>t+DENOMS[p.d],0)
 function gripStep(now){grip.step(now);let h=grip.hold;if(!holdAt(mvp))return
 let front=isFront(h);if(front!==h.front){h.front=front;mine?.lift?.(worth(h.list),front,h.k===keyB())}
 if(liftEl){let [x,y]=screen(tmp.set(mvp.x,mvp.y+(h.list.length+3)*H,mvp.z)),b=main.getBoundingClientRect();liftEl.style.left=x-b.left+'px';liftEl.style.top=y-b.top+'px';liftEl.classList.toggle('on',front)}
 if(zone){zone.visible=true;zone.material.opacity=front?.75:.28+.14*Math.sin(now/260)}}
 function gripEnd(){gripId=null;if(liftEl)liftEl.hidden=true;if(zone)zone.visible=false}
 // 離したチップを、並べ直す時の出発点にする
 function takeHeld(k,id,d,old){if(k!==held.want||!held.length)return null;let i=held.findIndex(p=>p.id===id);if(i<0&&!old){i=held.findIndex(p=>p.d===d);if(i<0)i=0}return i<0?null:held.splice(i,1)[0]}
 const FLAT={qx:0,qy:0,qz:0,qw:1}
 function drop3(){let h=grip.hold,front=h.front,from=h.k,list=grip.drop();heldTop={id:list[list.length-1].id};gripEnd();list.want=front?keyB():keyS();list.ids=new Set(list.map(p=>p.id));return {front,from,list}}
 let soft3=false   // 自分が指で動かした分の並べ直しは、投げずに低く滑らせる
 function relay(){soft3=true;layout(last,!simple);soft3=false;if(!frame)frame=requestAnimationFrame(tick)}
 // ---- 自分の手 ----
 // 賭けた時: 手元から無くなるチップ(額面の合う物から)を、指先で挟んで放る
 // 山ごとの場所と高さ
 function heaps(list){let m=new Map();for(let c of list){let key=c.to.x.toFixed(1)+c.to.z.toFixed(1),o=m.get(key);if(!o||o.h<c.to.y+H)m.set(key,{x:c.to.x,z:c.to.z,h:c.to.y+H})}return [...m.values()]}
 function myBet(k,cols,at,f,n,stay,now){
 let S=keyS(),keep=new Set();for(let c of stay)for(let j=0;j<c.h;j++)keep.add(S+':'+c.d+':'+(c.first+j))
 let had=[...chips.values()].filter(c=>c.id.startsWith(S+':')).sort((p,q)=>q.to.y-p.to.y),gone=had.filter(c=>!keep.has(c.id));for(let c of had)if(!gone.includes(c))gone.push(c)
 let want=[];cols.forEach(col=>{for(let j=0;j<col.h;j++)if(!chips.has(k+':'+col.d+':'+(col.first+j)))want.push(col.d)})
 if(gone.length<n)return null
 let got=want.map(d=>{let i=gone.findIndex(c=>c.d===d);return gone.splice(i<0?0:i,1)[0]}),from=got.map(c=>{let p=c.cur||c.to;return {x:p.x,y:p.y,z:p.z}}),to={x:at?at.reduce((a,p)=>a+p.x,0)/at.length:f.pos.x,z:at?at.reduce((a,p)=>a+p.z,0)/at.length:f.pos.z}
 let left=heaps(had.filter(c=>!got.includes(c)))
 if(chipKind(k,n)==='push'){let a=myHands().push(from,to,now);a.src=null;a.near=left;a.piles=()=>heaps([...chips.values()].filter(c=>c.id.startsWith(S+':')));return Object.assign(a,{dst:[],chip:(i,dst,ry,seed)=>(a.dst[i]=dst,handChip(a,i,from[i],dst,ry,seed)),src:picker(want)})}
 let a=myHands().toss(from,to,left,now);a.src=picker(want);return a}
 // 額面ごとに、まだ渡していない1枚の番号を返す
 const picker=want=>{let rest=want.map((d,i)=>({d,i}));return d=>{let j=rest.findIndex(p=>p.d===d);return rest.splice(j<0?0:j,1)[0]||{i:0}}}
 // 指で掴んでいる間は、いちばん上のチップに手を合わせる
 let heldTop=null;const topPose={};function myCarry(now){let h=grip.hold;if(h){if(grip.pose(h.list[h.list.length-1].id,topPose))my.carry(topPose);return}
 let c=heldTop;if(my.act.end==null)my.drop(c?.mv?c.start+c.mv.dur*780:now);if(c?.mv&&now<my.act.end){c.mv.at(Math.max(0,(now-c.start)/1000),topPose);my.carry(topPose)}}   // 離したあとは、置き終わるまで付いていってから指を開く
 // 置いたあとの合計を決める(null で手元に戻す)。list があれば、その枚数のまま置く
 function place(total,{exact=null,keep=false}={}){
 let was=pre;if(total==null){if(mine?.flick?.()&&!was){flick.drop('bet');if(!held)return}if(grip.hold&&!flick.g){let d=drop3();held=d.list;}else if(!was&&!held)return;if(held)held.want=keyS();pre=null;base0={};if(keep)return;mix={};armBet=posted();relay();held=null;return}
 let me=last.seats.find(p=>p.seat===last.me),cash=me.cash+(me.bet||0)-total;pre={total};armBet=total
 // 置いた枚数のまま。金額をそろえた・変えた時は、できるだけ手元のチップから両替なしで出す
 let bet0=me.bet||0,S0=base0.S||countsOf(keyS(),me.cash),B0=base0.B||(bet0?countsOf(keyB(),bet0):DENOMS.map(()=>0)),o=base0.o||[...new Set(columns(me.cash,8).map(c=>c.d))]
 if(!was)base0={S:S0,B:B0,o}
 if(!exact){let t=take(S0,total-bet0);if(t)exact={b:B0.map((n,d)=>n+t[d]),s:S0.map((n,d)=>n-t[d])}}
 if(exact){mix[keyB()]={n:total,c:exact.b,o:[]};mix[keyS()]={n:cash,c:exact.s,o}}else mix={}
 relay()}
 // ---- 操作2: チップをはじいて賭ける・待っている間に積んで遊ぶ(geki/three/flickhand.mjs、決まりは flick.mjs)----
 let throwing=null,allBtn=null
 // はじいたチップを賭けの場所へ放る。場所の並べ直しは、操作1で「前に置いた」時と同じ place() を通る
 function tossOut(list,d,hand){
 let base=posted(),me=last.seats.find(p=>p.seat===last.me),n=worth(list),b=base?countsOf(keyB(),base):DENOMS.map(()=>0),st=countsOf(keyS(),me.cash);for(let p of list){b[p.d]++;st[p.d]--}
 held=list;held.want=keyB();held.ids=new Set(list.map(p=>p.id));throwing=[]
 let ok=mine.toss(d,n===d.more&&st.every(c=>c>=0)?{b,s:st}:null),thrown=throwing;throwing=null;if(!ok){held.want=keyS();relay()}held=null;if(!ok)return null
 // つまむ・持ち上げる・投げるの道すじ(geki/heavy.mjs)。先に賭けたチップがある所へは、滑らせずに落とす
 let m=thrown.length?planThrow({items:thrown.map(({c,hp,to})=>({x:hp.x,y:hp.y,z:hp.z,slot:hp.slot,to,ry0:hp.ry,ry:c.ry})),short:base>0,ok:reachable,...hand}):null;if(!m)return null
 thrown.forEach((t,i)=>{t.c.mv=m.mv[i]});thud(m,base>0?.9:1);let top=thrown.filter(t=>!t.hp.slot.x||t.hp.slot.x>=Math.max(...thrown.map(t=>t.hp.slot.x))-.01).sort((a,b)=>b.hp.slot.y-a.hp.slot.y)[0];return {...m,id:top.c.id}}
 const reachable=(x,z)=>z>3.05&&x<1
 // 着いた時の音と手ごたえ: 布に沈む低い音と、重なったチップが続けて鳴る音。録音の音は低めに鳴らす
 let bumps=[];const bump=(sec,kind)=>{let t=setTimeout(()=>{haptic(kind);bumps=bumps.filter(b=>b!==t)},sec*1000);bumps.push(t)}
 function thud(m,loud=1){let p=Math.max(-.85,Math.min(.85,m.x/8)),n=m.n,t=m.land;clayHit('felt',Math.min(.95,.7+.04*n)*loud,p,t,.74);clayHit('chip',Math.min(.8,.46+.04*n)*loud,p,t+.003,.8);sfxAt('check',t,Math.min(.6,.3+.04*n)*loud,p,.68);sfxAt('chip',t,.5*loud,p,.78);for(let j=1;j<Math.min(n,6);j++)clayHit('tick',.36*loud,p,t+.016+j*.021,.8);bump(t,n>3?'heavy':'medium')}
 const flickSfx={pick:(s=0)=>{clayHit('tick',.4,-.2,s,.78);sfxAt('chip',s,.3,-.2,.8)},tap:()=>sfxAt('check',0,.5,0,.7),all:()=>{sfxAt('check',.09,.8,0,.62);sfxAt('chip',0,.5,0,.8);bump(.09,'medium')},
 set:(m,tp)=>{let p=Math.max(-.85,Math.min(.85,m.x/8));if(tp>0)flickSfx.pick(tp);clayHit(m.on?'chip':'felt',m.on?.6:.55,p,m.land,m.on?.78:.8);sfxAt('chip',m.land,m.on?.55:.3,p,.8);for(let j=1;j<Math.min(m.n,5);j++)clayHit('tick',.3,p,m.land+.012+j*.02,.8);bump(m.land,'light')},
 slam:(m,to)=>{clayHit('felt',.95,0,m.land,.6);sfxAt('check',m.land,1,0,.58);sfxAt('chip',m.land+.01,.5,0,.66);ripple(new T.Vector3(to.x,0,to.z),true,m.land*1000);shake(m.land*1000);bump(m.land,'heavy')}}
 // いま卓にある物を、丸で(自分の手元の山は入れない)
 function things(){let sp=view.table(last),out=sp.board.map(p=>({x:p.x,z:p.z,r:.5}));if(puck.visible)out.push({x:puck.position.x,z:puck.position.z,r:.4})
 for(let c of piles)if(c.k!==keyS()&&!c.at.gone)out.push({x:c.at.x,z:c.at.z,r:R})
 for(let p of last.seats)if(p.seat!==last.me&&sp.seats[p.seat]&&p.active&&!p.fold)out.push({x:sp.seats[p.seat].hand.x,z:sp.seats[p.seat].hand.z,r:.72})
 return out}
 const onTable=p=>{let q=view.inverse(p);return Math.hypot(q.x/EDGE_A,q.z/EDGE_B)<.97}
 const flick=new FlickHand({grip,R,H,GAP,unit:R/19.5,mine:()=>mine,chips:()=>chips,own:keyS,no:()=>last?.no,cash:()=>last.seats.find(p=>p.seat===last.me)?.cash||0,counts:()=>countsOf(keyS(),last.seats.find(p=>p.seat===last.me)?.cash||0),
 button(m){if(!m){if(allBtn)allBtn.visible=false;return null}if(!allBtn){allBtn=marker(0).clone();scene.add(allBtn)}return allBtn},
 avoid:things,eye:()=>cam.position,inside:onTable,reach:reachable,signGrip:(b,o)=>{o.x=b.at.x-.19;o.y=b.at.y+.025;o.z=b.at.z+.125;return o},land(){let bet=seatSpots(0).bet;return markSpot([...things(),{x:bet.x,z:bet.z,r:.55}],.5,onTable)},height:()=>main.clientHeight||390,hand:myHands,kick(){motion=true;if(!frame)frame=requestAnimationFrame(tick)},toss:tossOut,sfx:(k,...a)=>flickSfx[k]?.(...a),
 rest(on){for(let c of piles)if(c.k===keyS()&&(!c.at.gone||c.at.toy))c.at.gone=c.at.toy=on},
 label(t,p,on){if(!liftEl){if(!t)return;liftEl=document.createElement('div');liftEl.id='lift';main.append(liftEl)}liftEl.hidden=!t;if(!t)return;liftEl.textContent=t;liftEl.classList.toggle('on',!!on);let [x,y]=screen(tmp.set(p.x,p.y,p.z)),b=main.getBoundingClientRect(),w=liftEl.offsetWidth/2+6;liftEl.style.left=Math.max(w,Math.min(b.width-w,x-b.left))+'px';liftEl.style.top=Math.max(30,y-b.top)+'px'}})
 window.__noirStage=()=>{let id=flick.sel.at(-1),p=id&&flick.at(id);return p?screen(new T.Vector3(p.x,p.y,p.z)):null};window.__noirAll=()=>allBtn?.visible?screen(allBtn.position):null   // 試験用: 選んで寄せた山と、ALL IN の印の画面上の場所
 // 席によっては、自分の手札が手元のチップにかぶさって触れない。操作2の時だけ、かぶる分だけ手札を右へ寄せる
 function handShift(){let px=0;if(mine?.flick?.()&&!simple){let b=main.getBoundingClientRect(),e=document.getElementById('hand'),right=-1e9;for(let c of piles)if(c.k===keyS())right=Math.max(right,screen(tmp.set(c.at.x+R,c.h*.5,c.at.z))[0]);let was=parseFloat(main.style.getPropertyValue('--handshift'))||0,left=e.getBoundingClientRect().left-was;if(right>-1e9&&left>0)px=Math.round(Math.max(0,Math.min(b.width*.12,right+8-left)))}
 let was=parseFloat(main.style.getPropertyValue('--handshift'))||0;if(Math.abs(px-was)<3)return;if(px)main.style.setProperty('--handshift',px+'px');else main.style.removeProperty('--handshift');redraw()}
 // 腕を前へ伸ばすと、肩の所で切れた袖の口が見える。操作2の時だけ、同じ色の袖を体の方へ足しておく
 let longSleeve=null;function sleeveOn(on){if(!my||(!on&&!longSleeve))return;let m=my.meshes.find(m=>m.material.name==='Dye_suit');if(!m)return
  if(!longSleeve){let k=ARM_SIZE,g=new T.CylinderGeometry(k*.075,k*.085,k*.9,14,1,true);g.translate(0,-k*.40,0);longSleeve=new T.Mesh(g,new T.MeshStandardMaterial({metalness:0,roughness:.87,side:T.DoubleSide}));longSleeve.name='LongSleeve';longSleeve.frustumCulled=false;my.arm.L.b.RightArm.add(longSleeve)}
  longSleeve.visible=on;if(on){let c=m.geometry.attributes.color;longSleeve.material.color.copy(m.material.color);if(m.material.vertexColors&&c)longSleeve.material.color.setRGB(c.getX(c.count-1),c.getY(c.count-1),c.getZ(c.count-1));longSleeve.material.envMapIntensity=m.material.envMapIntensity}}
 function flickCarry(now){if(my.act.end!=null&&now>=my.act.end)return !!(flick.b||flick.btn?.m);if(!flick.grasp(topPose,now))return false;my.carry(topPose);return true}
 main.addEventListener('pointerdown',e=>{
 if(mine?.flick?.()){if(gripId!=null||simple||e.button>0||!last?.seats||e.target.closest('button,a,input,select,textarea,label,#hand,#actions,#sheet,#edit,dialog,.dialog,.menu,[data-nolook]')||!flick.down(e.clientX,e.clientY,performance.now()))return
 gripId=e.pointerId;main.setPointerCapture?.(gripId);e.preventDefault();if(!frame)frame=requestAnimationFrame(tick);return}
 if(gripId!=null||simple||e.button>0||!last?.seats||!mine?.may()||e.target.closest('button,a,input,select,textarea,label,#hand,#actions,#sheet,#edit,dialog,.dialog,.menu,[data-nolook]'))return
 let hit=grip.pick(e.clientX,e.clientY,myCols());if(!hit)return
 gripId=e.pointerId;main.setPointerCapture?.(gripId);let h=grip.start(hit,performance.now());h.k=hit.col.k;h.front=null;myHands()?.hold(performance.now(),h.list.length)
 h.base=piles.find(c=>c.k===h.k&&Math.hypot(c.at.x-hit.col.list[0].x,c.at.z-hit.col.list[0].z)<.1)?.at
 if(!liftEl){liftEl=document.createElement('div');liftEl.id='lift';main.append(liftEl)}
 liftEl.hidden=false;liftEl.textContent=worth(h.list).toLocaleString()
 if(!zone){zone=new T.Mesh(new T.RingGeometry(.93,1,64),new T.MeshBasicMaterial({color:0xf2c66d,transparent:true,opacity:0,depthWrite:false}));zone.rotation.x=-Math.PI/2;zone.scale.set(1.05,.62,1);scene.add(zone)}
 {let b=seatSpots(0).bet;zone.position.set(b.x,.012,b.z)}
 sfxAt('chip',0,.5,0,1.15);e.preventDefault();if(!frame)frame=requestAnimationFrame(tick)})
 main.addEventListener('pointermove',e=>{if(e.pointerId===gripId){if(flick.g)flick.move(e.clientX,e.clientY,performance.now());else grip.move(e.clientX,e.clientY,performance.now());if(!frame)frame=requestAnimationFrame(tick)}})
 {let up=(e,cancel)=>{if(e.pointerId!==gripId){if(flick.blank&&!cancel)flick.blankUp(e.clientX,e.clientY,performance.now());return}if(flick.g){let now=performance.now();gripId=null;flick.last=null;flick.up(e.clientX,e.clientY,now,cancel);heldTop=flick.last?chips.get(flick.last):null;flick.last=null;if(my?.act?.kind==='hold')my.drop(flick.until||now);if(!frame)frame=requestAnimationFrame(tick);return}if(!grip.hold){gripEnd();return}
 if(!cancel)grip.move(e.clientX,e.clientY,performance.now());grip.step(performance.now());grip.hold.front=isFront(grip.hold)
 let ok=!cancel&&mine?.may(),{front,from,list}=drop3(),n=worth(list),toB=front&&ok,base=pre?.total??posted(),me=last.seats.find(p=>p.seat===last.me)
 held=list
 if(!ok||toB===(from===keyB())){held.want=from;relay();held=null;return}           // 元の側で離した: 元の山へ
 let cash=me.cash+(me.bet||0)-base,b=base?countsOf(keyB(),base):DENOMS.map(()=>0),st=countsOf(keyS(),cash),f=toB?1:-1;for(let p of list){b[p.d]+=f;st[p.d]-=f}
 sfxAt('chip',.16,.9)
 mine.put(base+f*n,{b,s:st},!toB);held=null}
 main.addEventListener('pointerup',e=>up(e,false));main.addEventListener('pointercancel',e=>up(e,true))}
 const m4=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),one=new T.Vector3(1,1,1),tmp=new T.Vector3(),tmp2=new T.Vector3(),blobScale=new T.Vector3(R*2.9,1,R*2.9),mvp={}
 // sure: 並べ直した時。影は、影を落とす物(山・ボタン・印・腕・ディーラーの手)が動いた時だけ描き直す
 function write(now,sure=true){
 let puckAt=puck.position.x+puck.position.y+puck.position.z,cast=sure||!!grip.hold||armAnim.length>0||!!my?.act||!!dealHand?.list.length
 let n=DENOMS.map(()=>0),rifOn=Object.keys(riffles).length>0;motion=false
 // ALL IN の三角プレート: 上から落ちて、小さく跳ねて止まる(0.42秒で着地の音)
 for(let m of markers){let d=m.userData;if(!m.visible||d.drop==null)continue;let u=(now-d.drop)/700;if(u>=1){m.position.y=d.y0;m.rotation.set(0,d.ry||0,0);d.drop=null;cast=true;continue}
 motion=cast=true;if(u<0){m.position.y=-9;continue}let y=u<.6?(1-(u/.6)**2)*1.6:Math.abs(Math.sin((u-.6)/.4*Math.PI))*.18*(1-(u-.6)/.4);m.position.y=d.y0+y;m.rotation.set(Math.sin(u*9)*.25*(1-u),(d.ry||0)+(1-u)*1.4,0)}
 // 崩れる山: ここまでの時刻へ計算を進める(1コマに1回)
 let lying=0;for(let k in falls){let F=falls[k];if(!F.f.done){F.f.run((now-F.t0)/1000);motion=true}}
 {let h=puck.userData,g=h.go;if(g){let u=(now-g.t)/g.d;if(u>=1){h.go=null;puck.position.set(h.at.x,0,h.at.z)}else{motion=true;u=Math.max(0,u);let e=u*u*(3-2*u);puck.position.set(g.x+(h.at.x-g.x)*e,Math.sin(Math.PI*Math.min(1,u))*g.h,g.z+(h.at.z-g.z)*e)}}}
 for(let c of chips.values()){
 let p=c.to,tilt=0
 if(c.mv?.fall&&n[c.d]<CAP){c.mv.at(0,mvp);(c.cur||(c.cur=new T.Vector3())).copy(mvp);q.set(mvp.qx,mvp.qy,mvp.qz,mvp.qw);(c.cur.lean||(c.cur.lean=new T.Quaternion())).copy(q);m4.compose(c.cur,q,one);putAt(inst[c.d],n[c.d]++,m4)
 if(lying<CAP){m4.compose(c.cur,q,tmp.set(1,H,1));putAt(casters,lying,m4);m4.compose(tmp.set(mvp.x+.035,.003,mvp.z+.045),q.identity(),mvp.y<H*1.6?blobScale:tmp2.set(0,0,0));putAt(blobs,lying++,m4)}continue}
 if((grip.hold&&n[c.d]<CAP&&grip.pose(c.id,mvp))||(flick.b&&n[c.d]<CAP&&flick.pose(c.id,mvp,now))){motion=true;(c.cur||(c.cur=new T.Vector3())).copy(mvp);q.set(mvp.qx,mvp.qy,mvp.qz,mvp.qw);m4.compose(c.cur,q,one);putAt(inst[c.d],n[c.d]++,m4);continue}
 if(c.mv){let t=(now-c.start)/1000;if(t>=c.mv.dur){c.mv=null;c.cur=null}else if(n[c.d]<CAP){motion=true;c.mv.at(Math.max(0,t),mvp);(c.cur||(c.cur=new T.Vector3())).copy(mvp);q.set(mvp.qx,mvp.qy,mvp.qz,mvp.qw);m4.compose(c.cur,q,one);putAt(inst[c.d],n[c.d]++,m4);if(c.mv.kind==='push'&&lying<CAP&&mvp.y<H*1.8){m4.compose(tmp.set(mvp.x+.035,.003,mvp.z+.045),q.identity(),blobScale);putAt(blobs,lying++,m4)}continue}}
 if(c.from){let dur=c.slide?540:c.lift>.3?440:290,u=(now-c.start)/dur
 if(u>=1){c.from=null;c.cur=null}
 else{motion=true;u=Math.max(0,u);let a=c.slide?1-(1-u)**3:u<.5?2*u*u:1-(-2*u+2)**2/2;p=tmp.lerpVectors(c.from,c.to,a);let bnc=u>.84?Math.sin((u-.84)/.16*Math.PI)*.018:0;p.y+=Math.sin(u*Math.PI)*c.lift+bnc;tilt=Math.sin(u*Math.PI)*(c.lift>.3?.32:0);c.cur=p.clone()}}
 if(n[c.d]>=CAP)continue
 let moved=flick.over.size?flick.over.get(c.id):null;if(moved)p=tmp.copy(moved)   // 操作2で選んだ・積んで遊んでいるチップ
 if(rifOn&&!c.from){let sk=c.key||(c.key=c.id.split(':')[0]),t0=sk[0]==='S'&&riffles[sk.slice(1)];if(t0){let u=(now-t0)/640;if(u>1)delete riffles[sk.slice(1)];else if(u>0){motion=true
  // 本人の疑似物理のチップリフル(計0.64秒): 分ける 0.16 → はさむ 0.30 → まとめる 0.18。1枚おきに左右2山へ(広がり 0.095)、山ごとにずらして弧を描いて重ね、元へ戻す
  let h=hash(c.id+'r'),side=(+c.id.split(':').pop()||0)%2?1:-1,ms=u*640,off=0,lift=0
  if(ms<160){off=side*.095*Math.sin(ms/160*Math.PI/2)}
  else if(ms<460){let v=(ms-160)/300,w=Math.min(1,Math.max(0,v*1.6-(side>0?.15:0)-h*.3));off=side*.095*(1-w);lift=Math.sin(w*Math.PI)*H*1.6}
  p=tmp.copy(p);p.x+=off;p.y+=lift;tilt=Math.abs(off)*1.4}else motion=true}}
 q.setFromEuler(e.set(tilt,c.ry,0));m4.compose(p,q,one);c.ix=n[c.d];putAt(inst[c.d],n[c.d]++,m4)
 }
 inst.forEach((o,d)=>sendAt(o,n[d]))
 if(grip.hold)motion=true
 let k=lying;q.identity();if(grip.hold&&holdAt(mvp))m4.compose(tmp.set(mvp.x+.035+mvp.y*.2,.003,mvp.z+.045+mvp.y*.3),q,blobScale),putAt(blobs,k++,m4)
 for(let b of flick.piles?shots.concat(flick.piles.map(c=>c.at)):shots){if(k>=CAP)break;if(b.gone)continue;m4.compose(tmp.set(b.x+.035,.003,b.z+.045),q,blobScale);putAt(blobs,k++,m4)}
 sendAt(blobs,k)
 k=lying;if(grip.hold&&holdAt(mvp))m4.compose(new T.Vector3(mvp.x,mvp.y,mvp.z),q,tmp.set(1,grip.hold.list.length*H,1)),putAt(casters,k++,m4)
 for(let c of flick.piles?piles.concat(flick.piles):piles){if(k>=CAP)break;if(c.at.gone)continue;m4.compose(c.at,q,tmp.set(1,Math.max(.001,c.h-(grip.hold&&c.at===grip.hold.base?grip.hold.list.length*H:0)),1));putAt(casters,k++,m4)}
 if(sendAt(casters,k)||cast||!light.on||puckAt!==puck.position.x+puck.position.y+puck.position.z){r.shadowMap.needsUpdate=true;light.shadows++}
 }
 rigsT.onFine(()=>{if(last&&guests&&rigsT.active){rigsT.update(last,guests,handAt,MUCK);r.shadowMap.needsUpdate=true;redraw()}});rigsT.onKick(()=>{if(!frame)frame=requestAnimationFrame(tick)})
 // 札の動き(cards.js)は自分の輪を持っている。そのまま描くと、卓の輪と合わせて1コマに2回描いてしまう(配る・賭ける間ずっと2倍の重さだった)。
 // t: 札の輪から呼ばれた時の時刻。卓の輪がこのコマを描く(描いた)なら何もしない。時刻なし(絵の読み込みが終わった時など)は、次のコマで1回だけ描く
 let ticked=-1
 // more: 札の輪が次のコマも描くか。札だけが動いている間も、コマの間隔を画質の自動判定に入れる(続けて描いた間隔だけ。止まっていた時間は入れない)
 function redraw(t,more){if(t==null){if(!frame)frame=requestAnimationFrame(tick)}else{if(!frame&&t!==ticked){inTick=true;if(tickAt&&t>tickAt)frameSample(Math.min(500,t-tickAt));inTick=false;tickAt=t;draw()}if(more&&!tickAt)tickAt=t;if(!more&&!frame)tickAt=0}}
 onPause(()=>{cancelAnimationFrame(frame);frame=0;tickAt=0})
 onResume(()=>{tickAt=0;if(!frame)frame=requestAnimationFrame(tick)})
 document.addEventListener('visibilitychange',()=>{tickAt=0})   // 画面に戻った直後の長い間隔は数えない
 function tick(now){
 ticked=now;inTick=true
 // 寄りは時間で進める(遅い端末でコマ数が減っても約0.6秒で終わる)。描き直しが長く続かないようにする
 let more2=false,dt=Math.min(.5,Math.max(0,(now-(tickAt||now))/1000));if(tickAt&&dt>0)frameSample(dt*1000);tickAt=now
 if(flick.step(now,dt)){motion=true;more2=true}else if(grip.hold){gripStep(now);motion=true}
 if(reducedCamera()||localStorage.noirMotion==='off')goal=pitchBase;cancelAnimationFrame(frame);let more=more2||Math.abs(goal-pitch)>.001;pitch+=(goal-pitch)*.14
 if(camCue&&now>=camCue.until){camCue=null;aimGoal()}else if(camCue)more=true
 if(foc.distanceToSquared(focGoal)>4e-5){foc.lerp(focGoal,simple?1:1-Math.exp(-dt/.16));more=true}else foc.copy(focGoal)
 if(rigsT.step(dt,now))more=true   // 手に持ったチップと札は人物の手に付いていくので、先に人物を動かす
 if(motion){write(now,false);more=true}
 if(my?.act?.kind==='hold'&&!flickCarry(now))myCarry(now)
 const resting=restStep(dt)
 if(my?.tap?.on){my.tap.update(dt);armStep(now);more=true}
 else if(resting||armAnim.length||my?.act||my?.discarding){if(armStep(now)||resting)more=true}
 if(knockStep(now,dt))more=true
 if(shakes.length)more=true
 if(fxl?.step(now))more=true
 if(Math.abs(turnYawGoal-turnYaw)>.0008){turnYaw+=(turnYawGoal-turnYaw)*(1-Math.exp(-dt/.28));more=true}else turnYaw=turnYawGoal
 if(Math.abs(look.gy-look.yaw)+Math.abs(look.gp-look.pitch)>.0008){let k=look.drag?1-Math.exp(-dt/.05):1-Math.exp(-dt/.22);look.yaw+=(look.gy-look.yaw)*k;look.pitch+=(look.gp-look.pitch)*k;more=true}else{look.yaw=look.gy;look.pitch=look.gp}
 main.classList.toggle('looking',Math.abs(look.yaw)>.12||Math.abs(look.pitch)>.1)
 inTick=false;draw();if(hp||looked())followNames();frame=more?requestAnimationFrame(tick):0;if(!more)tickAt=0
 }
 el.classList.add('fulltable');updateCards=deck3d(scene,cam,el,tex,redraw,deckHooks,k=>{if(!clubOn||level()==='low'||!guests?.[k]?.visible)return null;let h=seatSpots(k).hand;return Object.assign(new T.Vector3(h.x,.012,h.z),{yaw:h.yaw})});new ResizeObserver(size).observe(el);size();onQuality(size)
 // 見回しの操作: ボタン・手札・入力欄の上以外をドラッグ。8px動いてから始める(タップはそのまま)
 {let sx=0,sy=0,id=null,on=false,y0=0,p0=0
 main.addEventListener('pointerdown',e=>{if(gripId===e.pointerId||simple||e.button>0||e.target.closest('button,a,input,select,textarea,label,#hand,#actions,dialog,.dialog,.menu,[data-nolook]'))return;id=e.pointerId;sx=e.clientX;sy=e.clientY;on=false;y0=look.gy;p0=look.gp})
 main.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;let dx=e.clientX-sx,dy=e.clientY-sy;if(!on&&Math.hypot(dx,dy)<8)return;on=true;look.drag=true;let w=main.clientWidth||1;look.gy=Math.max(-1.05,Math.min(1.05,y0+dx/w*2.2));look.gp=Math.max(-.32,Math.min(.38,p0+dy/w*1.6));cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)})
 let up=e=>{if(e.pointerId!==id)return;id=null;look.drag=null;look.gy=0;look.gp=0;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
 main.addEventListener('pointerup',up);main.addEventListener('pointercancel',up)}
 // 材質の用意は、実際に描く先(ぼかし用の下描き)に合わせて行う。画面あてに用意すると別物になり、初めて使う瞬間にもう一度作られて動きが止まる
 function warm(){let old=r.getRenderTarget();r.setRenderTarget(useDof()||!AA?composer.readBuffer:null);try{if(!r.extensions.has('KHR_parallel_shader_compile')){r.compile(scene,cam);return Promise.resolve(scene)}return r.compileAsync(scene,cam)}finally{r.setRenderTarget(old)}}
 let warmT=0
 function warmLater(){clearTimeout(warmT);warmT=setTimeout(()=>{warmT=0;warm().then(()=>redraw(),()=>{})},60)}
 // シェーダーを先にまとめて用意する(初めてALL-IN印などが出た瞬間に止まらないように)
 {let m=marker(0),keep=[puck.visible,m.visible];puck.visible=m.visible=true;key.castShadow=true;inst.forEach(o=>o.count=1);casters.count=1;blobs.count=1
 let done=()=>{write(performance.now());draw()}
 deckHooks.warm?.()
 try{let p=warm();puck.visible=keep[0];m.visible=false;p.then(done,done)}catch{puck.visible=keep[0];m.visible=false;done()}}
 return {fx(make){let lights=[];scene.traverse(o=>{if(o.isLight)lights.push({light:o,part:o===key?'key':'dim'})});lights.push({light:{get intensity(){return scene.environmentIntensity},set intensity(v){scene.environmentIntensity=v}}})
 return fxl=make({scene,cam,lights,blur,deck:deckHooks,kick(){if(!frame)frame=requestAnimationFrame(tick)},compile:()=>warm().catch(()=>{})})},
 spot(i){let b=deckHooks.board(i);return b&&{x:b.x,z:b.z,w:b.w,tilt:deckHooks.tilt}},
 open:()=>deckHooks.open?.()??0,   // 場の札が全部開くまでの残り(ミリ秒)
 cine(m){if(simple)return;cineMode=m||null;aimGoal()},
 angle(v){goal=pitchBase=PITCHES[v];tick(performance.now());setTimeout(()=>{if(last){layout(last,false);draw()}},700)},
 // 指で掴んで賭ける口。呼び出し側が渡す: {may, lift, put}
 grab(h){mine=h},place(total,o){if(last?.seats)place(total,o)},placed:()=>pre?.total??null,
 flickState(s){flick.update(s,performance.now());sleeveOn(!simple&&!!mine?.flick?.())},flickReset(){flick.reset();if(last?.seats)handShift()},flickUndo(){flick.undo()},flickSlide(){flick.clear()},
 betAt(){let b=seatSpots(0).bet,[x,y]=screen(new T.Vector3(b.x,.5,b.z)),r=main.getBoundingClientRect();return [x-r.left,y-r.top]},
 handLag(seat){return last&&seat!==last.me&&rigsT.hands?.62:0},
 // チェックした席(client.js が前の状態と比べて渡す)。チップが動かないので、並べ直しはしない
 checked(list){if(last?.seats)for(let seat of list){let a=prevAn['S'+seat];if(a)knock(seat,((seat-last.me)%9+9)%9,a.pos.clone().multiplyScalar(.65))}},
 taps:()=>!simple&&!document.hidden,   // チェックの叩く音は、手が着いた瞬間に knock() が鳴らす
 focus(seat){if(seat===focusSeat)return;focusSeat=seat;focusAt=performance.now();if(LOOK&&last?.seats)rigsT.gaze(seat==null?null:((seat-last.me)%9+9)%9);aimGoal()},
 update(s,fly){
 if(s.no!=null)main.dataset.hand=s.no;main.dataset.phase=s.phase||''   // カードはハンドごとに作り直す(同じ伏せ札でも新しいハンドでは配り直す)
 let lean=!simple&&s.phase==='end'&&!!s.seats;if(lean!==leanIn){leanIn=lean;aimGoal()}
 const changed=setSeat(s);last=s;if(view.index)hp=null;armWatch(s);rigsT.update(s,guests,handAt,MUCK);aim();layout(s,!changed&&!simple&&fly!==0&&chips.size>0);rigsT.flush();cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}}
}
