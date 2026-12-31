// 大会が始まる時の賞金ルーレット(画面)。結果はサーバーが決めた物(room.mjs)で、ここは見せるだけ。
// 盤は1回だけ絵に描いて、あとは回すだけ(毎コマ描かないので軽い)。盤の目は100個、目の数がそのまま確率。
import {POCKETS,WHEEL,SPLIT,share,times} from './roulette.mjs'
import {chips} from './money.mjs'
export const SPIN_MS=11000
const STEP=3.6,COLOR={7:['#171310','#211b15','#cbb88f'],10:['#0f3b28','#124730','#e9dfc4'],15:['#6d1322','#7a1a2a','#ffe6c0'],20:['#b5832c','#c4933c','#1b1206'],50:['#fff3cf','#fff3cf','#5a0d1a']}
function wheel(d){
 let k=Math.min(devicePixelRatio||1,2),px=Math.min(1500,Math.round(d*k)),c=document.createElement('canvas'),g=c.getContext('2d'),R=px/2,rad=Math.PI/180
 c.width=c.height=px;g.translate(R,R)
 POCKETS.forEach((m,i)=>{
  let a=(i*STEP-90-STEP/2)*rad,b=a+STEP*rad,[c1,c2,ink]=COLOR[m]
  g.beginPath();g.moveTo(0,0);g.arc(0,0,R*.965,a,b);g.closePath();g.fillStyle=i%2?c2:c1;g.fill();g.strokeStyle='#d9ab5a';g.lineWidth=R*.0022;g.stroke()
  g.save();g.rotate((i*STEP)*rad);g.fillStyle=ink;g.font='600 '+R*(m%10?.029:.036)+"px 'Noir A2','Bodoni Moda',Georgia,serif";g.textAlign='center';g.fillText(String(m/10),0,-R*.885);g.restore()
 })
 // 縁と内側の輪
 for(let [r,w,s] of [[.98,.03,'#7a5520'],[.99,.008,'#ffe2a3'],[.965,.006,'#ffe2a3'],[.84,.008,'#d9ab5a'],[.80,.004,'#8a5c22']]){g.beginPath();g.arc(0,0,R*r,0,7);g.strokeStyle=s;g.lineWidth=R*w;g.stroke()}
 let f=g.createRadialGradient(0,0,R*.2,0,0,R*.8);f.addColorStop(0,'#2a1c0c');f.addColorStop(1,'#0c1a13');g.beginPath();g.arc(0,0,R*.796,0,7);g.fillStyle=f;g.fill()
 for(let i=0;i<24;i++){g.save();g.rotate(i*15*rad);g.beginPath();g.moveTo(0,-R*.76);g.lineTo(R*.012,-R*.6);g.lineTo(0,-R*.52);g.lineTo(-R*.012,-R*.6);g.closePath();g.fillStyle='#5a441d';g.fill();g.restore()}
 return c
}
// 金額は、数字を大きく、万・億を小さく
const money=n=>chips(n).replace(/[億万]/g,x=>'<i>'+x+'</i>')
let now=null
export function stopSpin(){now?.stop()}
// spin: {slot,m,all,base,total,prizes,ago}(base=基準額)、size: 卓の人数。play(名前,待ち,音量,高さ) は効果音
export function showSpin(main,{spin,size,trial},{simple=false,play=()=>{},done=()=>{}}={}){
 stopSpin()
 let ago=spin.ago||0;if(ago>SPIN_MS-1500)return
 let el=document.createElement('div'),W=main.clientWidth,H=main.clientHeight,d=Math.round(Math.max(W*1.02,H*2)),timers=[],at=(ms,f)=>timers.push(setTimeout(f,Math.max(0,ms-ago))),usual=share(spin.total,SPLIT[size]),names=['1ST','2ND','3RD']
 el.id='spin';el.className='m'+spin.m+(spin.all&&size>3?' all':'')
 el.innerHTML='<div class="sp-wheel" style="width:'+d+'px;height:'+d+'px;margin-left:'+-d/2+'px"></div><div class="sp-pin"></div><div class="sp-flash"></div>'
 +'<div class="sp-top"><p class="sp-fee">基準額　<b>'+money(spin.base)+'</b></p><p class="sp-x">'+times(spin.m)+'</p><p class="sp-sum"><small>賞金の総額</small><b></b></p></div>'
 +'<div class="sp-split">'+usual.map((p,i)=>'<div class="sp-p p'+(i+1)+'"><b>'+names[i]+'</b><span>'+money(p)+'</span></div>').join('')+'</div>'
 +'<p class="sp-all">WINNER TAKES ALL</p><p class="sp-note">'+(trial?'お試し用: チップは動きません　・　':'')+'タップで飛ばす</p>'
 main.append(el);main.classList.add('spinning')
 let disc=el.firstChild;disc.append(wheel(d))
 let still=simple||ago>4200||matchMedia('(prefers-reduced-motion: reduce)').matches,turn=-(spin.slot*STEP)-1440+(spin.slot%5-2)*.5
 let set=(...c)=>el.classList.add(...c),sum=el.querySelector('.sp-sum b')
 let count=(ms)=>{let t0=performance.now(),f=()=>{let k=Math.min(1,(performance.now()-t0)/ms),e=1-(1-k)**3;sum.innerHTML=money(k<1?Math.round((spin.base+(spin.total-spin.base)*e)/1e4)*1e4:spin.total);if(k<1&&now===me)requestAnimationFrame(f)};f()}
 let end=()=>{if(now!==me)return;now=null;timers.forEach(clearTimeout);main.classList.remove('spinning');el.classList.add('out');setTimeout(()=>el.remove(),350);done()}
 let settle=()=>{set('stop','sum','split');if(spin.all&&size>3)set('take');sum.innerHTML=money(spin.total);el.querySelector('.p1 span').innerHTML=money(spin.prizes[0])}
 let me=now={stop:end}
 if(still){disc.style.transform='rotate('+turn+'deg)';settle()}
 else{
  disc.style.transform='rotate(0deg)';void disc.offsetWidth;disc.style.transition='transform '+(4600-ago)/1000+'s cubic-bezier(.1,.7,.1,1)';disc.style.transform='rotate('+turn+'deg)'
  // 目が通る音: だんだん間があく
  for(let i=0,t=120;t<4300;i++,t+=45*1.13**i)at(t,()=>play('chip',0,.16,1.7))
  play('all-in',0,.4,.8)
  at(4650,()=>{set('stop');play(spin.m>=20?'win':'turn',0,spin.m>=20?1:.8,1)})
  at(5100,()=>{set('sum');count(700)})
  at(6500,()=>{set('split');play('chip',0,.7,1)})
  if(spin.all&&size>3)at(7900,()=>{set('take');el.querySelector('.p1 span').innerHTML=money(spin.total);play('all-in',0,1,1);play('win',.25,1,1)})
 }
 let quick=false;el.onclick=()=>{if(quick||still)return end();quick=true;timers.forEach(clearTimeout);timers=[];disc.style.transition='none';settle();timers.push(setTimeout(end,Math.max(1200,Math.min(2500,SPIN_MS-ago))))}
 at(SPIN_MS-300,end)
 return me
}
