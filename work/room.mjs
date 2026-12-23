import {Hand,nextButton} from './multi.mjs'
import {PRESETS,Clock,placeBusted,fieldInfo,chipRace,unit as T_UNIT} from './tourney.mjs'
import {WebSocketServer} from 'ws'
import {createServer} from 'node:http'
import {randomBytes,randomInt} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import {join} from 'node:path'
import {BotPool,botPlayer,plan as botPlan,botTurn,afterHand,BOT_CONFIG} from './bots/seats.mjs'
import {loadCatalog} from './cosmetics/load.mjs'
import {botPool,publicEquipment} from './cosmetics/catalog.mjs'
import {Store} from './store/store.mjs'
import {createApi} from './api.mjs'
const files=new Map([['/club.glb',readFileSync(join(__dirname,'club.glb'))],['/venue.glb',readFileSync(join(__dirname,'venue.glb'))],['/noir-club.glb',readFileSync(join(__dirname,'noir-club.glb'))],['/noir-dealer.glb',readFileSync(join(__dirname,'noir-dealer.glb'))],['/noir-guests.glb',readFileSync(join(__dirname,'noir-guests.glb'))],['/noir-hero.glb',readFileSync(join(__dirname,'noir-hero.glb'))],['/',readFileSync(join(__dirname,'Lobby.html'))],['/solo',readFileSync(join(__dirname,'NOIR.html'))],
 ...(()=>{try{return [['/lounge',readFileSync(join(__dirname,'Lounge.html'))]]}catch{return []}})(),
 ...readdirSync(join(__dirname,'art')).filter(f=>/^[\w-]+\.webp$/.test(f)).map(f=>['/art/'+f,readFileSync(join(__dirname,'art',f))])])
// スマホ対応: ホーム画面に追加(PWA)用のファイル。無ければ配らない
for(const f of ['manifest.webmanifest','sw.js','icon-180.png','icon-192.png','icon-512.png']){try{files.set('/'+f,readFileSync(join(__dirname,f)))}catch{}}
// 効果音とBGM(audio/*.mp3)
// 本人の Regalia(王冠3種とトロフィー Open)。ラウンジが使う
try{for(const f of readdirSync(join(__dirname,'regalia')))if(/^[\w-]+\.glb$/.test(f))files.set('/regalia/'+f,readFileSync(join(__dirname,'regalia',f)))}catch{}
try{for(const f of readdirSync(join(__dirname,'audio')))if(f.endsWith('.mp3'))files.set('/audio/'+f,readFileSync(join(__dirname,'audio',f)))}catch{}
const TYPES={'.mp3':'audio/mpeg','.webp':'image/webp','.glb':'model/gltf-binary','.png':'image/png','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json'}
// アプリ版(Capacitor)からの接続を許す送り元。NOIR_ORIGINS にカンマ区切りで足せる
// 接続を断った理由の直近20件(/diag で見る。送り元とアドレスだけで個人情報は持たない)
const rejected=[]
const ORIGINS=new Set(['capacitor://localhost','https://localhost','http://localhost',...(process.env.NOIR_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)])
const rooms=new Map(),events=new Map(),sessions=new Map(),port=Number(process.env.PORT||8790)
// 試験用: NOIR_PACE を 0.05 などにするとハンド間の待ち時間を縮める(既定1)
const PACE=Number(process.env.NOIR_PACE)||1
const sameHost=(origin,req)=>{let hosts=[req.headers.host,...String(req.headers['x-forwarded-host']||'').split(',')].map(x=>x?.trim()).filter(Boolean);return hosts.some(h=>['http://'+h,'https://'+h].includes(origin))||ORIGINS.has(origin)}
// API は台帳と保存先ができてから作る(このファイルでは下で定義しているため、最初の呼び出しで作る)
let api=null
const server=createServer((req,res)=>{
 let path=req.url.split('?')[0]
 if(path.startsWith('/api/'))return void (api||=createApi({store,catalog,allowOrigin:sameHost}))(req,res,path)
 if(path==='/diag'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({clients:ws.clients.size,rejected}))}
 if(path==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('ok')}
 let f=files.get(path)
 if(!f||req.method!=='GET'){res.writeHead(404);return res.end()}
 let ext=path.match(/\.[a-z0-9]+$/)?.[0];res.writeHead(200,{'Content-Type':TYPES[ext]||'text/html; charset=utf-8','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':ext==='.mp3'||ext==='.webp'?'public, max-age=604800':'no-store'});res.end(f)
})
const ws=new WebSocketServer({server,maxPayload:1024,perMessageDeflate:false})
const code=()=>Array.from({length:8},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
const send=(c,data)=>{if(c?.readyState===1&&c.bufferedAmount<65536)c.send(JSON.stringify(data))}
// 着せ替えの台帳と BOT 100体(BOT の装備は台帳の BOT 用の候補から選ぶ)
const catalog=loadCatalog(join(__dirname,'assets','cosmetics','manifests'))
const bots=new BotPool(botPool(catalog))
// アカウントの保存先(Neon の PostgreSQL)。DATABASE_URL がなければアカウント機能だけ止まり、卓は今まで通り動く
const store=process.env.DATABASE_URL?new Store(process.env.DATABASE_URL,catalog):null
if(store)store.init(bots.roster).then(()=>store.botOverrides()).then(rows=>{
 // 運営が DB で変えた BOT の装備と稼働停止を反映する
 for(let r of rows){let b=bots.roster.find(x=>x.id===r.bot_id);if(!b)continue;if(!r.enabled)bots.disabled.add(b.id);if(r.equipment)b.equipment=r.equipment;if(r.growth?.hands)b.growth=r.growth}
 console.log('NOIR DB ready')
 // BOT の戦績は1分ごとにまとめて保存する
 setInterval(()=>{let list=bots.roster.filter(b=>b.dirty);if(!list.length)return;for(let b of list)b.dirty=false;store.saveBotGrowth(list).catch(e=>{for(let b of list)b.dirty=true;console.warn('BOT戦績の保存に失敗',e.message)})},60000).unref()
}).catch(e=>console.warn('NOIR DB init failed',e.message))
// 卓で見せる飾り(フレームの色・ネームプレートの色・称号)と、使えるエモート。色と名前は台帳から引く
const lookOf=id=>catalog.byId.get(id)?.look||{}
const deco=l=>l?{frame:lookOf(l.frame).metal||null,plate:l.nameplate?[lookOf(l.nameplate).base||null,lookOf(l.nameplate).text||null]:null,title:catalog.byId.get(l.title)?.name||null}:null
const STARTER_EMOTES=catalog.starters.emote||[]
const emoteList=p=>(p.look?.emotes?.length?p.look.emotes:STARTER_EMOTES).filter(id=>catalog.byId.get(id)?.slot==='emote').slice(0,4)
const names=['オリオン','シリウス','ルナ','アトラス','ノヴァ','レオ','ベガ','リゲル','ソル','ミラ','アルタイル','スピカ','ポラリス','ゼノ','アレス','ネロ','クロノ','イオ']
class Room{
 // tour: トーナメントのプリセット名(招待制の1卓トーナメント)。null なら従来のキャッシュ形式の卓。
 // mode: 'mixed'=空席をBOTで埋める公開卓 / 'human'=人だけ / 'bot'=BOT戦専用(1人+BOT)。トーナメントと友達の卓は人だけ。
 constructor(priv,tour=null,mode='human'){
 do{this.id=code()}while(rooms.has(this.id))
 this.mode=tour?'human':mode
 this.t=tour?{preset:tour,started:false,over:false,clock:null,entries:0,places:[]}:null
 this.priv=priv;this.players=[];this.no=0;this.button=-1;this.lastBB=-1;this.until=0;rooms.set(this.id,this)
 }
 // who: ログインしている人のアカウント(名前と見せる装備)。なければ従来どおり星の名前
 add(c,who=null){
 let used=new Set(this.players.map(p=>p.name)),opts=names.filter(n=>!used.has(n))
 let seat=[0,4,7,2,5,1,6,3,8].find(x=>!this.players.some(p=>p.seat===x))
 let name=who&&!used.has(who.name)?who.name:opts[randomInt(opts.length)]
 let p={seat,name,account:who?.id||null,look:who?.look||null,cash:this.t?PRESETS[this.t.preset].stack:2000,token:randomBytes(24).toString('hex'),room:this,host:!this.players.length}
 this.players.push(p);sessions.set(p.token,p);this.attach(p,c)
 }
 attach(p,c){
 let old=p.c;p.c=c;c.p=p;if(old&&old!==c)old.close()
 send(c,{token:p.token});this.sync()
 }
 drop(p){
 sessions.delete(p.token);p.left=true;p.c=null
 // 開始後のトーナメントでは席を残す。退席した席にもブラインドとアンティを置き、手番が来たらすぐフォールドする(TDA)。
 if(this.t?.started){if(!this.players.some(q=>!q.left))rooms.delete(this.id);this.sync();return}
 if(p.host&&this.t){let next=this.players.find(q=>q!==p&&!q.left);if(next)next.host=true}
 if(!this.hand?.p.includes(p)||this.hand.end)this.players=this.players.filter(q=>p!==q)
 this.sync()
 }
 ready(){
 if(this.t)return this.t.started&&!this.t.over?this.players.filter(p=>p.cash>0&&!p.out):[]
 return this.players.filter(p=>(p.c||p.bot)&&!p.left&&p.cash>0)
 }
 // ハンドの間だけ呼ぶ: BOTの退席と補充(人を優先、卓とサーバー全体の上限を守る)
 seatBots(allowLeave=true){
 if(this.t)return
 let {leave,add}=botPlan(this.players,this.mode,BOT_CONFIG,bots.active(),20,allowLeave)
 for(let p of leave){bots.release(p.bot.id);this.players=this.players.filter(q=>q!==p)}
 let here=new Set(this.players.filter(p=>p.bot).map(p=>p.bot.id))
 for(let i=0;i<add;i++){
 let seat=[0,4,7,2,5,1,6,3,8].find(x=>!this.players.some(p=>p.seat===x));if(seat===undefined)break
 let b=bots.take(here);if(!b)break
 here.add(b.id);this.players.push(botPlayer(b,seat,2000))
 }
 }
 clearBots(){for(let p of this.players)if(p.bot)bots.release(p.bot.id);this.players=this.players.filter(p=>!p.bot)}
 start(now){
 let t=this.t;if(!t||t.started||this.players.length<2)return false
 t.started=true;t.entries=this.players.length;t.clock=new Clock(t.preset,now);t.chip=T_UNIT;t.total=t.entries*PRESETS[t.preset].stack
 for(let p of this.players)p.cash=PRESETS[t.preset].stack
 this.until=now+5000*PACE;this.sync();return true
 }
 // ハンドが終わったら敗退者に順位を付ける。同じハンドで複数人ならハンド開始時の持ち点で決める。
 score(){
 let t=this.t,h=this.hand;if(!t||!h?.end||h.scored)return;h.scored=true
 let alive=this.players.filter(p=>!p.out),busted=h.p.filter(p=>!p.cash&&!p.out).map(p=>({name:p.name,startStack:h.start.get(p),p}))
 for(let b of placeBusted(busted,alive.length)){b.p.out=b.place;t.places.push({name:b.name,place:b.place})}
 let rest=this.players.filter(p=>!p.out)
 if(rest.length===1){rest[0].out=1;t.places.push({name:rest[0].name,place:1});t.over=true;t.clock.pause(Date.now())}
 t.places.sort((a,b)=>a.place-b.place)
 }
 tinfo(now,me){
 let t=this.t;if(!t)return null
 let base={race:t.race||null,preset:t.preset,name:PRESETS[t.preset].name,stack:PRESETS[t.preset].stack,started:t.started,over:t.over,host:!!me.host,places:t.places}
 if(!t.started)return base
 let L=t.clock.at(now),alive=this.players.filter(p=>!p.out).sort((a,b)=>b.cash-a.cash)
 return {...base,level:L.level,sb:L.sb,bb:L.bb,ante:L.ante,next:L.next,msLeft:L.msLeft,msToBreak:L.msToBreak,onBreak:L.onBreak,paused:L.paused,chip:t.chip,colorUp:L.colorUp,
  field:fieldInfo(this.players.map(p=>p.out?0:p.cash),t.entries,L.bb,t.total),rank:me.out||alive.indexOf(me)+1,out:me.out||0}
 }
 sync(){
 let h=this.hand
 if(!this.players.some(p=>!p.bot&&!p.left)){this.clearBots();rooms.delete(this.id);return}
 if(!h||h.end){
 this.seatBots(false)
 if(this.ready().length<2)this.until=0
 else if(!this.until)this.until=Date.now()+(h?8500:12000)*PACE
 }
 let now=Date.now()
 let common={id:this.id,priv:this.priv,mode:this.mode,bots:this.players.filter(p=>p.bot).length,no:this.no,ms:Math.max(0,this.until-Date.now()),phase:!h?'wait':h.end?'end':'play',turn:h?.p[h.turn]?.seat??-1,button:this.button,board:h?.board||[],pot:h?h.p.reduce((sum,p)=>sum+p.paid,0)+h.dead:0,logs:h?.logs||[],pots:h?.pots||[],seq:h?.seq||0}
 for(let me of this.players)if(me.c){
 let seats=this.players.map(p=>{
 let inHand=h?.p.includes(p)
 return {seat:p.seat,name:p.name,bot:!!p.bot,cc:p.cc||null,look:p.bot?publicEquipment(p.bot.equipment):p.look||null,deco:deco(p.bot?p.bot.equipment:p.look),emote:p.emote&&Date.now()-p.emote.at<3000?{id:p.emote.id,name:p.emote.name,ago:Date.now()-p.emote.at}:null,cash:p.cash,online:(!!p.c||!!p.bot)&&!p.left,out:p.out||0,active:!!inHand,bet:inHand?p.bet:0,fold:inHand&&p.fold,label:inHand?p.label:'',won:inHand?p.won:0,rank:inHand?p.rank?.name:null,cards:inHand&&(p===me||h.show&&!p.fold)?p.cards:null}
 })
 send(me.c,{...common,seats,me:me.seat,emotes:emoteList(me).map(id=>({id,name:catalog.byId.get(id).name})),limits:common.turn===me.seat?h.limits(me):null,t:this.tinfo(now,me)})
 }
 }
 deal(){
 if(!this.t?.started)this.players=this.players.filter(p=>!p.left)
 this.seatBots()
 let a=this.ready().sort((a,b)=>a.seat-b.seat)
 if(a.length<2){this.until=0;this.sync();return}
 // トーナメントのレベルは次のハンドの配札時に確定する。休憩中は配らない。
 let L=this.t?this.t.clock.at(Date.now()):null
 if(L?.onBreak){this.until=Date.now()+L.msLeft+500;this.sync();return}
 // カラーアップ: 最小チップが上がるレベルの最初のハンドの前にチップレースを行い、結果を見せてから配る
 if(L&&L.chip>this.t.chip){
  let t=this.t,from=t.chip,rows=chipRace(a.map(p=>p.cash),from,L.chip,()=>randomInt(1<<30)/(1<<30))
  rows.forEach((r,i)=>{a[i].cash=r.after})
  t.chip=L.chip;t.total=this.players.reduce((n,p)=>n+(p.out?0:p.cash),0)
  t.race={level:L.level,from,to:L.chip,rows:rows.map((r,i)=>({name:a[i].name,cards:r.cards,odd:r.odd,won:r.won,saved:!!r.saved}))}
  this.until=Date.now()+7000*PACE;this.sync();return
 }
 this.button=nextButton(a.map(p=>p.seat),this.button,this.lastBB)
 let start=new Map(a.map(p=>[p,p.cash]))
 // 最小チップは10(chips.mjs の DENOMS[0])。割り切れない分は最小単位ずつボタンの左隣から配る。
 this.hand=L?new Hand(a,a.findIndex(p=>p.seat===this.button),L.bb,{sb:L.sb,ante:L.ante,unit:this.t.chip}):new Hand(a,a.findIndex(p=>p.seat===this.button),20,{unit:10})
 this.hand.start=start;this.lastBB=a[this.hand.bbSeat].seat;this.no++;this.after()
 }
 after(){
 let h=this.hand;this.until=h.end?0:Date.now()+25000
 if(h.end&&!h.botDone){h.botDone=true;afterHand(h);for(let p of h.p)if(p.emoteNext){let it=catalog.byId.get(p.emoteNext);if(it)p.emote={id:it.id,name:it.name,at:Date.now()+1200};p.emoteNext=null}}
 this.score()
 this.sync()
 }
 tick(now){
 if(!this.t?.started)for(let p of [...this.players])if(!p.bot&&!p.c&&!p.left&&now-p.off>60000)this.drop(p)
 let h=this.hand
 if(h&&!h.end){
 let p=h.p[h.turn]
 if(p.bot){if(botTurn(h,p,now))this.after()}
 else if(p.left&&this.t)h.move(p,'fold'),this.after()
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
 if(c.busy)return
 if(d.cmd==='resume'){
 let q=sessions.get(d.token)
 if(q)return q.room.attach(q,c)
 return send(c,{error:'席の保留時間が終了しました。もう一度参加してください。'})
 }
 if(!['quick','create','join','tourney','botmatch'].includes(d.cmd))return
 // クイック参加は mode:'human' で人だけの卓、ほかは空席をBOTで埋める卓。botmatch はBOT戦専用の卓を作る
 let qmode=d.cmd==='quick'?(d.mode==='human'?'human':'mixed'):d.cmd==='botmatch'?'bot':'human'
 if(d.cmd==='tourney'&&!Object.hasOwn(PRESETS,d.preset))return
 let humans=r=>r.players.filter(p=>!p.bot&&!p.left).length
 let room=d.cmd==='quick'?[...rooms.values()].filter(r=>!r.priv&&r.mode===qmode&&humans(r)<9&&r.players.length<9).sort((a,b)=>humans(b)-humans(a)||b.ready().length-a.ready().length)[0]:d.cmd==='join'?rooms.get(d.id):null
 if(d.cmd==='join'&&(!room?.priv||room.players.length>=9))return send(c,{error:'卓が見つからないか、満席です。'})
 if(d.cmd==='join'&&room.t?.started)return send(c,{error:'このトーナメントはすでに始まっています。'})
 if(!room&&rooms.size>=100)return send(c,{error:'混雑しています。時間をおいて再度お試しください。'})
 // 座る卓を決める(ログインの確認を待つ間に卓が消えたり満席になったりしたら、決め直す)
 const seatIn=who=>{
  let r=room&&rooms.has(room.id)&&room.players.length<9?room:null
  if(!r&&d.cmd==='join')return send(c,{error:'卓が見つからないか、満席です。'})
  ;(r||new Room(d.cmd!=='quick',d.cmd==='tourney'?d.preset:null,qmode)).add(c,who)
 }
 // ログインしていれば、名前と他の人に見せる装備を付けて座る
 if(store&&typeof d.auth==='string'&&d.auth.length<120){c.busy=true;store.auth(d.auth).then(async u=>{
  if(c.readyState!==1)return
  seatIn(u?{id:u.publicId,name:u.name,look:await store.publicLook(u).catch(()=>null)}:null)
 }).catch(()=>{if(c.readyState===1)seatIn(null)}).finally(()=>{c.busy=false});return}
 seatIn(null);return
 }
 if(p.c!==c)return
 let r=p.room,h=r.hand
 if(d.cmd==='leave'){c.p=null;r.drop(p);return c.close()}
 if(d.cmd==='buy'&&!r.t&&!p.cash&&(!h||h.end||!h.p.includes(p))){p.cash=2000;r.sync();return}
 if(d.cmd==='start'){if(p.host)r.start(Date.now());return}
 // エモート: 自分の使えるもの(装備しているエモート、なければ初期配布)だけ。3秒に1回まで
 if(d.cmd==='emote'){let id=String(d.id||'');if(!emoteList(p).includes(id)||Date.now()-(p.emote?.at||0)<3000)return;p.emote={id,name:catalog.byId.get(id).name,at:Date.now()};r.sync();return}
 if(!h||h.end||r.no!==d.no||d.seq!==h.seq||Date.now()>=r.until)return
 if(h.move(p,d.cmd,d.n))r.after()
 })
 c.on('close',()=>{let p=c.p;if(p?.c===c){p.c=null;p.off=Date.now();p.room.sync()}})
})
setInterval(()=>{for(let r of rooms.values())r.tick(Date.now())},300)
setInterval(()=>{for(let c of ws.clients){if(!c.alive)c.terminate();else{c.alive=false;c.ping()}}},15000)
server.listen(port,'0.0.0.0',()=>{for(let a of Object.values(networkInterfaces()).flat())if(a.family==='IPv4'&&!a.internal)console.log('NOIR http://'+a.address+':'+port+'/')})
