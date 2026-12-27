// NOIR 9(運営)が開く大会。1卓だけの大会で、9人卓・5人卓・3人卓。席がそろったら始まり、同じ種類の次の卓がすぐ開く(officialtest.mjs で検証)。
// 遊ぶ人は一覧に載る大会を作れない(room.mjs で断る)。開く種類と時間を変えられるのは players.is_admin のアカウントだけ(api.mjs)。
// 予定は admin_settings の 'tourney_schedule'、終わった大会の記録は 'tourney:コード' に1行ずつ置く(表の形は変えない)。
// 参加は無料。大会の種類ごとに独立した番号(id)と基準額(base)を持ち、賞金の総額は基準額とルーレットだけで決まる。
// 基準額・1日の回数・決まり(tourrules.mjs)のどれかが決まっていない間は、大会は開かず、一覧にも出ない。
import {undecided,VERSION} from './tourrules.mjs'
export const HOST='NOIR 9',SIZES=[3,5,9],BASE={min:1e5,max:1e9,step:1e5},LIMIT=50,MAX_ROWS=24
// 予定を置く場所。参加費があった時の予定('tourney_schedule')は読まず、消さずに残す
export const PLAN_KEY='tourney_plan_free'
// 卓の人数ごとの進み方(tourney.mjs の PRESETS)と、かかる時間の目安(分)
export const FORM={3:{preset:'hyper',min:20},5:{preset:'hyper',min:30},9:{preset:'turbo',min:60}}
const MIN=60000,DAY=864e5,JST=9*3600e3
// 終わった卓は5分後に片付ける。1週間先までの予定を一覧に出す
export const RULES={keep:5*MIN,ahead:7*DAY,beat:MIN/2}   // beat: 動いている大会の印を書く間隔
// 最初の8種類の人数と時間(本人が 2026-12-26 に「8種類で入れる」)。基準額(base)は本人が 2026-12-26 に案4: 3人卓30万、5人卓50万、9人卓90万、土日の9人卓だけ1,000万。人数と基準額が同じ種類が並ばないように、残りの4種類は空(null)で閉じておく。9人卓90万は平日。days は 0=日 〜 6=土、時刻は日本時間(to は 24:00 まで)
const ALLDAY=[0,1,2,3,4,5,6]
export const DEFAULT=[
 {id:'k1',size:3,base:3e5,days:ALLDAY,from:'00:00',to:'24:00'},
 {id:'k2',size:3,days:ALLDAY,from:'00:00',to:'24:00'},
 {id:'k3',size:3,days:ALLDAY,from:'20:00',to:'24:00'},
 {id:'k4',size:3,days:[0,6],from:'20:00',to:'24:00'},
 {id:'k5',size:5,base:5e5,days:ALLDAY,from:'20:00',to:'24:00'},
 {id:'k6',size:5,days:[0,5,6],from:'20:00',to:'24:00'},
 {id:'k7',size:9,base:1e7,days:[0,6],from:'21:00',to:'23:00',perDay:1},
 {id:'k8',size:9,base:9e5,days:[1,2,3,4,5],from:'21:00',to:'23:00'},
].map(r=>({base:null,...r}))
export const PER_DAY=3   // 1人が1日に出られる回数(全部の大会の合計)。本人 2026-12-26「3回」
export const isId=x=>typeof x==='string'&&/^k[1-9]\d{0,3}$/.test(x)
const mins=t=>{let m=/^([01]\d|2[0-4]):([0-5]\d)$/.exec(t||'');return m&&+m[1]*60+ +m[2]<=1440?+m[1]*60+ +m[2]:-1}
// 入力の確かめ。おかしければ null
export function cleanRow(r){
 let base=r?.base??null
 if(!r||typeof r!=='object'||!isId(r.id)||!SIZES.includes(r.size)||base!==null&&!(Number.isInteger(base)&&base>=BASE.min&&base<=BASE.max&&base%BASE.step===0))return null
 let days=Array.isArray(r.days)?[...new Set(r.days)].sort():[],a=mins(r.from),b=mins(r.to)
 if(!days.length||!days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||a<0||b<=a)return null
 let perDay=r.perDay??null;if(perDay!==null&&!(Number.isInteger(perDay)&&perDay>0&&perDay<=LIMIT))return null
 return {id:r.id,size:r.size,base,perDay,on:r.on!==false,days,from:r.from,to:r.to}
}
export function cleanPlan(p){
 let map=new Map()
 for(let r of (Array.isArray(p?.rows)?p.rows:DEFAULT).map(cleanRow))if(r)map.set(r.id,r)
 let n=p?.limit===undefined?PER_DAY:p.limit;return {limit:Number.isInteger(n)&&n>=0&&n<=LIMIT?n:null,rows:[...map.values()].slice(0,MAX_ROWS)}
}
// その種類が now に開いていれば閉まる時刻、閉じていれば次に開く時刻(1週間先まで。なければ null)
export function hours(r,now){
 if(!r.on||!r.base)return {open:false,next:null}
 let d0=Math.floor((now+JST)/DAY)*DAY,a=mins(r.from),b=mins(r.to),next=null
 for(let d=d0;d<=d0+7*DAY;d+=DAY){
  if(!r.days.includes(new Date(d).getUTCDay()))continue
  let s=d-JST+a*MIN,e=d-JST+b*MIN
  if(now>=s&&now<e){while(b===1440&&a===0&&e<now+8*DAY&&r.days.includes(new Date(e+JST).getUTCDay()))e+=DAY;return {open:true,until:e>=now+7*DAY?null:e}}   // 終日の日が続く間は閉まらない
  if(s>now){next=s;break}
 }
 return {open:false,next}
}

// 進行役。make({id,size,base}) は大会(room.mjs の Event)を作って返す。store は保存先(なければメモリだけで動く)。
export class Official{
 constructor({make,store=null,plan=null,rules=RULES,ask=undecided(),log=()=>{}}){
  Object.assign(this,{make,store,R:rules,ask,log,open:new Map(),live:new Set(),ready:false})
  this.plan=cleanPlan(plan);this.fixed=!!plan
 }
 // 起動時に1回、保存してある予定を読む。読めるまでは何も開かない
 async load(){
  if(this.store&&!this.fixed){let saved=await this.store.setting(PLAN_KEY);if(saved)this.plan=cleanPlan(saved)}
  this.store?.pruneRuns?.().catch(()=>{})
  this.ready=true
 }
 // 決まっていない事。1つでもあれば開かない
 missing(){return [...(this.plan.limit===null?['1日に出られる回数']:[]),...this.ask]}
 hours(r,now){return this.missing().length?{open:false,next:null}:hours(r,now)}
 tick(now=Date.now()){
  if(!this.ready)return
  for(let ev of this.live){
   if(ev.closed){this.live.delete(ev);if(!ev.endAt)this.record(ev);continue}
   if(ev.over&&!ev.endAt){ev.endAt=now;this.record(ev)}
   if(!ev.over&&now-ev.beat>=this.R.beat){ev.beat=now;this.record(ev)}   // 動いている印。途切れたら、止まった大会として賞金を等分する(store.stopRuns)
   if(ev.endAt&&now-ev.endAt>=this.R.keep)ev.close()
  }
  let types=new Map(this.plan.rows.map(r=>[r.id,{r,...this.hours(r,now)}]))
  for(let [key,ev] of this.open){
   if(ev.closed){this.open.delete(key);continue}
   let t=types.get(key)
   if(!t?.open||t.r.base!==ev.base||t.r.size!==ev.size){this.open.delete(key);ev.cancel(t?.open?'大会の内容が変わりました。もう一度、一覧から選んでください。':'受付の時間が終わったため、「'+ev.title+'」は始まりませんでした。');continue}   // 受付中に基準額や人数が変わった卓は、始めずに開き直す
   if(ev.ready(now)&&ev.start(now)){this.open.delete(key);this.live.add(ev);ev.beat=now;this.record(ev)}   // 次の卓は、すぐ下で開く
  }
  for(let [key,t] of types)if(t.open){let ev=this.open.get(key);if(!ev)this.open.set(key,ev=this.make({id:t.r.id,size:t.r.size,base:t.r.base}));ev.until=t.until}
 }
 // ルーレットの結果、決まった順位、残っている人の記録。始まった時・順位が決まるたび・終わった時に残す(サーバーが止まっても、残っていた人に賞金を渡せるように)。
 // 1つの大会の書き込みは1本ずつ、いつも一番新しい中身で行う。失敗したら少し待ってやり直す
 record(ev){
  if(!this.store)return
  ev.dirty=true;if(ev.saving)return
  ev.saving=(async()=>{for(let n=1;ev.dirty&&n<=60;){
   ev.dirty=false
   let {slot,m,all,total,prizes}=ev.spin||{},end=ev.over||ev.closed
   let v={state:end?'done':'started',free:true,rules:VERSION,id:ev.id,size:ev.size,base:ev.base,at:ev.clock?.start,slot,m,all,total,prizes,places:ev.places.map(x=>({place:x.place,name:x.name,pid:x.p?.pid})),alive:end?[]:ev.players().filter(p=>p.pid&&!p.out).map(p=>p.pid)}
   try{await(ev.recorded?this.store.markRun(ev.code,v):this.store.startRun(ev.code,ev.id,ev.entrants||[],v,this.plan.limit));ev.recorded=true;n=1}
   catch(e){this.log('大会の記録に失敗',ev.code,e.message);ev.dirty=true;await new Promise(r=>setTimeout(r,Math.min(30000,2000*n++)).unref())}
  }})().finally(()=>{ev.saving=null})
 }
 // 一覧に出す、今は閉じていて1週間のうちに開く種類
 soon(now=Date.now()){
  if(!this.ready)return []
  return this.plan.rows.map(r=>({r,...this.hours(r,now)})).filter(t=>!t.open&&t.next&&t.next<=now+this.R.ahead).map(({r,next})=>({id:r.id,size:r.size,base:r.base,at:next})).sort((a,b)=>a.at-b.at||a.base-b.base)
 }
 // 今日もう出られない時の理由(出られるなら null)。全部の大会の回数(limit)と、種類ごとの回数(perDay、決めた種類だけ)の両方を見る。
 // 数えるのは、始まった大会(保存先の記録)、始まったばかりでまだ記録していない大会、ほかの種類で待っている席
 async block(pid,ev,now=Date.now()){
  let all=this.plan.limit,one=this.plan.rows.find(r=>r.id===ev.id)?.perDay;if(!all&&!one)return null
  let sits=e=>e.players().some(p=>p.pid===pid&&!p.left)
  let recorded=await this.store.runsToday(pid,now),ids=[...recorded,...[...this.live].filter(e=>!e.recorded&&e.players().some(p=>p.pid===pid)).map(e=>e.id),...[...this.open.values()].filter(e=>e!==ev&&!e.started&&sits(e)).map(e=>e.id)]
  if(all&&ids.length>=all){
    const extra=await this.store.extraEntries?.(pid)||0
    if(!extra||ev.perDay||one||ids.length!==recorded.length)return '今日出られる回数('+all+'回)が終わりました。毎日0時に新しくなります。'
  }
  if(one&&ids.filter(x=>x===ev.id).length>=one)return 'この大会に今日出られる回数('+one+'回)が終わりました。毎日0時に新しくなります。'
  return null
 }
 // ここから下は運営のアカウントだけ(確かめるのは api.mjs)
 view(now=Date.now()){
  return {sizes:SIZES,base:BASE,limit:this.plan.limit,max:LIMIT,ask:this.ask,missing:this.missing(),rows:this.plan.rows.map(r=>({...r,...this.hours(r,now),waiting:this.open.get(r.id)?.players().length||0,playing:[...this.live].filter(e=>e.id===r.id&&!e.over).length}))}
 }
 // op:'row' 1種類を変える(id がなければ新しい種類を足す) / op:'limit' 1日に出られる回数(0=決まりなし)
 async admin(d,now=Date.now()){
  if(!this.ready)return {error:'予定を読み込めていません。時間をおいてください。'}
  let rows=this.plan.rows,limit=this.plan.limit,note
  if(d.op==='limit'){if(!Number.isInteger(d.limit)||d.limit<0||d.limit>LIMIT)return {error:'回数は0から'+LIMIT+'までです。'};limit=d.limit;note='1日'+limit+'回'}
  else if(d.op==='row'){
   let add=d.row&&d.row.id==null,id=add?'k'+(1+Math.max(0,...rows.map(r=>+r.id.slice(1)))):d.row?.id,r=cleanRow({...d.row,id})
   if(!r)return {error:'基準額・曜日・時間を確かめてください。基準額は10万単位です。'}
   if(add?rows.length>=MAX_ROWS:!rows.some(x=>x.id===id))return {error:add?'種類は'+MAX_ROWS+'までです。':'その種類はありません。'}
   rows=add?[...rows,r]:rows.map(x=>x.id===id?r:x);note=id+' '+r.size+'人卓 基準額'+(r.base??'なし')+' '+(r.on?r.days.join('')+' '+r.from+'-'+r.to:'お休み')
  }else return {error:'操作が不正です。'}
  let plan=cleanPlan({limit,rows})
  if(this.store)await this.store.saveSetting(PLAN_KEY,plan)
  this.plan=plan;this.log('運営の変更',note);this.tick(now)
  return this.view(now)
 }
}
export const titleOf=size=>size+'人卓の大会'
