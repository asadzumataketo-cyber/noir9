import {Hand,nextButton} from './multi.mjs'
import {PRESETS,Clock,placeBusted,fieldInfo,chipRace,unit as T_UNIT} from './tourney.mjs'
import {decide,advice} from './ai.mjs'
import {ladder} from './icm.mjs'
import {itmLine,handForHand,draw as drawSeats,worstSeat,plan,placeRound,nextBlinds} from './mtt.mjs'
import {WebSocketServer} from 'ws'
import {createServer} from 'node:http'
import {randomBytes,randomInt} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import {join} from 'node:path'
const files=new Map([['/club.glb',readFileSync(join(__dirname,'club.glb'))],['/',readFileSync(join(__dirname,'Lobby.html'))],['/solo',readFileSync(join(__dirname,'NOIR.html'))]])
// スマホ対応: ホーム画面に追加(PWA)用のファイル。無ければ配らない
for(const f of ['manifest.webmanifest','sw.js','icon-180.png','icon-192.png','icon-512.png']){try{files.set('/'+f,readFileSync(join(__dirname,f)))}catch{}}
// 効果音とBGM(audio/*.mp3)
try{for(const f of readdirSync(join(__dirname,'audio')))if(f.endsWith('.mp3'))files.set('/audio/'+f,readFileSync(join(__dirname,'audio',f)))}catch{}
const TYPES={'.mp3':'audio/mpeg','.glb':'model/gltf-binary','.png':'image/png','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json'}
// アプリ版(Capacitor)からの接続を許す送り元。NOIR_ORIGINS にカンマ区切りで足せる
// 接続を断った理由の直近20件(/diag で見る。送り元とアドレスだけで個人情報は持たない)
const rejected=[]
const ORIGINS=new Set(['capacitor://localhost','https://localhost','http://localhost',...(process.env.NOIR_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)])
const rooms=new Map(),events=new Map(),sessions=new Map(),port=Number(process.env.PORT||8790)
// 試験用: NOIR_PACE を 0.05 などにするとハンド間の待ち時間を縮める(既定1)
const PACE=Number(process.env.NOIR_PACE)||1
const server=createServer((req,res)=>{
 let path=req.url.split('?')[0]
 if(path==='/diag'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({clients:ws.clients.size,rejected}))}
 if(path==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('ok')}
 let f=files.get(path)
 if(!f||req.method!=='GET'){res.writeHead(404);return res.end()}
 let ext=path.match(/\.[a-z0-9]+$/)?.[0];res.writeHead(200,{'Content-Type':TYPES[ext]||'text/html; charset=utf-8','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':ext==='.mp3'?'public, max-age=604800':'no-store'});res.end(f)
})
const ws=new WebSocketServer({server,maxPayload:1024,perMessageDeflate:false})
const code=()=>Array.from({length:8},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
const send=(c,data)=>{if(c?.readyState===1&&c.bufferedAmount<65536)c.send(JSON.stringify(data))}
const names=['オリオン','シリウス','ルナ','アトラス','ノヴァ','レオ','ベガ','リゲル','ソル','ミラ','アルタイル','スピカ','ポラリス','ゼノ','アレス','ネロ','クロノ','イオ']
// トーナメント1つ(1卓でも複数卓でも)。卓(Room)をまたぐ時計・順位・エントリー数・卓の組み替えを受け持つ。
const MAX_ENTRIES=30
const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
class Event{
 constructor(preset,size,ai=0){
 do{this.code=code()}while(events.has(this.code)||rooms.has(this.code))
 this.ai=ai
 Object.assign(this,{preset,size,started:false,over:false,clock:null,entries:0,places:[],total:0,tables:[],h4h:false,open:null,round:[],ft:false,brk:null,rail:new Set(),no:0})
 events.set(this.code,this)
 }
 get cfg(){return PRESETS[this.preset]}
 humans(){return [...this.players(),...this.rail].filter(p=>!p.bot)}
 // 練習モード: 人が1人だけで、ほかは AI。ICM の目安を見せるのはこのときだけ(設計書 5.2)
 practice(){return this.ai>0&&this.humans().length===1}
 // AI の席。受付中に空きのある卓へ座らせる
 addBot(){
 let r=this.tables.find(t=>t.players.length<this.size)||new Room(true,this)
 let used=new Set(this.players().map(p=>p.name)),opts=names.filter(n=>!used.has(n));if(!opts.length)opts=names.map(n=>n+'Ⅱ').filter(n=>!used.has(n))
 let seat=[0,4,7,2,5,1,6,3,8].filter(x=>x<this.size).find(x=>!r.players.some(p=>p.seat===x))
 r.players.push({seat,name:opts[randomInt(opts.length)],cash:this.cfg.stack,room:r,bot:true,ev:this})
 }
 players(){return this.tables.flatMap(r=>r.players)}
 alive(){return this.players().filter(p=>!p.out)}
 level(now=Date.now()){return this.clock?this.clock.at(now):null}
 lateOpen(now=Date.now()){return this.started&&!this.over&&this.level(now).level<=this.cfg.late&&!this.ft}
 // 受付前の席: 空きのある卓に座る(開始時に全員の席を抽選し直す)
 add(c){
 if(this.players().length+this.rail.size>=MAX_ENTRIES)return send(c,{error:'このトーナメントは満員です。'})
 let r=this.tables.find(t=>t.players.length<this.size)||new Room(true,this)
 r.add(c,!this.players().length)
 }
 // レイトレジスト: 人数の一番少ない卓のランダムな空席へ。全卓が満席なら新しい卓を作る(バランシングで人が移ってくる)
 late(c){
 let r=[...this.tables].sort((a,b)=>a.count()-b.count())[0]
 if(r.count()>=this.size)r=new Room(true,this)
 this.entries++;this.total+=this.cfg.stack
 r.add(c,false,true)
 }
 reenter(p){
 if(!p.out||p.reentered||!this.lateOpen())return false
 let rec=this.places.find(x=>x.p===p&&!x.old);if(rec){rec.old=true;rec.name+='(1回目)'}
 p.reentered=true;p.out=0;p.cash=this.cfg.stack;this.entries++;this.total+=this.cfg.stack;p.moved=null
 this.rail.delete(p);let was=p.railed;p.railed=false
 let r=[...this.tables].sort((a,b)=>a.count()-b.count())[0]
 if(was||!r.players.includes(p)){if(r.count()>=this.size)r=new Room(true,this);this.seat(p,r,r.randomSeat())}
 this.sync();return true
 }
 start(now){
 let all=this.players();if(this.started||all.length<2)return false
 this.started=true;this.entries=all.length;this.total=all.length*this.cfg.stack;this.clock=new Clock(this.preset,now)
 for(let p of all){p.cash=this.cfg.stack}
 let plan=drawSeats(shuffle(all),this.size,()=>randomInt(1<<30)/(1<<30)),old=this.tables
 this.tables=[]
 plan.forEach((list,i)=>{let r=old[i]||new Room(true,this);r.players=[];r.button=-1;r.lastBB=-1;if(!this.tables.includes(r))this.tables.push(r);for(let {p,seat} of list){p.room=r;p.seat=seat;r.players.push(p)}})
 for(let r of old)if(!this.tables.includes(r))rooms.delete(r.id)
 this.tables.forEach((r,i)=>{r.no2=i+1;r.until=now+5000*PACE})
 this.sync();return true
 }
 // 席を移す。移り先の席が敗退者のままなら、その人は結果画面へ
 seat(p,to,seat){
 let from=p.room;if(from)from.players=from.players.filter(q=>q!==p)
 let gone=to.players.find(q=>q.seat===seat&&q.out);if(gone){to.players=to.players.filter(q=>q!==gone);this.toRail(gone)}
 p.railed=false
 p.room=to;p.seat=seat;to.players.push(p);p.moved=to.no2
 }
 toRail(p){this.rail.add(p);p.railed=true;p.room?.railView(p)}
 sync(){for(let r of this.tables)r.sync();for(let p of this.rail)p.room?.railView?.(p)}
 idle(){return this.tables.every(r=>!r.hand||r.hand.end)}
 // 卓が配る直前に呼ぶ。組み替えを行い、この卓が今配ってよいかを返す。
 beforeDeal(room,now){
 if(this.over)return false
 // 敗退した人は複数卓では席を空ける(結果画面へ)。1卓なら席に残して観戦できる
 if(this.tables.length>1)for(let p of room.players.filter(p=>p.out)){room.players=room.players.filter(q=>q!==p);this.toRail(p)}
 for(let r of [...this.tables])if(!r.count()&&this.tables.length>1&&(!r.hand||r.hand.end)){this.tables=this.tables.filter(x=>x!==r);for(let p of r.players)this.toRail(p);r.players=[];rooms.delete(r.id)}
 let pl=plan(this.tables.map(r=>r.count()),this.size)
 if(pl.final){
  if(!this.idle())return false
  // ファイナルテーブル: 全員の席を抽選し直し、1卓に集める
  let ft=this.tables[0],all=shuffle(this.alive()),seats=shuffle([...Array(this.size).keys()])
  for(let r of this.tables.slice(1)){for(let p of r.players.filter(p=>p.out))this.toRail(p);r.players=[];rooms.delete(r.id)}
  for(let p of ft.players.filter(p=>p.out))this.toRail(p);ft.players=[]
  all.forEach((p,i)=>{p.room=ft;p.seat=seats[i];ft.players.push(p);p.moved=0})
  this.tables=[ft];this.ft=true;ft.no2=1;ft.button=all[randomInt(all.length)].seat;ft.lastBB=-1;ft.until=now+6000*PACE
  this.sync();return false
 }
 if(pl.brk!=null){
  let r=this.tables[pl.brk]
  if(r===room||(!r.hand||r.hand.end)){
   // テーブルブレイク: 解体する卓の全員を、他の卓のランダムな空席へ
   let rest=this.tables.filter(x=>x!==r)
   for(let p of shuffle(r.players.filter(p=>!p.out))){let to=rest.filter(x=>x.count()<this.size).sort((a,b)=>a.count()-b.count())[0];this.seat(p,to,to.randomSeat())}
   for(let p of r.players)this.toRail(p);r.players=[]
   this.tables=rest;rooms.delete(r.id);this.tables.forEach((x,i)=>x.no2=i+1);this.sync()
   if(r===room)return false
  }
 }
 // テーブルバランシング: 人数が最多の卓(この卓)から、次に BB になる人を最少の卓の最も不利な席へ
 for(let k=0;k<this.size;k++){
  let counts=this.tables.map(r=>r.count()),b=plan(counts,this.size).balance
  if(!b||this.tables[b.from]!==room)break
  let to=this.tables[b.to],seats=room.ready().map(p=>p.seat).sort((x,y)=>x-y),{bb}=nextBlinds(seats,room.button,room.lastBB)
  let p=room.players.find(q=>q.seat===bb&&!q.out);if(!p)break
  let tseats=to.ready().map(q=>q.seat).sort((x,y)=>x-y)
  this.seat(p,to,worstSeat(tseats,to.emptySeats(),to.button,to.lastBB,this.size));to.sync();room.sync()
 }
 // ハンドフォーハンド: 全卓のハンドが終わるのを待ってから、全卓で同時に配る。時計は止め、1回ごとに2分進める
 let hh=handForHand(this.alive().length,this.tables.length,this.entries,this.size)
 if(hh&&!this.h4h){this.h4h=true;this.clock.pause(now)}
 if(!hh&&this.h4h){this.h4h=false;this.clock.resume(now);this.open=null}
 if(this.h4h){
  if(this.open?.has(room)){this.open.delete(room);return true}
  if(!this.idle())return false
  this.open=new Set(this.tables.filter(r=>r!==room&&r.ready().length>=2));this.clock.skip(120000)
  for(let r of this.open)r.until=now
  return true
 }
 return true
 }
 // ハンドが終わった卓から呼ぶ。敗退者に順位を付ける(ハンドフォーハンドの回は全卓の分をまとめて)
 score(room,busted){
 if(this.h4h){this.round.push(...busted.map(b=>({...b,table:room.id})));if(!this.idle())return room.sync();busted=this.round;this.round=[]}
 else busted=busted.map(b=>({...b,table:room.id}))
 if(busted.length){
  let left=this.alive().length
  for(let b of placeRound(busted,left)){b.p.out=b.place;this.places.push({name:b.name,place:b.place,p:b.p})}
 }
 let rest=this.alive()
 if(rest.length===1&&!rest[0].out){rest[0].out=1;this.places.push({name:rest[0].name,place:1,p:rest[0]});this.over=true;this.clock.pause(Date.now())}
 this.places.sort((a,b)=>a.place-b.place)
 this.sync()
 }
 info(now,me,room){
 let base={code:this.code,race:room.race||null,preset:this.preset,name:this.cfg.name,stack:this.cfg.stack,size:this.size,started:this.started,over:this.over,host:!!me.host,
  places:this.places.map(({name,place})=>({name,place})),entries:this.started?this.entries:this.players().length}
 if(!this.started)return base
 let L=this.clock.at(now),alive=this.alive().sort((a,b)=>b.cash-a.cash)
 return {...base,level:L.level,sb:L.sb,bb:L.bb,ante:L.ante,next:L.next,msLeft:L.msLeft,msToBreak:L.msToBreak,onBreak:L.onBreak,paused:L.paused,chip:room.chip,colorUp:L.colorUp,
  field:fieldInfo(alive.map(p=>p.cash),this.entries,L.bb,this.total),rank:me.out||alive.indexOf(me)+1,out:me.out||0,
  tables:this.tables.length,table:room.no2||1,itm:itmLine(this.entries),h4h:this.h4h,ft:this.ft&&this.entries>this.size,moved:me.moved??null,
  guide:this.guide(room,me),late:this.lateOpen(now)?this.cfg.late:0,canReenter:!!(me.out&&me.out!==1&&!me.reentered&&this.lateOpen(now))}
 }
 // 練習モードで、自分の番のときだけ AI の目安(どうするか、勝率、必要な勝率、バブルファクター)
 guide(room,me){
 let h=room.hand;if(!this.practice()||me.bot||!h||h.end||h.p[h.turn]!==me)return null
 let k=room.id+':'+room.no+':'+h.seq;if(this.gk!==k){this.gk=k;try{this.gv=advice(viewOf(room,me))}catch{this.gv=null}}
 return this.gv
 }
 close(){for(let r of this.tables)rooms.delete(r.id);events.delete(this.code)}
}
// AI と練習の目安が使う、手番の人から見た卓の情報(ai.mjs の decide を参照)
function viewOf(room,p){
 let h=room.hand,ev=room.t,l=h.limits(p),L=ev.level(),live=h.p.filter(q=>q!==p&&!q.fold)
 let alive=ev.alive(),ok=alive.length<=12,idx=q=>alive.indexOf(q)
 return {cards:p.cards,board:h.board,pot:h.p.reduce((s,q)=>s+q.paid,0)+h.dead,call:l.call,min:l.min,max:l.max,can:l.can,bet:p.bet,stack:p.cash,bb:h.bb,unit:room.chip,
  opps:live.map(q=>({index:ok?idx(q):-1,stack:q.cash,bet:q.bet,allin:!q.cash})),raised:h.high>h.bb||h.board.length>0&&h.high>0,
  stacks:ok?alive.map(q=>q.cash+(h.p.includes(q)?q.paid:0)):null,pay:ok?ladder(ev.entries).slice(0,alive.length):null,hero:ok?idx(p):-1}
}
class Room{
 // ev: トーナメント(Event)。null なら従来のキャッシュ形式の卓。
 constructor(priv,ev=null){
 do{this.id=code()}while(rooms.has(this.id)||events.has(this.id))
 this.t=ev;this.chip=ev?.started?ev.level().chip:T_UNIT;if(ev)ev.tables.push(this)
 this.priv=priv;this.players=[];this.no=0;this.button=-1;this.lastBB=-1;this.until=0;rooms.set(this.id,this)
 }
 count(){return this.players.filter(p=>!p.out).length}
 size(){return this.t?.size||9}
 emptySeats(){let used=new Set(this.players.filter(p=>!p.out).map(p=>p.seat));return [...Array(this.size()).keys()].filter(x=>!used.has(x))}
 randomSeat(){let e=this.emptySeats();return e[randomInt(e.length)]}
 add(c,host=false,late=false){
 let used=new Set((this.t?this.t.players():this.players).map(p=>p.name)),opts=names.filter(n=>!used.has(n))
 if(!opts.length)opts=names.map(n=>n+'Ⅱ').filter(n=>!used.has(n))
 // 席が敗退者で埋まっているときは、その敗退者を結果画面へ移す
 let seat=late?this.randomSeat():[0,4,7,2,5,1,6,3,8].filter(x=>x<this.size()).find(x=>!this.players.some(p=>p.seat===x))
 let gone=this.players.find(p=>p.seat===seat);if(gone){this.players=this.players.filter(q=>q!==gone);this.t?.toRail(gone)}
 let p={seat,name:opts[randomInt(opts.length)],cash:this.t?this.t.cfg.stack:2000,token:randomBytes(24).toString('hex'),room:this,host,ev:this.t}
 this.players.push(p);sessions.set(p.token,p);this.attach(p,c)
 }
 attach(p,c){
 let old=p.c;p.c=c;c.p=p;if(old&&old!==c)old.close()
 send(c,{token:p.token})
 if(this.t?.detPause&&p===this.hand?.p[this.hand.turn]){this.t.detPause=false;this.t.clock.resume(Date.now())}
 if(p.railed)return this.railView(p)
 this.sync()
 }
 // 複数卓で敗退して席を離れた人の画面(順位と再エントリー)
 railView(p){
 let ev=this.t;if(!p.c||!ev)return
 send(p.c,{rail:{name:ev.cfg.name,me:p.name,place:p.out,over:ev.over,places:ev.places.map(({name,place})=>({name,place})),entries:ev.entries,canReenter:!!(p.out&&!p.reentered&&ev.lateOpen())}})
 }
 drop(p){
 sessions.delete(p.token);p.left=true;p.c=null
 let ev=this.t
 if(p.railed){ev.rail.delete(p);if(!ev.humans().some(q=>!q.left))ev.close();return}
 // 開始後のトーナメントでは席を残す。退席した席にもブラインドとアンティを置き、手番が来たらすぐフォールドする(TDA)。
 if(ev?.started){if(!ev.players().some(q=>!q.left&&!q.bot))ev.close();else this.sync();return}
 if(p.host&&ev){let next=ev.players().find(q=>q!==p&&!q.left);if(next)next.host=true}
 if(!this.hand?.p.includes(p)||this.hand.end)this.players=this.players.filter(q=>p!==q)
 if(ev){if(!ev.players().some(q=>!q.left&&!q.bot))ev.close();else{if(!this.players.length&&ev.tables.length>1){ev.tables=ev.tables.filter(r=>r!==this);rooms.delete(this.id)}ev.sync()}return}
 this.sync()
 }
 ready(){
 if(this.t)return this.t.started&&!this.t.over?this.players.filter(p=>p.cash>0&&!p.out):[]
 return this.players.filter(p=>p.c&&!p.left&&p.cash>0)
 }
 sync(){
 let h=this.hand,ev=this.t
 if(!this.players.some(p=>!p.left)&&!ev){rooms.delete(this.id);return}
 if(!h||h.end){
 if(this.ready().length<2)this.until=ev?.h4h?this.until:0
 else if(!this.until)this.until=Date.now()+(h?8500:12000)*PACE*(ev?.ai&&!ev.alive().some(q=>!q.bot)?.1:1)
 }
 let now=Date.now()
 let common={id:this.id,priv:this.priv,no:this.no,ms:Math.max(0,this.until-Date.now()),phase:!h?'wait':h.end?'end':'play',turn:h?.p[h.turn]?.seat??-1,button:this.button,board:h?.board||[],pot:h?h.p.reduce((sum,p)=>sum+p.paid,0)+h.dead:0,logs:h?.logs||[],pots:h?.pots||[],seq:h?.seq||0}
 for(let me of this.players)if(me.c){
 let seats=this.players.map(p=>{
 let inHand=h?.p.includes(p)
 return {seat:p.seat,name:p.name,cash:p.cash,online:p.bot||!!p.c&&!p.left,ai:!!p.bot,out:p.out||0,active:!!inHand,bet:inHand?p.bet:0,fold:inHand&&p.fold,label:inHand?p.label:'',won:inHand?p.won:0,rank:inHand?p.rank?.name:null,cards:inHand&&(p===me||h.show&&!p.fold)?p.cards:null}
 })
 send(me.c,{...common,seats,me:me.seat,limits:common.turn===me.seat?h.limits(me):null,t:ev?ev.info(now,me,this):null})
 }
 }
 deal(){
 let ev=this.t,now=Date.now()
 if(!ev?.started)this.players=this.players.filter(p=>!p.left)
 if(ev&&!ev.beforeDeal(this,now)){if(this.until<=now)this.until=0;this.sync();return}
 let a=this.ready().sort((a,b)=>a.seat-b.seat)
 if(a.length<2){this.until=0;this.sync();return}
 // トーナメントのレベルは次のハンドの配札時に確定する。休憩中は配らない。
 let L=ev?ev.clock.at(now):null
 if(L?.onBreak){this.until=now+L.msLeft+500;this.sync();return}
 // カラーアップ: 最小チップが上がるレベルの最初のハンドの前にチップレースを行い、結果を見せてから配る
 if(L&&L.chip>this.chip){
  let from=this.chip,rows=chipRace(a.map(p=>p.cash),from,L.chip,()=>randomInt(1<<30)/(1<<30))
  rows.forEach((r,i)=>{a[i].cash=r.after})
  this.chip=L.chip;ev.total=ev.alive().reduce((n,p)=>n+p.cash,0)
  this.race={level:L.level,from,to:L.chip,rows:rows.map((r,i)=>({name:a[i].name,cards:r.cards,odd:r.odd,won:r.won,saved:!!r.saved}))}
  if(ev.h4h&&ev.open)ev.open.add(this)
  this.until=now+7000*PACE;ev.sync();return
 }
 for(let p of a)p.moved=null
 this.button=nextButton(a.map(p=>p.seat),this.button,this.lastBB)
 let start=new Map(a.map(p=>[p,p.cash]))
 // 最小チップは10(chips.mjs の DENOMS[0])。割り切れない分は最小単位ずつボタンの左隣から配る。
 this.hand=L?new Hand(a,a.findIndex(p=>p.seat===this.button),L.bb,{sb:L.sb,ante:L.ante,unit:this.chip}):new Hand(a,a.findIndex(p=>p.seat===this.button),20,{unit:10})
 this.hand.start=start;this.lastBB=a[this.hand.bbSeat].seat;this.no++;this.after()
 }
 after(){
 let h=this.hand;this.until=h.end?0:Date.now()+25000
 if(this.t?.detPause){this.t.detPause=false;this.t.clock.resume(Date.now())}
 if(this.t&&h.end&&!h.scored){h.scored=true;this.t.score(this,h.p.filter(p=>!p.cash&&!p.out).map(p=>({name:p.name,startStack:h.start.get(p),p})));return}
 this.sync()
 }
 tick(now){
 let ev=this.t
 if(!ev?.started)for(let p of [...this.players])if(!p.c&&!p.left&&now-p.off>60000)this.drop(p)
 let h=this.hand
 if(h&&!h.end){
 let p=h.p[h.turn]
 if(p.bot){
  // AI の手番: 少し考えてから動く。人が全員敗退した練習では速める
  let fast=!ev.alive().some(q=>!q.bot)
  if(h.botKey!==h.seq){h.botKey=h.seq;h.botAt=now+(fast?150:700+randomInt(900))*PACE}
  if(now>=h.botAt){let a;try{a=decide(viewOf(this,p))}catch{a={cmd:'call'}};if(!h.move(p,a.cmd,a.n))h.move(p,h.limits(p).call?'fold':'call');this.after()}
 }
 else if(p.left&&ev)h.move(p,'fold'),this.after()
 // 切断時の保護: トーナメントで自分の番に回線が切れていたら、1回だけ30秒延ばす(1人3回まで)。最終卓では時計も止める
 else if(ev&&!p.c&&!p.left&&now>=this.until-1000&&h.det!==h.seq+':'+h.turn&&(p.det||0)<3){h.det=h.seq+':'+h.turn;p.det=(p.det||0)+1;this.until=now+30000;if(ev.tables.length===1&&!ev.detPause){ev.detPause=true;ev.clock.pause(now)}this.sync()}
 else if(p.left||now>=this.until){h.move(p,h.limits(p).call?'fold':'call');this.after()}
 }else if(this.until&&now>=this.until)this.deal()
 }
}
ws.on('connection',(c,req)=>{
 {let hosts=[req.headers.host,...String(req.headers['x-forwarded-host']||'').split(',')].map(x=>x?.trim()).filter(Boolean)
 let okOrigin=hosts.some(h=>['http://'+h,'https://'+h].includes(req.headers.origin))||ORIGINS.has(req.headers.origin)
 let why=req.url.split('?')[0]!='/play'?'url':!okOrigin?'origin':ws.clients.size>300?'full':''
 if(why){rejected.push({t:new Date().toISOString(),why,url:req.url,origin:req.headers.origin||'',host:hosts.join(',')});if(rejected.length>20)rejected.shift();return c.close()}}
 c.alive=true;c.on('pong',()=>c.alive=true);c.on('error',()=>c.terminate())
 let last=0,count=0
 c.on('message',buf=>{
 let d;try{d=JSON.parse(buf)}catch{return}
 if(!d||typeof d!=='object')return
 if(Date.now()-last>1000){last=Date.now();count=0}
 if(++count>12)return c.close()
 let p=c.p
 if(!p){
 if(d.cmd==='resume'){
 let q=sessions.get(d.token)
 if(q)return q.room.attach(q,c)
 return send(c,{error:'席の保留時間が終了しました。もう一度参加してください。'})
 }
 if(!['quick','create','join','tourney'].includes(d.cmd))return
 if(d.cmd==='tourney'){if(!Object.hasOwn(PRESETS,d.preset)||![6,9].includes(d.size??9))return;if(events.size>=50)return send(c,{error:'混雑しています。時間をおいて再度お試しください。'});let ai=Math.max(0,Math.min(MAX_ENTRIES-1,d.ai|0)),e=new Event(d.preset,d.size??9,ai);e.add(c);for(let i=0;i<ai;i++)e.addBot();e.sync();return}
 let ev=d.cmd==='join'&&(events.get(d.id)||rooms.get(d.id)?.t) // 卓のコードで来た場合もそのトーナメントへ
 if(ev){
 if(!ev.started)return ev.add(c)
 if(ev.lateOpen()&&ev.entries<MAX_ENTRIES)return ev.late(c)
 return send(c,{error:'このトーナメントはすでに始まっています(途中参加の受付は終了しました)。'})
 }
 let room=d.cmd==='quick'?[...rooms.values()].filter(r=>!r.priv&&r.players.length<9).sort((a,b)=>b.ready().length-a.ready().length)[0]:d.cmd==='join'?rooms.get(d.id):null
 if(d.cmd==='join'&&(!room?.priv||room.t||room.players.length>=9))return send(c,{error:'卓が見つからないか、満席です。'})
  if(!room&&rooms.size>=100)return send(c,{error:'混雑しています。時間をおいて再度お試しください。'})
 ;(room||new Room(d.cmd!=='quick')).add(c);return
 }
 if(p.c!==c)return
 let r=p.room,h=r.hand
 if(d.cmd==='leave'){c.p=null;r.drop(p);return c.close()}
 if(d.cmd==='reenter'){if(r.t)r.t.reenter(p);return}
 if(p.railed)return
 if(d.cmd==='buy'&&!r.t&&!p.cash&&(!h||h.end||!h.p.includes(p))){p.cash=2000;r.sync();return}
 if(d.cmd==='start'){if(p.host&&r.t)r.t.start(Date.now());return}
 if(!h||h.end||r.no!==d.no||d.seq!==h.seq||Date.now()>=r.until)return
 if(h.move(p,d.cmd,d.n))r.after()
 })
 c.on('close',()=>{let p=c.p;if(p?.c===c){p.c=null;p.off=Date.now();if(!p.railed)p.room.sync()}})
})
setInterval(()=>{for(let r of rooms.values())r.tick(Date.now())},300)
setInterval(()=>{for(let c of ws.clients){if(!c.alive)c.terminate();else{c.alive=false;c.ping()}}},15000)
server.listen(port,'0.0.0.0',()=>{for(let a of Object.values(networkInterfaces()).flat())if(a.family==='IPv4'&&!a.internal)console.log('NOIR http://'+a.address+':'+port+'/')})
