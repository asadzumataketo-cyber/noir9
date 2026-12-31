import {seatView} from './seat-view.mjs'
let view,collisions=new Set()
// 卓の置き場所の重なり試験: 手札・持ちチップ・賭けチップ・ポット・場の札・ボタン・ALL IN の印・捨て札が、
// 2〜9人卓で全視点から、全員が賭けた場面・オールインが複数の場面・大きな持ち点でも重ならないこと。
// 実行: node work/seat-layout-test.mjs
import {columnsAt,maxHeight,R,PUCK,MARK,A,B,CARD} from './spots.mjs'
import {columns} from './chips.mjs'
let fails=0,checks=0
const ok=(c,m)=>{checks++;if(!c){fails++;collisions.add(m.replace(/^.*?人 /,""))}}
// 形: 円 {c:true,x,z,r} と、向きつきの長方形 {x,z,yaw,w,d}
const corners=b=>{let c=Math.cos(b.yaw),s=Math.sin(b.yaw),hw=b.w/2,hd=b.d/2;return [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([u,v])=>({x:b.x+u*c+v*s,z:b.z-u*s+v*c}))}
function rectPoint(b,p){let c=Math.cos(b.yaw),s=Math.sin(b.yaw),dx=p.x-b.x,dz=p.z-b.z,u=dx*c-dz*s,v=dx*s+dz*c;return {u,v}}
function circRect(ci,b){let {u,v}=rectPoint(b,ci),cu=Math.max(-b.w/2,Math.min(b.w/2,u)),cv=Math.max(-b.d/2,Math.min(b.d/2,v));return Math.hypot(u-cu,v-cv)<ci.r}
function rectRect(a,b){for(let [p,q] of [[a,b],[b,a]]){let cs=corners(q);for(let ax of [p.yaw,p.yaw+Math.PI/2]){let c=Math.cos(ax),s=Math.sin(ax),proj=pt=>(pt.x-p.x)*c-(pt.z-p.z)*s,half=ax===p.yaw?p.w/2:p.d/2,v=cs.map(proj);if(Math.min(...v)>=half||Math.max(...v)<=-half)return false}}return true}
const hitShape=(a,b)=>a.c&&b.c?Math.hypot(a.x-b.x,a.z-b.z)<a.r+b.r:a.c?circRect(a,b):b.c?circRect(b,a):rectRect(a,b)
const M=.04   // 余白
function scene(seatsUsed,o){
 let s={me:seatsUsed[0],seats:seatsUsed.map((seat,i)=>({seat,cash:o.cash(i),bet:o.bet(i)})),button:seatsUsed[o.btn%seatsUsed.length],pot:o.pot}
 let sp=view.table(s),shapes=[]
 const put=(owner,kind,sh)=>shapes.push({...sh,owner,kind})
 sp.board.forEach((b,i)=>put('board','board',{...b,w:b.w+M,d:b.d+M}))
 put('muck','muck',{x:sp.muck.x,z:sp.muck.z,yaw:.3,w:CARD.w+M,d:CARD.d+M})
 const pile=(owner,kind,f,n)=>{if(n<=0)return;let t=maxHeight(kind,n,h=>columns(n,h),f.per),cols=columns(n,t);ok(t*0.046<=(kind==='P'?1.4:1.1)||n>2e6,'高すぎる山 '+owner+kind+' '+t);for(let p of columnsAt(kind,f,cols.length))put(owner,kind,{c:true,x:p.x,z:p.z,r:R+M/2})}
 for(let p of s.seats){let q=sp.seats[p.seat]
  put(p.seat,'hand',{...q.hand,w:q.hand.w+M,d:q.hand.d+M})
  pile(p.seat,'S',q.stack,p.cash);pile(p.seat,'B',q.bet,p.bet)
  if(p.seat===s.button)put(p.seat,'button',{c:true,x:q.button.x,z:q.button.z,r:PUCK})
  if(o.allin(p)){ok(!p.cash,'印は持ち0の人だけ');put(p.seat,'allin',{c:true,x:q.allin.x,z:q.allin.z,r:MARK})}
 }
 pile('pot','P',sp.pot,s.pot)
 for(let i=0;i<shapes.length;i++)for(let j=i+1;j<shapes.length;j++){let a=shapes[i],b=shapes[j]
  if(a.owner===b.owner&&a.kind===b.kind)continue
  if((a.kind==='muck'||b.kind==='muck')&&![a.kind,b.kind].some(x=>x==='board'||x==='P'))continue   // 捨て札は滑ってきてすぐ消えるので、場の札とポットとだけ調べる
  ok(!hitShape(a,b),`${o.name} ${seatsUsed.length}人 席${a.owner}${a.kind} と 席${b.owner}${b.kind}`)}
 // 卓のふちの内側
 for(let a of shapes){let pts=a.c?[{x:a.x,z:a.z}]:corners(a);for(let p of pts.map(view.inverse))ok(Math.hypot(p.x/A,p.z/B)<(a.c?1.09:1.06),`${o.name} はみ出し ${a.owner}${a.kind}`)}
}
const cases=[
 {name:'普通',cash:i=>1000+i*170,bet:i=>i%3?40:0,pot:300,allin:()=>false},
 {name:'全員が賭けた',cash:i=>2000+i*333,bet:i=>[20,40,120,120,360,360,980,980,980][i],pot:4000,allin:()=>false},
 {name:'オールイン複数',cash:i=>i%2?0:3200,bet:i=>i%2?2480+i*111:400,pot:12000,allin:p=>!p.cash},
 {name:'大きい持ち点',cash:i=>48000+i*6789,bet:i=>i%2?9000+i*1234:0,pot:120000,allin:()=>false},
 {name:'大きいオールイン',cash:i=>i%3?0:61000,bet:i=>i%3?14000+i*999:2000,pot:90000,allin:p=>!p.cash},
 {name:'端数だらけ',cash:i=>1990+i*7*10,bet:i=>(i*37%9)*10+10,pot:2990,allin:()=>false},
]
for(let i=0;i<9;i++){
 view=seatView(i);collisions.clear()
 const c=Array.from({length:9},(_,k)=>(k+i)%9)
 for(let n=2;n<=9;n++){
   // Contiguous seats plus a sparse ring, rotating the hero and dealer button.
   const groups=[c.slice(0,n)]
   if(n<9)groups.push(Array.from({length:n},(_,k)=>c[Math.floor(k*9/n)]))
   for(const group of groups)for(const o of cases)for(let btn=0;btn<n;btn++)scene(group,{...o,btn})
 }
 console.log(i+1,Array.from(collisions).join(','))
}
console.log({fails,checks});process.exitCode=fails?1:0
