import {Hand} from './multi.mjs'
import {breakdown,value,columns,ledger,total,DENOMS} from './chips.mjs'
import assert from 'node:assert/strict'
// 内訳は必ず元の額に戻る
for(let a=0;a<=60000;a+=10){let {counts,rest}=breakdown(a);assert.equal(rest,0);assert.equal(value(counts),a)
 assert.equal(columns(a,10).reduce((t,c)=>t+c.h*DENOMS[c.d],0),a)}
assert.deepEqual(breakdown(2000).counts,[5,3,8,2,0,0,0])
for(let a=0;a<=600000;a+=100){let {counts,rest}=breakdown(a);assert.equal(rest,0);assert.equal(value(counts),a);assert(counts.reduce((t,c)=>t+c,0)<=60,'chips '+a)}
// サーバーが送るのと同じ形の状態を作り、各段階でチップ総額が変わらないことを確かめる
function view(h,players){return {phase:h.end?'end':'play',pot:players.reduce((t,p)=>t+p.paid,0)+h.dead,seats:players.map((p,i)=>({seat:i,cash:p.cash,bet:p.bet,fold:p.fold}))}}
let steps=0
for(let i=0;i<6000;i++){
 let n=2+i%8,players=Array.from({length:n},(_,name)=>({cash:10*(1+Math.floor(Math.random()*400)),name}))
 let sum=players.reduce((t,p)=>t+p.cash,0),h=i%2?new Hand(players,i%n):new Hand(players,i%n,20,{ante:20,unit:10})
 while(true){
  let b=ledger(view(h,players));assert.equal(total(b),sum);assert(Object.values(b).every(x=>x>=0));steps++
  for(let [k,a] of Object.entries(b)){let {counts,rest}=breakdown(a);assert(rest<DENOMS[0],k);assert.equal(value(counts)+rest,a)}
  if(h.end)break
  let p=players[h.turn],{min,max,can}=h.limits(p)
  assert(h.move(p,Math.random()<.17?'fold':can&&Math.random()<.24?'raise':'call',Math.random()<.5?min:max))
 }
}
// BRIEFの例: 8人が5,000を出し、最後の1人がまだ出していない → 拠出40,000、残り5,000
{let s={phase:'play',pot:40000,seats:[...Array(8)].map((_,i)=>({seat:i,cash:0,bet:5000})).concat({seat:8,cash:5000,bet:0})}
 let b=ledger(s);assert.equal(b.S8,5000);assert.equal(b.P,undefined);assert.equal(total(b),45000)}
console.log('chip ledger PASS',steps,'steps')
