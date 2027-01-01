import {Hand,nextButton} from './multi.mjs'
import {PRESETS,LEVELS,Clock,fieldInfo,chipRace,unit as T_UNIT} from './tourney.mjs'
import {advice} from './ai.mjs'
import {ladder} from './icm.mjs'
import {itmLine,handForHand,draw as drawSeats,worstSeat,plan,placeRound,nextBlinds} from './mtt.mjs'
import {WebSocketServer} from 'ws'
import {createServer} from 'node:http'
import {randomBytes,randomInt,createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import {join} from 'node:path'
import {BotPool,botPlayer,plan as botPlan,botTurn,afterHand,someStyle,BOT_CONFIG} from './bots/seats.mjs'
import {loadCatalog} from './cosmetics/load.mjs'
import {botPool,publicEquipment} from './cosmetics/catalog.mjs'
import {Store,WALLET} from './store/store.mjs'
import {createApi} from './api.mjs'
import {Stops} from './stops.mjs'
import {stopText} from './stopnote.mjs'
import {chips} from './money.mjs'
import {spin,odds,byPlace,SPLIT,splitTxt} from './roulette.mjs'
import {Official,RULES as TIMES,HOST,FORM,titleOf} from './official.mjs'
import {VERSION as RULES} from './tourrules.mjs'
import {Book,trialKey} from './season/book.mjs'
import {Daily} from './daily.mjs'
import {Box} from './ticket/box.mjs'
import {Shop,BUNDLE} from './shop/shop.mjs'
import {AppleId} from './shop/apple.mjs'
import {GoogleId} from './account/google.mjs'
import {Mailer} from './account/mailer.mjs'
import {Identity} from './account/identity.mjs'
import {Ranked} from './ranked.mjs'
const files=new Map([['/club.glb',readFileSync(join(__dirname,'club.glb'))],['/venue.glb',readFileSync(join(__dirname,'venue.glb'))],['/noir-club.glb',readFileSync(join(__dirname,'noir-club.glb'))],['/noir-dealer.glb',readFileSync(join(__dirname,'noir-dealer.glb'))],['/noir-guests.glb',readFileSync(join(__dirname,'noir-guests.glb'))],['/noir-hero.glb',readFileSync(join(__dirname,'noir-hero.glb'))],['/',readFileSync(join(__dirname,'Lobby.html'))],
 ...(()=>{try{return [['/lounge',readFileSync(join(__dirname,'Lounge.html'))],['/season',readFileSync(join(__dirname,'Season.html'))]]}catch{return []}})(),
 ...(()=>{try{return readdirSync(join(__dirname,'art','season')).filter(f=>/^[\w-]+\.webp$/.test(f)).map(f=>['/art/season/'+f,readFileSync(join(__dirname,'art','season',f))])}catch{return []}})(),   // シーズンの報酬の絵と、着けた時の柄
 ...(()=>{try{return [['/ticket',readFileSync(join(__dirname,'Ticket.html'))],...readdirSync(join(__dirname,'art','ticket')).filter(f=>/^[\w-]+\.webp$/.test(f)).map(f=>['/art/ticket/'+f,readFileSync(join(__dirname,'art','ticket',f))])]}catch{return []}})(),   // くじのチケット。閉じている間は pack.cjs がファイルを作らないので、配る物が無い
 ...readdirSync(join(__dirname,'art')).filter(f=>/^[\w-]+\.(webp|glb|woff2)$/.test(f)).map(f=>['/art/'+f,readFileSync(join(__dirname,'art',f))]),
 ...(()=>{try{return readdirSync(join(__dirname,'art','cards')).filter(f=>/^[\w-]+\.webp$/.test(f)).map(f=>['/art/cards/'+f,readFileSync(join(__dirname,'art','cards',f))])}catch{return []}})(),
 ...(()=>{try{return readdirSync(join(__dirname,'art','geki')).filter(f=>/^[\w-]+\.(woff2|txt)$/.test(f)).map(f=>['/art/geki/'+f,readFileSync(join(__dirname,'art','geki',f))])}catch{return []}})(),
 ...(()=>{try{return readdirSync(join(__dirname,'art','home','me')).filter(f=>/^[\w-]+\.webp$/.test(f)).map(f=>['/art/home/me/'+f,readFileSync(join(__dirname,'art','home','me',f))])}catch{return []}})(),   // ホームに座る自分の絵(仮面×衣装、mine.mjs)
 ...(()=>{try{return readdirSync(join(__dirname,'art','home')).filter(f=>/^[\w-]+\.(webp|png)$/.test(f)).map(f=>['/art/home/'+f,readFileSync(join(__dirname,'art','home',f))])}catch{return []}})()])   // 1枚ずつの高画質の札、ホームの絵、登録の Google の印(png)
// スマホ対応: ホーム画面に追加(PWA)用のファイル。無ければ配らない
for(const f of ['manifest.webmanifest','sw.js','icon-180.png','icon-192.png','icon-512.png']){try{files.set('/'+f,readFileSync(join(__dirname,f)))}catch{}}
for(const [route,f] of [['/privacy','privacy.html'],['/support','support.html']]){try{files.set(route,readFileSync(join(__dirname,f)))}catch{}}
// 効果音とBGM(audio/*.mp3)
// 本人の NOIR9-Rig(骨格つきキャラ。体・仮面4・衣装3・動き、それぞれ卓用の _lod)。ラウンジと、これから卓の人物が使う
try{for(const f of readdirSync(join(__dirname,'avatars')))if(/^[\w-]+\.glb$/.test(f))files.set('/avatars/'+f,readFileSync(join(__dirname,'avatars',f)))}catch{}
// 本人のスタンプ(エモート20種、192px の webp、台帳の thumbnail)。卓とラウンジが使う
try{for(const f of readdirSync(join(__dirname,'assets','thumbnails','emotes')))if(/^[\w-]+\.webp$/.test(f))files.set('/assets/thumbnails/emotes/'+f,readFileSync(join(__dirname,'assets','thumbnails','emotes',f)))}catch{}
// 本人の Regalia(王冠3種とトロフィー Open)。ラウンジが使う
try{for(const f of readdirSync(join(__dirname,'regalia')))if(/^[\w-]+\.glb$/.test(f))files.set('/regalia/'+f,readFileSync(join(__dirname,'regalia',f)))}catch{}
try{for(const f of readdirSync(join(__dirname,'audio')))if(f.endsWith('.mp3'))files.set('/audio/'+f,readFileSync(join(__dirname,'audio',f)))}catch{}
// 3Dデータ(.glb)は端末に残してもらい、開くたびに「変わったか」だけを確かめる(同じなら 304 で中身は送らない)
const etags=new Map([...files].filter(([p])=>p.endsWith('.glb')).map(([p,b])=>[p,'"'+createHash('sha256').update(b).digest('base64url').slice(0,22)+'"']))
const sameTag=(h,tag)=>String(h||'').split(',').some(x=>x.trim().replace(/^W\//,'')===tag)
const TYPES={'.woff2':'font/woff2','.mp3':'audio/mpeg','.webp':'image/webp','.glb':'model/gltf-binary','.png':'image/png','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json'}
// アプリ版(Capacitor)からの接続を許す送り元。NOIR_ORIGINS にカンマ区切りで足せる
// 接続を断った理由の直近20件(/diag で見る。送り元とアドレスだけで個人情報は持たない)
const rejected=[]
const ORIGINS=new Set(['capacitor://localhost','https://localhost','http://localhost',...(process.env.NOIR_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)])
const BOOT=new Date(),rooms=new Map(),events=new Map(),sessions=new Map(),port=Number(process.env.PORT||8790)
// 試験用: NOIR_PACE を 0.05 などにするとハンド間の待ち時間を縮める(既定1)
const PACE=Number(process.env.NOIR_PACE)||1
const STALE=Number(process.env.NOIR_STALE)||90   // 大会の記録がこの秒数より長く書かれなければ、止まった大会と見なす(短くするのは試験だけ)
const sameHost=(origin,req)=>{let hosts=[req.headers.host,...String(req.headers['x-forwarded-host']||'').split(',')].map(x=>x?.trim()).filter(Boolean);return hosts.some(h=>['http://'+h,'https://'+h].includes(origin))||ORIGINS.has(origin)}
// API は台帳と保存先ができてから作る(このファイルでは下で定義しているため、最初の呼び出しで作る)
let api=null
const server=createServer((req,res)=>{
 let path=req.url.split('?')[0]
 if(path.startsWith('/api/'))return void (api||=createApi({store,catalog,allowOrigin:sameHost,official,book,shop,daily,tickets,stops,ranked}))(req,res,path)
 if(path==='/diag'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({clients:ws.clients.size,rejected}))}
 // NOIR 9 が開く大会の一覧と詳細。list=受付中と進行中、soon=これからの回。アプリ版からも読めるよう、許可した送り元には CORS を返す
 if(path==='/tournaments'||path.startsWith('/tournaments/')){
  let o=req.headers.origin,head={'Content-Type':'application/json','Cache-Control':'no-store'};if(o&&sameHost(o,req))head['Access-Control-Allow-Origin']=o
  let id=path.slice(13),body
  if(!id){let now=Date.now();body={now,soon:official.soon(now).map(o=>soonSummary(o,now)),list:[...events.values()].filter(e=>e.pub).map(e=>e.summary(now)).sort((a,b)=>({open:0,late:1,running:2,over:3}[a.status]-{open:0,late:1,running:2,over:3}[b.status])||b.entries-a.entries).slice(0,40)}}
  else{let e=events.get(id);body=e?.pub?e.detail():kindAt(id);if(!body){res.writeHead(404,head);return res.end('{}')}}
  res.writeHead(200,head);return res.end(JSON.stringify(body))
 }
 if(path==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('ok')}
 if(path==='/solo'){res.writeHead(302,{Location:'/?solo=1','Cache-Control':'no-store'});return res.end()}
 let f=files.get(path)
 if(!f||req.method!=='GET'){res.writeHead(404);return res.end()}
 let ext=path.match(/\.[a-z0-9]+$/)?.[0],tag=etags.get(path)
 if(tag&&sameTag(req.headers['if-none-match'],tag)){res.writeHead(304,{ETag:tag,'Cache-Control':'public, no-cache'});return res.end()}
 res.writeHead(200,{'Content-Type':TYPES[ext]||'text/html; charset=utf-8','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':ext==='.mp3'||ext==='.webp'?'public, max-age=604800':tag?'public, no-cache':'no-store',...(tag&&{ETag:tag})});res.end(f)
})
const ws=new WebSocketServer({server,maxPayload:1024,perMessageDeflate:false})
const code=()=>Array.from({length:8},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
const send=(c,data)=>{if(c?.readyState===1&&c.bufferedAmount<65536)c.send(JSON.stringify(data))}
// 着せ替えの台帳と BOT 100体(BOT の装備は台帳の BOT 用の候補から選ぶ)
const catalog=loadCatalog(join(__dirname,'assets','cosmetics','manifests'))
const bots=new BotPool(botPool(catalog))
// アカウントの保存先(Neon の PostgreSQL)。DATABASE_URL がなければアカウント機能だけ止まり、卓は今まで通り動く
const store=process.env.DATABASE_URL?new Store(process.env.DATABASE_URL,catalog):null
// 運営が止めたアカウント(stops.mjs)。止めた時に、今の席から外して理由を伝える。始まった大会の席は残り、退席した人と同じに扱う
const stops=store?new Stops({store,kick:(pid,st)=>{
 let all=[...rooms.values()].flatMap(r=>r.players).concat([...events.values()].flatMap(e=>[...e.rail]))
 for(let p of new Set(all))if(!p.left&&p.pid&&String(p.pid)===String(pid)){let c=p.c;p.room.drop(p);if(c){c.p=null;send(c,{error:stopText(st),note:true})}}
}}):null
// 運営の大会(official.mjs)。NOIR_OFFICIAL は試験用: 'off' で開かない、JSON({limit,rows})でその予定にする(保存してある予定より優先。ask:[] を付けると、決まりが未定でも開く)
// NOIR_OFFICIAL_ASK=none も試験用で、決まり(tourrules.mjs)が全部決まった物として動かす。本番とお試し用には付けない
const official=new Official({store,rules:{...TIMES,beat:STALE*333},...(process.env.NOIR_OFFICIAL_ASK==='none'&&{ask:[]}),log:(...a)=>console.log('NOIR 大会',...a),
 ...(!process.env.NOIR_OFFICIAL?{}:process.env.NOIR_OFFICIAL==='off'?{plan:{rows:[]}}:(p=>({plan:p,...(p.ask&&{ask:p.ask})}))(JSON.parse(process.env.NOIR_OFFICIAL))),
 make:({id,size,base})=>new Event(FORM[size].preset,size,0,{official:true,id,base})})
// お試し: 保存先のないサーバーでは、賞金は画面に出るだけで、チップは動かない。お試し用のサイトでは、1人でも試せるように10秒待ってもそろわない席にAIが座る
const TRIAL=!store,TRIAL_AI=TRIAL&&(process.env.NOIR_TRIAL_AI==='1'||/staging/.test(process.env.RENDER_SERVICE_NAME||''))
const loadOfficial=()=>official.load().catch(e=>{console.warn('NOIR 大会の予定を読めない',e.message);setTimeout(loadOfficial,30000).unref()})
if(!store)loadOfficial()
// シーズン1。始める月は環境変数 NOIR_S1(例 2027-02)。決まるまで本番には何も出ない。お試し用(staging)では毎月、同じ中身で動く(NOIR_S1=trial でも同じ)
const S1=process.env.NOIR_S1||'',book=new Book({store,catalog,first:S1,rolling:S1==='trial'||!S1&&/staging/.test(process.env.RENDER_EXTERNAL_HOSTNAME||''),sale:process.env.NOIR_S1_SALE==='1'})
// 買い物・返金・Apple でサインイン・退会。試験の購入(TestFlight と審査)は NOIR_IAP_SANDBOX=1 の所だけで使える
// 登録の方法。Google とメールは、鍵(環境変数)がそろっている所だけで使える。ない間は、画面にボタンも出ない
const ENV=process.env,ids=store?new Identity({store,apple:new AppleId({aud:BUNDLE}),
 google:ENV.GOOGLE_CLIENT_ID&&ENV.GOOGLE_CLIENT_SECRET?new GoogleId({web:ENV.GOOGLE_CLIENT_ID,secret:ENV.GOOGLE_CLIENT_SECRET,ios:ENV.GOOGLE_IOS_CLIENT_ID}):null,
 mail:ENV.BREVO_API_KEY&&ENV.MAIL_FROM?new Mailer({key:ENV.BREVO_API_KEY,from:ENV.MAIL_FROM}):null}):null
const shop=store?new Shop({store,book,ids,sandbox:process.env.NOIR_IAP_SANDBOX==='1'}):null
// 進みに数える対戦: 公開の卓とBOT卓で、自分で1回以上操作した対戦(時間切れだけの席は数えない)。友達の卓と大会は、仲間どうしで回数を稼げるので数えない
// 毎日の課題(daily.mjs)。どの卓でも、自分で1回以上操作した対戦を数える。終わった課題は本人だけに送り、画面は次の対戦が配られてから知らせる(勝ち負けを先に見せない)
const daily=new Daily(process.env.NOIR_DAILY==='off'?{}:{store,trial:book.trial,gift:(m,n)=>tickets.loginGift(m,n)})   // NOIR_DAILY=off は賞金の試験用
// くじのチケット(ticket/)。中身と配り方が決まって table.mjs の OPEN を true にするまで閉じている
const tickets=new Box({store,trial:book.trial})
const ranked=new Ranked({store})
const countDaily=(p,x,n=0)=>daily.hand(p.sk,x).then(got=>{if(got.length)send(p.c,{daily:{got:got.map(({title,chips})=>({title,chips})),trial:daily.trial}})}).catch(e=>{if(n<3)setTimeout(()=>countDaily(p,x,n+1),4000*(n+1)).unref();else console.warn('NOIR daily',e.message)})
const countHand=(p,id,at,n=0)=>book.hand(p.sk,id,at).catch(e=>{if(n<3)setTimeout(()=>countHand(p,id,at,n+1),4000*(n+1)).unref();else console.warn('NOIR season hand',e.message)})
if(store)store.init(bots.roster).then(()=>store.botOverrides()).then(rows=>{
 // 運営が DB で変えた BOT の装備と稼働停止を反映する
 for(let r of rows){let b=bots.roster.find(x=>x.id===r.bot_id);if(!b)continue;if(!r.enabled)bots.disabled.add(b.id);if(r.equipment)b.equipment=r.equipment;if(r.growth?.hands)b.growth=r.growth}
 console.log('NOIR DB ready');loadOfficial();tickets.init().catch(e=>console.warn('NOIR ticket',e.message))
 // サーバーが止まって続けられなくなった大会の賞金を、残っていた人で等分する。入れ替えの間は前のサーバーがまだ動かしていることがあるので、起動から10分は見直す。
 // そのあとは、ほかに動いている大会がなければ見ない(保存先を休ませる)
 const sweep=()=>store.stopRuns({sec:STALE,live:[...events.keys()]}).then(({paid,left})=>{for(let x of paid)console.log('NOIR 止まった大会',x.run,x.list.length+'人');return left}).catch(e=>{console.warn('NOIR stop',e.message);return 1}).then(left=>{if(left||Date.now()-BOOT<600000)setTimeout(sweep,STALE*334).unref()})
 sweep()
 // 参加費があった時の大会で、賞金を配る前に止まった物の参加費を払い戻す(参加無料にした最初の起動で要る)
 store.refundOrphans(BOOT).then(n=>{if(n)console.log('NOIR refunded',n)}).catch(e=>console.warn('NOIR refund',e.message))
 // BOT の戦績は1分ごとにまとめて保存する
 setInterval(()=>{let list=bots.roster.filter(b=>b.dirty);if(!list.length)return;for(let b of list)b.dirty=false;store.saveBotGrowth(list).catch(e=>{for(let b of list)b.dirty=true;console.warn('BOT戦績の保存に失敗',e.message)})},60000).unref()
}).catch(e=>{console.warn('NOIR DB init failed',e.message);loadOfficial()})
// 卓で見せる飾り(フレームの色・ネームプレートの色・称号)と、使えるエモート。色と名前は台帳から引く
const lookOf=id=>catalog.byId.get(id)?.look||{}
const deco=l=>l?{frame:lookOf(l.frame).metal||null,plate:l.nameplate?[lookOf(l.nameplate).base||null,lookOf(l.nameplate).text||null]:null,title:catalog.byId.get(l.title)?.name||null,ring:lookOf(l.frame).ring||null}:null
const STARTER_EMOTES=catalog.starters.emote||[]
// 卓の人物(本人の NOIR9-Rig)の見た目: 仮面(アバターの look.mask)・衣装の型(衣装の cut)・色(dye 1〜8、無ければ衣装の地色)。
// 装備がない人(ゲスト・BOT)は名前から決まった姿にする(毎回同じ)
const RIG_MASKS=['horse','jackal','owl','fox'],RIG_CLOTHES=['suit','jacket','tank']
const rigOf=(l,seed,bot)=>{let h=0;for(const c of String(seed||''))h=(h*31+c.charCodeAt(0))>>>0
 let a=l?lookOf(l.avatar):{},o=l?lookOf(l.outfit):{}
 let mask=RIG_MASKS.includes(a.mask)?a.mask:RIG_MASKS[(Number.isInteger(a.face)?a.face:h)%4]
 let cloth=RIG_CLOTHES.includes(o.rig)?o.rig:o.cut?(o.cut==='knit'?'tank':o.cut==='jacket'||o.cut==='vest'?'jacket':'suit'):RIG_CLOTHES[(h>>>4)%3]
 let dye=Number.isInteger(l?.dye)&&l.dye>0?l.dye:o.base?0:1+((h>>>8)%8)
 return {mask,cloth,dye,base:o.base||null,auto:!!bot||!RIG_MASKS.includes(a.mask),watch:l?lookOf(l.watch).glb||null:null,pin:l?lookOf(l.pin).img||null:null}}   // auto: 本人が仮面を選んでいない(卓で偏らないよう並べ替えてよい)
const emoteList=p=>(p.look?.emotes?.length?p.look.emotes:STARTER_EMOTES).filter(id=>catalog.byId.get(id)?.slot==='emote').slice(0,4)
const names=['オリオン','シリウス','ルナ','アトラス','ノヴァ','レオ','ベガ','リゲル','ソル','ミラ','アルタイル','スピカ','ポラリス','ゼノ','アレス','ネロ','クロノ','イオ']
// トーナメント1つ(1卓でも複数卓でも)。卓(Room)をまたぐ時計・順位・エントリー数・卓の組み替えを受け持つ。
const MAX_ENTRIES=30
// どの大会も参加は無料で、保有チップは減らない。賞金があるのは NOIR 9 が開く大会だけで、総額は運営の基準額とルーレットで決まる。友達戦とAI練習に賞金はない。換金はしない
// ブラインド表(詳細タブ)と、受付前の回の要約・詳細。形は Event の summary / detail と同じ
const blindRows=(cfg,anteFrom,lateLevel)=>LEVELS.slice(0,24).map(L=>({level:L.level,sb:L.sb,bb:L.bb,ante:L.level>=anteFrom?L.ante:0,min:cfg.min,brk:cfg.breakEvery&&L.level%cfg.breakEvery===0?cfg.breakMin:0,late:L.level===lateLevel,color:L.chip}))
// 運営の大会の、開く前の要約と詳細(official.mjs の soon の1つ)
const plate=(id,size,base)=>({id,base,limit:official.plan.limit,perDay:official.plan.rows.find(r=>r.id===id)?.perDay||null,kind:size+'人卓',about:FORM[size].min,split:splitTxt(size),trial:TRIAL?TRIAL_AI?2:1:0})
const soonSummary=(o,now=Date.now())=>{let c=PRESETS[FORM[o.size].preset];return {code:o.id,name:titleOf(o.size),...plate(o.id,o.size,o.base),preset:FORM[o.size].preset,status:'soon',size:o.size,stack:c.stack,min:c.min,host:HOST,startAt:o.at,entries:0,left:0,max:o.size,anteFrom:1,lateLevel:0,lateMode:'preset',pool:0,itm:SPLIT[o.size].length}}
const soonDetail=(o,now=Date.now())=>({...soonSummary(o,now),odds:odds(o.size,o.base),rows:blindRows(PRESETS[FORM[o.size].preset],1,0),players:[],places:[],prizes:[]})
// 種類の番号(例 k3)→ 今受付中の卓、なければ次に開く回。開かない種類は「ない」と答える
const kindAt=id=>{let ev=official.open.get(id);if(ev)return ev.detail();let o=official.soon().find(o=>o.id===id);return o?soonDetail(o):null}
// 1卓だけの大会で使う席の番号。3人と5人は、9つの席の中で離して座る
const SPOTS={3:[0,3,6],5:[0,2,4,5,7]},spots=size=>SPOTS[size]||[...Array(size).keys()]
const entering=new Set()   // 大会に入る手続き中のアカウント(同時に押しても1席だけ)
const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
class Event{
 // opt: official=NOIR 9 が開く1卓の大会(これだけが一覧に載り、賞金がある。id=種類の番号、base=基準額。席がそろったら始まり、途中参加と再エントリーはない) / anteFrom=アンティを始めるレベル(1か3) / late='preset'(プリセットのレベルまで)か'break'(最初の休憩の終わりまで)
 constructor(preset,size,ai=0,opt={}){
 do{this.code=code()}while(events.has(this.code)||rooms.has(this.code))
 this.ai=ai;this.official=!!opt.official;this.ranked=!!opt.ranked;this.pub=!!this.official;this.closed=false;this.id=this.official?opt.id:null;this.base=this.official?opt.base:0;this.spin=null;this.settled=false;this.anteFrom=opt.anteFrom===3?3:1;this.lateMode=opt.late==='break'&&PRESETS[preset].breakEvery?'break':'preset';this.made=Date.now();this.host=this.official?HOST:''
 Object.assign(this,{preset,size,started:false,over:false,clock:null,entries:0,places:[],total:0,tables:[],h4h:false,open:null,round:[],ft:false,brk:null,rail:new Set(),no:0})
 events.set(this.code,this)
 }
 get cfg(){return PRESETS[this.preset]}
 get title(){return this.ranked?'レート戦（5人勝負）':this.official?titleOf(this.size):this.cfg.name}
 get max(){return this.official||this.ranked?this.size:MAX_ENTRIES}
 // 賞金の総額。ルーレットで決まるまでは0(友達戦とAI練習はいつも0)
 get pool(){return this.spin?this.spin.total:0}
 get itm(){return this.official?(this.spin?this.spin.prizes.length:SPLIT[this.size].length):itmLine(Math.max(2,this.started?this.entries:this.players().length))}
 // 運営の大会だけが持つ、一覧と卓の画面に出す情報
 meta(now){return this.official?{official:true,...plate(this.id,this.size,this.base),until:this.until||null,spin:this.spin&&{...this.spin,ago:now-this.spunAt}}:{}}
 // 席が全部そろい、全員の通信がつながっていれば始められる(5人レート戦は15秒待って揃わなければAIを補充)
 ready(now){
 let list=this.players(),wait=this.ranked?15000:10000
 if((this.ranked||TRIAL_AI)&&list.length&&list.length<this.size&&now-(this.since||=now)>=wait)while(this.players().length<this.size){this.ai++;this.addBot()}
 if(!list.length)this.since=0
 return this.players().length===this.size&&this.players().every(p=>p.ai||p.c&&!p.left)
 }
 humans(){return [...this.players(),...this.rail].filter(p=>!p.ai)}
 // 練習モード: 人が1人だけで、ほかは AI。ICM の目安を見せるのはこのときだけ(設計書 5.2)
 practice(){return !this.official&&!this.ranked&&this.ai>0&&this.humans().length===1}
 // AI の席。受付中に空きのある卓へ座らせる
 addBot(){
 let r=this.tables.find(t=>t.players.length<this.size)||new Room(true,this)
 let used=new Set(this.players().map(p=>p.name)),opts=names.filter(n=>!used.has(n));if(!opts.length)opts=names.map(n=>n+'Ⅱ').filter(n=>!used.has(n))
 let seat=[0,4,7,2,5,1,6,3,8].filter(x=>spots(this.size).includes(x)).find(x=>!r.players.some(p=>p.seat===x))
 r.players.push({seat,name:opts[randomInt(opts.length)],cash:this.cfg.stack,room:r,ai:true,mind:someStyle(bots.roster),ev:this})
 }
 players(){return this.tables.flatMap(r=>r.players)}
 alive(){return this.players().filter(p=>!p.out)}
 // 時計の位置に、このトーナメントのアンティの開始レベルを当てはめる(アンティ前のレベルは0)
 blinds(L){if(!L)return L;let a=x=>x&&{...x,ante:x.level>=this.anteFrom?x.ante:0};return {...a(L),next:a(L.next)}}
 level(now=Date.now()){return this.clock?this.blinds(this.clock.at(now)):null}
 // レイトレジスト(と再エントリー)を受け付ける最後のレベル。'break' なら最初の休憩の前のレベルで、休憩中も受け付ける
 get lateLevel(){return this.lateMode==='break'?this.cfg.breakEvery:this.cfg.late}
 lateOpen(now=Date.now()){if(this.official||this.ranked||!this.started||this.over||this.ft)return false;let L=this.level(now);return L.level<=this.lateLevel||this.lateMode==='break'&&L.onBreak&&L.level===this.lateLevel+1}
 // 運営の大会・レート戦は、同じアカウントで1席だけ。通信が切れていた人は、もう一度エントリーを押せば取ってある席に戻る
 back(c,who){
 let mine=(this.official||this.ranked)&&who?.pid&&[...this.players(),...this.rail].find(p=>p.pid===who.pid&&(this.started||!p.left))
 if(!mine)return false
 if(mine.c||mine.out)send(c,{error:mine.out?'この試合は'+mine.out+'位で終わりました。':'この試合には、すでに参加しています。'})
 else{mine.left=false;sessions.set(mine.token,mine);mine.room.attach(mine,c)}   // 通信が切れたまま時間がたっても、残っている自分の席に戻れる
 return true
 }
 full(){return this.players().length+this.rail.size>=this.max}
 // 受付。参加は無料で、保有チップは読みも減らしもしない(残高0でもよい)。運営の大会は、決まりを見たことと、賞金を渡すアカウントと、1日の回数を確かめる
 async enter(c,who,d={}){
 if(this.back(c,who))return
 if(this.full())return send(c,{error:'この卓は満席になりました。'})
 if(this.official){
  if(d.rules!==RULES)return send(c,{error:'大会の決まりを確かめてから参加してください。画面が古い時は、アプリを開き直してください。'})
  if(d.adult!==true)return send(c,{error:'大会に出られるのは、18歳以上で、日本に住んでいる人だけです。あてはまる時は、確かめの欄を押してから参加してください。'})
  if(store){
   if(!who?.pid)return send(c,{error:'NOIR 9 の大会は、ラウンジでアカウントを作ると無料で参加できます。'})
   if(entering.has(who.pid))return send(c,{error:'参加の手続き中です。少し待ってください。'})
   entering.add(who.pid)
   let why=await official.block(who.pid,this).catch(()=>'参加の記録を確かめられませんでした。時間をおいてください。').finally(()=>entering.delete(who.pid))
   if(why)return send(c,{error:why})
   if(c.readyState!==1)return
   if(!events.has(this.code)||this.started||this.full())return send(c,{error:'席がうまりました。もう一度、一覧から選んでください。'})
  }
 }
 this.add(c,who)
 }
 // 受付前の席: 空きのある卓に座る(開始時に全員の席を抽選し直す)
 add(c,who=null){
 let r=this.tables.find(t=>t.players.length<this.size)||new Room(true,this)
 r.add(c,who,{host:!this.official&&!this.players().some(p=>!p.ai)})
 }
 // レイトレジスト: 人数の一番少ない卓のランダムな空席へ。全卓が満席なら新しい卓を作る(バランシングで人が移ってくる)
 late(c,who=null){
 let r=[...this.tables].sort((a,b)=>a.count()-b.count())[0]
 if(r.count()>=this.size)r=new Room(true,this)
 this.entries++;this.total+=this.cfg.stack
 r.add(c,who,{late:true})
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
 // 賞金のルーレット: 参加者が決まって受付を締めたこの時に、1回だけ回す。画面で回り終わる(約11秒)まで配らない
 if(this.official){this.entrants=all.filter(p=>p.pid).map(p=>p.pid);this.spin=spin(this.size,this.base,randomInt);this.spunAt=now;this.clock=new Clock(this.preset,now+12000*PACE)}
 this.tables=[]
 plan.forEach((list,i)=>{let r=old[i]||new Room(true,this);r.players=[];r.button=-1;r.lastBB=-1;if(!this.tables.includes(r))this.tables.push(r);for(let {p,seat} of list){p.room=r;p.seat=spots(this.size)[seat];r.players.push(p)}})
 for(let r of old)if(!this.tables.includes(r))rooms.delete(r.id)
 this.tables.forEach((r,i)=>{r.no2=i+1;r.until=now+(this.spin?12000:5000)*PACE})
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
 if(rest.length===1&&!rest[0].out){rest[0].out=1;this.places.push({name:rest[0].name,place:1,p:rest[0]});this.over=true;this.clock.pause(Date.now());this.settle()}
 this.places.sort((a,b)=>a.place-b.place)
 this.recordRanked()
 if(this.official&&busted.length)official.record(this)
 this.sync()
 }
 recordRanked(){
 if(!this.ranked)return
 let todo=this.places.filter(x=>x.p&&!x.p.ai&&!x.p.ratedDone&&(x.p.pid||x.p.sk||!store))
 if(!todo.length)return
 for(let x of todo)x.p.ratedDone=true
 let entries=todo.map(x=>({pid:x.p.pid||x.p.sk||x.p.token,name:x.name,place:x.place}))
 ranked.recordPlacement(entries,Date.now()).then(ups=>{for(let u of ups){let x=todo.find(q=>(q.p.pid||q.p.sk||q.p.token)===u.pid);if(x?.p?.c)send(x.p.c,{rated:u})}}).catch(e=>console.warn('NOIR ranked',e.message))
 }
 ranking(){return this.places.map(({name,place,prize,p})=>({name,place,prize:prize||0,...(p.ai&&{ai:true})}))}
 info(now,me,room){
 let base={code:this.code,race:room.race||null,preset:this.preset,name:this.title,ranked:this.ranked,...this.meta(now),stack:this.cfg.stack,size:this.size,started:this.started,over:this.over,host:!!me.host,
  entries:this.started?this.entries:this.players().length,pub:this.pub,anteFrom:this.anteFrom,lateLevel:this.lateLevel,lateMode:this.lateMode,pool:this.pool,prizes:this.prizes(),
  places:this.ranking()}
 if(!this.started)return base
 let L=this.level(now),alive=this.alive().sort((a,b)=>b.cash-a.cash)
 return {...base,level:L.level,sb:L.sb,bb:L.bb,ante:L.ante,next:L.next,msLeft:L.msLeft,msToBreak:L.msToBreak,onBreak:L.onBreak,paused:L.paused,chip:room.chip,colorUp:L.colorUp,
  field:fieldInfo(alive.map(p=>p.cash),this.entries,L.bb,this.total),rank:me.out||alive.indexOf(me)+1,out:me.out||0,
  tables:this.tables.length,table:room.no2||1,itm:this.itm,h4h:this.h4h,ft:this.ft&&this.entries>this.size,moved:me.moved??null,
  guide:this.guide(room,me),late:this.lateOpen(now)?this.lateLevel:0,canReenter:!!(me.out&&me.out!==1&&!me.reentered&&this.lateOpen(now))}
 }
 // 練習モードで、自分の番のときだけ AI の目安(どうするか、勝率、必要な勝率、バブルファクター)
 guide(room,me){
 let h=room.hand;if(!this.practice()||me.ai||!h||h.end||h.p[h.turn]!==me)return null
 let k=room.id+':'+room.no+':'+h.seq;if(this.gk!==k){this.gk=k;try{this.gv=advice(viewOf(room,me))}catch{this.gv=null}}
 return this.gv
 }
 // ロビーの一覧に出す要約。状態は 受付中 / レイト受付中 / 進行中 / 終了
 summary(now=Date.now()){
 let L=this.level(now),cfg=this.cfg
 let status=!this.started?'open':this.over?'over':this.lateOpen(now)?'late':'running'
 return {code:this.code,name:this.title,...this.meta(now),preset:this.preset,status,size:this.size,stack:cfg.stack,min:cfg.min,host:this.host,ai:this.ai,
  entries:this.started?this.entries:this.players().length,left:this.started?this.alive().length:this.players().length,max:this.max,
  level:L?.level||0,sb:L?.sb||0,bb:L?.bb||0,ante:L?.ante||0,onBreak:!!L?.onBreak,msLeft:L?.msLeft||0,paused:!!L?.paused,
  anteFrom:this.anteFrom,lateLevel:this.lateLevel,lateMode:this.lateMode,pool:this.pool,itm:this.itm,ms:now-this.made}
 }
 // 詳細タブ: 概要・ブラインド表・参加者(持ち点の順、敗退者は順位)・入賞ライン
 detail(now=Date.now()){
 let cfg=this.cfg,sum=this.summary(now)
 let rows=blindRows(cfg,this.anteFrom,this.lateLevel)
 let players=[...this.players(),...this.rail].filter((p,i,a)=>a.indexOf(p)===i)
 let alive=players.filter(p=>!p.out).sort((a,b)=>b.cash-a.cash).map((p,i)=>({rank:i+1,name:p.name,cash:this.started?p.cash:cfg.stack,ai:!!p.ai}))
 return {...sum,...(this.official&&{odds:odds(this.size,this.base)}),rows,players:alive.slice(0,60),places:this.ranking().slice(0,60),prizes:this.prizes()}
 }
 // 順位 → 賞金。ルーレットで決まるまでは空
 prizes(){return this.spin?this.spin.prizes:[]}
 // 終わったら賞金を保有チップへ。同じ順位が2人いる時は、その分の賞金を等分する
 settle(tries=1){
 if(!this.spin||this.settled)return;this.settled=true
 let done=this.places.filter(x=>!x.old),list=[]
 byPlace(this.prizes(),done).forEach((v,i)=>{if(!v)return;let x=done[i];x.prize=v;if(x.p?.pid)list.push({playerId:x.p.pid,amount:v,place:x.place})})
 if(store)store.settle(this.code,this.pool,this.entries,list).catch(e=>{console.warn('NOIR settle',this.code,e.message);if(tries<30)setTimeout(()=>{this.settled=false;this.settle(tries+1)},Math.min(60000,10000*tries))})   // 賞金は1回しか入らない(store.settle)
 }
 // 開始前にやめる: 待っている人をロビーへ帰して理由を伝える
 cancel(why){
 let list=[...this.players(),...this.rail];this.close()
 for(let p of list){sessions.delete(p.token);p.left=true;let c=p.c;p.c=null;if(c){c.p=null;send(c,{error:why,note:true})}}
 }
 // 始まったあとに全員が席を立った時: その時の持ち点の順で順位を決めて賞金を配る(総額を見てからやり直せないように)
 finish(){
 let base=this.alive().sort((a,b)=>b.cash-a.cash)
 base.forEach((p,i)=>{let place=1+base.findIndex(q=>q.cash===p.cash);p.out=place;this.places.push({name:p.name,place,p})})
 this.over=true;this.clock.pause(Date.now());this.places.sort((a,b)=>a.place-b.place);this.recordRanked();this.settle()
 }
 close(){if((this.spin||this.ranked)&&this.started&&!this.over&&!this.closed)this.finish();this.closed=true;for(let p of [...this.players(),...this.rail])if(!p.c)sessions.delete(p.token);for(let r of this.tables)rooms.delete(r.id);events.delete(this.code)}
}
// 大会のAIの判断に足す情報: 残っている全員の持ち点(画面に出ている数字)と順位ごとの仮の価値。12人より多いときは使わない(リスクの重みは1)
function riskView(room,p){
 let h=room.hand,ev=room.t,alive=ev.alive(),ok=alive.length<=12
 return ok?{stacks:alive.map(q=>q.cash+(h.p.includes(q)?q.paid:0)),pay:ladder(ev.entries).slice(0,alive.length),hero:alive.indexOf(p),index:h.p.filter(q=>q!==p&&!q.fold).map(q=>alive.indexOf(q))}:null
}
// 練習の目安が使う、手番の人から見た卓の情報(ai.mjs の decide を参照)
function viewOf(room,p){
 let h=room.hand,ev=room.t,l=h.limits(p),L=ev.level(),live=h.p.filter(q=>q!==p&&!q.fold)
 let alive=ev.alive(),ok=alive.length<=12,idx=q=>alive.indexOf(q)
 return {cards:p.cards,board:h.board,pot:h.p.reduce((s,q)=>s+q.paid,0)+h.dead,call:l.call,min:l.min,max:l.max,can:l.can,bet:p.bet,stack:p.cash,bb:h.bb,unit:room.chip,
  opps:live.map(q=>({index:ok?idx(q):-1,stack:q.cash,bet:q.bet,allin:!q.cash})),raised:h.high>h.bb||h.board.length>0&&h.high>0,
  stacks:ok?alive.map(q=>q.cash+(h.p.includes(q)?q.paid:0)):null,pay:ok?ladder(ev.entries).slice(0,alive.length):null,hero:ok?idx(p):-1}
}
class Room{
 // ev: トーナメント(Event)。null なら従来のキャッシュ形式の卓。
 // mode: 'mixed'=空席をBOTで埋める公開卓 / 'human'=人だけ / 'bot'=BOT戦専用(1人+BOT)。トーナメントと友達の卓は人だけ(トーナメントの練習AIは別、p.ai)。
 constructor(priv,ev=null,mode='human'){
 do{this.id=code()}while(rooms.has(this.id)||events.has(this.id))
 this.mode=ev?'human':mode
 this.t=ev;this.chip=ev?.started?ev.level().chip:T_UNIT;if(ev)ev.tables.push(this)
 this.priv=priv;this.players=[];this.no=0;this.button=-1;this.lastBB=-1;this.until=0;rooms.set(this.id,this)
 }
 count(){return this.players.filter(p=>!p.out).length}
 size(){return this.t?.size||9}
 emptySeats(){let used=new Set(this.players.filter(p=>!p.out).map(p=>p.seat));return spots(this.size()).filter(x=>!used.has(x))}
 randomSeat(){let e=this.emptySeats();return e[randomInt(e.length)]}
 // who: ログインしている人のアカウント(名前と見せる装備)。なければ従来どおり星の名前
 add(c,who=null,{host=null,late=false}={}){
 let used=new Set((this.t?this.t.players():this.players).map(p=>p.name)),opts=names.filter(n=>!used.has(n))
 if(!opts.length)opts=names.map(n=>n+'Ⅱ').filter(n=>!used.has(n))
 // 席が敗退者で埋まっているときは、その敗退者を結果画面へ移す
 let seat=late?this.randomSeat():[0,4,7,2,5,1,6,3,8].filter(x=>spots(this.size()).includes(x)).find(x=>!this.players.some(p=>p.seat===x))
 let gone=this.players.find(p=>p.seat===seat);if(gone){this.players=this.players.filter(q=>q!==gone);this.t?.toRail(gone)}
 let name=who?.name&&!used.has(who.name)?who.name:opts[randomInt(opts.length)]
 let p={seat,name,account:who?.id||null,pid:who?.pid||null,sk:who?.pid||c.sk||null,look:who?.look||null,cash:this.t?this.t.cfg.stack:2000,token:randomBytes(24).toString('hex'),room:this,host:host??!this.players.length,ev:this.t}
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
 send(p.c,{rail:{name:ev.title,me:p.name,place:p.out,over:ev.over,places:ev.ranking(),pool:ev.pool,prizes:ev.prizes(),entries:ev.entries,canReenter:!!(p.out&&!p.reentered&&ev.lateOpen())}})
 }
 drop(p){
 sessions.delete(p.token);p.left=true;p.c=null
 let ev=this.t
 if(p.railed){ev.rail.delete(p);if(!ev.humans().some(q=>!q.left))ev.close();return}
 // 開始後のトーナメントでは席を残す。退席した席にもブラインドとアンティを置き、手番が来たらすぐフォールドする(TDA)。
 if(ev?.started){if(!ev.players().some(q=>!q.left&&!q.ai))ev.close();else this.sync();return}
 if(p.host&&ev){let next=ev.players().find(q=>q!==p&&!q.left&&!q.ai);if(next)next.host=true}
 if(!this.hand?.p.includes(p)||this.hand.end)this.players=this.players.filter(q=>p!==q)
 // 運営の大会は、開始前に誰もいなくなっても受付を続ける
 if(ev){if((ev.closed||!ev.official)&&!ev.players().some(q=>!q.left&&!q.ai))ev.close();else{if(!this.players.length&&ev.tables.length>1){ev.tables=ev.tables.filter(r=>r!==this);rooms.delete(this.id)}ev.sync()}return}
 this.sync()
 }
 ready(){
 if(this.t)return this.t.started&&!this.t.over?this.players.filter(p=>p.cash>0&&!p.out):[]
 return this.players.filter(p=>(p.c||p.bot)&&!p.left&&p.cash>0)
 }
 // ハンドの間だけ呼ぶ: BOTの退席と補充(人を優先、卓とサーバー全体の上限を守る)
 seatBots(allowLeave=true){
 if(this.t)return
 let {leave,add}=botPlan(this.players,this.mode==='ranked'?(store?'human':'mixed'):this.mode,BOT_CONFIG,bots.active(),20,allowLeave)
 for(let p of leave){bots.release(p.bot.id);this.players=this.players.filter(q=>q!==p)}
 let here=new Set(this.players.filter(p=>p.bot).map(p=>p.bot.id))
 for(let i=0;i<add;i++){
 let seat=[0,4,7,2,5,1,6,3,8].find(x=>!this.players.some(p=>p.seat===x));if(seat===undefined)break
 let b=bots.take(here);if(!b)break
 here.add(b.id);this.players.push(botPlayer(b,seat,2000))
 }
 }
 clearBots(){for(let p of this.players)if(p.bot)bots.release(p.bot.id);this.players=this.players.filter(p=>!p.bot)}
 sync(){
 let h=this.hand,ev=this.t
 if(!ev&&!this.players.some(p=>!p.bot&&!p.left)){this.clearBots();rooms.delete(this.id);return}
 if(!h||h.end){
 this.seatBots(false)
 if(this.ready().length<2)this.until=ev?.h4h?this.until:0
 else if(!this.until)this.until=Date.now()+(h?(h.p.filter(p=>!p.fold).length>=2&&h.p.some(p=>!p.fold&&p.label==='ALL IN')?11500:8500):12000)*PACE*(ev?.ai&&!ev.alive().some(q=>!q.ai)?.1:1)   // オールインの決着は演出(約8.5秒)を見せてから次へ
 }
 let now=Date.now()
 let common={id:this.id,priv:this.priv,mode:this.mode,bots:this.players.filter(p=>p.bot).length,no:this.no,ms:Math.max(0,this.until-Date.now()),phase:!h?'wait':h.end?'end':'play',turn:h?.p[h.turn]?.seat??-1,button:this.button,board:h?.board||[],pot:h?h.p.reduce((sum,p)=>sum+p.paid,0)+h.dead:0,logs:h?.logs||[],pots:h?.pots||[],seq:h?.seq||0}
 for(let me of this.players)if(me.c){
 let seats=this.players.map(p=>{
 let inHand=h?.p.includes(p)
 return {seat:p.seat,name:p.name,bot:!!p.bot,ai:!!p.ai,cc:p.cc||null,look:p.bot?publicEquipment(p.bot.equipment):p.look||null,deco:deco(p.bot?p.bot.equipment:p.look),rig:rigOf(p.bot?p.bot.equipment:p.look,p.name,p.bot),emote:p.emote&&Date.now()-p.emote.at<3000?{id:p.emote.id,name:p.emote.name,ago:Date.now()-p.emote.at}:null,cash:p.cash,online:(!!p.c||!!p.bot||!!p.ai)&&!p.left,out:p.out||0,active:!!inHand,bet:inHand?p.bet:0,fold:inHand&&p.fold,label:inHand?p.label:'',won:inHand?p.won:0,rank:inHand?p.rank?.name:null,cards:inHand&&(p===me||h.show&&!p.fold)?p.cards:null}
 })
 send(me.c,{...common,seats,me:me.seat,...(ev&&{spots:spots(ev.size)}),emotes:emoteList(me).map(id=>({id,name:catalog.byId.get(id).name})),limits:common.turn===me.seat?h.limits(me):null,t:ev?ev.info(now,me,this):null})
 }
 }
 deal(){
 let ev=this.t,now=Date.now()
 if(!ev?.started)this.players=this.players.filter(p=>!p.left)
 if(ev&&!ev.beforeDeal(this,now)){if(this.until<=now)this.until=0;this.sync();return}
 this.seatBots()
 let a=this.ready().sort((a,b)=>a.seat-b.seat)
 if(a.length<2){this.until=0;this.sync();return}
 // トーナメントのレベルは次のハンドの配札時に確定する(ハンドの途中で上がっても今のハンドは前のまま)。休憩中は配らない。
 let L=ev?ev.level(now):null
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
 this.hand.start=start;this.hand.at=now;this.lastBB=a[this.hand.bbSeat].seat;this.no++;this.after()
 }
 after(){
 let h=this.hand;this.until=h.end?0:Date.now()+25000
 if(this.t?.detPause){this.t.detPause=false;this.t.clock.resume(Date.now())}
 if(h.end&&!h.counted){h.counted=true;if(daily.on)for(let p of h.p)if(p.sk&&h.acted?.has(p))countDaily(p,{id:this.id+':'+this.no+':'+h.at,at:h.at,won:h.pots.some(x=>!x.refund&&x.seats.includes(p.seat)),mode:!!this.t||this.mode==='bot'});if(!this.t&&(!this.priv||this.mode==='bot')&&book.season(h.at))for(let p of h.p)if(p.sk&&h.acted?.has(p))countHand(p,this.id+':'+this.no,h.at)}
 if(h.end&&!h.botDone){h.botDone=true;afterHand(h);for(let p of h.p)if(p.emoteNext){let it=catalog.byId.get(p.emoteNext);if(it)p.emote={id:it.id,name:it.name,at:Date.now()+1200};p.emoteNext=null}}
 if(this.t&&h.end&&!h.scored){h.scored=true;this.t.score(this,h.p.filter(p=>!p.cash&&!p.out).map(p=>({name:p.name,startStack:h.start.get(p),p})));return}
 this.sync()
 }
 tick(now){
 let ev=this.t
 if(!ev?.started)for(let p of [...this.players])if(!p.bot&&!p.ai&&!p.c&&!p.left&&now-p.off>60000)this.drop(p)
 let h=this.hand
 if(h&&!h.end){
 let p=h.p[h.turn]
 if(p.ai){
  // トーナメントの練習AIの手番。打ち方は1人ずつ違い(p.mind)、判断は卓の BOT と同じ。人が全員敗退した練習では速める
  let fast=!ev.alive().some(q=>!q.ai)
  if(botTurn(h,p,now,{risk:p.plan?.h===h&&p.plan.seq===h.seq?null:riskView(this,p),pace:fast?.12:.7}))this.after()
 }
 else if(p.bot){if(botTurn(h,p,now))this.after()}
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
 if(c.busy)return
 if(d.cmd==='resume'){
 let q=sessions.get(d.token)
 if(q)return q.room.attach(q,c)
 return send(c,{error:'席の保留時間が終了しました。もう一度参加してください。'})
 }
 if(!['quick','create','join','tourney','botmatch','ranked'].includes(d.cmd))return
 // クイック参加は mode:'human' で人だけの卓、ほかは空席をBOTで埋める卓。botmatch はBOT戦専用、ranked は5人勝負レート戦
 let qmode=d.cmd==='quick'?(d.mode==='human'?'human':'mixed'):d.cmd==='botmatch'?'bot':'human'
 if(d.cmd==='tourney'&&(!Object.hasOwn(PRESETS,d.preset)||![6,9].includes(d.size??9)))return
 if((d.cmd==='tourney'||d.cmd==='ranked')&&events.size>=50)return send(c,{error:'混雑しています。時間をおいて再度お試しください。'})
 let humans=r=>r.players.filter(p=>!p.bot&&!p.left).length
 // 座る卓を決める(ログインの確認を待つ間に卓が消えたり満席になったりしたら、決め直す)
 const seatIn=who=>{
  if(d.cmd==='ranked'){
   if(store&&!who?.pid)return send(c,{error:'レート戦は、ラウンジでアカウントを作ると無料で参加できます。'})
   // 既に進行中または受付中のレート戦に席が残っていればそこへ戻る
   let mine=who?.pid&&[...events.values()].find(e=>e.ranked&&!e.over&&!e.closed&&e.players().some(p=>p.pid===who.pid&&!p.out))
   if(mine&&mine.back(c,who))return
   let ev=[...events.values()].find(e=>e.ranked&&!e.started&&!e.closed&&!e.full())||new Event('turbo',5,0,{ranked:true})
   ev.add(c,who)
   if(ev.ready(Date.now()))ev.start(Date.now())
   return
  }
  if(d.cmd==='tourney'){
   // 一覧に載る大会は NOIR 9 だけが開く。遊ぶ人が作れるのは、招待コードの友達戦とAI練習(どちらも一覧に載らず、賞金なし)
   let ai=Math.max(0,Math.min(MAX_ENTRIES-1,d.ai|0))
   if(!ai&&(d.pub||d.base||d.buyIn))return send(c,{error:'一覧に載る大会は NOIR 9 が開きます。友達とは「招待コードの友達戦」で遊べます。'})
   let e=new Event(d.preset,d.size??9,ai,{anteFrom:d.anteFrom,late:d.late})
   c.busy=true;e.enter(c,who).then(()=>{if(!e.players().length)e.close();else{for(let i=0;i<ai;i++)e.addBot();e.sync()}}).finally(()=>{c.busy=false});return
  }
  // トーナメントのコード(卓のコードで来た場合もそのトーナメントへ)
  if(d.cmd==='join'&&official.open.get(d.id)?.full())official.tick()   // ちょうど席がそろったところなら、始めて次の卓を開く
  let ev=d.cmd==='join'&&(official.open.get(d.id)||events.get(d.id)||rooms.get(d.id)?.t)
  // 打っている途中の同じ種類の大会に席が残っていれば、新しい卓ではなくそこへ戻す(1人で同じ種類の2席に座らない)
  let mine=ev?.official&&who?.pid&&[...official.live].find(e=>e!==ev&&!e.over&&e.id===ev.id&&e.players().some(p=>p.pid===who.pid&&!p.c&&!p.out))
  if(mine)return void mine.back(c,who)
  if(ev){
   if(ev.back(c,who))return
   if(!ev.started){c.busy=true;return void ev.enter(c,who,d).finally(()=>{c.busy=false})}
   if(ev.lateOpen()&&ev.entries<MAX_ENTRIES)return void ev.late(c,who)
   return send(c,{error:'このトーナメントはすでに始まっています(途中参加の受付は終了しました)。'})
  }
  let room=d.cmd==='quick'?[...rooms.values()].filter(r=>!r.t&&!r.priv&&r.mode===qmode&&humans(r)<9&&r.players.length<9).sort((a,b)=>humans(b)-humans(a)||b.ready().length-a.ready().length)[0]:d.cmd==='join'?rooms.get(d.id):null
  if(d.cmd==='join'&&(!room?.priv||room.t||room.players.length>=9))return send(c,{error:'卓が見つからないか、満席です。'})
  if(!room&&rooms.size>=100)return send(c,{error:'混雑しています。時間をおいて再度お試しください。'})
  ;(room||new Room(d.cmd!=='quick',null,qmode)).add(c,who)
 }
 // ログインしていれば、名前と他の人に見せる装備を付けて座る
 if(store&&typeof d.auth==='string'&&d.auth.length<120){c.busy=true;store.auth(d.auth).then(async u=>{
  if(c.readyState!==1)return
  if(!u){let st=await stops.of(d.auth);if(st)return send(c,{error:stopText(st),note:true})}   // 止まっている人を、ゲストとして座らせない
  seatIn(u?{id:u.publicId,pid:u.id,name:u.name,look:await store.publicLook(u).catch(()=>null)}:null)
 }).catch(()=>{if(c.readyState===1)seatIn(null)}).finally(()=>{c.busy=false});return}
 if(!store&&book.trial)c.sk=trialKey(d.auth)
 seatIn(c.sk?{name:null,look:book.look(c.sk)}:null);return
 }
 if(p.c!==c)return
 let r=p.room,h=r.hand
 if(d.cmd==='ping')return
if(d.cmd==='leave'){c.p=null;r.drop(p);return c.close()}
 if(d.cmd==='reenter'){if(r.t)r.t.reenter(p);return}
 if(p.railed)return
 if(d.cmd==='buy'&&!r.t&&!p.cash&&(!h||h.end||!h.p.includes(p))){p.cash=2000;r.sync();return}
 if(d.cmd==='start'){if(p.host&&r.t&&!r.t.official&&!r.t.ranked)r.t.start(Date.now());return}
 // エモート: 自分の使えるもの(装備しているエモート、なければ初期配布)だけ。3秒に1回まで
 if(d.cmd==='emote'){let id=String(d.id||'');if(!emoteList(p).includes(id)||Date.now()-(p.emote?.at||0)<3000)return;p.emote={id,name:catalog.byId.get(id).name,at:Date.now()};r.sync();return}
 if(!h||h.end||r.no!==d.no||d.seq!==h.seq||Date.now()>=r.until)return
 if(h.move(p,d.cmd,d.n)){(h.acted||=new Set).add(p);r.after()}
 })
 c.on('close',()=>{let p=c.p;if(p?.c===c){p.c=null;p.off=Date.now();if(!p.railed)p.room.sync()}})
})
setInterval(()=>{for(let r of rooms.values())r.tick(Date.now())},300)
setInterval(()=>{official.tick();let now=Date.now();for(let e of events.values())if(e.ranked&&!e.started&&!e.closed&&e.ready(now))e.start(now)},1000)
setInterval(()=>{for(let c of ws.clients){if(!c.alive)c.terminate();else{c.alive=false;c.ping()}}},15000)
server.listen(port,'0.0.0.0',()=>{for(let a of Object.values(networkInterfaces()).flat())if(a.family==='IPv4'&&!a.internal)console.log('NOIR http://'+a.address+':'+port+'/')})
