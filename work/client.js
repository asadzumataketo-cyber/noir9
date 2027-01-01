import {react,roomAngle} from './hall'
import {chips} from './money.mjs'
import {rules,ADULT,VERSION as RULES} from './tourrules.mjs'
import {stopHTML} from './stopnote.mjs'
import {stopAdmin} from './stopadmin.mjs'
import {seasonView,seasonToken} from './season/link.mjs'
import {winLight} from './season/gear.mjs'
import {OPEN as TICKET} from './ticket/table.mjs'
import {stock,lookKey,plain,readPortrait} from './mine.mjs'
import {bootHome} from './boot.mjs'
import {setup} from './table'
import {bench,fakeSocket,startBench} from './bench.mjs'
import {score} from './game.mjs'
import {decide} from './place.mjs'
import {FLICK,flicked,foldPlan,plan as flickPlan,undoTime} from './flick.mjs'
import {play,stop,samples,labels,config,simple,sound,lite,mute,note,on,opts,optNames,toggle} from './fx.mjs'
import {riverMatters,equity,best5,potResults,winnersText,winnersTelop} from './runout.mjs'
import {ShowdownDirector} from './showdown.mjs'
import {Geki,tierOf,timeline} from './geki/index.mjs'
import {frameArt} from './season/gear.mjs'
import {masksOf} from './avatar/table-rigs.mjs'
import QR from 'qrcode'
import {showSpin,stopSpin} from './spin.mjs'
import {initMobile,server,onResume,onPause,onBack,go,qualityRow,bindQuality,haptic,shareInvite} from './mobile.mjs'
import {checked} from './geki/knock.mjs'
import {initAudio,setScene,fromMulti,soundRow,bindSound,refresh as audioRefresh,sfx,sfxAt,muffle,heartbeat,resumeAudio} from './audio.mjs'
initMobile();initAudio('lobby')
const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('en-US'),modal=$('modal'),txt=(id,x)=>$(id).textContent=x
// 名前を HTML に入れるときの文字の置き換え(BOT の名前にも記号があるため)
const esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
let socket,s,table,angle=0,deadline=0,leaving=false,historyLog=[],fxTimer,tAt=0,stage=null,raceSeen=0
function show(id){for(let a of ['home','game','gallery'])$(a).hidden=id!==a;setScene(id==='game'?'table':'lobby')}
// 窓の題名に添える英語と、「名前　値」の形のボタンを左右に分ける整え(押したときの動きは同じ)
const TITLES=[['設定','SETTINGS'],['トーナメントを作る','CREATE'],['トーナメントクロック','CLOCK'],['トーナメント','TOURNAMENT'],['友達の卓','JOIN'],['招待コード','INVITE'],['公開マッチ','TABLE'],['ハンド履歴','HISTORY'],['最終順位','RESULT'],['順位','RANKING'],['メニュー','MENU']]
function dress(){const h=modal.querySelector('h2'),t=h&&TITLES.find(([k])=>h.textContent.startsWith(k));if(t)h.dataset.en=t[1]
 for(const b of modal.querySelectorAll('button:not(.gold)')){const m=!b.children.length&&/^([^　]+)　([^　]+)$/.exec(b.textContent);if(m){b.innerHTML='<span></span><i hidden>　</i><b></b>';b.firstChild.textContent=m[1];b.lastChild.textContent=m[2];b.classList.add('kv');b.dataset.v=m[2]}}}
// 卓の ☰ から開いた窓(メニュー・卓情報・ハンド履歴・設定)は、卓の右側に寄せて開く。下の操作バーは隠さず押せるので、自分の番と残り時間も見える
let sideNext=false
function dialog(body){const h=body.slice(0,body.indexOf('</h2>')+5),side=sideNext||(modal.open&&modal.classList.contains('side')&&modal.dataset.page===h)
 const top=side&&modal.open&&modal.dataset.page===h?modal.scrollTop:0;sideNext=false
 if(modal.open&&modal.classList.contains('side')!==side)modal.close()
 modal.classList.toggle('side',side);modal.dataset.page=side?h:''
 const stBar=side?'<div id="sturn" class="sturn" hidden></div>':'';modal.innerHTML=(side&&!h.includes('id="mtitle"')?h+'<button id="mback" class="mback">‹ メニュー</button>'+stBar+body.slice(h.length):side?h+stBar+body.slice(h.length):body)+'<button id="close">閉じる</button>';dress()
 if(!modal.open)side?modal.show():modal.showModal();modal.scrollTop=top
 $('close').onclick=()=>modal.close();if($('mback'))$('mback').onclick=tmenu}
// 卓の右上は ☰ と ☺ だけ(本人 Dec 26「履歴、卓情報、視点はまとめてもっと見やすく」)。今までのボタンは隠して、同じ動きを ☰ の中から呼ぶ
const VIEWN=['座った目線','高め','中間']
function infoSub(){const t=s?.t;return t?.official?esc(t.name):s?.priv?'招待コード・退席':'公開卓 '+(s?.seats?.length||0)+'/9・退席'}
function tmenu(){closeStk()
 sideNext=true;dialog('<h2 id="mtitle">メニュー</h2><div class="mgrid"><button id="m-info"><b>卓情報</b><small>'+infoSub()+'</small></button><button id="m-hist"><b>ハンド履歴</b><small>'+(historyLog.length?'終わったハンド '+historyLog.length:'このハンドの流れ')+'</small></button><button id="m-cam"><b>視点　'+(angle+1)+' / 3</b><small>'+VIEWN[angle]+'　押すと切り替え</small></button><button id="m-set"><b>設定・遊び方</b><small>音・画質・演出</small></button></div>')
 const sub=f=>()=>{sideNext=true;f()}
 $('m-info').onclick=sub(()=>$('invite').onclick());$('m-hist').onclick=sub(()=>$('history').onclick());$('m-set').onclick=sub(settings)
 $('m-cam').onclick=()=>{$('cam').onclick();tmenu()}}
addEventListener('pointerdown',e=>{if(modal.open&&modal.classList.contains('side')&&!e.target.closest('dialog,#menu,#bar,#sheet,#stkbar,#emote'))modal.close()},true)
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
 faces($('example'),samples[i]);for(const c of $('example').children){c.style.backgroundImage='url(art/cards/'+c.dataset.card.replace(/.$/,x=>({'♠':'s','♥':'h','♦':'d','♣':'c'})[x])+'.webp)';c.classList.add('art')};play($('gallery'),samples[i])
}
labels.forEach((l,i)=>{let b=document.createElement('button');b.textContent=l;b.onclick=()=>demo(i);$('options').append(b)})
$('demo').onclick=()=>demo(9);$('back').onclick=()=>{stop();show('home')}
$('solo').onclick=()=>connect({cmd:'botmatch'})
function settings(){const touch2=localStorage.noirTouch==='flick'
 dialog('<h2>設定・遊び方</h2><div class="sets"><section><h3>音</h3><button id="mute">効果音　'+(sound?'ON':'OFF')+'</button>'+soundRow()+'</section><section class="wide"><h3>賭け方</h3><div class="fxs"><button id="t-tap" aria-pressed="'+!touch2+'">1　ボタンと、置いて決定'+(touch2?'':'　✓')+'</button><button id="t-flick" aria-pressed="'+touch2+'">2　チップをはじく'+(touch2?'　✓':'')+'</button></div>'+(touch2?'<p><small>'+FLICK_HELP.split('　／　').join('<br>')+'<br>はじいたあと、少しの間だけ取り消せます。チェックは今まで通りボタンです。番を待つ間は、チップを積んで遊べます(持っている額は変わりません)。'+(simple?'<br>シンプルモード中は、1の賭け方になります。':'')+'</small></p>':'')+'</section><section><h3>卓</h3><button id="cback">カードの裏　'+(localStorage.noirBack==='green'?'深緑':'黒')+'</button><button id="o-guide">練習モードのAIの目安　'+(opts.guide!==false?'ON':'OFF')+'</button><button id="lite">シンプルモード　'+(simple?'ON':'OFF')+'</button></section><section class="wide"><h3>画質</h3>'+qualityRow()+'</section><section class="wide"><h3>演出</h3>'+(simple?'<p><small>シンプルモード中は下の演出もすべてオフです。</small></p>':'')+'<div class="fxs">'+Object.entries(optNames).map(([k,n])=>'<button id="o-'+k+'">'+n+'　'+(opts[k]!==false?'ON':'OFF')+'</button>').join('')+'</div></section><section class="wide"><h3>遊び方</h3><p>手札2枚と場の5枚から強い5枚を作ります。Ⓓ はディーラー。手番は25秒です。時間切れ時はチェックできればチェック、できなければフォールドします。<br>途中参加は次の配札から。再接続は同じタブで60秒以内です。</p><p><b>AIのプレイヤーについて</b><br>クイック参加と「BOT と対戦」の卓では、空いている席にAIのプレイヤーが座ります。AIの席には、名前の横にいつも「AI」と出ます(AI練習の相手も同じです)。AIは自分の手札と全員に見えている情報だけで打ち、配る札は人と同じです。「人だけの卓」と、NOIR 9 の大会にはAIは入りません(画面に「お試し用」と出ている時だけ、足りない席にAIが入ります)。報酬のあるランキングにもAIは載りません。</p></section></div>'+(s?'<button id="exit">退席してロビーへ</button>':'')+'<p class="credit"><a href="'+esc(server().http)+'/privacy" target="_blank" rel="noopener">プライバシーポリシー</a>　｜　<a href="'+esc(server().http)+'/support" target="_blank" rel="noopener">サポート</a><br><small>AI制作協力：ChatGPT（OpenAI）<br>アプリの購入の部品：@capgo/native-purchases 9.0.1（MPL-2.0）　条件 mozilla.org/MPL/2.0　元の中身 github.com/Cap-go/capacitor-native-purchases</small></p>')
 for(const [id,v] of [['t-tap',''],['t-flick','flick']])$(id).onclick=()=>{if(v)localStorage.noirTouch=v;else delete localStorage.noirTouch;untoss();table?.flickReset?.();settings()}
 $('lite').onclick=()=>{lite();settings()};$('cback').onclick=()=>{localStorage.noirBack=localStorage.noirBack==='green'?'black':'green';settings()};$('mute').onclick=()=>{mute();audioRefresh();settings()};bindQuality(settings);bindSound(settings)
 for(let k in optNames)$('o-'+k).onclick=()=>{toggle(k);settings()}
 $('o-guide').onclick=()=>{toggle('guide');settings()}
 if(s)$('exit').onclick=leave
}
$('settings').onclick=settings
$('menu').onclick=()=>modal.open&&modal.classList.contains('side')?modal.close():tmenu()
function send(cmd,n){if(socket?.readyState===1)socket.send(JSON.stringify({cmd,n,seq:s?.seq,no:s?.no}))}
let retries=0,retryTimer=null,lastMsgAt=0,hbTimer=null
function stopHb(){clearInterval(hbTimer);hbTimer=null;clearTimeout(retryTimer);retryTimer=null}
function leave(){
 stopHb();retries=0;leaving=true;stopSpin();dropStage();closeStk();send('leave');sessionStorage.removeItem('seat');socket?.close();modal.close();s=null;dayGot=[];setTimeout(()=>{loadMe().then(loadDaily);loadSocial();loadSeason()},400);historyLog=[];clearTimeout(fxTimer);stop();show('home');txt('msg','退席しました')
}
function connect(message){
 stopHb();modal.close();leaving=false;txt('msg','卓に接続中…')
 let c=bench?fakeSocket():new WebSocket(server().ws+'/play')
 socket?.close();socket=c;lastMsgAt=Date.now()
 // ラウンジでアカウントを作っていれば、その名前と装備で座る(合言葉は端末だけが持つ)
 c.onopen=()=>{
  retries=0;lastMsgAt=Date.now()
  c.send(JSON.stringify(message.cmd!=='resume'&&(localStorage.noirToken||localStorage.noirTrial)?{...message,auth:localStorage.noirToken||localStorage.noirTrial}:message))
  if(!bench)hbTimer=setInterval(()=>{if(socket===c&&c.readyState===1&&document.visibilityState==='visible')try{c.send('{"cmd":"ping"}')}catch{}},25000)
 }
 c.onmessage=e=>{
 if(socket!==c||leaving)return
 lastMsgAt=Date.now()
 let d=JSON.parse(e.data)
 if(d.error){if(message.cmd==='resume'&&s?.t?.official&&!s.t.over){d.error='大会の席が見つかりませんでした。サーバーが止まっていた時は、残っていた人で賞金を等分し、数分のうちに保有チップへ入れます。';d.note=true}leave();txt('msg',d.error);if(d.note)dialog('<h2>お知らせ</h2><p>'+esc(d.error)+'</p>');return}
 if(d.token){sessionStorage.seat=d.token;return}
 if(d.notice)return dialog('<h2>お知らせ</h2><p>'+esc(d.notice)+'</p>')
 if(d.daily){dayGot.push(...d.daily.got.map(g=>({...g,trial:d.daily.trial})));return}
 if(d.rated){band('<b>'+(d.rated.place?d.rated.place+'位　':'')+'RATE '+(d.rated.delta>=0?'+':'')+d.rated.delta+'</b>　'+fmt(d.rated.rating)+' ('+esc(d.rated.tier.name)+')');return}
 if(d.rail)return rail(d.rail)
 railed=null
 receive(d)
 }
 c.onclose=()=>{
 if(c!==socket||leaving)return
 stopHb()
 untoss();if(flickOn())table?.flickUndo?.();if(placing){placing.sent=false;sheet(false)}table?.place?.(null)   // 置きかけのチップは手元へ戻す(つながり直しても、勝手に賭けない)
 if(sessionStorage.seat){
 let wait=Math.min(8000,1200*Math.pow(1.6,Math.min(retries++,5)))
 txt('status','通信が途切れました。再接続中…');txt('msg','再接続中…')
 retryTimer=setTimeout(()=>{if(c===socket&&!leaving)connect({cmd:'resume',token:sessionStorage.seat})},wait)
 }else txt('msg','接続できません。サーバーをご確認ください。')
 }
}
$('quick').onclick=()=>connect({cmd:'quick'})
// BOT: BOT戦専用の卓、5人勝負レート戦、BOTの入らない人だけの公開卓
$('ranked').onclick=()=>connect({cmd:'ranked'})
$('botmatch').onclick=()=>connect({cmd:'botmatch'})
$('humanq').onclick=()=>connect({cmd:'quick',mode:'human'})
// チップ所持ランキング & シーズン制5人勝負レート戦ランキング
async function openRanking(tab='chips'){
 dialog('<h2 data-en="RANKING">ランキング</h2><p><small>読み込み中…</small></p>')
 let data=null
 try{
  let t=localStorage.noirToken||localStorage.noirTrial
  let r=await fetch(server().http+'/api/rankings',{cache:'no-store',headers:t?{Authorization:'Bearer '+t}:{}})
  if(r.ok)data=await r.json()
 }catch{}
 if(!data)return dialog('<h2 data-en="RANKING">ランキング</h2><p>ランキングを読み込めませんでした。時間をおいて再度お試しください。</p>')
 const render=cur=>{
  const isRate=cur==='rated'
  const rows=isRate?data.rated.list:data.chips.list
  const me=isRate?data.rated.me:data.chips.me
  const topHtml=isRate
   ? '<div class="rk-head"><div><b>'+esc(data.rated.season.label)+'（5人勝負）</b><small>参加無料・1位+35 / 2位+15 / 3位±0 / 4位-15 / 5位-30（15秒でAI補充）</small></div><button id="rk-play" class="gold">5人レート戦に参加（無料）</button></div>'
     +(me?'<p class="rk-me">あなたの現在順位：<b>'+me.rank+'位</b>　RATE <b>'+fmt(me.rating)+'</b>（<span style="color:'+esc(me.tier.color)+'">'+esc(me.tier.name)+'</span>）'+(me.reward?'　報酬予定 +'+chips(me.reward):'')+'</p>':'<p class="rk-me"><small>5人勝負のレート戦を1試合遊ぶとシーズンランキングに掲載されます（初期レート 1,500）</small></p>')
   : (me?'<p class="rk-me">あなたの保有チップ順位：<b>'+me.rank+'位</b>　<b>'+fmt(me.chips)+'</b> チップ</p>':'<p class="rk-me"><small>ラウンジでアカウント登録すると自分の保有チップ順位が表示されます</small></p>')
  const listHtml=rows.length
   ? '<div class="rk-list">'+rows.map(r=>'<div class="rk-row'+(r.me?' me':'')+(r.rank<=3?' top'+r.rank:'')+'"><span class="rk-no">'+r.rank+'</span><span class="rk-nm">'+esc(r.name)+(r.me?' <em>YOU</em>':'')+'</span>'+(isRate?'<span class="rk-tier" style="color:'+esc(r.tier.color)+'">'+esc(r.tier.name)+'</span><b class="rk-val">'+fmt(r.rating)+'</b><small class="rk-sub">'+r.wins+'勝/'+r.games+'戦'+(r.reward?' · +'+chips(r.reward):'')+'</small>':'<b class="rk-val">'+fmt(r.chips)+'</b><small class="rk-sub">チップ</small>')+'</div>').join('')+'</div>'
   : '<p><small>まだ記録がありません。</small></p>'
  const prizeHtml=isRate?'<div class="rk-prizes"><b>シーズン上位報酬（自動配布）</b><div class="rk-pgrid">'+data.rewards.map(x=>'<span><b>'+esc(x.label)+'</b><em>+'+chips(x.chips)+'</em></span>').join('')+'</div></div>':''
  const noteHtml=data.trial?'<p><small>※お試し環境のため、サンプル順位とローカル記録を表示しています。</small></p>':''
  dialog('<h2 data-en="RANKING">ランキング</h2><div class="tabs"><button id="rk-chips"'+(isRate?'':' class="on"')+'>チップ所持ランキング</button><button id="rk-rated"'+(isRate?' class="on"':'')+'>レート戦ランキング</button></div>'+topHtml+listHtml+prizeHtml+noteHtml)
  $('rk-chips').onclick=()=>render('chips')
  $('rk-rated').onclick=()=>render('rated')
  if($('rk-play'))$('rk-play').onclick=()=>connect({cmd:'ranked'})
 }
 render(tab)
}
$('ranking').onclick=()=>openRanking('chips')
// エモートの吹き出し。サーバーが「出してから何ミリ秒か(ago)」を送るので、端末の時計がずれていても出る。
// 卓は何度も描き直されるので、受け取った時刻を覚えておき、描き直しても途中から続くようにする(2.8秒で消える)
// 絵は本人のスタンプ(assets/thumbnails/emotes/*.webp、1枚約10KB)。使うときに初めて読み込む
const sticker=id=>'assets/thumbnails/emotes/'+String(id).replace(/^emotes\./,'').replace(/[^\w-]/g,'')+'.webp'
// 枠(シーズンの報酬)を着けた人の名札に付ける、仮面の丸い絵と枠
const ringed=p=>'<span class="pf"><i style="background-image:url(art/home/lg-mask-'+(masksOf(s).get(p.seat)?.mask||'horse')+'.webp)"></i><img src="art/season/'+esc(p.deco.ring)+'.webp" alt=""></span>'
function bubble(e){if(!e)return '';e.t0??=performance.now()-e.ago;const g=performance.now()-e.t0;if(g>2800)return '';return '<span class="bubble stk" style="animation-delay:'+(-Math.round(g))+'ms"><img src="'+sticker(e.id)+'" alt="'+esc(e.name)+'" decoding="async"></span>'}
// エモート: 使えるものはサーバーが送る(s.emotes)。押すとサーバーが確かめて同じ卓の全員に見せる
// 選ぶ画面は ☺ のすぐ下に開く小さなパネル。卓は暗くせず、1回押したら送って閉じる。外側を押しても閉じる。多いときは横に送る
function closeStk(){$('stkbar')?.remove();removeEventListener('pointerdown',outStk,true)}
function outStk(e){if(!e.target.closest('#stkbar,#emote'))closeStk()}
$('emote').onclick=()=>{if($('stkbar'))return closeStk();if(!s?.emotes?.length)return dialog('<h2>エモート</h2><p>卓に座ってから使えます。</p>')
 const r=$('emote').getBoundingClientRect(),d=document.createElement('div');d.id='stkbar';d.setAttribute('role','menu');d.style.top=Math.round(r.bottom+6)+'px';d.style.right=Math.round(innerWidth-r.right)+'px'
 d.innerHTML=s.emotes.map(e=>'<button role="menuitem" data-e="'+esc(e.id)+'" aria-label="'+esc(e.name)+'" title="'+esc(e.name)+'"><img src="'+sticker(e.id)+'" alt="" decoding="async"></button>').join('')
 d.onclick=ev=>{const b=ev.target.closest('[data-e]');if(!b)return;if(socket?.readyState===1)socket.send(JSON.stringify({cmd:'emote',id:b.dataset.e}));closeStk()}
 document.body.append(d);addEventListener('pointerdown',outStk,true)}
$('lounge').onclick=()=>{location.href=window.NOIR_SERVER?'lounge.html':'/lounge'}
// シーズンの入口。開催中だけ出す。届いた報酬があれば赤い点だけで知らせ、画面は勝手に開かない
$('season').onclick=()=>{location.href=window.NOIR_SERVER?'season.html':'/season'}
async function loadSeason(){try{let v=await seasonView();if(!v?.season||v.season.state==='soon')return $('season').hidden=true;entry('season',v.me?'Lv.'+v.me.level:'見てみる',v.me?.fresh?.length||0)}catch{}}
// ホームの入口に添える一言と、赤い丸。丸は、今すぐ受け取れる物・返事を待っている物がある時だけ(n=その数)
function entry(id,sub,n=0){let b=$(id);b.hidden=false;b.querySelector('small').textContent=sub;dot(b.querySelector('.dot'),n)}
function dot(el,n){el.hidden=!n;el.textContent=n>9?'9+':n||''}
// 毎日のボーナス: ログインの7日分と、今日のチップ(毎日の課題3つ)。どちらもサーバーが自動で入れる(daily.mjs)。「受け取る」は残高の「+5万」を合わせて、赤い丸を消すだけなので、押し忘れても、通信が切れても、減らない
let today=null,dayGot=[]
// 運営が止めたアカウント: 理由と問い合わせ先を見せる。退会はラウンジの画面でできる
let halt=null
function haltView(){dialog(stopHTML(halt)+'<button id="hbye">退会の手続きへ</button>');$('hbye').onclick=()=>$('lounge').onclick()}
const homeDaily=(count=false)=>{let on=!!today?.on,wait=!!(on&&today.me&&today.bonus?.n&&!today.bonus.opened);$('daily').hidden=!on;if(on)entry('daily',!today.me?'登録で受け取れます':wait?'今日の分があります':'今日のチップ '+dayDone().length+'/'+today.tasks.length,wait?1:0);myChips(count);dayTimer()}
async function loadDaily(){try{let t=seasonToken(),r=await fetch(server().http+'/api/daily',{cache:'no-store',headers:t?{Authorization:'Bearer '+t}:{}});today=r.ok?await r.json():null;halt=r.status===403?(await r.json()).stopped||null:null;if(halt&&!s)haltView()}catch{today=null}
 let on=!!today?.on;homeDaily();if($('tdaily')){$('tdaily').hidden=!on;if(on)txt('tdaily',dailyTxt())}return today}
const dayDone=()=>today.tasks.filter(t=>t.have>=t.need),dailyTxt=()=>'今日のチップ'+(today.me?'　'+dayDone().length+'/'+today.tasks.length:'')
const DART={play5:'cards',win1:'chip',mode1:'owl'},TNAME={COMMON:'コモン',RARE:'レア',EPIC:'エピック',LEGENDARY:'レジェンダリー',MYTHIC:'ミシック'}
// 日付が変わったら、ホームを開いたままでも新しい日の分に替える
let dayT=0;function dayTimer(){clearTimeout(dayT);if(today?.next)dayT=setTimeout(()=>{if(!document.hidden&&!s)loadMe().then(loadDaily).then(()=>{if(modal.open&&$('days'))dailyView(dayBack)})},Math.min(2**31-1,Math.max(1000,today.next-Date.now()+1500)))}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!s&&today?.next&&Date.now()>=today.next)dayTimer()})
let dayBack=null
async function dailyView(back=null){
 dayBack=back;if(!await loadDaily())return halt||dialog('<h2 data-en="BONUS">毎日のボーナス</h2><p>読み込めませんでした。時間をおいてください。</p>')
 dailyShow()
}
function dailyShow(){
 let d=today,b=d.bonus,back=dayBack
 const day=x=>'<div class="day '+(x.state||'')+(x.today?' today':'')+'"><em>'+(x.month?x.month+'月 ':'')+x.n+'日目'+(x.today?'・今日':'')+'</em><span class="dp"></span><strong>'+chips(x.chips)+'</strong><span class="dt">'+(x.ticket?'<img src="art/ticket/'+esc(x.ticket)+'.webp" alt=""><small>くじ・'+TNAME[x.ticket]+'</small>':'')+'</span>'+(x.state==='now'?'<button id="dget" class="gold">受け取る</button>':'<i>'+(x.state==='done'?'受け取り済み':x.state==='next'?'あした':'')+'</i>')+'</div>'
 dialog('<h2 data-en="BONUS">毎日のボーナス</h2><div class="days" id="days">'+b.days.map(day).join('')+'</div>'
 +'<div class="dtasks"><b>今日の<br>チップ</b>'+d.tasks.map(t=>{let ok=t.have>=t.need;return '<div class="dtask'+(ok?' ok':'')+'" title="'+esc(t.note)+'"><img src="art/home/'+(DART[t.key]||'chip')+'.webp" alt=""><span><b>'+esc(t.title)+'</b><i class="pips">'+Array.from({length:t.need},(_,i)=>'<u'+(i<t.have?' class="on"':'')+'></u>').join('')+'</i></span><strong>+'+chips(t.chips)+'</strong><em>'+(ok?'入りました':d.me?t.have+' / '+t.need:'')+'</em></div>'}).join('')+'</div>'
 +'<p class="dnote"><small id="dmsg" role="status">'+(!d.me?'アカウントを作ると受け取れます。':d.trial?'<b>お試し用</b>　チップは表示だけで、動きません。':'その月にログインした日数で進みます。休んでも減りません。押し忘れても、チップは入ります。')+'</small>'+(d.me?'':'<button id="dacc" class="gold">ラウンジでアカウントを作る</button>')+(back?'<button id="dback">大会の一覧へ</button>':'')+'</p>')
 modal.classList.add('bonus')
 if($('dacc'))$('dacc').onclick=()=>$('lounge').onclick();if(back)$('dback').onclick=()=>{modal.close();back()}
 if($('dget'))$('dget').onclick=dailyGet
}
modal.addEventListener('close',()=>modal.classList.remove('bonus'))
async function dailyGet(){
 let b=$('dget'),was=today.bonus;b.disabled=true
 try{let r=await fetch(server().http+'/api/daily/open',{method:'POST',cache:'no-store',signal:AbortSignal.timeout?.(12000),headers:{Authorization:'Bearer '+seasonToken(),'Content-Type':'application/json'},body:JSON.stringify({day:was.day})});if(!r.ok)throw 0
  today=await r.json()
 }catch{if($('dget')){$('dget').disabled=false;txt('dmsg','通信できませんでした。チップは消えません。もう一度押してください。')}return}
 if(today.stale){await loadMe();if(modal.open&&$('days')){dailyShow();txt('dmsg','日付が変わりました。今日の分をどうぞ。')}return homeDaily()}
 haptic('medium');sfx('chip')
 if(modal.open&&$('days'))dailyShow()
 homeDaily(true);if(TICKET)loadTicket()
}
$('daily').onclick=()=>dailyView()
// くじのチケット(ticket/)。閉じている間は、ボタンも作らず、サーバーにも聞かない
$('ticket').onclick=()=>{location.href=window.NOIR_SERVER?'ticket.html':'/ticket'}
async function loadTicket(){try{let t=seasonToken(),r=await fetch(server().http+'/api/ticket',{cache:'no-store',headers:t?{Authorization:'Bearer '+t}:{}});if(!r.ok)return
 let v=await r.json(),n=v.me?Object.values(v.me.left).reduce((a,x)=>a+x,0):0;entry('ticket',n?n+'枚持っています':'中身と確率を見る',n)}catch{}}
// 自分の札と姿。前に見た物をすぐ出して、サーバーの返事で直す。ラウンジで撮った姿があればそれ、なければ仮面×衣装の絵
let mine=null,meURL=''
try{mine=JSON.parse(localStorage.noirMine||'null')}catch{}
async function showMe(){
 let m=localStorage.noirToken&&mine||{name:'ゲスト',mask:'jackal'},src=stock(m.mask,m.outfit),shot=m.key&&!m.plain?await readPortrait():null
 txt('mename',m.name);$('meface').style.backgroundImage='url(art/home/lg-mask-'+m.mask+'.webp)'
 if(shot?.blob&&shot.key===m.key){let u=URL.createObjectURL(shot.blob);src=u;if(meURL)URL.revokeObjectURL(meURL);meURL=u}
 let f=$('mefig');f.onerror=()=>{f.onerror=()=>{f.hidden=true};f.src=stock('jackal')};if(f.getAttribute('src')!==src)f.src=src;f.hidden=false;myChips()
}
// 残高。今日の分をまだ開けていない間は「20万 +5万」と分けて見せ、「受け取る」で1つに合わせる(合計は同じ)
let chipsT=0
function myChips(count=false){
 let e=$('mechips'),p=$('meplus');cancelAnimationFrame(chipsT)
 if(!localStorage.noirToken||mine?.chips==null){e.textContent='2,000';p.hidden=true;return}
 let all=mine.chips,held=today?.me&&!today.trial&&today.bonus?.n&&!today.bonus.opened?Math.min(all,today.bonus.chips):0
 p.hidden=!held;p.textContent='+'+chips(held);if(!count||simple){e.textContent=chips(all-held);return}
 let from=Math.max(0,all-today.bonus.chips),t0=performance.now(),step=t=>{let k=Math.min(1,(t-t0)/700);e.textContent=chips(Math.round(from+(all-from)*(1-(1-k)**3)));if(k<1)chipsT=requestAnimationFrame(step)};step(t0)
}
async function loadMe(){let t=localStorage.noirToken;if(t)try{let r=await fetch(server().http+'/api/me',{cache:'no-store',headers:{Authorization:'Bearer '+t}});if(r.ok&&t===localStorage.noirToken){let m=await r.json();mine={name:m.name,mask:m.mask,outfit:m.equipment.outfit,key:lookKey(m.equipment,m.avatar),plain:plain(m.equipment,m.avatar),chips:m.wallet.chips};localStorage.noirMine=JSON.stringify(mine)}else if(r.status===401)mine=null}catch{}return showMe()}
// 届いた申請と招待の数。交流の画面を閉じたら数え直す
async function loadSocial(){let n=0,t=localStorage.noirToken;if(t)try{let r=await fetch(server().http+'/api/profile/me',{cache:'no-store',headers:{Authorization:'Bearer '+t}});if(r.ok){let v=await r.json();n=v.friends.filter(x=>x.kind==='received').length+v.invites.length}}catch{}dot($('socdot'),n)}
$('mecard').onclick=()=>$('lounge').onclick()
showMe();loadMe();loadSocial()
loadSeason().then(loadDaily).then(()=>TICKET&&loadTicket())   // お試し用の合言葉はシーズンが作るので、そのあとに読む
$('create').onclick=()=>connect({cmd:'create'})
// 大会(トーナメント)。一覧に載るのは NOIR 9 が開く大会だけ。遊ぶ人が作れるのは、招待コードの友達戦とAI練習(どちらも賞金なし)
const PRESETS=[['turbo','ターボ','20,000点・5分ごとにブラインドが上がる'],['hyper','ハイパーターボ','10,000点・3分ごと・短時間で決着'],['standard','スタンダード','30,000点・10分ごと・6レベルごとに5分休憩'],['deep','ディープスタック','50,000点・12分ごと・5レベルごとに5分休憩']]
let tableSize=9,aiMode=0,anteFrom=1,lateMode='preset'
// 保有チップ(ゲーム内通貨)。ラウンジでアカウントを作った人だけ。換金はできない
let wallet=null,admin=false,gift=0
async function loadWallet(){if(!localStorage.noirToken)return wallet=null;try{let r=await fetch(server().http+'/api/wallet',{headers:{Authorization:'Bearer '+localStorage.noirToken},cache:'no-store'}),d=r.ok?await r.json():{};wallet=d.chips??null;admin=!!d.admin;if(d.today)gift=d.today}catch{wallet=null}return wallet}
const walletTxt=()=>wallet==null?'参加は無料です。ラウンジでアカウントを作ると参加できます':'保有チップ '+chips(wallet)+(gift?'　(今日のログインで +'+chips(gift)+')':'')
const aiCount=()=>[0,tableSize-1,tableSize*2-1][aiMode],aiLabel=()=>'AIと練習　'+(aiMode?'AI '+aiCount()+'人('+aiMode+'卓分)':'なし')
const STATUS={soon:['これから','st-over'],open:['受付中','st-open'],off:['準備中','st-over'],running:['進行中','st-run'],over:['終了','st-over']}
const badge=st=>'<span class="badge '+STATUS[st][1]+'">'+STATUS[st][0]+'</span>'
const anteTxt=x=>x.ante?fmt(x.ante):'なし'
// 開く時刻は日本時間で出す。今日・明日・そのほかは月/日(曜日)
const jst=at=>new Date(at+9*3600e3),WEEK='日月火水木金土',hhmm=at=>jst(at).toISOString().slice(11,16)
function dayTxt(at){let d=Math.floor((at+9*3600e3)/864e5)-Math.floor((Date.now()+9*3600e3)/864e5),x=jst(at);return d===0?'今日':d===1?'明日':(x.getUTCMonth()+1)+'/'+x.getUTCDate()+'('+WEEK[x.getUTCDay()]+')'}
const untilTxt=at=>hhmm(at)==='00:00'?dayTxt(at-1)+' 24:00':dayTxt(at)+' '+hhmm(at)
function makeTour(){
 dialog('<h2>トーナメントを作る</h2><p>友達との大会か、AIとの練習を作ります。友達は招待コードで参加します(最大30人)。<b>無料で、賞金はありません。</b></p>'
 +'<div class="row"><button id="tsize">1卓の人数　'+tableSize+'人</button><button id="tai">'+aiLabel()+'</button></div>'
 +'<div class="row"><button id="tante">アンティ　'+(anteFrom===1?'レベル1から':'レベル3から')+'</button><button id="tlate">途中参加の締切　'+(lateMode==='break'?'最初の休憩まで':'プリセットどおり')+'</button></div>'
 +PRESETS.map(([k,n,d])=>'<button id="t-'+k+'">'+n+'<br><small>'+d+'</small></button>').join('')+'<p><small>途中参加の締切「最初の休憩まで」は、休憩のあるスタンダードとディープだけに効きます(休憩が終わるまで受け付けます)。</small></p>')
 $('tsize').onclick=()=>{tableSize=tableSize===9?6:9;makeTour()}
 $('tante').onclick=()=>{anteFrom=anteFrom===1?3:1;makeTour()}
 $('tlate').onclick=()=>{lateMode=lateMode==='break'?'preset':'break';makeTour()}
 // AIは ICM(順位ごとの価値)でリスクを測って押し引きする。友達と2人以上なら目安は出ない
 $('tai').onclick=()=>{aiMode=(aiMode+1)%3;makeTour()}
 for(let [k] of PRESETS)$('t-'+k).onclick=()=>connect({cmd:'tourney',preset:k,size:tableSize,ai:aiCount(),anteFrom,late:lateMode})
}
// 運営の大会の一覧: 9人卓・5人卓・3人卓の列に、今受け付けている種類とこれから開く種類を並べる。開いている間は5秒ごとに読み直す
let listTimer=0
async function getJSON(path){let r=await fetch(server().http+path,{cache:'no-store'});if(!r.ok)throw new Error(r.status);return r.json()}
const TSIZES=[9,5,3],HOW={9:'1〜3位に賞金',5:'1・2位に賞金',3:'1位の総取り'}
const seatDots=e=>'<i class="dots">'+'●'.repeat(e.entries)+'<s>'+'●'.repeat(Math.max(0,e.size-e.entries))+'</s></i>'
// 総額の幅(いちばん少ない倍率〜いちばん多い倍率)
const span=base=>chips(base/10*7)+'〜'+chips(base*5)
function tourCell(x,d){
 let o=x.status==='soon',run=d.list.filter(e=>e.status==='running'&&e.id===x.id).length
 return '<button class="tcell '+(o?'soon':'open')+'" data-code="'+x.id+'"><b>賞金 '+span(x.base)+'</b>'+(o?'<small>'+dayTxt(x.startAt)+' '+hhmm(x.startAt)+' から</small>':seatDots(x)+'<small>受付中 '+x.entries+'/'+x.size+'</small>')+(run?'<em>対戦中 '+run+'卓</em>':'')+'</button>'
}
async function tourList(){
 clearTimeout(listTimer)
 if(!modal.open||!$('tlist')){dialog('<h2 data-en="TOURNAMENT">大会</h2><p id="twallet"><small>'+walletTxt()+'</small><button id="tdaily" hidden></button></p><div id="tlist"><p>読み込み中…</p></div><p><small>参加は無料で、保有チップは減りません。席がそろうと始まり、賞金の総額はルーレットで決まります。大会は NOIR 9 が開きます。賞金は保有チップ(ゲーム内通貨)で、換金はできません。</small></p><div class="row"><button id="tmake">友達戦・AI練習を作る</button><button id="tadmin" hidden>運営メニュー</button></div>')
 loadWallet().then(()=>{if($('twallet')){$('twallet').firstChild.textContent=walletTxt();$('tadmin').hidden=!admin}})}
 $('tmake').onclick=makeTour;$('tdaily').onclick=()=>dailyView(tourList);if(!today||$('tdaily').hidden)loadDaily();$('tadmin').onclick=()=>adminTours()
 try{
  let d=await getJSON('/tournaments');if(!$('tlist'))return
  let all=[...d.list.filter(x=>x.status==='open'),...(d.soon||[])],col=n=>all.filter(x=>x.size===n).sort((a,b)=>(a.status==='soon')-(b.status==='soon')||a.base-b.base)
  $('tlist').innerHTML=all.length?'<div class="tcols">'+TSIZES.map(n=>'<div><span class="th"><b>'+n+'人卓</b><small>'+HOW[n]+'</small></span>'+(col(n).map(x=>tourCell(x,d)).join('')||'<p><small>今はありません</small></p>')+'</div>').join('')+'</div>':'<p class="tnone">大会は準備中です。</p>'
  $('tlist').querySelectorAll('.tcell').forEach(b=>b.onclick=()=>tourDetail(b.dataset.code,'info'))
 }catch{if($('tlist'))$('tlist').innerHTML='<p>一覧を読み込めませんでした。</p>'}
 listTimer=setTimeout(()=>{if(modal.open&&$('tlist'))tourList()},5000)
}
const trialTxt=e=>!e.trial?'':'<p><b>お試し用</b>　賞金は表示だけで、チップは動きません。'+(e.trial>1?'人がそろわない席には、10秒でAIが入ります。':'')+'</p>'
// 倍率ごとの確率と賞金の表(参加する前に全部見られる)
const oddsTable=e=>'<table class="btab otab"><tr><th>倍率</th><th>確率</th><th>総額</th>'+e.odds[0].prizes.map((_,i)=>'<th>'+(i+1)+'位</th>').join('')+'</tr>'+e.odds.map(o=>'<tr class="x'+o.m+'"><td><b>×'+o.m/10+'</b></td><td>'+o.n+'%</td><td>'+chips(o.total)+'</td>'+o.prizes.map(p=>'<td>'+chips(p)+'</td>').join('')+'</tr>').join('')+'</table>'
// 決まりの文(tourrules.mjs)。参加する前に必ず出す
const rulesHTML=(e,mark=false)=>'<div class="trules">'+rules(e).map(r=>'<section><h3>'+r.title+(mark&&!r.ok?'　<mark>【要確認】</mark>':'')+'</h3>'+r.text.map(t=>'<p>'+esc(t)+'</p>').join('')+'</section>').join('')+'</div>'
// 詳細: 概要・賞金・決まり・ブラインド表・参加者と順位 のタブ
async function tourDetail(code,tab='info'){
 clearTimeout(listTimer)
 let e;try{e=await getJSON('/tournaments/'+encodeURIComponent(code))}catch{return tourList()}
 let tabs=[['info','概要'],['prize','賞金'],['rules','決まり'],['blinds','ブラインド'],['players','参加者']],can=e.status==='open'
 let body
 if(tab==='info')body='<p>'+badge(e.status)+'　<b>'+esc(e.kind)+'</b>　・　主催 '+esc(e.host)+'</p>'+trialTxt(e)
  +(can?'<p>'+seatDots(e)+'　'+(e.size-e.entries)+'席あいています。'+e.size+'人そろうと、すぐ始まります。'+(e.until?'<br>受付は '+untilTxt(e.until)+' まで。':'')+'</p>':e.status==='soon'?'<p>次の受付は '+dayTxt(e.startAt)+' '+hhmm(e.startAt)+' から。</p>':e.status==='over'?'<p>終了しました。</p>':'<p>レベル'+e.level+'　'+fmt(e.sb)+' / '+fmt(e.bb)+'　・　残り '+e.left+' / '+e.entries+'人</p>')
  +'<p>参加　<b>無料</b>(保有チップが0でも参加できます)'+(e.perDay?'　・　この大会は1日'+e.perDay+'回まで':e.limit?'　・　1日'+e.limit+'回まで':'')+'<br>賞金　<b>'+span(e.base)+'</b>(始まる時に、ルーレットで総額が決まります)<br>配り方　'+esc(e.split)+'</p>'
  +'<p><small>目安 '+e.about+'分　・　全員 '+fmt(e.stack)+'点から　・　1レベル '+e.min+'分　・　途中からの参加と、負けたあとの再参加はありません</small></p>'
 else if(tab==='prize')body=(e.spin?'<p>この大会の総額　<b>'+chips(e.spin.total)+'</b>(×'+e.spin.m/10+')'+(e.spin.all&&e.size>3?'　<b>1位の総取り</b>':'')+'</p>':'')+oddsTable(e)
  +'<p>'+(e.size>3?'<b>10%の確率で1位の総取り</b>になり、表の総額を1位が全部もらいます。':'3人卓は、いつも1位の総取りです。')+'</p><p><small>席がそろい、受付を締めたあとに、サーバーが1回だけ決めます。基準額は '+chips(e.base)+' です。賞金は保有チップで、換金はできません。</small></p>'
 else if(tab==='rules')body=rulesHTML(e)
 else if(tab==='blinds')body='<table class="btab"><tr><th>Lv</th><th>SB / BB</th><th>アンティ</th></tr>'+e.rows.map(r=>'<tr'+(r.level===e.level&&e.status==='running'?' class="now"':'')+'><td>'+r.level+'</td><td>'+fmt(r.sb)+' / '+fmt(r.bb)+'</td><td>'+anteTxt(r)+'</td></tr>').join('')+'</table><p><small>各レベル '+e.min+'分。レベルが上がっても、配っている途中のハンドは前のブラインドのままです。</small></p>'
 else body=(e.players.length?'<div id="log">'+e.players.map(p=>(can?'':p.rank+'位　')+esc(p.name)+(p.ai?'(AI)':'')+(can?'':'　'+fmt(p.cash)+'点')).join('\n')+'</div>':e.places.length?'':'<p>まだ参加者はいません。</p>')+(e.places.length?'<p><b>順位</b></p><div id="log">'+e.places.map(p=>p.place+'位　'+esc(p.name)+(p.ai?'(AI)':'')+(p.prize?'　+'+chips(p.prize):'')).join('\n')+'</div>':'')
 dialog('<h2>'+esc(e.name)+'　<small>賞金 '+span(e.base)+'</small></h2><div class="tabs">'+tabs.map(([k,n])=>'<button data-tab="'+k+'"'+(k===tab?' class="on"':'')+'>'+n+'</button>').join('')+'</div>'+body+(can?'<button id="tjoin" class="gold">参加する　無料</button>':'')+'<button id="tback">一覧へ戻る</button>')
 modal.scrollTop=0;modal.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tourDetail(code,b.dataset.tab))
 if(can)$('tjoin').onclick=()=>agree(e)
 $('tback').onclick=()=>{modal.close();tourList()}
}
// 参加する前の決まり。ここのボタンからだけ参加できる(サーバーも、この版の決まりを見たことを確かめる)
function agree(e){
 clearTimeout(listTimer)
 dialog('<h2>大会の決まり　<small>'+esc(e.kind)+'</small></h2>'+rulesHTML(e)+'<label class="tage"><input type="checkbox" id="tage"><span>'+ADULT+'</span></label><button id="tgo" class="gold" disabled>決まりを守って参加する</button><button id="tback">戻る</button>')
 modal.scrollTop=0;$('tage').onchange=()=>{$('tgo').disabled=!$('tage').checked};$('tgo').onclick=()=>{if($('tage').checked)connect({cmd:'join',id:e.id,rules:RULES,adult:true})};$('tback').onclick=()=>tourDetail(e.id)
}
// 運営メニュー(運営のアカウントだけに出る。できるかどうかはサーバーが決める)。種類ごとに、基準額・開く曜日と時間・お休みを変える
async function adminCall(body,path='tourneys'){
 let r=await fetch(server().http+'/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+localStorage.noirToken,'Content-Type':'application/json'},cache:'no-store',...(body&&{body:JSON.stringify(body)})})
 return r.json().catch(()=>({error:'通信できませんでした。'}))
}
const daysTxt=a=>a.length===7?'毎日':a.join()==='0,6'?'土日':a.join()==='1,2,3,4,5'?'平日':a.map(x=>WEEK[x]).join('・'),timeTxt=r=>r.from==='00:00'&&r.to==='24:00'?'終日':r.from+'〜'+r.to
async function adminTours(d,err=''){
 clearTimeout(listTimer)
 if(!d){dialog('<h2>運営メニュー</h2><p>読み込み中…</p>');d=await adminCall().catch(()=>({error:'通信できませんでした。'}))}
 if(!d.rows)return dialog('<h2>運営メニュー</h2><p>'+esc(d.error||'開けませんでした。')+'</p>')
 let cell=r=>'<button class="tcell '+(!r.on||!r.base?'off':r.open?'open':'soon')+'" data-row="'+r.id+'"><b>'+(r.base?'基準額 '+chips(r.base):'基準額 未設定')+'</b><small>'+(r.on?daysTxt(r.days)+' '+timeTxt(r):'お休み')+(r.perDay?'　1日'+r.perDay+'回':'')+'</small>'+(r.waiting||r.playing?'<small>'+[r.waiting&&'待ち'+r.waiting+'人',r.playing&&'対戦中'+r.playing+'卓'].filter(Boolean).join('　')+'</small>':'')+'</button>',sizes=[...d.sizes].reverse()
 dialog('<h2>運営メニュー</h2>'+(err?'<p><b>'+esc(err)+'</b></p>':'')+(d.missing.length?'<div class="tmiss"><b>まだ大会は開きません。</b>決まっていない事:<ul>'+d.missing.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')
 +'<p><small>押すと、基準額・曜日・時間を変えられます。基準額を決めた種類だけが開きます。明るい緑は、今受付中です。</small></p><div class="row fh"><label>1人が1日に出られる回数　<select id="flim">'+(d.limit===null?'<option value="" selected>未設定</option>':'')+[0,1,2,3,5,10,20].concat([0,1,2,3,5,10,20].includes(d.limit)||d.limit===null?[]:[d.limit]).sort((a,b)=>a-b).map(n=>'<option value="'+n+'"'+(n===d.limit?' selected':'')+'>'+(n?n+'回':'決まりなし')+'</option>').join('')+'</select></label></div>'
 +'<div class="tcols">'+sizes.map(n=>'<div><span class="th"><b>'+n+'人卓</b></span>'+d.rows.filter(r=>r.size===n).map(cell).join('')+'<button class="tadd" data-add="'+n+'">＋ 種類を足す</button></div>').join('')+'</div><button id="tpre">大会の決まりの文を見る</button><button id="tstop">人を止める・戻す</button><button id="tback">大会の一覧へ</button>')
 modal.scrollTop=0;$('tback').onclick=()=>{modal.close();tourList()};$('tstop').onclick=()=>stopAdmin({dialog,$,esc,call:b=>adminCall(b,'players'),back:()=>adminTours(d)})()
 $('tpre').onclick=()=>{dialog('<h2>大会の決まり　<small>9人卓の例</small></h2>'+rulesHTML({size:9,limit:d.limit},true)+'<button id="tback">戻る</button>');modal.scrollTop=0;$('tback').onclick=()=>adminTours(d)}
 $('flim').onchange=async()=>{let x=await adminCall({op:'limit',limit:+$('flim').value}).catch(()=>({error:'通信できませんでした。'}));adminTours(x.rows?x:d,x.error)}
 modal.querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>adminForm(d,d.rows.find(x=>x.id===b.dataset.row)))
 modal.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>adminForm(d,{id:null,size:+b.dataset.add,base:null,on:true,days:[0,1,2,3,4,5,6],from:'20:00',to:'24:00'}))
}
function adminForm(d,r){
 let opt=(x,list)=>list.map(t=>'<option'+(t===x?' selected':'')+'>'+t+'</option>').join(''),hrs=Array.from({length:49},(_,i)=>String(i>>1).padStart(2,'0')+':'+(i%2?'30':'00'))
 let man=()=>{let v=$('fbase').value.replace(/[,，\s]/g,'');return v===''?null:Math.round(+v*1e4)},per=()=>+$('fper').value||null,again=x=>adminForm(d,{...r,base:man(),perDay:per(),...x})
 dialog('<h2>'+r.size+'人卓の大会　<small>'+(r.id?'':'新しい種類')+'</small></h2><div class="row fh"><label>賞金の基準額　<input id="fbase" inputmode="numeric" maxlength="7" value="'+(r.base?r.base/1e4:'')+'" placeholder="未設定"> 万チップ</label><label>この大会だけの1日の回数　<select id="fper">'+[0,1,2,3,5].concat(r.perDay&&![1,2,3,5].includes(r.perDay)?[r.perDay]:[]).map(n=>'<option value="'+n+'"'+(n===(r.perDay||0)?' selected':'')+'>'+(n?n+'回':'なし')+'</option>').join('')+'</select></label></div><p id="fspan"><small></small></p><div class="tabs">'+[...WEEK].map((w,i)=>'<button data-day="'+i+'"'+(r.days.includes(i)?' class="on"':'')+'>'+w+'</button>').join('')+'</div>'
 +'<div class="row fh"><label>何時から　<select id="ffrom">'+opt(r.from,hrs.slice(0,-1))+'</select></label><label>何時まで　<select id="fto">'+opt(r.to,hrs.slice(1))+'</select></label><button id="fon">この種類　'+(r.on?'開いている':'お休み')+'</button></div>'
 +(r.waiting?'<p><small>今、'+r.waiting+'人が待っています。基準額を変えるか閉じると、受付をやり直します。</small></p>':'')+'<button id="fok" class="gold">保存する</button><button id="fno">戻る</button>')
 let show=()=>{let b=man();$('fspan').firstChild.textContent=b===null?'空のままなら、この種類は開きません。':b>=d.base.min&&b<=d.base.max&&b%d.base.step===0?'賞金の総額は '+span(b)+'、平均 '+chips(b):'10万単位で、'+chips(d.base.min)+'から'+chips(d.base.max)+'までです。'};show();$('fbase').oninput=show
 modal.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{let x=+b.dataset.day;again({days:r.days.includes(x)?r.days.filter(y=>y!==x):[...r.days,x].sort()})})
 $('ffrom').onchange=()=>{r.from=$('ffrom').value};$('fto').onchange=()=>{r.to=$('fto').value};$('fon').onclick=()=>again({on:!r.on})
 $('fno').onclick=()=>adminTours(d)
 $('fok').onclick=async()=>{let row={id:r.id,size:r.size,base:man(),perDay:per(),on:r.on,days:r.days,from:r.from,to:r.to},x=await adminCall({op:'row',row}).catch(()=>({error:'通信できませんでした。'}));adminTours(x.rows?x:d,x.error)}
}
$('tour').onclick=tourList
const mmss=ms=>{let t=Math.max(0,Math.ceil(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')}
const since=ms=>ms-(Date.now()-tAt)
const blindTxt=l=>fmt(l.sb)+' / '+fmt(l.bb)+'　('+(l.ante?'BBA '+fmt(l.ante):'アンティなし')+')'
const prizeTxt=t=>t.prizes.length===1?'1位の総取り '+chips(t.prizes[0]):t.prizes.map((x,i)=>(i+1)+'位 '+chips(x)).join('　')
function results(t=s.t){
 dialog('<h2>'+(t.over?'最終順位':'順位')+'　'+t.name+'</h2><div id="log"></div>'+(t.canReenter?'<button id="reenter" class="gold">再エントリー(初期点 '+fmt(t.stack||0)+')</button>':'')+(t.over||t.rail?'<button id="exit">ロビーへ</button>':''))
 txt('log',(t.prizes?.length?'賞金の総額 '+chips(t.pool)+(t.spin?'(×'+t.spin.m/10+')':'')+'　'+prizeTxt(t)+(t.trial?'\nお試し用のため、チップは動きません':'')+'\n\n':'')+(t.places.length?t.places.map(p=>p.place+'位　'+p.name+(p.ai?'(AI)':'')+(p.prize?'　+'+chips(p.prize)+'チップ':'')).join('\n'):'まだ敗退者はいません'))
 if($('exit'))$('exit').onclick=leave
 if($('reenter'))$('reenter').onclick=()=>{send('reenter');modal.close()}
}
// 複数卓で敗退して席を離れたとき。順位の一覧と、受付中なら再エントリー
let railed=null,spun=''
function rail(r){
 let first=!railed;railed=r
 txt('status',r.over?'トーナメント終了':r.place+'位で敗退')
 $('actions').hidden=true;$('next').hidden=false;txt('next',r.over?'最終順位を見る':'順位を見る')
 $('next').onclick=()=>results({...r,rail:true,stack:s?.t?.stack})
 if(first||r.over&&!modal.open)results({...r,rail:true,stack:s?.t?.stack})
}
// トーナメントクロック(全画面)。ミニバーをタップで開き、開いている間は毎秒更新する。
function clockView(){
 let t=s.t,f=t.field,me=s.seats.find(p=>p.seat===s.me)
 return '<p class="tc"><b>'+(t.onBreak?'休憩中':'レベル '+t.level)+'</b>　'+(t.paused?'一時停止中':'残り '+mmss(since(t.msLeft)))+'</p>'
 +(t.colorUp?'<p><b>次のレベルでカラーアップ</b>:'+fmt(t.chip)+'点チップを回収します</p>':'')+'<p>現在　'+(t.onBreak?'—':blindTxt(t))+'<br>次　'+(t.next?blindTxt(t.next):'最終レベル')+'<br>次の休憩まで　'+(t.msToBreak==null?'休憩なし':t.onBreak?'休憩中':mmss(since(t.msToBreak)))+'</p>'
 +'<p>残り '+f.left+' / '+f.entries+' 人　・　総チップ '+fmt(f.total)+'<br>平均 '+fmt(f.avg)+'('+f.avgBB+' BB)'
 +(t.tables>1?'<br>卓 '+t.table+' / '+t.tables:t.ft?'<br>ファイナルテーブル':'')+'　・　入賞ライン '+t.itm+'位まで'+(t.official?'':'(名誉のみ)')
 +(t.h4h?'<br><b>ハンドフォーハンド中</b>(全卓のハンドがそろってから配ります。時計は止まり、1ハンドごとに2分進みます)':'')
 +(t.late?'<br>途中参加・再エントリー受付中(レベル '+t.late+(t.lateMode==='break'?' のあとの休憩':'')+' まで)':'')+'</p>'
 +'<p>自分　'+(t.out?t.out+'位で敗退':t.rank+'位　'+fmt(me.cash)+'('+(Math.round(me.cash/t.bb*10)/10)+' BB)')+'</p>'+(t.spin?'<p>賞金の総額 '+chips(t.pool)+'(×'+t.spin.m/10+')'+'　'+prizeTxt(t)+'</p>':'<p><small>このトーナメントに賞金はありません(順位のみ)。</small></p>')
}
// チップレースの結果(カラーアップ)。各席に配られたカードと、新しいチップを受け取った席を見せる。
function race(r){
 let card=c=>'<span class="'+('♥♦'.includes(c[1])?'red':'')+'">'+c.replace('T','10')+'</span>'
 dialog('<h2>チップレース　'+fmt(r.from)+'点チップを回収</h2><p>端数の'+fmt(r.from)+'点チップ1枚につきカードを1枚配り、強いカードの人から'+fmt(r.to)+'点チップを1枚ずつ受け取ります。</p><div id="racelist">'+(r.rows.filter(x=>x.odd).map(x=>'<div class="'+(x.won?'won':'')+'">'+x.name+'　'+x.cards.map(card).join(' ')+'　'+(x.won?'+'+fmt(x.won):'—')+(x.saved?'(1枚を保証)':'')+'</div>').join('')||'<div>端数のチップを持つ人はいませんでした</div>')+'</div>')
}
$('tbar').onclick=()=>{dialog('<h2>トーナメントクロック　'+s.t.name+'</h2><div id="tclock"></div><button id="places">順位を見る</button>');$('tclock').innerHTML=clockView();$('places').onclick=()=>results()}
function join(code=''){
 dialog('<h2>友達の卓に参加</h2><input id="code" maxlength="8" placeholder="8文字の招待コード"><button id="enter" class="gold">参加する</button>')
 $('code').value=code;$('enter').onclick=()=>{let id=$('code').value.trim().toUpperCase();history.replaceState(null,'','/');connect({cmd:'join',id})}
}
$('join').onclick=()=>join()
import { openClub, inviteButtons, installInviteLinks } from './social/panel.mjs'
$('socialHub').onclick=()=>{openClub({join});[...document.querySelectorAll('[data-noir-club]')].pop()?.shadowRoot.querySelector('dialog').addEventListener('close',()=>{loadSocial();loadMe()})}
const canOpenInvite=()=>!s&&!sessionStorage.seat&&!modal.open&&!document.querySelector('[data-noir-club]')?.shadowRoot?.querySelector('dialog[open]')
installInviteLinks(code=>{if(canOpenInvite())join(code)},tag=>{if(canOpenInvite())openClub({join,tag})})
$('invite').onclick=()=>{
 if(s.t?.official){let t=s.t;return dialog('<h2>'+esc(t.name)+'</h2><p>賞金の総額　'+(t.spin?'<b>'+chips(t.spin.total)+'</b>(×'+t.spin.m/10+')　'+prizeTxt(t):span(t.base)+'(始まる時にルーレットで決まります)')+'<br>配り方　'+esc(t.split)+'</p>'+trialTxt(t)+(t.started?'':'<p>'+seatTxt(t)+'。</p>')+'<button id="exit">'+(t.started?'退席する':'やめる')+'</button>'),$('exit').onclick=leave}
 let url=server().http+'/#'+(s.t?.code||s.id)
 dialog('<h2>'+(s.priv?'招待コード　'+(s.t?.code||s.id):'公開マッチ')+'</h2>'+(s.priv?'<canvas id="qr"></canvas><p id="share">'+url+'</p><button id="send" class="gold">招待を送る</button><button id="copy">招待URLをコピー</button>':'<p>同じサーバーでクイック参加を選んだ人と自動でマッチします。</p>')+'<p>'+(s.t?'トーナメント　'+s.t.name+'　・　':'')+(s.t?'エントリー '+s.t.entries+'人':'着席 '+s.seats.length+' / 9')+'　・　初期点 '+fmt(s.t?s.t.stack:2000)+'</p><button id="exit">退席する</button>')
 $('exit').onclick=leave
 if(s.priv){
 QR.toCanvas($('qr'),url)
 inviteButtons($('copy'), s.t?.code||s.id)
 $('send').onclick=async()=>{if(!await shareInvite(url,s.t?.code||s.id))$('copy').click()}
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);txt('copy','コピーしました')}catch{let r=document.createRange();r.selectNodeContents($('share'));getSelection().removeAllRanges();getSelection().addRange(r);txt('copy','選択したURLを長押しでコピー')}}
 }
}
$('history').onclick=()=>{
 dialog('<h2>ハンド履歴</h2><div id="log"></div>')
 txt('log',[(s.phase==='play'?'現在のハンド\n'+s.logs.join('\n'):''),...historyLog].filter(Boolean).join('\n\n')||'まだ記録はありません')
}
$('cam').onclick=()=>{angle=(angle+1)%3;roomAngle(angle);table?.angle?.(angle);$('club').style.scale=[1,1.1,1.04][angle]}
// 操作バー(本人の試作 NOIR9-Actions をもとに)。金額と可否はサーバーの limits、送る命令は今までと同じ fold / call / raise。
// 押したら次の状態が届くまで二度押しできない(サーバーも seq で重複を弾く)。オールインは2回押して確定
let acted=-1,sheetOn=false
const key=(id,label,num)=>{$(id).querySelector('span').innerHTML=esc(label)+(num!=null?' <strong>'+fmt(num)+'</strong>':'')}
const once=f=>()=>{if(!s?.limits||acted===s.seq)return;acted=s.seq;haptic();f()}
$('fold').onclick=once(()=>{sheet(false);send('fold')});$('call').onclick=once(()=>{sheet(false);send('call')})
// 指でチップを掴んで前に置くと、ここに金額が出る。賭けになるのは「決定」(send2)を押した時だけ。戻る・時間切れ・通信が切れた時は、チップが手元に戻る
let placing=null
const mayGrab=()=>!tossed&&!!s?.limits&&socket?.readyState===1&&acted!==s.seq&&s.phase==='play'&&s.turn===s.me&&!stage&&!held&&!geki?.busy&&!modal.open
const back=(keep)=>{if(!placing)return false;placing=null;table?.place?.(null,{keep});return true}
function put(total,exact,pulled){
 let me=s.seats.find(p=>p.seat===s.me),d=decide(s.limits,me?.bet||0,total),{call,min}=s.limits
 if(pulled&&total<(call?(me?.bet||0)+call:min))d=null   // 手前へ引いて足りなくなったら、やめたことにする
 if(!d){let was=placing;back()||table.place(null);if(was||sheetOn)sheet(false);if(!pulled)say('今は上乗せできません');return}
 placing={cmd:d.cmd};table.place(d.amount,{exact:d.amount===total?exact:null});if(d.why)say(d.why+' '+fmt(d.amount)+' に合わせました')
 haptic();sheet(true,d)
}
// ---- 操作2: チップをはじいて賭ける(決まりは flick.mjs、卓の上の動きは geki/three/flickhand.mjs)。設定で選んだ時だけ。選ばなければ、下の関数は何もしない ----
// はじくとチップが飛び、飛んでいる間の少しの時間だけ「取り消す」が出る。その時間が過ぎた時に、初めて送る。
// 番が終わる・状況が変わる・通信が切れると、送らずに手元へ戻す
let tossed=null
const flickOn=()=>!simple&&localStorage.noirTouch==='flick',myP=()=>s?.seats.find(p=>p.seat===s.me)
const mayPlay=()=>!!s?.seats&&!s.limits&&!tossed&&!stage&&!geki?.busy&&!modal.open&&(myP()?.cash||0)>0
function toss(d,exact){
 if(!d||d.need||!mayGrab())return false
 if(d.cmd!=='fold'&&!d.all){placing={cmd:d.cmd};table.place(d.amount,{exact})}
 const t=tossed={d,seq:s.seq,no:s.no,id:s.id};haptic(d.all?'heavy':'light');sheetOn=false;$('sheet').hidden=$('edit').hidden=$('actions').hidden=true
 let u=$('untoss');if(!u){u=document.createElement('button');u.id='untoss';u.type='button';$('game').append(u)}
 const ms=undoTime(d.cmd==='fold'?'fold':d.all?'all':d.cmd,deadline-Date.now());u.hidden=false;u.innerHTML='<b>'+esc(d.label)+'</b><span>取り消す</span><i style="animation-duration:'+ms+'ms"></i>';u.onclick=()=>{if(tossed===t)untoss(true)}
 if(d.cmd==='fold')$('hand').classList.add('flung')
 t.t=setTimeout(()=>{if(tossed!==t)return;tossed=null;untossed()
  if(leaving||!mayGrab()||s.seq!==t.seq||s.no!==t.no||s.id!==t.id)return takeBack()
  acted=s.seq;if(placing)placing.sent=true;if(d.cmd==='raise')send('raise',d.amount);else send(d.cmd);sheet(false);$('actions').hidden=true},ms)
 return true}
function untossed(){const u=$('untoss');if(u)u.hidden=true;$('hand').classList.remove('flung')}
function takeBack(){back();table?.flickUndo?.();$('actions').hidden=!s?.limits||sheetOn}
function untoss(say1){if(!tossed)return;clearTimeout(tossed.t);tossed=null;untossed();takeBack();if(say1)say('取り消しました')}
// 手札をはじいた時。降りる時と、降りないで理由を出す時は true(札は元に戻る)
function flickFold(sw,t,seen){
 if(!mayGrab()||!flicked(sw,t,'fold',innerHeight))return false
 const k=foldPlan(s.limits,seen);if(k==='look')return false
 if(k==='check'){say('チェックできます。降りる時はボタンで');return true}
 return toss({cmd:'fold',label:'フォールド'})}
const flickHands={flick:flickOn,play:mayPlay,plan:(sum,o)=>s?.limits?flickPlan(s.limits,myP()?.bet||0,myP()?.cash||0,sum,o):null,toss,flickFold,hint:t=>say(t)}
const FLICK_HELP='チップをはじく: コール　／　タップで選んではじく: レイズ　／　長押しして投げる: ALL IN　／　手札をはじく: フォールド'
let sayT;function say(t){let e=$('say')||document.createElement('div');e.id='say';e.textContent=t;document.querySelector('main').append(e);{let [x,y]=table.betAt();e.style.left=x+'px';e.style.top=y+'px'}clearTimeout(sayT);sayT=setTimeout(()=>e.remove(),2200)}
// コールの分を前に置いた時の確かめ。金額は決まっているので、つまみは出さない
function callBar(amount){
 let me=s.seats.find(p=>p.seat===s.me),more=amount-(me?.bet||0),until=performance.now()+300,all=more===me.cash
 sheetOn=true;$('sheet').hidden=true;$('edit').hidden=false;$('actions').hidden=true
 $('now').innerHTML='<span class="sum">追加 '+fmt(more)+'<br>残り '+fmt(me.cash-more)+'</span><small id="nowrem"></small>';$('now').className='sum';tick()
 $('send2').className='key '+(all?'danger':'gold');key('send2',(all?'オールインでコール':'コール')+'　'+fmt(more))
 $('send2').onclick=()=>{if(performance.now()<until||!s?.limits||acted===s.seq||!placing)return;acted=s.seq;haptic();placing.sent=true;send('call');sheet(false);$('actions').hidden=true}
}
function sheet(on,start){
 if(on&&start?.cmd==='call')return callBar(start.amount)
 if(!on&&!placing?.sent)back()
 sheetOn=on;$('sheet').classList.toggle('placed',!!(on&&placing));$('sheet').hidden=$('edit').hidden=!on;$('actions').hidden=on||!s?.limits
 if(!on&&$('now').className==='sum'){$('now').className=s?.limits?'mine':'';txt('now',s?.limits?'あなたの番':'')}
 if(!on||!s?.limits)return
 let {min,max,call}=s.limits,me=s.seats.find(p=>p.seat===s.me),posted=me?.bet||0,bb=s.t?.bb||20,step=Math.max(1,Math.round(bb/2)),pre=!s.board.length,high=posted+call
 let act=call?'レイズ':'ベット',amount=min,armed=false,until=performance.now()+300
 const clamp=n=>Math.max(min,Math.min(max,Math.round(n)))
 // プリフロップは今の賭け額(BB以上)の倍、フロップ以降はポットに対する割合。届かない額や持ち点を超える額は押せない
 let base=Math.max(bb,high),pot=(s.pot||0)+call
 let choices=pre?[['2×',2*base],['2.5×',2.5*base],['3×',3*base]]:[['33%',high+pot*.33],['50%',high+pot*.5],['75%',high+pot*.75],['POT',high+pot]]
 choices.push(['ALL IN',max])
 let box=$('presets');box.innerHTML=''
 for(let [label,cost] of choices){let b=document.createElement('button');cost=Math.round(cost);b.textContent=label;b.dataset.cost=cost;b.disabled=label!=='ALL IN'&&(cost<min||cost>max);b.onclick=()=>update(Math.min(cost,max));box.append(b)}
 let r=$('slide');r.disabled=max===min
 function update(n,drag){
  amount=clamp(n);armed=false;if(placing&&!placing.sent&&table.placed?.()!==amount){placing.cmd='raise';table.place(amount)}   // 置いたあとに金額を変えたら、前のチップも同じ額にする
  txt('amt',fmt(amount));txt('sum','追加 '+fmt(amount-posted)+'　／　残り '+fmt(max-amount));$('now').innerHTML='<span class="sum">追加 '+fmt(amount-posted)+'<br>残り '+fmt(max-amount)+'</span><small id="nowrem"></small>';$('now').className='sum';tick()
  if(!drag)r.value=max===min?1000:1000*Math.sqrt((amount-min)/(max-min))
  r.style.setProperty('--pos',r.value/10+'%')
  $('minus').disabled=amount===min;$('plus').disabled=amount===max
  box.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',!b.disabled&&+b.dataset.cost===amount))
  $('send2').className='key '+(amount===max?'danger':'gold');key('send2',(amount===max?'オールイン':act)+'　'+fmt(amount))
 }
 r.oninput=()=>update(+r.value===1000?max:Math.min(max-1,min+Math.round((max-min)*(r.value/1000)**2/step)*step),true)
 $('minus').onclick=()=>update(amount-step);$('plus').onclick=()=>update(amount+step)
 $('send2').onclick=()=>{
  if(performance.now()<until||!s?.limits||acted===s.seq)return
  if(amount===max&&!armed){armed=true;key('send2','全額を確定　'+fmt(max));until=performance.now()+350;haptic();return}
  acted=s.seq;haptic(amount===max?'heavy':'light');if(placing)placing.sent=true;send('raise',amount);sheet(false);$('actions').hidden=true
 }
 update(start?start.amount:pre?Math.max(min,2.5*base):Math.max(min,high+pot*.5))
}
$('raise').onclick=()=>{if(s?.limits&&acted!==s.seq){table?.flickReset?.();sheet(true)}}
if($('allin'))$('allin').onclick=()=>{if(!s?.limits||acted===s.seq)return;if(s.limits.can)sheet(true,{cmd:'raise',amount:s.limits.max});else{acted=s.seq;haptic('heavy');sheet(false);send('call')}}
$('back2').onclick=()=>sheet(false)
addEventListener('keydown',e=>{if(e.key==='Escape'&&sheetOn)sheet(false)})
// オールインのあと、残りの場札を1枚ずつ見せる(手札を先に公開)。最後の1枚は、逆転の目があるときだけゆっくりめくる。
// 場札が出そろうまで勝者・精算・チップの移動は見せない。途中で届いた状態は最後にまとめて描く。
// どの見せ方でも(激アツ版・今までの演出・ひかえめ・画質「低」・シンプル・飛ばした時)、勝者・役名・受取・持ちチップ・見込み100%・次のハンドまでの秒数は、
// 場の札が全部開いてから出す。札が開いたかは table.open() で確かめる(試験は work/leaktest.mjs)
let held=null,heldT=0
const openIn=()=>simple?0:Math.max(0,table?.open?.()??0)
function dropStage(){if(stage){stage.stop=true;stage=null;document.querySelector('main').classList.remove('sd-dim','sd-hit');muffle(false)}clearTimeout(heldT);held=null;geki?.skip()}
function hold(v,ms){held=v;clearTimeout(heldT);heldT=setTimeout(()=>{let x=held;held=null;if(x&&!leaving)receive(x)},ms)}   // 次のハンドを少しだけ待たせる
// 決着を画面に出す。演出の間に次のハンドが届いていたら、結果を1.5秒見せてから進む
function settleNow(me,shown){if(stage!==me)return;stage=null;let e=me.end,p=me.pending;e.shown=shown;draw(e);if(p!==e)hold(p,1500)}
// 演出の時計。描画が遅れても、演出と結果の順番が入れ替わらないように、1コマで進むのは最大0.25秒(work/geki と同じ)
function runStage(me,d,clock){let last=performance.now(),tick=()=>{if(me.stop)return;let now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now
 if(me.wait&&!openIn()){let f=me.wait;me.wait=null;f()}   // 出した札は次のコマから数えられるので、進める前に確かめる
 let c=clock?.();if(c!=null)dt=Math.max(0,c-d.elapsed)
 if(!(me.wait&&me.last))d.update(dt)
 if(d.running)requestAnimationFrame(tick)};d.start();requestAnimationFrame(tick)}
// 残りの札をすぐ配り、全部開いたら決着だけを出す(飛ばした時、次のハンドが早く届いた時、演出を切っている時)
function finishStage(me,base,shown=true){if(me.quick||stage!==me)return;me.quick=me.stop=true;let M=document.querySelector('main');M.classList.remove('sd-dim','sd-hit');muffle(false);$('telop')?.remove();table?.cine?.(null)
 let seen=s.seen||s.board,go=()=>stage===me&&(openIn()?setTimeout(go,50):settleNow(me,shown));draw({...base,board:me.end.board,seen});setTimeout(go,60)}
function receive(v){
 v.at??=Date.now()
 if(held){held=v;return}
 if(stage){stage.pending=v;if(v.no===stage.end.no&&v.id===stage.end.id&&v.phase==='end')stage.end=v;else stage.finish?.();return}
 // 勝ちの演出の残りは最後まで見せる(大きい役で、次のハンドが先に届いた時だけ。長くて1.6秒)
 if(s&&geki?.busy&&s.phase==='end'&&v.id===s.id&&v.no!==s.no){hold(v,1600);return}
 let old=s,live=v.seats.filter(p=>p.active&&!p.fold&&p.cards)
 if(!old||v.phase!=='end'||old.phase!=='play'||v.no!==old.no||v.id!==old.id||old.board.length>=5||v.board.length<5||live.length<2)return draw(v)
 let base={...old,limits:null,runout:true,turn:-1,ms:0,seats:old.seats.map(p=>{let q=v.seats.find(x=>x.seat===p.seat);return {...p,cards:!p.fold&&q?.cards?q.cards:p.cards}})}
 let steps=[],n=old.board.length,t=0,peel=on('peel')&&riverMatters(live.map(p=>p.cards),v.board.slice(0,4))
 steps.push([0,{...base,board:old.board}]);t=650
 if(n<3){steps.push([t,{...base,board:v.board.slice(0,3)}]);t+=700}
 if(n<4){steps.push([t,{...base,board:v.board.slice(0,4)}]);t+=700}
 if(peel){steps.push([t,{...base,board:v.board.slice(0,4),squeeze:true}]);t+=500}
 steps.push([t,{...base,board:v.board,peeled:peel}]);t+=peel?1600:600
 let me={pending:v,end:v};stage=me;me.finish=()=>finishStage(me,base);me.skip=()=>me.finish()
 if(!on('allin')){finishStage(me,base,false);return}
 if(hot()&&on('allin')){gekiShowdown(hot(),me,old,v,base,live,peel);return}
 if(!simple&&on('allin')){showdown(me,old,v,base,live,peel);return}
 $('club').animate([{filter:'brightness(1)'},{filter:'brightness(.55)'},{filter:'brightness(1)'}],650)
 for(let [at,st] of steps)setTimeout(()=>{if(stage===me&&!me.stop)draw({...st,seen:st.board.length>4?v.board.slice(0,4):null})},at)
 setTimeout(()=>{if(!me.stop)settleNow(me)},t)
}
// 「激アツ」版の演出(work/geki)。3Dの卓で、シンプルモードでも画質「低」でもない時だけ使う。それ以外は今までの演出
let geki=null
const hot=()=>geki?.ok&&!simple&&table?.spot?.(4)?geki:null
function gekiSetup(){if(geki||!table?.fx)return;try{table.fx(t=>window.__geki=geki=new Geki(t,document.querySelector('main'),{soft:()=>!!opts.soft||matchMedia('(prefers-reduced-motion: reduce)').matches}))}catch(e){geki=null}}
// 自分が勝ったときの演出。役の5枚・役名・受け取った枚数を渡す
function gekiWin(v,g=hot()){
 let me=v.seats.find(p=>p.seat===v.me);if(!g||!me?.won||!potResults(v).some(w=>w.seats.some(p=>p.seat===v.me)))return false
 let role=me.rank||'';g.win({tier:role?tierOf(role):0,role,amount:me.won,five:role&&me.cards?best5([...me.cards,...v.board]):[]});return true}
// オールインの決着。最後の1枚で勝ち負けが変わるときは、見込みで色が上がる「最後の1枚」を入れる
function gekiShowdown(g,me,old,v,base,live,peel){
 let hidden={...base,seats:old.seats.map(p=>({...p}))},n=old.board.length,hands=live.map(p=>p.cards),seats=live.map(p=>p.seat),M=document.querySelector('main'),B=v.board
 let node=seat=>seat===s.me?$('mywho'):$('seats').children[((seat-s.me+9)%9)-1]
 let eq=board=>{let e=equity(hands,board);seats.forEach((st,i)=>{let o=node(st);if(!o)return;let b=o.querySelector('.eq')||o.appendChild(document.createElement('i'));b.className='eq'+(e[i]>=50?' lead':'');b.style.setProperty('--p',e[i]+'%');b.textContent=e[i]+'%'})}
 let step=board=>showBoard(me,base,board,eq)
 let gs=potResults(v),mi=seats.indexOf(v.me),my=v.seats.find(p=>p.seat===v.me),mine=mi>=0&&gs.some(x=>x.seats.some(p=>p.seat===v.me)),role=mine&&my.rank||'',tier=tierOf(role),five=mine?best5([...my.cards,...B]):[]
 // 自分が入っていないハンドでは、いちばん有利な人の見込みを使う
 let e4=peel?equity(hands,B.slice(0,4)):null,T=timeline({n,reach:peel,mine,tier}),list=[[0,'DECLARE',''],[T.hand,'HAND',''],[T.board,'BOARD',''],...(n<3?[[T.turn,'TURN','']]:[]),...(peel?[[T.reach,'REACH','']]:[]),[T.river,'RIVER',''],[T.decide,'DECIDE',''],[T.pot,'POT',''],[T.end,'END','']]
 let d=new ShowdownDirector(phase=>{
  if(phase==='DECLARE'){draw(hidden);M.classList.add('sd-dim');muffle(true);sfxAt('all-in',0,.55);g.allin()}
  if(phase==='HAND')step(old.board)
  if(phase==='BOARD'&&n<4)step(B.slice(0,n<3?3:4))
  if(phase==='TURN')step(B.slice(0,4))
  if(phase==='REACH')g.reach({river:B[4],spot:table.spot(4),eq:mi>=0?e4[mi]:Math.max(...e4),win:mine,tier,role,amount:mine?my.won:0,five})
  if(phase==='RIVER'){step(B);me.last=true}
  if(phase==='DECIDE'){M.classList.remove('sd-dim');muffle(false)
   if(mine){if(!peel)gekiWin(v,g)}
   else{for(let w of gs[0]?.seats||[]){let i=seats.indexOf(w.seat);if(i<0)continue;let f=new Set(best5([...hands[i],...B]))
    for(let e of document.querySelectorAll('#board .card,.mini span'))if(f.has(e.dataset.card)&&(e.closest('#board')||node(w.seat)?.contains(e)))e.classList.add('win5')}
    telop(gs)}}
  if(phase==='POT')settleNow(me,true)
  if(phase==='END')M.classList.remove('sd-dim'),document.querySelectorAll('.win5').forEach(e=>e.classList.remove('win5'))
 },list)
 me.finish=()=>{g.skip();finishStage(me,base)};me.skip=me.finish   // 残りを飛ばして、決着だけを出す
 runStage(me,d,()=>g.kind==='reach'&&g.dir.run?T.reach+g.dir.run.t:null)   // 最後の1枚の間は、演出の時計にそのまま合わせる
}
// 勝った役の帯。見出し(SPLIT POT、MAIN POT など)と役の名前は英語、人の名前はそのまま
function telop(gs){
 let tl=document.createElement('div'),lines=winnersTelop(gs);tl.id='telop';tl.className=lines.length>1?'multi':''
 for(let l of lines){let r=document.createElement('p');for(let [k,t] of [['small',l.pot],['span',l.who],['b',l.text]])if(t){let e=document.createElement(k);e.textContent=t;r.append(e)}tl.append(r)}
 document.querySelector('main').append(tl);setTimeout(()=>tl.remove(),3300)
}
// 画面を押すと演出を飛ばす(ボタンはそのまま使える)
document.querySelector('main').addEventListener('pointerdown',e=>{if(e.target.closest('button,a,input,dialog,#hand,#actions,#top'))return;if(stage?.skip)stage.skip();else if(geki?.busy)geki.skip()},{passive:true})
// オールインとショーダウン(本人の設計書と試作 ShowdownDirector の時間表、約8.5秒)
// 0 減光・スポット・ローアングル・BGMをこもらせる → 1.2 手札を開いて勝率 → 2.5 卓へ寄って残りの場札 → 4.2 リバー(逆転の目があればゆっくり)
// → 4.75 一瞬止める → 5 照明を戻し役名と5枚の金縁 → 6.5 ポットを勝者へ → 8.5 元に戻す
function showdown(me,old,v,base,live,peel){
 let hidden={...base,seats:old.seats.map(p=>({...p}))},n=old.board.length,hands=live.map(p=>p.cards),seats=live.map(p=>p.seat),M=document.querySelector('main')
 let node=seat=>seat===s.me?$('mywho'):$('seats').children[((seat-s.me+9)%9)-1]
 let eq=board=>{let e=equity(hands,board);seats.forEach((st,i)=>{let o=node(st);if(!o)return;let b=o.querySelector('.eq')||o.appendChild(document.createElement('i'));b.className='eq'+(e[i]>=50?' lead':'');b.style.setProperty('--p',e[i]+'%');b.textContent=e[i]+'%'})}
 let step=(board,extra)=>showBoard(me,base,board,eq,extra),at=(ms,fn)=>later.push([d.elapsed+ms/1000,fn]),later=[]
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
   // 引き分けとサイドポットの勝者も全員分。手札の金縁は勝者それぞれ、場札の金縁はメインポットの勝者の5枚
   let gs=potResults(v),shownWin=false
   gs.forEach((g,gi)=>{for(let w of g.seats){let wi=seats.indexOf(w.seat);if(wi<0)continue
    let five=new Set(best5([...hands[wi],...v.board]));shownWin=true
    for(let e of document.querySelectorAll('#board .card,#hand .card,.mini span'))if(five.has(e.dataset.card)&&(e.closest('#board')?gi===0:e.closest(w.seat===s.me?'#hand':'.mini')&&(w.seat===s.me||node(w.seat)?.contains(e))))e.classList.add('win5')}})
   if(shownWin)telop(gs)}
  if(phase==='POT_COLLECT'){table?.cine?.(null);settleNow(me)}
  if(phase==='END'){M.classList.remove('sd-dim','sd-hit');document.querySelectorAll('.win5').forEach(e=>e.classList.remove('win5'))}
 })
 // リバーは4.2秒で出す(逆転の目があれば試作どおり少し前から絞る)
 at(4200,()=>{step(v.board,{peeled:peel});me.last=true})
 runStage(me,d,()=>{later=later.filter(([t,f])=>d.elapsed<t||(f(),false));return null})
}
// 途中の場札を出す。勝率と自分の役は、出した札が開いてから書きかえる
function showBoard(me,base,board,eq,extra={}){
 let seen=s.seen||s.board
 draw({...base,board,seen,...extra});if(me.eq)eq(me.eq)
 me.wait=()=>{me.eq=board;eq(board);s.seen=null;rankText(s)}
}
const myRank=v=>{let me=v.seats.find(p=>p.seat===v.me),b=v.seen||v.board;return me?.cards&&b.length>=3&&!me.fold?score([...me.cards,...b]).name:''}
function rankText(v){txt('status',[v.status,myRank(v)].filter(Boolean).join('　・　'))}
const coords=[[],[13,72],[13,62],[13,25],[37,18],[63,18],[87,25],[87,62],[87,72]]
// 卓の上の短い言葉。CALL などを日本語にし、直前の動きを1つだけ取り出す
const ACT_JP={CALL:'コール',RAISE:'レイズ',BET:'ベット','ALL IN':'オールイン',CHECK:'チェック',FOLD:'フォールド',ANTE:'アンティ'}
const club3d=()=>!simple&&!!document.querySelector('main.club')
function lastAct(v){for(let i=(v.logs||[]).length-1;i>=0;i--){let l=v.logs[i];if(l.startsWith('──'))return '';let [n,rest]=l.split('　');if(!rest)continue;let m=rest.match(/^(CALL|RAISE|BET|ALL IN|ANTE)\s*(\d+)?/);return n+' '+(m?ACT_JP[m[1]]+(m[2]?' '+fmt(+m[2]):''):rest)}return ''}
// 3Dの卓では、頭の上の名札とポットの字を卓から外し、左下の一覧と右上の小さな板にまとめる(卓の上は札とチップと人だけ)
const cardImg=c=>'<img alt="" src="art/cards/'+(c?c[0]+({'♠':'s','♥':'h','♦':'d','♣':'c'})[c[1]]:localStorage.noirBack==='green'?'back-green':'back')+'.webp">'
function roster(v,masks,end,wins){
 let g=$('game'),r=$('roster'),m=$('minib')
 if(!r){r=document.createElement('div');r.id='roster';g.append(r)}
 if(!m){m=document.createElement('div');m.id='minib';g.append(m)}
 let rows=[]
 for(let i=1;i<9;i++){let p=v.seats.find(q=>q.seat===(i+v.me)%9);if(!p)continue
  let on=p.seat===v.turn&&v.phase==='play',off=p.fold||!p.online||!p.active
  let note=p.out?(p.out===1?'優勝':p.out+'位'):!p.online?'離席':!p.active?'待機':end&&p.won?'+'+fmt(p.won):p.fold?'フォールド':p.bet?fmt(p.bet)+(ACT_JP[p.label]?' '+ACT_JP[p.label]:''):ACT_JP[p.label]||''
  rows.push('<div class="r'+(on?' on':off?' off':'')+'">'+bubble(p.emote)+'<i class="m" style="background-image:url(art/home/lg-mask-'+(masks.get(p.seat)?.mask||'horse')+'.webp)"></i><span class="nm">'+esc(p.name)+(p.bot||p.ai?' <em class="ai">AI</em>':'')+(v.button===p.seat?' <u>D</u>':'')+'</span><b>'+fmt(p.cash)+'</b><small>'+(note?esc(note):'')+'</small>'+(on?'<i class="tm" style="animation-duration:'+Math.max(0,v.ms|0)+'ms"></i>':'')+'</div>')}
 r.innerHTML=rows.join('')
 let b=v.board||[],role=wins?.[0]?.seats?.[0]?.rank
 let line=end&&wins?.length?(role?role+'　':'')+winnersText(wins):v.no&&v.phase==='play'?lastAct(v):''
 m.innerHTML='<div class="cs">'+Array.from({length:5},(_,i)=>cardImg(b[i])).join('')+'</div><div class="pt"><small>'+(v.no?['PRE-FLOP','','','FLOP','TURN','RIVER'][b.length]:'')+'</small>ポット <b>'+fmt(v.pot)+'</b></div>'+(line?'<div class="la">'+esc(line)+'</div>':'')
}
function draw(v){
 let old=s;s=v;if(old&&(v.no!==old.no||v.id!==old.id))geki?.skip();if(!geki?.busy)try{fromMulti(old,v,seat=>table?.handLag?.(seat),()=>table?.taps?.())}catch{};tAt=Date.now();react(Math.sin((v.turn-v.me)*Math.PI*2/9));deadline=(v.at||Date.now())+v.ms;show('game')
 if(!old){let a=frameArt(),b=$('avatar').parentElement,r=b.querySelector('.ring');r?.remove();if(a){r=new Image();r.className='ring';r.alt='';r.src=a;$('avatar').after(r)}}   // 自分の丸い絵の枠
 if(!old||v.no!==old.no||v.seq!==old.seq){if(v.limits&&!old?.limits&&!modal.classList.contains('side'))modal.close();stop();clearTimeout(fxTimer)}
 if(!table)try{table=setup($('table'))}catch{$('table').className='felt';table={}}
 gekiSetup();table.grab?.({...flickHands,may:mayGrab,put,fold:()=>{if(!mayGrab())return false;$('fold').click();return true}})
 // 自分の番が終わった・状況が変わった: 置きかけのチップは、届いた状態の並びに合わせる(勝手に賭けにはしない)
 let moved=!v.limits||old?.seq!==v.seq||old?.no!==v.no||old?.id!==v.id,undo=placing&&moved;if(moved&&tossed){clearTimeout(tossed.t);tossed=null;untossed();table.flickUndo?.()}if(undo)back(true);else if(moved)table.place?.(null)
 table.flickState?.(v)
 let me=v.seats.find(p=>p.seat===v.me),mine=!!v.limits,end=v.phase==='end',fresh=old?.no!==v.no||old?.id!==v.id,newEnd=end&&(fresh||old.phase!=='end'),turn=v.seats.find(p=>p.seat===v.turn)
 let wins=potResults(v),winner=wins[0]?.seats[0]
 $('seats').replaceChildren()
 const seatMasks=masksOf(v)
 for(let i=1;i<9;i++){
 let [x,y]=coords[i],p=v.seats.find(p=>p.seat===(i+v.me)%9),o=document.createElement('div')
 o.className='seat '+(!p?'blank':p.seat===v.turn?'on':p.fold||!p.online?'off':'')
 o.style.left=x+'%';o.style.top=y+'%';o.dataset.p=i
 if(!p){o.textContent='—';if(v.spots&&!v.spots.includes((i+v.me)%9))o.style.visibility='hidden'}
 else{
 let h=p.active&&!p.fold?'<div class="mini">'+(p.cards?p.cards.map(c=>'<span data-card="'+c+'" class="'+('♥♦'.includes(c[1])?'red':'')+'">'+c.replace('T','10')+'</span>').join(''):'<span class="hide">♠</span><span class="hide">♠</span>')+'</div>':''
 // 装備の飾り: アイコンフレームの色(枠)と、枠を着けた人の丸い絵、ネームプレートの色、称号、エモートの吹き出し
 if(p.deco?.frame)o.style.borderColor=p.deco.frame;if(p.deco?.plate?.[0])o.style.background=p.deco.plate[0]+'f2';if(p.deco?.plate?.[1])o.style.color=p.deco.plate[1]
 if(p.deco?.title)o.title=p.deco.title;o.classList.add('framed')
 o.innerHTML=bubble(p.emote)+h+(v.button===p.seat?'Ⓓ ':'')+(p.deco?.ring?ringed(p):'<span class="pf"><i style="background-image:url(art/home/lg-mask-'+(seatMasks.get(p.seat)?.mask||'horse')+'.webp)"></i></span>')+'<span class="nm">'+esc(p.name)+'</span>'+(p.bot||p.ai?'<i class="aitag" title="AIのプレイヤー">AI</i>':'')+(p.deco?.title?'<small class="ttl">'+esc(p.deco.title)+'</small>':'')+'<b>'+fmt(p.cash)+'</b><em>'+(p.out?(p.out===1?'優勝':p.out+'位'):!p.online?'離席':!p.active?'待機':end&&p.won?'+'+fmt(p.won):p.label+(p.bet&&!p.fold?' '+p.bet:''))+'</em>'
 }
 $('seats').append(o)
 }
 if(club3d())roster(v,seatMasks,end,wins);else{$('roster')?.remove();$('minib')?.remove()}
 if(fresh||old.board.length!==s.board.length)faces($('board'),Array.from({length:5},(_,i)=>v.board[i]),fresh?0:old.board.length,v.peeled?4:-1)
 if(!v.runout)$('mywho').querySelector('.eq')?.remove()
 if(fresh)faces($('hand'),me.cards||[],0)
 // 自分が降りたら、手札も捨て札置き場へ滑らせる(3Dの卓だけ。それ以外は今までどおり手元に残す)
 else if(me.fold&&!old.seats.find(p=>p.seat===v.me)?.fold&&!simple&&document.querySelector('main').classList.contains('club'))$('hand').replaceChildren()
 // 席ごとの残高と今回の拠出を卓へ渡す(残高だけが変わる再参加・離席も拾う)
 let chipKey=v.phase+v.pot+v.seats.map(p=>p.seat+':'+p.cash+':'+p.bet+':'+p.fold).join()
 if(!old||fresh||old.chipKey!==chipKey||newEnd||undo)table.update?.({multi:true,no:v.no,me:v.me,button:v.button,seats:v.seats,pot:v.pot,phase:v.phase},on('chips')?1:0)
 if(old&&!fresh)table.checked?.(checked(old,v))
 // 相手の番には、その席の方へカメラを少しだけ寄せる(シンプルモードでは動かさない)
 table.focus?.(!simple&&v.phase==='play'&&v.turn>=0&&v.turn!==v.me?v.turn:null)
 v.chipKey=chipKey
 $('pot').innerHTML='<small>POT</small>'+fmt(v.pot)
 txt('street',v.no?['PRE-FLOP','','','FLOP','TURN','RIVER'][v.board.length]:'NO LIMIT  •  HOLD’EM')
 $('mybub').innerHTML=bubble(me.emote)
 $('hero').innerHTML=bubble(me.emote)+'<small>'+(v.button===v.me?'Ⓓ ':'')+me.name+'（自分）</small>'+fmt(me.cash)
 txt('round','HAND '+String(s.no).padStart(2,'0'));txt('mode',v.t?(v.t.ranked?'レート戦 5人勝負':v.t.tables>1?'卓'+v.t.table+'/'+v.t.tables:'TOURNEY'):(v.mode==='bot'?'BOT戦':v.mode==='human'?'人だけの卓':s.priv?'招待卓':'公開卓')+'  '+s.seats.length+'/9')
 let t=v.t;$('tbar').hidden=!t?.started
 txt('blinds',t?.started?(t.onBreak?'休憩中':'Lv'+t.level+'　'+fmt(t.sb)+'/'+fmt(t.bb)+(t.ante?'/'+fmt(t.ante):'')):t?.ranked?'5人勝負・参加無料':t?'開始前':'BLINDS　10 / 20')
 if(t?.spin&&spun!==t.code){spun=t.code;showSpin(document.querySelector('main'),t,{simple,play:(n,d,g,k)=>sfxAt(n,d,g,0,k)})}
 if(fresh&&v.phase==='play'&&dayGot.length)setTimeout(()=>{if(s?.phase==='play'||s?.phase==='wait')dailyBand()},t?.started&&old?.t?.level&&t.level>old.t.level?2700:600)
 // レベルアップの帯(上から2秒)とチャイム。休憩明けも同じ。シンプルモードでは帯だけ
 if(t?.started&&old?.t?.level&&t.level>old.t.level&&!t.onBreak){levelUp(t);if(!simple)[523,659,784].forEach((n,i)=>note(n,i*.1,.35))}
 let status=t?.out?(t.out===1?'優勝':t.out+'位で敗退'):t?.ranked&&!t.started?'5人揃うか15秒後に開始します（現在 '+t.entries+'/5人）':t&&!t.started?'開始を待っています':t?.onBreak&&!me.active?'休憩中':!me.active?'次のハンドから参加':me.fold?'フォールド':me.label==='ALL IN'?'オールイン':mine?'あなたの番':turn?turn.name+' の番':''
 let rank=myRank(v)
 txt('status',end?(me.won?'受取 '+fmt(me.won)+'　':'')+(rank||status):[status,rank].filter(Boolean).join('　・　'));v.status=status
 txt('now',end?(me.won?'受取 '+fmt(me.won):rank||status):status);$('now').className=mine?'mine':''
 $('game').classList.toggle('myturn',!!mine&&!end)
 txt('myname',me.name+'（自分）');txt('mycash',fmt(me.cash));$('dealer').hidden=v.button!==v.me
 if(!mine||old?.seq!==v.seq||old?.no!==v.no)sheet(false)
 $('actions').hidden=!mine||sheetOn||!!tossed;$('next').hidden=mine
 if(mine){
 key('call',v.limits.call?'コール':'チェック',v.limits.call||null);$('raise').disabled=!v.limits.can;key('raise',v.limits.min===v.limits.max?'オールイン':v.limits.call?'レイズ':'ベット');if($('allin'))$('allin').disabled=!v.limits.can&&!(v.limits.call&&v.limits.call>=me.cash)
 if(old?.turn!==v.me){note(784);if(flickOn()&&+(localStorage.noirFlickTip||0)<2){localStorage.noirFlickTip=+(localStorage.noirFlickTip||0)+1;band(FLICK_HELP.split('　／　').map(esc).join('<br>'))}}
 }
 let buy=!t&&me.cash===0&&(end||!me.active)
 if(t&&!t.started){
 let n=t.entries,go=t.host&&n>=2
 txt('next',t.official?'やめる':go?'トーナメントを開始する('+n+'人)':t.host?'参加者を待っています　・　招待する':'主催者の開始を待っています　・　招待する')
 $('next').onclick=t.official?leave:go?()=>send('start'):$('invite').onclick
 }else if(t?.canReenter&&!me.active){txt('next','再エントリー(初期点 '+fmt(t.stack)+')');$('next').onclick=()=>send('reenter')}
 else if(t?.over||t?.out&&!me.active){txt('next',t.over?'最終順位を見る':'順位を見る');$('next').onclick=()=>results()}
 else{
 txt('next',buy?'2,000点で再参加':end?'結果を見る':!me.active&&s.priv&&!t?'友達を招待する':v.phase==='wait'?'マッチング中　・　退席':'ハンド履歴')
 $('next').onclick=buy?()=>send('buy'):end?$('history').onclick:!me.active&&s.priv&&!t?$('invite').onclick:v.phase==='wait'?leave:$('history').onclick
 }
 if(club3d()&&!mine&&$('next').textContent==='ハンド履歴')$('next').hidden=true   // 3Dの卓では、履歴は ☰ から。下の帯に大きなボタンを出さない
 // 卓の移動とファイナルテーブルの知らせ
 if(t?.moved!=null&&old?.t?.moved==null&&old)txt('street',t.moved?'卓'+t.moved+'に移動しました':'ファイナルテーブル')
 if(t?.ft&&old?.t&&!old.t.ft)dialog('<h2>ファイナルテーブル</h2><p>残り '+t.field.left+' 人の席を抽選し直しました。</p>')
 if(t?.over&&!old?.t?.over)results()
 else if(t?.race&&t.race.level===t.level&&raceSeen!==t.race.level&&!fresh){raceSeen=t.race.level;if(old)race(t.race)}
 let role=winner?.rank
 $('banner').innerHTML='<b>'+(v.runout?(v.squeeze?'RIVER…':'ALL IN'):end?((role==='ロイヤルフラッシュ'?'♛ ':'')+(role?(wins[0].tie?'引き分け　':'')+role:'フォールド決着')):t?.over?'TOURNAMENT OVER':t?.onBreak?'BREAK':v.phase==='wait'?(t&&!t.started?'TOURNAMENT':'WAITING FOR PLAYERS'):turn?turn.name+' の番':'')+'</b><span id="time"></span>'
 $('banner').classList.toggle('mine',!!mine&&!end&&!v.runout)   // 自分の番は下の帯に出すので、ここには出さない
 // プロ中継風ライブ・アクション履歴 HUD (最新 3 手 + ストリート表示。シンプルモードでは非表示)
 {let feed=$('noir-feed');if(!feed){feed=document.createElement('div');feed.id='noir-feed';feed.style.cssText='position:absolute;z-index:18;left:max(12px,env(safe-area-inset-left));top:max(76px,calc(env(safe-area-inset-top) + 66px));max-width:min(220px,42vw);pointer-events:none;font:500 11px/1.45 var(--n-ja,sans-serif);color:rgba(255,248,232,.86);background:rgba(10,12,15,.52);backdrop-filter:blur(6px);border:1px solid rgba(212,175,98,.24);border-radius:8px;padding:6px 9px;transition:opacity .25s';$('game').append(feed)}
 let logs=v.logs?.slice(-3)||[],st=end?'SHOWDOWN':v.board?.length===5?'RIVER':v.board?.length===4?'TURN':v.board?.length===3?'FLOP':'PREFLOP'
 feed.hidden=simple||!logs.length||v.phase==='wait'||end
 if(!feed.hidden)feed.innerHTML='<div style="font:700 10px/1.2 Georgia,serif;letter-spacing:.12em;color:#e6c273;margin-bottom:3px">'+st+' · HAND #'+v.no+'</div>'+logs.map((l,i)=>'<div style="opacity:'+(i===logs.length-1?1:.62)+';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(l)+'</div>').join('')}
 // 練習モードの目安(AIが同じ場面でどうするか)。対人戦ではサーバーが送らない
 if(mine&&t?.guide&&opts.guide!==false){let g=t.guide,pc=x=>Math.round(x*100)+'%';txt('street','目安: '+g.action+'　勝率 約'+pc(g.eq)+(g.need?'　必要 '+pc(g.need)+(g.bf>1.05?'(チップだけなら '+pc(g.chip)+'、BF '+g.bf.toFixed(2)+')':''):''))}
 if(end&&wins.length)txt('street',winnersText(wins))
 $('street').classList.toggle('note',/^(卓|ファイナル|目安)/.test($('street').textContent))   // 3Dの卓では段階の字は右上の板に出すので、知らせと練習の目安だけ卓の上に残す
 tick()
 if(fresh&&me.cards&&!end&&on('cutin')){
 let [a,b]=me.cards,title=a[0]===b[0]?({A:'POCKET ACES',K:'POCKET KINGS',Q:'POCKET QUEENS'})[a[0]]:a[1]===b[1]&&[a[0],b[0]].sort().join('')==='AK'?'BIG SLICK':null
 if(title){$('banner').firstChild.textContent=title;$('hand').animate([{filter:'none'},{filter:'drop-shadow(0 0 14px gold)',scale:1.08},{filter:'none'}],1900);[392,494,587,784].forEach((n,i)=>note(n,i*.12,.55))}
 }
 if(newEnd){
 if(me.won&&!simple&&wins.some(w=>w.seats.some(p=>p.seat===v.me)))setTimeout(()=>winLight($('hand'),$('game')),350)   // 勝った時の光(シーズンの報酬を着けた人だけ)
 const hpots=[];for(const p of v.pots){const pr=hpots[hpots.length-1];if(pr&&!p.refund&&!pr.refund&&(pr.seats||pr.winners).join()===(p.seats||p.winners).join())pr.size+=p.size;else hpots.push({...p})}let sideN=0;historyLog.unshift('HAND '+v.no+'　'+v.board.join(' ')+'\n'+v.seats.filter(p=>p.active).map(p=>p.name+'　'+(p.fold?'FOLD':p.cards?.join(' ')||'非公開')+' '+(p.rank||'')+(p.won?'　+'+p.won:'')).join('\n')+'\n'+hpots.map(p=>(p.refund?'返却':sideN++?'サイド '+(sideN-1):'メイン')+' '+p.size+' → '+p.winners.join('・')).join('\n')+'\n'+v.logs.join('\n'));historyLog.length=Math.min(20,historyLog.length)
 if(v.shown);else if(on('cutin')&&hot()&&me.won&&wins.some(w=>w.seats.some(p=>p.seat===v.me)))fxTimer=setTimeout(()=>{if(s?.no===v.no&&s.id===v.id&&s.phase==='end')gekiWin(v)},role?450:150)
 else if(role){
 if(v.seats.some(p=>p.label==='ALL IN')&&old&&old.board.length<5&&on('allin')){$('club').animate([{filter:'brightness(1)'},{filter:'brightness(.52)'},{filter:'brightness(1)'}],650)}
 fxTimer=setTimeout(()=>play($('game'),[...winner.cards,...v.board],v.pot),on('cutin')?500:0)
 }
 }
}
// レベルアップの帯: 画面の上に黒と金の細い帯を2秒だけ出す
// 今日のチップが入った知らせ。次の対戦が配られた時か、待っている間に出す(前の対戦の勝ち負けを先に見せない)
function dailyBand(){if(!dayGot.length)return;let g=dayGot.splice(0),n=g.reduce((a,x)=>a+x.chips,0);band('<b>'+(g[0].trial?'今日のチップ':'+'+chips(n))+'</b>　'+g.map(x=>esc(x.title)).join('・')+(g[0].trial?'　(お試し用: +'+chips(n)+' は表示だけ)':'　今日のチップが入りました'))}
function levelUp(t){band('<b>LEVEL UP</b>　Lv'+t.level+'　'+fmt(t.sb)+' / '+fmt(t.bb)+(t.ante?'　(ANTE '+fmt(t.ante)+')':''))}
function band(html){
 let b=$('lvup');if(!b){b=document.createElement('div');b.id='lvup';$('game').append(b)}
 b.innerHTML=html
 b.classList.remove('show');void b.offsetWidth;b.classList.add('show')
}
// 運営の大会を待つ間
let awake=0
const seatTxt=t=>t.entries>=t.size?'まもなく始まります':'あと'+(t.size-t.entries)+'人で始まります'+(t.trial>1?'(10秒でAIが入ります)':'')
function tick(){
 if(!s)return
 let t=s.t
 if(s.runout){txt('time',s.squeeze?'最後の1枚':'オールイン');$('clock').style.transform='scaleX(0)';return}
 if(t?.started){txt('tbar',t.over?'終了':(t.h4h?'H4H ':'')+(t.onBreak?'休憩 ':'Lv'+t.level+' ')+(t.paused?'停止中':mmss(since(t.msLeft)))+'　'+t.field.left+'/'+t.field.entries+'人');if($('tclock'))$('tclock').innerHTML=clockView()}
 let sec=Math.max(0,Math.ceil((deadline-Date.now())/1000))
 txt('time',s.phase==='play'?sec+' 秒　／　25 秒':t?.h4h&&s.phase==='end'&&!s.ms?'ハンドフォーハンド　他の卓を待っています':s.ms?(t?.onBreak?'再開まで ':s.phase==='wait'?'配札まで ':'次のハンドまで ')+sec+' 秒':t?.over?'お疲れさまでした':t&&!t.started?'エントリー '+t.entries+' 人'+(t.official?' / '+t.size+'　・　'+seatTxt(t):''):'参加者を待っています')
 // 運営の大会を待つ間は通信がほとんどないので、サーバーが休まないように4分ごとに声をかける
 if(t?.official&&!t.started&&Date.now()-awake>240000){awake=Date.now();fetch(server().http+'/healthz',{cache:'no-store'}).catch(()=>{})}
 $('clock').style.transform='scaleX('+(s.phase==='play'?sec/25:0)+')'
 if($('now')?.className==='mine'&&s.phase==='play')$('now').innerHTML='あなたの番'+(s.limits?'<small>'+(s.limits.call?'あと '+fmt(s.limits.call)+' でコール':'チェックできます')+' ・ 残り '+sec+' 秒'+'</small>':'')   // 自分の番の残り時間は下の帯に
 if($('now')?.className==='sum'&&$('nowrem')&&s.phase==='play')$('nowrem').textContent='残り '+sec+' 秒'   // 自分の番の残り時間は下の帯に
 const st=$('sturn');if(st){const mine=!!s.limits&&s.phase==='play';st.hidden=!mine;if(mine)st.textContent='あなたの番　残り '+sec+' 秒'}   // ☰ の板の下にも出す(狭い画面では帯に出ないため)
}
setInterval(tick,250)
if(/^#[A-Z2-9]{8}$/.test(location.hash))join(location.hash.slice(1))
else if(bench)startBench(()=>connect({cmd:'quick'}))
else if(sessionStorage.seat)connect({cmd:'resume',token:sessionStorage.seat})
else if(new URLSearchParams(location.search).get('solo')==='1'){history.replaceState(null,'',location.pathname);connect({cmd:'botmatch'})}
else bootHome($('home'),{chip:()=>sfx('chip')})
// 新しいホームの「対戦形式」「交流」パネル: 右から開き、閉じる・外側・Esc で戻る。開いている間は後ろの操作を止める
{const panel=$('hpanel'),shade=$('hshade')
 if(panel){const open=k=>{txt('pen',k==='mode'?'TABLES':'FRIENDS');txt('ptitle',k==='mode'?'対戦形式':'交流');for(const b of panel.querySelectorAll('[data-p]'))b.hidden=b.dataset.p!==k;panel.hidden=shade.hidden=false;panel.querySelector('.p-body:not([hidden]) button')?.focus()},close=()=>{panel.hidden=shade.hidden=true}
 for(const b of document.querySelectorAll('[data-panel]'))b.onclick=()=>open(b.dataset.panel)
 $('pclose').onclick=close;shade.onclick=close
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close()})
 panel.addEventListener('click',e=>{if(e.target.closest('.p-body button'))setTimeout(close,0)})}}
// 画面に戻ったら、切れていれば(または15秒以上無通信の半開きなら)同じ席へ即座に戻る＋音声コンテキスト復帰
onResume(()=>{
 resumeAudio();retries=0
 if(sessionStorage.seat&&!leaving){
  const stale=!socket||socket.readyState>1||(Date.now()-lastMsgAt>15000)
  if(stale)connect({cmd:'resume',token:sessionStorage.seat})
 }
})
onPause(()=>{clearTimeout(retryTimer);retryTimer=null})
// Android ハードウェア「戻る」ボタン: 卓にいる時は誤退席を防ぐためメニュー／退席確認を開く
onBack(()=>{
 if($('game').hidden)return false
 dialog('<h2>卓から離れますか？</h2><p>このままロビーへ戻ると退席になります。</p><button id="bk-leave" class="gold">退席してロビーへ</button><button id="bk-stay">卓に戻る</button>')
 $('bk-leave').onclick=()=>{modal.close();leave()}
 $('bk-stay').onclick=()=>modal.close()
 return true
})
