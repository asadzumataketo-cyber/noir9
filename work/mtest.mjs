import {Hand,settle} from './multi.mjs'
import assert from 'node:assert/strict'
let ps=[{cards:['A♠','A♥'],paid:100},{cards:['K♠','K♥'],paid:200},{cards:['J♠','J♥'],paid:300}].map(p=>({...p,cash:0,won:0}))
settle(ps,['2♠','4♦','8♥','9♣','Q♥'],0)
assert.deepEqual(ps.map(p=>p.won),[300,200,100])
for(let i=0;i<12000;i++){
 let n=2+i%8,players=Array.from({length:n},(_,name)=>({cash:1+Math.floor(Math.random()*2000),name})),sum=()=>players.reduce((t,p)=>t+p.cash,0),total=sum()
 let h=new Hand(players,i%n)
 for(let j=0;!h.end;j++){
 assert(j<500)
 let p=players[h.turn],{min,max,can}=h.limits(p)
 assert(!h.move(players[(h.turn+1)%n],'call'))
 assert(h.move(p,Math.random()<.17?'fold':can&&Math.random()<.24?'raise':'call',Math.random()<.5?min:max))
 }
 assert.equal(sum(),total);assert(players.every(p=>p.cash>=0))
}
console.log('12000 hands PASS')
