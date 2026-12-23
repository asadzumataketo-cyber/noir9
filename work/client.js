import {react,roomAngle} from './hall'
import {setup} from './table'
import {score} from './game.mjs'
import {play,stop,samples,labels,config,simple,sound,lite,mute,note,on,opts,optNames,toggle} from './fx.mjs'
import {riverMatters,equity,best5} from './runout.mjs'
import {ShowdownDirector} from './showdown.mjs'
import QR from 'qrcode'
import {initMobile,server,onResume,go,qualityRow,bindQuality,haptic,shareInvite} from './mobile.mjs'
import {initAudio,setScene,fromMulti,soundRow,bindSound,refresh as audioRefresh,sfx,sfxAt,muffle,heartbeat} from './audio.mjs'
initMobile();initAudio('lobby')
const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('en-US'),modal=$('modal'),txt=(id,x)=>$(id).textContent=x
// 名前を HTML に入れるときの文字の置き換え(BOT の名前にも記号があるため)
const esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
let socket,s,table,angle=0,deadline=0,leaving=false,historyLog=[],fxTimer,tAt=0,stage=null,raceSeen=0
function show(id){for(let a of ['home','game','gallery'])$(a).hidden=id!==a;setScene(id==='game'?'table':'lobby')}
function dialog(body){modal.innerHTML=body+'<button id="close">閉じる</button>';if(!modal.open)modal.showModal();$('close').onclick=()=>modal.close()}
function faces(el,cards,from=9,peel=-1){
 el.replaceChildren()
 cards.forEach((c,i)=>{
 let o=document.createElement('div');o.className=c?'card'+('♥♦'.includes(c[1])?' red':''):'slot'
 if(c){o.dataset.card=c;o.innerHTML=(c[0]=='T'?'10':c[0])+'<i>'+c[1]+'</i><b>'+c[1]+'</b>'
 if(i===peel&&!simple){o.dataset.peel='1';o.classList.add('peel')}
 else if(i>=from&&!simple){o.classList.add('deal');o.style.animationDelay=(i-from)*.085+'s'}}
 el.append(o)
 })
}
function demo(i){
 show('gallery');txt('title',(i==9?'♛ ':'')+labels[i]+(i===9?' / ROYAL FLUSH':'　·　Tier '+config[i][0]))
 faces($('example'),samples[i]);play($('gallery'),samples[i])
}
labels.forEach((l,i)=>{let b=document.createElement('button');b.textContent=l;b.onclick=()=>demo(i);$('options').append(b)})
$('demo').onclick=()=>demo(9);$('back').onclick=()=>{stop();show('home')}
$('solo').onclick=()=>go('solo')
function settings(){
 dialog('<h2>NOIR　設定</h2><button id="lite">シンプルモード　'+(simple?'ON':'OFF')+'</button><button id="mute">効果音　'+(sound?'ON':'OFF')+'</button>'+soundRow()+qualityRow()+(simple?'<p><small>シンプルモード中は下の演出もすべてオフです。</small></p>':'')+'<div class="row">'+Object.entries(optNames).map(([k,n])=>'<button id="o-'+k+'">'+n+'　'+(opts[k]!==false?'ON':'OFF')+'</button>').join('')+'</div><button id="o-guide">練習モードのAIの目安　'+(opts.guide!==false?'ON':'OFF')+'</button><p>手札2枚と場の5枚から強い5枚を作ります。Ⓓ はディーラー。手番は25秒です。時間切れ時はチェックできればチェック、できなければフォールドします。<br>途中参加は次の配札から。再接続は同じタブで60秒以内です。</p>'+(s?'<button id="exit">退席してロビーへ</button>':''))
 $('lite').onclick=()=>{lite();settings()};$('mute').onclick=()=>{mute();audioRefresh();settings()};bindQuality(settings);bindSound(settings)
 for(let k in optNames)$('o-'+k).onclick=()=>{toggle(k);settings()}
 if(s)$('exit').onclick=leave
}
$('settings').onclick=$('menu').onclick=settings
function send(cmd,n){if(socket?.readyState===1)socket.send(JSON.stringify({cmd,n,seq:s?.seq,no:s?.no}))}
function leave(){
 leaving=true;stage=null;send('leave');sessionStorage.removeItem('seat');socket?.close();modal.close();s=null;historyLog=[];clearTimeout(fxTimer);stop();show('home');txt('msg','退席しました')
}
function connect(message){
 modal.close();leaving=false;txt('msg','卓に接続中…')
 let c=new WebSocket(server().ws+'/play')
 socket?.close();socket=c
 // ラウンジでアカウントを作っていれば、その名前と装備で座る(合言葉は端末だけが持つ)
 c.onopen=()=>c.send(JSON.stringify(message.cmd!=='resume'&&localStorage.noirToken?{...message,auth:localStorage.noirToken}:message))
 c.onmessage=e=>{
 if(socket!==c||leaving)return
 let d=JSON.parse(e.data)
 if(d.error){leave();txt('msg',d.error);return}
 if(d.token){sessionStorage.seat=d.token;return}
 receive(d)
 }
 c.onclose=()=>{
 if(c!==socket||leaving)return
 if(sessionStorage.seat){
 txt('status','通信が途切れました。再接続中…');txt('msg','再接続中…')
 setTimeout(()=>{if(c===socket&&!leaving)connect({cmd:'resume',token:sessionStorage.seat})},1800)
 }else txt('msg','接続できません。サーバーをご確認ください。')
 }
}
$('quick').onclick=()=>connect({cmd:'quick'})
// BOT: BOT戦専用の卓と、BOTの入らない人だけの公開卓
$('botmatch').onclick=()=>connect({cmd:'botmatch'})
$('humanq').onclick=()=>connect({cmd:'quick',mode:'human'})
// エモートの吹き出し。サーバーが「出してから何ミリ秒か(ago)」を送るので、端末の時計がずれていても出る。
// 卓は何度も描き直されるので、受け取った時刻を覚えておき、描き直しても途中から続くようにする(2.8秒で消える)
function bubble(e){if(!e)return '';e.t0??=performance.now()-e.ago;const g=performance.now()-e.t0;if(g>2800)return '';return '<span class="bubble" style="animation-delay:'+(-Math.round(g))+'ms">'+esc(e.name)+'</span>'}
// エモート: 使えるものはサーバーが送る(s.emotes)。押すとサーバーが確かめて同じ卓の全員に見せる
$('emote').onclick=()=>{if(!s?.emotes?.length)return dialog('<h2>エモート</h2><p>卓に座ってから使えます。</p>');dialog('<h2>エモート</h2><div class="row">'+s.emotes.map(e=>'<button data-e="'+esc(e.id)+'">'+esc(e.name)+'</button>').join('')+'</div>');$('modal').querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{if(socket?.readyState===1)socket.send(JSON.stringify({cmd:'emote',id:b.dataset.e}));modal.close()})}
$('lounge').onclick=()=>{location.href=window.NOIR_SERVER?'lounge.html':'/lounge'}
$('create').onclick=()=>connect({cmd:'create'})
// トーナメント(招待制の1卓)。賞金はなく、順位だけを競う。
const PRESETS=[['turbo','ターボ','20,000点・5分ごとにブラインドが上がる'],['hyper','ハイパーターボ','10,000点・3分ごと・短時間で決着'],['standard','スタンダード','30,000点・10分ごと・1時間ごとに5分休憩'],['deep','ディープスタック','50,000点・12分ごと・5レベルごとに5分休憩']]
$('tour').onclick=()=>{
 dialog('<h2>トーナメントを作る</h2><p>招待した友達と1卓で順位を競います。ブラインドとアンティ(BBアンティ)が時間で上がり、最後の1人が優勝です。賞金はありません。</p>'+PRESETS.map(([k,n,d])=>'<button id="t-'+k+'">'+n+'<br><small>'+d+'</small></button>').join(''))
 for(let [k] of PRESETS)$('t-'+k).onclick=()=>connect({cmd:'tourney',preset:k})
}
const mmss=ms=>{let t=Math.max(0,Math.ceil(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')}
const since=ms=>ms-(Date.now()-tAt)
const blindTxt=l=>fmt(l.sb)+' / '+fmt(l.bb)+'　(BBA '+fmt(l.ante)+')'
function results(){
 let t=s.t
 dialog('<h2>'+(t.over?'最終順位':'順位')+'　'+t.name+'</h2><div id="log"></div>'+(t.over?'<button id="exit">ロビーへ</button>':''))
 txt('log',t.places.length?t.places.map(p=>p.place+'位　'+p.name).join('\n'):'まだ敗退者はいません')
 if(t.over)$('exit').onclick=leave
}
// トーナメントクロック(全画面)。ミニバーをタップで開き、開いている間は毎秒更新する。
function clockView(){
 let t=s.t,f=t.field,me=s.seats.find(p=>p.seat===s.me)
 return '<p class="tc"><b>'+(t.onBreak?'休憩中':'レベル '+t.level)+'</b>　'+(t.paused?'一時停止中':'残り '+mmss(since(t.msLeft)))+'</p>'
 +(t.colorUp?'<p><b>次のレベルでカラーアップ</b>:'+fmt(t.chip)+'点チップを回収します</p>':'')+'<p>現在　'+(t.onBreak?'—':blindTxt(t))+'<br>次　'+(t.next?blindTxt(t.next):'最終レベル')+'<br>次の休憩まで　'+(t.msToBreak==null?'休憩なし':t.onBreak?'休憩中':mmss(since(t.msToBreak)))+'</p>'
 +'<p>残り '+f.left+' / '+f.entries+' 人　・　総チップ '+fmt(f.total)+'<br>平均 '+fmt(f.avg)+'('+f.avgBB+' BB)</p>'
 +'<p>自分　'+(t.out?t.out+'位で敗退':t.rank+'位　'+fmt(me.cash)+'('+(Math.round(me.cash/t.bb*10)/10)+' BB)')+'</p><p><small>このトーナメントに賞金はありません(順位のみ)。</small></p>'
}
// チップレースの結果(カラーアップ)。各席に配られたカードと、新しいチップを受け取った席を見せる。
function race(r){
 let card=c=>'<span class="'+('♥♦'.includes(c[1])?'red':'')+'">'+c.replace('T','10')+'</span>'
 dialog('<h2>チップレース　'+fmt(r.from)+'点チップを回収</h2><p>端数の'+fmt(r.from)+'点チップ1枚につきカードを1枚配り、強いカードの人から'+fmt(r.to)+'点チップを1枚ずつ受け取ります。</p><div id="racelist">'+(r.rows.filter(x=>x.odd).map(x=>'<div class="'+(x.won?'won':'')+'">'+x.name+'　'+x.cards.map(card).join(' ')+'　'+(x.won?'+'+fmt(x.won):'—')+(x.saved?'(1枚を保証)':'')+'</div>').join('')||'<div>端数のチップを持つ人はいませんでした</div>')+'</div>')
}
$('tbar').onclick=()=>{dialog('<h2>トーナメントクロック　'+s.t.name+'</h2><div id="tclock"></div><button id="places">順位を見る</button>');$('tclock').innerHTML=clockView();$('places').onclick=results}
function join(code=''){
 dialog('<h2>友達の卓に参加</h2><input id="code" maxlength="8" placeholder="8文字の招待コード"><button id="enter" class="gold">参加する</button>')
 $('code').value=code;$('enter').onclick=()=>{let id=$('code').value.trim().toUpperCase();history.replaceState(null,'','/');connect({cmd:'join',id})}
}
$('join').onclick=()=>join()
$('invite').onclick=()=>{
 let url=server().http+'/#'+(s.t?.code||s.id)
 dialog('<h2>'+(s.priv?'招待コード　'+(s.t?.code||s.id):'公開マッチ')+'</h2>'+(s.priv?'<canvas id="qr"></canvas><p id="share">'+url+'</p><button id="send" class="gold">招待を送る</button><button id="copy">招待URLをコピー</button>':'<p>同じサーバーでクイック参加を選んだ人と自動でマッチします。</p>')+'<p>'+(s.t?'トーナメント　'+s.t.name+'　・　':'')+(s.t?'エントリー '+s.t.entries+'人':'着席 '+s.seats.length+' / 9')+'　・　初期点 '+fmt(s.t?s.t.stack:2000)+'</p><button id="exit">退席する</button>')
 $('exit').onclick=leave
 if(s.priv){
 QR.toCanvas($('qr'),url)
 $('send').onclick=async()=>{if(!await shareInvite(url,s.t?.code||s.id))$('copy').click()}
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);txt('copy','コピーしました')}catch{let r=document.createRange();r.selectNodeContents($('share'));getSelection().removeAllRanges();getSelection().addRange(r);txt('copy','選択したURLを長押しでコピー')}}
 }
}
$('history').onclick=()=>{
 dialog('<h2>ハンド履歴</h2><div id="log"></div>')
 txt('log',[(s.phase==='play'?'現在のハンド\n'+s.logs.join('\n'):''),...historyLog].filter(Boolean).join('\n\n')||'まだ記録はありません')
}
$('cam').onclick=()=>{angle=(angle+1)%3;roomAngle(angle);table?.angle?.(angle);$('club').style.scale=[1,1.1,1.04][angle]}
$('fold').onclick=()=>{haptic();send('fold')};$('call').onclick=()=>{haptic();send('call')}
$('raise').onclick=()=>{
 let {min,max,call}=s.limits,p=s.seats.find(p=>p.seat===s.me)
 dialog('<h2 id="amt"></h2><input type="range" id="range" min="'+min+'" max="'+max+'" value="'+min+'"><div class="row"><button id="half">½ POT</button><button id="full">POT</button><button id="all">ALL IN</button></div><p id="cost"></p><button id="confirm" class="gold">確定</button>')
 let r=$('range');r.oninput=()=>{txt('amt','合計 '+fmt(+r.value));txt('cost','追加 '+fmt(r.value-p.bet)+'　残り '+fmt(max-r.value))};r.oninput()
 for(let [id,k] of [['half',.5],['full',1],['all',100000]])$(id).onclick=()=>{r.value=Math.min(max,p.bet+call+Math.round((call+s.pot)*k));r.oninput()}
 $('confirm').onclick=()=>{haptic(+r.value>=+r.max?'heavy':'light');send('raise',+r.value);modal.close()}
}
// オールインのあと、残りの場札を1枚ずつ見せる(手札を先に公開)。最後の1枚は、逆転の目があるときだけゆっくりめくる。
// 場札が出そろうまで勝者・精算・チップの移動は見せない。途中で届いた状態は最後にまとめて描く。
function receive(v){
 if(stage){stage.pending=v;return}
 let old=s,live=v.seats.filter(p=>p.active&&!p.fold&&p.cards)
 if(!old||!on('allin')||v.phase!=='end'||old.phase!=='play'||v.no!==old.no||old.board.length>=5||v.board.length<5||live.length<2||!old.seats.some(p=>p.label==='ALL IN'))return draw(v)
 let base={...old,limits:null,runout:true,turn:-1,ms:0,seats:old.seats.map(p=>{let q=v.seats.find(x=>x.seat===p.seat);return {...p,cards:!p.fold&&q?.cards?q.cards:p.cards}})}
 let steps=[],n=old.board.length,t=0,peel=on('peel')&&riverMatters(live.map(p=>p.cards),v.board.slice(0,4))
 steps.push([0,{...base,board:old.board}]);t=650
 if(n<3){steps.push([t,{...base,board:v.board.slice(0,3)}]);t+=700}
 if(n<4){steps.push([t,{...base,board:v.board.slice(0,4)}]);t+=700}
 if(peel){steps.push([t,{...base,board:v.board.slice(0,4),squeeze:true}]);t+=500}
 steps.push([t,{...base,board:v.board,peeled:peel}]);t+=peel?1600:600
 let me={pending:v};stage=me
 if(!simple&&on('allin')){showdown(me,old,v,base,live,peel);return}
 $('club').animate([{filter:'brightness(1)'},{filter:'brightness(.55)'},{filter:'brightness(1)'}],650)
 for(let [at,st] of steps)setTimeout(()=>{if(stage===me)draw(st)},at)
 setTimeout(()=>{if(stage!==me)return;stage=null;draw(me.pending)},t)
}
// オールインとショーダウン(本人の設計書と試作 ShowdownDirector の時間表、約8.5秒)
// 0 減光・スポット・ローアングル・BGMをこもらせる → 1.2 手札を開いて勝率 → 2.5 卓へ寄って残りの場札 → 4.2 リバー(逆転の目があればゆっくり)
// → 4.75 一瞬止める → 5 照明を戻し役名と5枚の金縁 → 6.5 ポットを勝者へ → 8.5 元に戻す
function showdown(me,old,v,base,live,peel){
 let hidden={...base,seats:old.seats.map(p=>({...p}))},n=old.board.length,hands=live.map(p=>p.cards),seats=live.map(p=>p.seat),M=document.querySelector('main')
 let at=(ms,fn)=>setTimeout(()=>{if(stage===me)fn()},ms)
 let node=seat=>seat===s.me?$('hero'):$('seats').children[((seat-s.me+9)%9)-1]
 let eq=board=>{let e=equity(hands,board);seats.forEach((st,i)=>{let o=node(st);if(!o)return;let b=o.querySelector('.eq')||o.appendChild(document.createElement('i'));b.className='eq'+(e[i]>=50?' lead':'');b.style.setProperty('--p',e[i]+'%');b.textContent=e[i]+'%'})}
 let shown=old.board,step=(board,extra={})=>{shown=board;draw({...base,board,...extra});eq(board)}
 let d=new ShowdownDirector((phase,se)=>{
  if(se==='CHIP_SLIDE')sfx('all-in');if(se==='PLATE_DROP')sfxAt('check',0,.9,0,.8);if(se==='HEARTBEAT')heartbeat();if(se==='CARD_FLIP')sfxAt('turn',0,1,0,phase==='HAND_OPEN'?1:.82)
  if(phase==='ALLIN_DECLARE'){draw(hidden);M.classList.add('sd-dim');muffle(true);table?.cine?.('low')}
  if(phase==='HAND_OPEN')step(old.board)
  if(phase==='BOARD_REVEAL'){table?.cine?.('board')
   if(n<3)step(v.board.slice(0,3))
   if(n<4)at(n<3?800:300,()=>step(v.board.slice(0,4)))
   if(peel)at(1400,()=>step(v.board.slice(0,4),{squeeze:true}))}
  if(phase==='RIVER_FACE'){M.classList.add('sd-hit');setTimeout(()=>M.classList.remove('sd-hit'),160)}
  if(phase==='DECISION'){M.classList.remove('sd-dim');muffle(false);sfx('win')
   let wn=v.pots.filter(p=>!p.refund).flatMap(p=>p.winners)[0],w=v.seats.find(p=>p.name===wn),wi=w?seats.indexOf(w.seat):-1
   if(wi>=0){let five=new Set(best5([...hands[wi],...v.board]))
    for(let e of document.querySelectorAll('#board .card,#hand .card,.mini span'))if(five.has(e.dataset.card)&&(e.closest('#board')||e.closest(w.seat===s.me?'#hand':'.mini')&&(w.seat===s.me||node(w.seat)?.contains(e))))e.classList.add('win5')
    let tl=document.createElement('div');tl.id='telop';tl.textContent=(w.rank||'');M.appendChild(tl);setTimeout(()=>tl.remove(),3300)}}
  if(phase==='POT_COLLECT'){table?.cine?.(null);let p=me.pending;stage=null;draw(p)}
  if(phase==='END'){M.classList.remove('sd-dim','sd-hit');document.querySelectorAll('.win5').forEach(e=>e.classList.remove('win5'))}
 })
 // リバーは4.2秒で出す(逆転の目があれば試作どおり少し前から絞る)
 at(4200,()=>step(v.board,{peeled:peel}))
 let t0=performance.now(),tick=()=>{d.update((performance.now()-t0)/1000-d.elapsed);if(d.running)requestAnimationFrame(tick)}
 d.start();requestAnimationFrame(tick)
}
const coords=[[],[13,72],[13,62],[13,25],[37,18],[63,18],[87,25],[87,62],[87,72]]
function draw(v){
 let old=s;s=v;try{fromMulti(old,v)}catch{};tAt=Date.now();react(Math.sin((v.turn-v.me)*Math.PI*2/9));deadline=Date.now()+v.ms;show('game')
 if(!old||v.no!==old.no||v.seq!==old.seq){if($('range')||v.limits&&!old?.limits)modal.close();stop();clearTimeout(fxTimer)}
 if(!table)try{table=setup($('table'))}catch{$('table').className='felt';table={}}
 let me=v.seats.find(p=>p.seat===v.me),mine=!!v.limits,end=v.phase==='end',fresh=old?.no!==v.no,newEnd=end&&(fresh||old.phase!=='end'),turn=v.seats.find(p=>p.seat===v.turn)
 let potWinners=v.pots.filter(p=>!p.refund).flatMap(p=>p.winners)
 let winner=v.seats.find(p=>p.name===potWinners[0])
 $('seats').replaceChildren()
 for(let i=1;i<9;i++){
 let [x,y]=coords[i],p=v.seats.find(p=>p.seat===(i+v.me)%9),o=document.createElement('div')
 o.className='seat '+(!p?'blank':p.seat===v.turn?'on':p.fold||!p.online?'off':'')
 o.style.left=x+'%';o.style.top=y+'%'
 if(!p)o.textContent='—'
 else{
 let h=p.active&&!p.fold?'<div class="mini">'+(p.cards?p.cards.map(c=>'<span data-card="'+c+'" class="'+('♥♦'.includes(c[1])?'red':'')+'">'+c.replace('T','10')+'</span>').join(''):'<span class="hide">♠</span><span class="hide">♠</span>')+'</div>':''
 // 装備の飾り: アイコンフレームの色(枠)、ネームプレートの色、称号、エモートの吹き出し
 if(p.deco?.frame)o.style.borderColor=p.deco.frame;if(p.deco?.plate?.[0])o.style.background=p.deco.plate[0]+'f2';if(p.deco?.plate?.[1])o.style.color=p.deco.plate[1]
 if(p.deco?.title)o.title=p.deco.title
 o.innerHTML=bubble(p.emote)+h+(v.button===p.seat?'Ⓓ ':'')+(p.bot?'<i class="botmark">BOT</i>':'')+esc(p.name)+(p.deco?.title?'<small class="ttl">'+esc(p.deco.title)+'</small>':'')+'<b>'+fmt(p.cash)+'</b><em>'+(p.out?(p.out===1?'優勝':p.out+'位'):!p.online?'離席':!p.active?'待機':end&&p.won?'+'+fmt(p.won):p.label+(p.bet&&!p.fold?' '+p.bet:''))+'</em>'
 }
 $('seats').append(o)
 }
 if(fresh||old.board.length!==s.board.length)faces($('board'),Array.from({length:5},(_,i)=>v.board[i]),fresh?0:old.board.length,v.peeled?4:-1)
 if(fresh)faces($('hand'),me.cards||[],0)
 // 席ごとの残高と今回の拠出を卓へ渡す(残高だけが変わる再参加・離席も拾う)
 let chipKey=v.phase+v.pot+v.seats.map(p=>p.seat+':'+p.cash+':'+p.bet+':'+p.fold).join()
 if(!old||fresh||old.chipKey!==chipKey||newEnd)table.update?.({multi:true,no:v.no,me:v.me,button:v.button,seats:v.seats,pot:v.pot,phase:v.phase},on('chips')?1:0)
 // 相手の番には、その席の方へカメラを少しだけ寄せる(シンプルモードでは動かさない)
 table.focus?.(!simple&&v.phase==='play'&&v.turn>=0&&v.turn!==v.me?v.turn:null)
 v.chipKey=chipKey
 $('pot').innerHTML='<small>POT</small>'+fmt(v.pot)
 txt('street',v.no?['PRE-FLOP','','','FLOP','TURN','RIVER'][v.board.length]:'NO LIMIT  •  HOLD’EM')
 $('hero').innerHTML=bubble(me.emote)+'<small>'+(v.button===v.me?'Ⓓ ':'')+me.name+'（自分）</small>'+fmt(me.cash)
 txt('round','HAND '+String(s.no).padStart(2,'0'));txt('mode',v.t?'TOURNEY':(v.mode==='bot'?'BOT戦':s.priv?'招待卓':'公開卓')+'  '+s.seats.length+'/9'+(v.bots?'　BOT '+v.bots+'人':''))
 let t=v.t;$('tbar').hidden=!t?.started
 txt('blinds',t?.started?(t.onBreak?'休憩中':'Lv'+t.level+'　'+fmt(t.sb)+'/'+fmt(t.bb)+'/'+fmt(t.ante)):t?'開始前':'BLINDS　10 / 20')
 if(t?.started&&old?.t?.level&&t.level>old.t.level&&!simple){[523,659,784].forEach((n,i)=>note(n,i*.1,.35))}
 let status=t?.out?(t.out===1?'優勝':t.out+'位で敗退'):t&&!t.started?'開始を待っています':t?.onBreak&&!me.active?'休憩中':!me.active?'次のハンドから参加':me.fold?'フォールド':me.label==='ALL IN'?'オールイン':mine?'あなたの番':turn?turn.name+' の番':''
 let rank=me.cards&&v.board.length>=3&&!me.fold?score([...me.cards,...v.board]).name:''
 txt('status',end?(me.won?'受取 '+fmt(me.won)+'　':'')+(rank||status):[status,rank].filter(Boolean).join('　・　'))
 $('actions').hidden=!mine;$('next').hidden=mine
 if(mine){
 txt('call',v.limits.call?'コール '+fmt(v.limits.call):'チェック');$('raise').disabled=!v.limits.can;txt('raise',v.limits.min===v.limits.max?'オールイン':'レイズ')
 if(old?.turn!==v.me)note(784)
 }
 let buy=!t&&me.cash===0&&(end||!me.active)
 if(t&&!t.started){
 let n=v.seats.length,go=t.host&&n>=2
 txt('next',go?'トーナメントを開始する('+n+'人)':t.host?'参加者を待っています　・　招待する':'主催者の開始を待っています　・　招待する')
 $('next').onclick=go?()=>send('start'):$('invite').onclick
 }else if(t?.over||t?.out&&!me.active){txt('next',t.over?'最終順位を見る':'順位を見る');$('next').onclick=results}
 else{
 txt('next',buy?'2,000点で再参加':end?'結果を見る':!me.active&&s.priv&&!t?'友達を招待する':v.phase==='wait'?'マッチング中　・　退席':'ハンド履歴')
 $('next').onclick=buy?()=>send('buy'):end?$('history').onclick:!me.active&&s.priv&&!t?$('invite').onclick:v.phase==='wait'?leave:$('history').onclick
 }
 if(t?.over&&!old?.t?.over)results()
 else if(t?.race&&t.race.level===t.level&&raceSeen!==t.race.level&&!fresh){raceSeen=t.race.level;if(old)race(t.race)}
 let role=winner?.rank
 $('banner').innerHTML='<b>'+(v.runout?(v.squeeze?'RIVER…':'ALL IN'):end?((role==='ロイヤルフラッシュ'?'♛ ':'')+(role||'フォールド決着')):t?.over?'TOURNAMENT OVER':t?.onBreak?'BREAK':v.phase==='wait'?(t&&!t.started?'TOURNAMENT':'WAITING FOR PLAYERS'):turn?turn.name+' の番':'')+'</b><span id="time"></span>'
 if(end)txt('street',[...new Set(potWinners)].join('・').slice(0,24)+'　獲得')
 tick()
 if(fresh&&me.cards&&!end&&on('cutin')){
 let [a,b]=me.cards,title=a[0]===b[0]?({A:'POCKET ACES',K:'POCKET KINGS',Q:'POCKET QUEENS'})[a[0]]:a[1]===b[1]&&[a[0],b[0]].sort().join('')==='AK'?'BIG SLICK':null
 if(title){$('banner').firstChild.textContent=title;$('hand').animate([{filter:'none'},{filter:'drop-shadow(0 0 14px gold)',scale:1.08},{filter:'none'}],1900);[392,494,587,784].forEach((n,i)=>note(n,i*.12,.55))}
 }
 if(newEnd){
 historyLog.unshift('HAND '+v.no+'　'+v.board.join(' ')+'\n'+v.seats.filter(p=>p.active).map(p=>p.name+'　'+(p.fold?'FOLD':p.cards?.join(' ')||'非公開')+' '+(p.rank||'')+(p.won?'　+'+p.won:'')).join('\n')+'\n'+v.pots.map((p,i)=>(p.refund?'返却':i?'サイド '+i:'メイン')+' '+p.size+' → '+p.winners.join('・')).join('\n')+'\n'+v.logs.join('\n'));historyLog.length=Math.min(20,historyLog.length)
 if(role){
 if(v.seats.some(p=>p.label==='ALL IN')&&old&&old.board.length<5&&on('allin')){$('club').animate([{filter:'brightness(1)'},{filter:'brightness(.52)'},{filter:'brightness(1)'}],650)}
 fxTimer=setTimeout(()=>play($('game'),[...winner.cards,...v.board],v.pot),on('cutin')?500:0)
 }
 }
}
function tick(){
 if(!s)return
 let t=s.t
 if(s.runout){txt('time',s.squeeze?'最後の1枚':'オールイン');$('clock').style.transform='scaleX(0)';return}
 if(t?.started){txt('tbar',t.over?'終了':(t.onBreak?'休憩 ':'Lv'+t.level+' ')+(t.paused?'停止中':mmss(since(t.msLeft)))+'　'+t.field.left+'/'+t.field.entries+'人');if($('tclock'))$('tclock').innerHTML=clockView()}
 let sec=Math.max(0,Math.ceil((deadline-Date.now())/1000))
 txt('time',s.phase==='play'?sec+' 秒　／　25 秒':s.ms?(t?.onBreak?'再開まで ':s.phase==='wait'?'配札まで ':'次のハンドまで ')+sec+' 秒':t?.over?'お疲れさまでした':t&&!t.started?'参加者 '+s.seats.length+' / 9':'参加者を待っています')
 $('clock').style.transform='scaleX('+(s.phase==='play'?sec/25:0)+')'
}
setInterval(tick,250)
if(/^#[A-Z2-9]{8}$/.test(location.hash))join(location.hash.slice(1))
else if(sessionStorage.seat)connect({cmd:'resume',token:sessionStorage.seat})
// 画面に戻ったら、切れていれば同じ席へ戻る(iPhone は裏に回ると通信が切れる)
onResume(()=>{if(sessionStorage.seat&&!leaving&&(!socket||socket.readyState>1))connect({cmd:'resume',token:sessionStorage.seat})})
