import {play,stop,simple,sound,lite,mute,note as ping} from './fx.mjs'
import {Game,score,deck} from './game.mjs'
import {react,roomAngle} from './hall'
import {setup} from './table'
import {initMobile,go,qualityRow,bindQuality} from './mobile.mjs'
import {initAudio,fromSolo,soundRow,bindSound,refresh as audioRefresh} from './audio.mjs'
initMobile();initAudio('table')
const $=id=>document.getElementById(id),modal=$('modal'),main=document.querySelector('main'),fmt=n=>Number(n).toLocaleString('en-US')
let g,s,timer,net,guest=false,table,angle=0,fx=0
try{table=setup($('table'))}catch(e){console.warn(e);$('table').className='felt'}
function special(title){
 let f=$('flash');f.textContent=title;f.getAnimations().forEach(a=>a.cancel())
 f.animate([{opacity:0,transform:'scale(.75)'},{opacity:1,transform:'scale(1)',offset:.23},{opacity:1,offset:.73},{opacity:0,transform:'scale(1.08)'}],1800)
 for(let i=0;i<36;i++){let p=document.createElement('span');p.className='spark';p.textContent='✦';main.append(p);let x=Math.random()*94-47,y=Math.random()*-45
 p.animate([{transform:'scale(0)'},{opacity:1,offset:.25},{opacity:0,transform:'translate('+x+'cqw,'+y+'cqh) rotate(140deg) scale(1.4)'}],{duration:1000+Math.random()*950,delay:Math.random()*320,fill:'both'}).onfinish=()=>p.remove()}
 ;[392,494,587,784,988].forEach((n,i)=>ping(n,i*.1,.6))
}
function cards(id,list,from){
 let box=$(id);box.replaceChildren()
 list.forEach((c,i)=>{let el=document.createElement('div')
 if(!c)el.className='slot'
 else if(!deck().includes(c)){el.className='card back';el.textContent='♠'}
 else{el.className='card'+('♥♦'.includes(c[1])?' red':'');el.innerHTML=(c[0]=='T'?'10':c[0])+'<i>'+c[1]+'</i><b>'+c[1]+'</b>'}
 if(c)el.dataset.card=c;if(!simple&&c&&i>=from){el.classList.add('deal');el.style.animationDelay=(i-from)*.11+'s'}
 box.append(el)})
}

let previewTimer
function aura(title){if(simple)return;
 let hand=$('hand')
 hand.classList.add('rare')
 hand.animate([{scale:1},{scale:1.12,offset:.4},{scale:1.04,offset:.65},{scale:1}],{duration:1260,easing:'ease-out'})
 $('club').animate([{scale:1},{scale:1.12,filter:'brightness(1.3) saturate(1.3)',offset:.38},{scale:1}],1750)
 let glow=document.createElement('div');glow.className='glow';main.insertBefore(glow,hand)
 glow.animate([{opacity:0,transform:'rotate(0) scale(.35)'},{opacity:.93,offset:.26},{opacity:0,transform:'rotate(44deg) scale(1.1)'}],1900).onfinish=()=>glow.remove()
 special(title)
}
function preview(rank){
 modal.close()
 restore();clearTimeout(fx)
 cards('hand',[rank+'♠',rank+'♥'],0)
 $('actions').style.visibility='hidden';$('next').style.visibility='hidden'
 $('status').textContent='演出プレビュー'
 fx=setTimeout(()=>aura(rank=='A'?'POCKET ACES':'POCKET KINGS'),490)
 previewTimer=setTimeout(restore,2650)
}
function restore(){
 if(!previewTimer)return
 clearTimeout(previewTimer);previewTimer=null
 $('actions').style.visibility='';$('next').style.visibility=''
 $('hand').classList.toggle('rare',!!s.premium);cards('hand',s.h,2)
 $('status').textContent=s.caption
}
function render(v){react(v.my?-.8:.8)
 restore()

 let old=s,fresh=!old||v.no!=old.no||old.end&&!v.end;s=v
 if(fresh||s.end){stop();clearTimeout(fx);$('flash').getAnimations().forEach(a=>a.cancel())}
 if(fresh){
 cards('hand',s.h,0);$('hand').classList.remove('rare')
 let [a,b]=s.h.map(c=>c[0]),title=a==b?({A:'POCKET ACES',K:'POCKET KINGS',Q:'POCKET QUEENS'})[a]:[a,b].sort().join('')=='AK'&&s.h[0][1]==s.h[1][1]?'BIG SLICK':null
 s.premium=!!title;if(title)fx=setTimeout(()=>aura(title),530)
 }
 if(fresh||s.opp)cards('enemy',s.opp||['?','?'],0)
 cards('board',Array.from({length:5},(_,i)=>s.board[i]),fresh?0:old.board.length)
 $('seat').innerHTML='<small>'+(s.dealer?'':'Ⓓ ')+(net?'FRIEND':'ANUBIS<i class="aitag" title="AIのプレイヤー">AI</i>')+'</small>'+fmt(s.them)
 $('hero').innerHTML='<small>'+(s.dealer?'Ⓓ ':'')+'YOU</small>'+fmt(s.me)
 $('pot').innerHTML='<small>POT</small>'+fmt(s.pot)
 $('street').textContent=['PRE-FLOP','','','FLOP','TURN','RIVER'][s.board.length]
 $('round').textContent='HAND  '+String(s.no).padStart(2,'0')
 $('mode').textContent=net?'友達対戦':'AI 対戦'
 $('call').textContent=s.call?'コール '+fmt(s.call):'チェック'
 $('raise').textContent=s.max==s.min&&s.can?'オールイン':s.bet||s.other?'レイズ':'ベット'
 $('actions').hidden=s.end;$('next').hidden=!s.end
 for(let id of ['call','fold','raise'])$(id).disabled=!s.my||id=='raise'&&!s.can
 let desc=s.board.length>=3?score([...s.h,...s.board]).name:''
 if(s.end){
 let bust=!s.me||!s.them
 $('next').textContent=bust?'再戦する':'次のハンド';$('next').disabled=false
 $('status').textContent=(s.win==0?'引き分け':s.win==1?(bust?'マッチ勝利！':'勝利！'):'敗北')+' ・ '+(s.opp?(s.win<0?score([...s.opp,...s.board]).name:desc):'フォールド')+' ・ '+fmt(s.pot)
 if(s.opp&&!simple)fx=setTimeout(()=>play(main,[...(s.win<0?s.opp:s.h),...s.board],s.pot),850)
 }else $('status').textContent=[s.my?'あなたの番':net?'友達の番':'思考中…',s.msg,desc].filter(Boolean).join('  ·  ')
 s.caption=$('status').textContent;if(!fresh)s.premium=old.premium;try{fromSolo(old,s)}catch{}
 table?.update(s,simple?0:fresh?1:s.pot>old.pot?(old.my?1:-1):0)
}
function update(){
 render(structuredClone(g.view(0)))
 if(net){net.send(g.view(1));return}
 if(g.turn==1)timer=setTimeout(()=>{g.ai();update()},1250+Math.random()*450)
}
function solo(){restore();disconnect();s=null;g=new Game();update()}
function act(a,n){
 modal.close()
 if(guest){net.send({a,n,no:s.no,seq:s.seq});return}
 if(a=='next'&&g.end){g.start();update()}else if(g.move(0,a,n))update()
}
$('fold').onclick=()=>act('fold');$('call').onclick=()=>act('call');$('next').onclick=()=>act('next')
function dialog(content){modal.innerHTML=content+'<button id="close">閉じる</button>';if(!modal.open)modal.showModal();$('close').onclick=()=>modal.close()}
$('raise').onclick=()=>{
 dialog('<h2>ベット合計　<span id="amt"></span></h2><input aria-label="合計額" type="range" id="range" min="'+s.min+'" max="'+s.max+'" step="1" value="'+s.min+'"><div class="row"><button id="half">½ POT</button><button id="full">POT</button><button id="all">ALL IN</button></div><p id="cost"></p><button id="confirm" class="gold">確定</button>')
 let range=$('range');range.oninput=()=>{$('amt').textContent=fmt(range.value);$('cost').textContent='追加 '+fmt(range.value-s.bet)+'　残り '+fmt(s.me-range.value)}
 range.oninput();for(let [id,m] of [['half',.5],['full',1],['all',Infinity]])$(id).onclick=()=>{range.value=Math.min(s.max,s.other+Math.round((s.pot+s.call)*m));range.oninput()}
 $('confirm').onclick=()=>act('raise',+range.value)
}
$('cam').onclick=()=>{angle=(angle+1)%3;roomAngle(angle);table?.angle?.(angle);$('club').style.transform='scale('+[1,1.09,1.04][angle]+')';$('hand').style.transform=['','rotateX(24deg) scale(.94)','rotateX(-12deg) scale(1.04)'][angle];ping()}
$('menu').onclick=()=>{
 dialog('<h2>♠　NOIR</h2><p>テキサスホールデム ・ 2人対戦<br>手札2枚と場の5枚から最強の5枚を作ります。Ⓓ はディーラーです。<br>持ち点は各2,000。片方が0で決着です。</p><button id="lobby">9人卓のロビーへ</button><button id="lite">シンプルモード　'+(simple?'ON':'OFF')+'</button><button id="audio">効果音　'+(sound?'ON':'OFF')+'</button>'+soundRow()+qualityRow()+'<div class="row"><button id="demo">AA 演出</button><button id="kings">KK 演出</button></div><button id="reset">対戦を終了して新しくAI戦を開始</button>')
 $('lobby').onclick=()=>go('lobby');$('lite').onclick=()=>{lite();$('lite').textContent='シンプルモード　'+(simple?'ON':'OFF')};$('reset').onclick=()=>{modal.close();solo()}
 $('audio').onclick=()=>{mute();audioRefresh();$('audio').textContent='効果音　'+(sound?'ON':'OFF')};bindSound(()=>$('menu').click());bindQuality(()=>$('menu').click())
 $('demo').onclick=()=>preview('A');$('kings').onclick=()=>preview('K')
}

function disconnect(){clearTimeout(timer)}
$('friends').onclick=()=>go('lobby')
solo()
