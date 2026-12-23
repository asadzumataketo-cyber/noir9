import {Game,score,shuffle,deck} from './game.mjs'
import assert from 'node:assert/strict'
for(let i=0;i<4000;i++){
 let cards=shuffle(deck()).slice(0,7),best=0
 for(let p=0;p<7;p++)for(let q=0;q<p;q++)best=Math.max(best,score(cards.filter((_,i)=>i!=p&&i!=q)).n)
 assert.equal(score(cards).n,best,cards.join(' '))
}
let g=new Game()
for(let t=0;t<5000;t++){
 while(!g.end){
 let i=g.turn,{can,min,max}=g.limits(i)
 assert(!g.view(i).opp);assert(g.move(i,Math.random()<.1?'fold':can&&Math.random()<.22?'raise':'call',Math.random()<.4?max:min))
 assert(Math.min(...g.cash)>=0)
 assert.equal(g.cash[0]+g.cash[1]+(g.end?0:g.pot),4000)
 }
 g.start()
}
console.log('pass')
