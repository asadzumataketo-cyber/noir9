// NOIR 9(運営)が開く大会。1卓だけの大会で、9人卓・5人卓・3人卓。席がそろったら始まり、同じ種類の次の卓がすぐ開く(officialtest.mjs で検証)。
// 遊ぶ人は一覧に載る大会を作れない(room.mjs で断る)。開く種類と時間を変えられるのは players.is_admin のアカウントだけ(api.mjs)。
// 予定は admin_settings の 'tourney_schedule'、終わった大会の記録は 'tourney:コード' に1行ずつ置く(表の形は変えない)。
import {chips} from './money.mjs'
export const HOST='NOIR 9',BUYINS=[2e5,5e5,1e6,5e6,1e7,5e7,1e8],SIZES=[3,5,9]   // 参加費7種類と卓の人数は本人が決めた(2026-12-26)
// 卓の人数ごとの進み方(tourney.mjs の PRESETS)と、かかる時間の目安(分)
export const FORM={3:{preset:'hyper',min:20},5:{preset:'hyper',min:30},9:{preset:'turbo',min:60}}
const MIN=60000,DAY=864e5,JST=9*3600e3
// 終わった卓は5分後に片付ける。1週間先までの予定を一覧に出す
export const RULES={keep:5*MIN,ahead:7*DAY}
// 開く種類と時間の案(本人の決定待ち)。ここにない組み合わせは閉じている。days は 0=日 〜 6=土、時刻は日本時間(to は 24:00 まで)
const ALLDAY=[0,1,2,3,4,5,6]
export const DEFAULT=[
 {size:3,buyIn:2e5,days:ALLDAY,from:'00:00',to:'24:00'},
 {size:3,buyIn:5e5,days:ALLDAY,from:'00:00',to:'24:00'},
 {size:3,buyIn:1e6,days:ALLDAY,from:'20:00',to:'24:00'},
 {size:3,buyIn:5e6,days:[0,6],from:'20:00',to:'24:00'},
 {size:5,buyIn:2e5,days:ALLDAY,from:'20:00',to:'24:00'},
 {size:5,buyIn:5e5,days:[0,5,6],from:'20:00',to:'24:00'},
 {size:9,buyIn:2e5,days:[0,6],from:'21:00',to:'23:00'},
 {size:9,buyIn:5e5,days:[0],from:'21:00',to:'23:00'},
]
export const keyOf=(size,buyIn)=>size+'x'+buyIn
const mins=t=>{let m=/^([01]\d|2[0-4]):([0-5]\d)$/.exec(t||'');return m&&+m[1]*60+ +m[2]<=1440?+m[1]*60+ +m[2]:-1}
// 入力の確かめ。おかしければ null
export function cleanRow(r){
 if(!r||typeof r!=='object'||!SIZES.includes(r.size)||!BUYINS.includes(r.buyIn))return null
 let days=Array.isArray(r.days)?[...new Set(r.days)].sort():[],a=mins(r.from),b=mins(r.to)
 if(!days.length||!days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||a<0||b<=a)return null
 return {size:r.size,buyIn:r.buyIn,on:r.on!==false,days,from:r.from,to:r.to}
}
export function cleanPlan(p){
 let map=new Map()
 for(let r of (Array.isArray(p?.rows)?p.rows:DEFAULT).map(cleanRow))if(r)map.set(keyOf(r.size,r.buyIn),r)
 return {rows:[...map.values()].sort((a,b)=>a.buyIn-b.buyIn||a.size-b.size)}
}
// その種類が now に開いていれば閉まる時刻、閉じていれば次に開く時刻(1週間先まで。なければ null)
export function hours(r,now){
 if(!r.on)return {open:false,next:null}
 let d0=Math.floor((now+JST)/DAY)*DAY,a=mins(r.from),b=mins(r.to),next=null
 for(let d=d0;d<=d0+7*DAY;d+=DAY){
  if(!r.days.includes(new Date(d).getUTCDay()))continue
  let s=d-JST+a*MIN,e=d-JST+b*MIN
  if(now>=s&&now<e){while(b===1440&&a===0&&e<now+8*DAY&&r.days.includes(new Date(e+JST).getUTCDay()))e+=DAY;return {open:true,until:e>=now+7*DAY?null:e}}   // 終日の日が続く間は閉まらない
  if(s>now){next=s;break}
 }
 return {open:false,next}
}

// 進行役。make({size,buyIn,…}) は大会(room.mjs の Event)を作って返す。store は保存先(なければメモリだけで動く)。
export class Official{
 constructor({make,store=null,plan=null,rules=RULES,log=()=>{}}){
  Object.assign(this,{make,store,R:rules,log,open:new Map(),live:new Set(),ready:false})
  this.plan=cleanPlan(plan);this.fixed=!!plan
 }
 // 起動時に1回、保存してある予定を読む。読めるまでは何も開かない
 async load(){
  if(this.store&&!this.fixed){let saved=await this.store.setting('tourney_schedule');if(saved)this.plan=cleanPlan(saved)}
  this.store?.pruneRuns?.().catch(()=>{})
  this.ready=true
 }
 tick(now=Date.now()){
  if(!this.ready)return
  for(let ev of this.live){
   if(ev.closed){this.live.delete(ev);continue}
   if(ev.over&&!ev.endAt){ev.endAt=now;this.record(ev,'done')}
   if(ev.endAt&&now-ev.endAt>=this.R.keep)ev.close()
  }
  let types=new Map(this.plan.rows.map(r=>[keyOf(r.size,r.buyIn),{r,...hours(r,now)}]))
  for(let [key,ev] of this.open){
   if(ev.closed){this.open.delete(key);continue}
   if(!types.get(key)?.open){this.open.delete(key);ev.cancel('時間内に席がそろわなかったため、「'+ev.title+'」は始まりませんでした。参加費は全部戻しました。');continue}
   if(ev.ready(now)&&ev.start(now)){this.open.delete(key);this.live.add(ev);this.record(ev,'started')}   // 次の卓は、すぐ下で開く
  }
  for(let [key,t] of types)if(t.open){let ev=this.open.get(key);if(!ev)this.open.set(key,ev=this.make({size:t.r.size,buyIn:t.r.buyIn}));ev.until=t.until}
 }
 // ルーレットの結果と順位の記録(参加者が決まって締めたあとの結果。あとから確かめられるように残す)
 record(ev,state){
  if(!this.store)return
  let {slot,m,all,fees,total,prizes}=ev.spin||{}
  this.store.markRun(ev.code,{state,size:ev.size,buyIn:ev.buyIn,at:ev.clock?.start,slot,m,all,fees,total,prizes,places:ev.places.map(p=>({place:p.place,name:p.name}))}).catch(e=>this.log('大会の記録に失敗',ev.code,e.message))
 }
 // 一覧に出す、今は閉じていて1週間のうちに開く種類
 soon(now=Date.now()){
  if(!this.ready)return []
  return this.plan.rows.map(r=>({size:r.size,buyIn:r.buyIn,...hours(r,now)})).filter(t=>!t.open&&t.next&&t.next<=now+this.R.ahead).map(t=>({key:keyOf(t.size,t.buyIn),size:t.size,buyIn:t.buyIn,at:t.next})).sort((a,b)=>a.at-b.at||a.buyIn-b.buyIn)
 }
 // ここから下は運営のアカウントだけ(確かめるのは api.mjs)
 view(now=Date.now()){
  return {sizes:SIZES,buyIns:BUYINS,rows:this.plan.rows.map(r=>({...r,...hours(r,now),waiting:this.open.get(keyOf(r.size,r.buyIn))?.players().length||0,playing:[...this.live].filter(e=>e.size===r.size&&e.buyIn===r.buyIn&&!e.over).length}))}
 }
 async admin(d,now=Date.now()){
  if(!this.ready)return {error:'予定を読み込めていません。時間をおいてください。'}
  if(d.op!=='row')return {error:'操作が不正です。'}
  let r=cleanRow(d.row);if(!r)return {error:'曜日と時間を確かめてください。'}
  let plan=cleanPlan({rows:[...this.plan.rows,r]})   // 同じ種類は後の物で置き換わる
  if(this.store)await this.store.saveSetting('tourney_schedule',plan)
  this.plan=plan;this.log('運営の変更',keyOf(r.size,r.buyIn),r.on?r.days.join('')+' '+r.from+'-'+r.to:'お休み');this.tick(now)
  return this.view(now)
 }
}
export const titleOf=(size,buyIn)=>chips(buyIn)+'の大会'
