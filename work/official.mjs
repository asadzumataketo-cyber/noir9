// NOIR 9(運営)が開く大会。決めた予定から自動で一覧に載り、受付 → 開始 → 終了 → 次の回まで進む(officialtest.mjs で検証)。
// 遊ぶ人は一覧に載る大会を作れない(room.mjs で断る)。予定を変えられるのは players.is_admin のアカウントだけ(api.mjs)。
// 予定は admin_settings の 'tourney_schedule'、各回の記録は 'tourney:回の名前' に1行ずつ置く(表の形は変えない)。
import {PRESETS} from './tourney.mjs'
export const HOST='NOIR 9',BUYINS=[0,2e5,5e5,1e6,5e6,1e7,5e7,1e8]   // 参加費は本人が決めた7種類(2026-12-26)
const MIN=60000,DAY=864e5,JST=9*3600e3
// 受付は30分前から。4人(参加費500万からは6人)に足りない時は10分だけ待つ。AIが入る回は6人までAIで埋める。終わった大会は10分後に一覧から消す
export const RULES={open:30*MIN,wait:10*MIN,min:4,minBig:6,fill:6,keep:10*MIN,ahead:35*DAY,week:7*DAY}
// その回を始めるのに要る人数
export const minOf=(o,R=RULES)=>o.buyIn>=5e6?R.minBig??R.min:R.min
// 予定表(案。本人の決定待ち)。days は 0=日 〜 6=土、時刻は日本時間。week は 0=毎週、1〜4=月の第何、5=月の最後
export const DEFAULT=[
 {id:'daily',on:true,title:'デイリー',days:[1,2,3,4,5,6],week:0,time:'21:00',preset:'hyper',size:9,buyIn:0,ai:true},
 {id:'c20',on:true,title:'20万の大会',days:[2,4],week:0,time:'22:00',preset:'turbo',size:9,buyIn:2e5,ai:false},
 {id:'c50',on:true,title:'50万の大会',days:[5],week:0,time:'22:00',preset:'turbo',size:9,buyIn:5e5,ai:false},
 {id:'c100',on:true,title:'100万の大会',days:[6],week:0,time:'22:00',preset:'turbo',size:9,buyIn:1e6,ai:false},
 {id:'c500',on:true,title:'500万の大会',days:[0],week:5,time:'20:00',preset:'standard',size:9,buyIn:5e6,ai:false},
 {id:'c1000',on:false,title:'1000万の大会',days:[0],week:2,time:'20:00',preset:'standard',size:9,buyIn:1e7,ai:false},
]
// 入力の確かめ。おかしければ null。参加費のある大会にはAIを入れない(賞金を受け取るのは人だけ)
const common=r=>{
 if(!r||typeof r!=='object')return null
 let title=String(r.title??'').replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,16)
 if(!title||!Object.hasOwn(PRESETS,r.preset)||![6,9].includes(r.size)||!BUYINS.includes(r.buyIn))return null
 return {title,preset:r.preset,size:r.size,buyIn:r.buyIn,ai:!!r.ai&&!r.buyIn}
}
export function cleanRow(r){
 let c=common(r),days=Array.isArray(r?.days)?[...new Set(r.days)].sort():[]
 if(!c||!/^[a-z0-9]{1,16}$/.test(r.id||'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time||'')||!days.length||!days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||![0,1,2,3,4,5].includes(r.week??0))return null
 return {id:r.id,on:r.on!==false,days,week:r.week??0,time:r.time,...c}
}
export function cleanExtra(r){
 let c=common(r);if(!c||!/^[a-z0-9]{1,16}$/.test(r.id||'')||!Number.isFinite(r.at))return null
 return {id:r.id,at:Math.floor(r.at/MIN)*MIN,...c}
}
export function cleanPlan(p){
 let rows=(Array.isArray(p?.rows)?p.rows:DEFAULT).map(cleanRow).filter(Boolean).slice(0,20)
 return {rows,extra:(Array.isArray(p?.extra)?p.extra:[]).map(cleanExtra).filter(Boolean).slice(-50)}
}
// 予定から、開始時刻が from 以上 to 未満の回を時刻の順に出す。key は同じ回なら必ず同じ(二重に開かないための名前)
const stamp=at=>new Date(at+JST).toISOString().slice(0,16)
// 月の第何週か(5 は「最後の」)。d はその日の0時(日本時間の日付をUTCで表したもの)
const inWeek=(w,d)=>!w||(w===5?new Date(d+7*DAY).getUTCMonth()!==new Date(d).getUTCMonth():Math.ceil(new Date(d).getUTCDate()/7)===w)
export function occurrences(plan,from,to){
 let out=[]
 for(let r of plan.rows){
  if(!r.on)continue
  let [h,m]=r.time.split(':').map(Number)
  for(let d=Math.floor((from+JST)/DAY)*DAY;d<to+JST;d+=DAY){
   let at=d-JST+(h*60+m)*MIN
   if(at>=from&&at<to&&r.days.includes(new Date(d).getUTCDay())&&inWeek(r.week,d))out.push({key:r.id+'@'+stamp(at),at,row:r.id,title:r.title,preset:r.preset,size:r.size,buyIn:r.buyIn,ai:r.ai})
  }
 }
 for(let x of plan.extra)if(x.at>=from&&x.at<to)out.push({key:'x-'+x.id+'@'+stamp(x.at),at:x.at,row:null,title:x.title,preset:x.preset,size:x.size,buyIn:x.buyIn,ai:x.ai})
 return out.sort((a,b)=>a.at-b.at||(a.key<b.key?-1:1))
}
// 受付中の回をどうするか。people は今つながっている人の数(AIは数えない)
export function decide(o,now,people,R=RULES){
 if(now<o.at)return 'open'
 if(people>=minOf(o,R)||o.ai&&people>=1)return 'start'
 return now<o.at+R.wait?'wait':'cancel'
}

// 進行役。make(回) は大会(room.mjs の Event)を作って返す。store は保存先(なければメモリだけで動く)。
export class Official{
 constructor({make,store=null,plan=null,rules=RULES,log=()=>{}}){
  Object.assign(this,{make,store,R:rules,log,live:new Map(),runs:new Map(),ready:false})
  this.plan=cleanPlan(plan);this.fixed=!!plan
 }
 // 起動時に1回。保存してある予定と、もう始まった回・中止した回の記録を読む。読めるまでは何も開かない
 async load(){
  if(this.store){
   let saved=this.fixed?null:await this.store.setting('tourney_schedule')
   if(saved)this.plan=cleanPlan(saved)
   for(let r of await this.store.runs())this.runs.set(r.key,r.value)
  }
  this.ready=true
 }
 // その回を1つのサーバーだけが取れる。もう取られていれば false。保存できなければ例外
 async claim(key,value){
  if(this.runs.has(key))return false
  if(this.store&&!await this.store.claimRun(key,value))return false
  this.runs.set(key,value);return true
 }
 async mark(key,value){this.runs.set(key,value);if(this.store)await this.store.markRun(key,value).catch(e=>this.log('大会の記録に失敗',key,e.message))}
 tick(now=Date.now()){
  if(!this.ready)return
  let R=this.R,near=occurrences(this.plan,now-R.wait+1,now+R.open+1),byKey=new Map(near.map(o=>[o.key,o]))
  for(let o of near)if(!this.runs.has(o.key)&&!this.live.has(o.key))this.live.set(o.key,{o,ev:this.make(o)})
  for(let [key,l] of this.live){
   let {o,ev}=l
   if(l.busy)continue
   if(ev.closed){this.live.delete(key);if(ev.started)this.mark(key,{...this.runs.get(key),state:ev.over?'done':'closed'});continue}
   if(ev.started){
    if(ev.over&&!l.end){l.end=now;let w=ev.places.find(p=>p.place===1&&!p.old);this.mark(key,{...this.runs.get(key),state:'done',entries:ev.entries,winner:w?.name||''})}
    if(l.end&&now-l.end>=R.keep)ev.close()
    continue
   }
   // 予定が変わった・止められた回は、受付をやめて払い戻す
   let cur=byKey.get(key)||(now-R.wait>=o.at?o:null)
   if(!cur||JSON.stringify(cur)!==JSON.stringify(o)){this.live.delete(key);ev.cancel('この大会の予定が変わったため、受付を取りやめました。'+(ev.buyIn?'参加費は戻しました。':''));continue}
   let act=decide(o,now,ev.present(now),R)
   if(act==='start')this.begin(key,l)
   else if(act==='cancel'){this.live.delete(key);this.runs.set(key,{state:'short',at:now});ev.cancel('人数が足りなかったため、「'+o.title+'」は中止しました。'+(ev.buyIn?'参加費は戻しました。':''))}
  }
 }
 async begin(key,l){
  let {o,ev}=l;l.busy=true
  try{
   let ok
   try{ok=await this.claim(key,{state:'started',code:ev.code,at:Date.now()})}catch(e){this.log('大会を始められない(保存先)',key,e.message);return}   // 次の回りでもう一度。10分で中止
   if(!ok){this.live.delete(key);if(!this.runs.has(key))this.runs.set(key,{state:'elsewhere'});ev.cancel('この大会は始められませんでした。'+(ev.buyIn?'参加費は戻しました。':''));return}
   let now=Date.now();ev.dropAbsent(now)
   if(o.ai&&ev.present(now)&&ev.present(now)<minOf(o,this.R))ev.fill(this.R.fill)
   if(!ev.start(now)){this.live.delete(key);ev.cancel('人数が足りなかったため、「'+o.title+'」は中止しました。'+(ev.buyIn?'参加費は戻しました。':''));await this.mark(key,{state:'short',at:now})}
  }finally{l.busy=false}
 }
 // 一覧に出す、これからの回(まだ受付が始まっていないもの)。毎週の予定は、それぞれ次の1回だけ
 soon(now=Date.now(),max=8){
  if(!this.ready)return []
  let seen=new Set()
  return occurrences(this.plan,now,now+this.R.ahead).filter(o=>!this.live.has(o.key)&&!this.runs.has(o.key)&&(!o.row||!seen.has(o.row)&&seen.add(o.row))).slice(0,max)
 }
 // ここから下は運営のアカウントだけ(確かめるのは api.mjs)
 view(now=Date.now()){
  return {rows:this.plan.rows,buyIns:BUYINS,presets:Object.entries(PRESETS).map(([id,p])=>({id,name:p.name})),
   next:occurrences(this.plan,now-this.R.wait,now+this.R.week).map(o=>{let l=this.live.get(o.key),run=this.runs.get(o.key);return {...o,state:run?.state||(l?'open':'soon'),entries:l&&!l.ev.closed?l.ev.players().length:0}})}
 }
 async save(plan){if(this.store)await this.store.saveSetting('tourney_schedule',plan);this.plan=plan}
 async admin(d,now=Date.now()){
  if(!this.ready)return {error:'予定を読み込めていません。時間をおいてください。'}
  let {rows,extra}=this.plan
  if(d.op==='row'){
   let r=cleanRow(d.row);if(!r||!rows.some(x=>x.id===r.id))return {error:'予定の内容を確かめてください。'}
   await this.save({rows:rows.map(x=>x.id===r.id?r:x),extra})
  }else if(d.op==='add'){
   let r=cleanExtra({...d.row,id:now.toString(36)});if(!r)return {error:'大会の内容を確かめてください。'}
   if(r.at<now+MIN||r.at>now+60*DAY)return {error:'開始は、1分後から60日後までで選んでください。'}
   await this.save({rows,extra:[...extra.filter(x=>x.at>now-DAY),r].slice(-50)})
  }else if(d.op==='cancel'){
   let o=occurrences(this.plan,now-this.R.wait,now+60*DAY).find(o=>o.key===d.key),l=this.live.get(d.key)
   if(!o)return {error:'その回は見つかりません。'}
   if(l?.busy||this.runs.has(d.key)||!await this.claim(d.key,{state:'cancelled',at:now}))return {error:'もう始まったか、中止した回です。'}
   if(l){this.live.delete(d.key);l.ev.cancel('運営の都合で、「'+o.title+'」は中止しました。'+(l.ev.buyIn?'参加費は戻しました。':''))}
  }else if(d.op==='restore'){
   if(this.runs.get(d.key)?.state!=='cancelled')return {error:'中止した回ではありません。'}
   if(this.store)await this.store.dropRun(d.key)
   this.runs.delete(d.key)
  }else return {error:'操作が不正です。'}
  this.log('運営の操作',d.op,d.key||d.row?.id||d.row?.title||'')
  return this.view(now)
 }
}
