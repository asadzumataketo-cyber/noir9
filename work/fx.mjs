import {score,ranks,names} from './game.mjs'
export const labels=[...names,'ロイヤルフラッシュ']
export const samples=['A♠ K♥ 8♣ 7♦ 3♥','K♠ K♥ 9♣ 5♦ 2♥','Q♠ Q♥ 8♣ 8♦ 3♥','J♠ J♥ J♣ 7♦ 3♥','5♠ 6♥ 7♣ 8♦ 9♥','3♥ 6♥ 9♥ J♥ K♥','T♠ T♥ T♣ 7♦ 7♥','A♠ A♥ A♣ A♦ 8♥','5♣ 6♣ 7♣ 8♣ 9♣','T♠ J♠ Q♠ K♠ A♠'].map(x=>x.split(' '))
// [演出の強さ, 長さms, 光の粒の数, 色, 音]。強さは7枚で出る確率で決める(設計書 4.4)。
// 通常(ハイカード〜ツーペア、2〜43%): 0.5秒以内の静かな授与。Tier1(スリーカード・ストレート・フラッシュ、3〜5%): 軽いハイライトのみ。
// Tier2(フルハウス、約1/38): 控えめな強調。Tier3(フォーカード、約1/595): 強い光と短いファンファーレ。Tier4(ストレートフラッシュ以上、1/3,590以下): 最上位。
export const config=[
[0,350,0,'#fff',[330]],[0,450,0,'#ffffef',[523,659]],[0,500,0,'#b0faff',[523,659,587,740]],
[1,700,0,'#ffbb52',[523,659,784]],[1,800,0,'#56ffbf',[523,587,659,784,880]],
[1,800,0,'#7fdcff',[392,494,587,784]],[2,1300,80,'#ff984e',[131,262,330,392,523]],
[3,1850,120,'#ff405e',[87,131,175,220,262,523]],[4,2500,180,'#45eaff',[330,392,494,587,659,784,988]],
[4,3250,250,'#ffd568',[98,196,294,392,494,587,784,988,1175,1568]]]
export function best(cards){
 let best=[],high=-1
 function pick(a,i){
 if(a.length===5){let {n}=score(a);if(n>high){high=n;best=a}return}
 for(let j=i;j<cards.length;j++)pick([...a,cards[j]],j+1)
 }
 pick([],0)
 let k=labels.indexOf(score(best).name),count=c=>best.filter(x=>c[0]==x[0]).length
 let value=c=>ranks.indexOf(c[0])
 best.sort((a,b)=>count(b)-count(a)||value(b)-value(a))
 if(k==4||k>=8){best.reverse();if(best[4][0]=='A'&&best[0][0]=='2')best.unshift(best.pop())}
 return {k,cards:best.slice(0,[1,2,4,3,5,5,5,4,5,5][k])}
}
let ctx,gain,frame,active=[],pool=Array.from({length:320},(_,i)=>({a:Math.random()*6.28,r:.2+Math.random()*.8,t:Math.random(),c:'hsl('+i*41+' 96% 72%)'}))
export let simple=localStorage.noirLite==='1',sound=localStorage.noirMute!=='1'
export function lite(){simple=!simple;localStorage.noirLite=simple?'1':'0';if(simple)stop()}
// 演出ごとのオン・オフ(設計書 4.4)。シンプルモードのときはすべてオフ扱い。
export const optNames={cutin:'役の演出',allin:'オールインの演出',peel:'最後の1枚の演出',chips:'チップの動き',soft:'演出ひかえめ'}
export const opts={cutin:true,allin:true,peel:true,chips:true,guide:true,soft:false}
try{Object.assign(opts,JSON.parse(localStorage.noirFx||'{}'))}catch{}
export const on=k=>!simple&&opts[k]!==false
export function toggle(k){opts[k]=!opts[k];localStorage.noirFx=JSON.stringify(opts);if(k==='cutin'&&!opts[k])stop()}
export function mute(){sound=!sound;localStorage.noirMute=sound?'0':'1';if(gain)gain.gain.value=sound?.22:0}
document.addEventListener('pointerdown',()=>{try{if(!ctx){ctx=new AudioContext();gain=ctx.createGain();gain.gain.value=sound?.22:0;gain.connect(ctx.destination)}ctx.resume()}catch{}})
export function note(n,delay=0,len=.2,type='sine',v=.2){
 if(!ctx||!sound||simple)return
 let t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain(),filter=ctx.createBiquadFilter()
 filter.frequency.value=1600;o.frequency.value=n;o.type=type
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len)
 o.connect(filter).connect(g).connect(gain);o.start(t);o.stop(t+len)
}
const canvas=document.getElementById('dust'),pen=canvas.getContext('2d')
export function stop(){cancelAnimationFrame(frame);pen.clearRect(0,0,720,1400);active.forEach(a=>a.cancel());active=[]}
export function play(root,cards,pot=0){
 stop()
 if(!on('cutin'))return
 let {k,cards:focus}=best(cards),[tier,dur,num,color,notes]=config[k],mult=pot>=1000?1.25:1
 if(k===5&&'♦♥'.includes(focus[0][1]))color='#ff6383'
 let wait=k==9?400:k==7?250:0
 const animate=(e,f,d,delay=0)=>{if(e)active.push(e.animate(f,{duration:d,delay,easing:'ease-in-out'}))}
 focus.forEach((c,i)=>{
 let delay=wait+(k==2?Math.floor(i/2)*100:k==6&&i>=3?150:k==4||k>=8?i*70:0)
 for(let e of root.querySelectorAll('[data-card="'+c+'"]'))animate(e,[{translate:'0 0'},{translate:'0 -'+[2,3,4,7,8,8,9,12,10,12][k]+'px',rotate:'2deg',boxShadow:'0 0 14px 2px '+color,outline:'2px solid '+color,offset:.4},{translate:'0 0'}],dur-delay,delay)
 })
 if(tier){
 animate(root.querySelector('.surface'),[{scale:1},{scale:1+[0,.015,.03,.04,.05][tier]*mult,filter:'brightness(1.22)'},{scale:1}],dur)
 animate(root.querySelector('.titlefx'),[{color:'#fff'},{color,textShadow:'0 0 13px '+color},{color:'#fff'}],dur)
 }
 notes.forEach((n,i)=>note(n,(i?wait:0)/1000+(k==5?0:k==6?i? .15:0:k==2?Math.floor(i/2)*.14:i*.082),dur/1000*.53,k==6||k==7?'sawtooth':k>1?'triangle':'sine',.21*mult))
 document.querySelector('main').dispatchEvent(new CustomEvent('noirfx',{detail:dur+100}));let start=performance.now()+wait
 if(k>=8){
 let layer=document.createElement('div');layer.style.cssText='position:absolute;inset:0;pointer-events:none;mix-blend-mode:screen;background:repeating-linear-gradient(90deg,transparent 0 8%, '+color+'55 10%,transparent 13% 17%);mask-image:linear-gradient(transparent 15%,black 37%,transparent 58%);'
 root.append(layer);let anim=layer.animate([{opacity:0,scale:'.85 .45'},{opacity:.8,offset:.36},{opacity:0,scale:'1.12 1.2'}],dur)
 anim.onfinish=anim.oncancel=()=>layer.remove();active.push(anim)
 }
 if(k==7)animate(root.querySelector('.surface'),[{translate:'0px'},{translate:'3px'},{translate:'-2px'},{translate:'0px'}],120,wait+620)
 
 function paint(t){
 let land=canvas.clientWidth>canvas.clientHeight,center=land&&root.id==='gallery'?515:360,level=land&&root.id==='gallery'?390:700
 pen.clearRect(0,0,720,1400)
 let u=(t-start)/(dur-wait)
 if(u>=1)return
 if(u>0){
 pen.strokeStyle=color;pen.globalAlpha=.5*(1-u)
 if(k>=7){pen.beginPath();pen.ellipse(center,level,u*470,u*280,0,0,7);pen.lineWidth=4;pen.stroke()}
 for(let i=0;i<num*mult;i++){
 let p=pool[i],v=(u-p.t*.15-(k==9?i%3*.15:k==6?i%2*.16:0))*1.43
 if(v<=0||v>=1)continue
 let a=p.a+(k==8?v*6:0),r=p.r*(k==5?Math.abs(v-.22):v)*490
 pen.fillStyle=k==9&&i%3==1?p.c:color;pen.globalAlpha=(1-v)*.92
 pen.fillRect(center+Math.cos(a)*r*(land?.49:1),level+Math.sin(a)*r*(land?1.08:.61)-v*(k>=8?490:100),(land?1.7:3)+p.t*2,3+p.t*7)
 }
 }
 frame=requestAnimationFrame(paint)
 }
 if(num)frame=requestAnimationFrame(paint)
}
