// 段階1の試験: BBアンティ(BBファースト)、端数チップ、ヘッズアップのボタン補正
import {Hand,settle,split,nextButton} from './multi.mjs'
import assert from 'node:assert/strict'
const board=['2♠','7♦','9♥','J♣','4♠']
// 1. 設計書の例: 500/1,000・BBA 1,000、BBの残り1,200。BBファーストなら BB 1,000、アンティ 200。
{
 const p=[{name:'BTN',cash:50000},{name:'SB',cash:50000},{name:'BB',cash:1200}]
 const h=new Hand(p,0,1000,{ante:1000,unit:100})
 assert.equal(p[2].paid,1000);assert.equal(h.dead,200);assert.equal(p[2].cash,0);assert.equal(p[2].label,'ALL IN')
 assert.equal(p[1].paid,500)
}
// 3人オールインでBBが勝つと 200 + 1,000×3 = 3,200 を得る(旧方式なら1,600)
{
 const ps=[{name:'BTN',cards:['K♠','Q♥'],paid:1000},{name:'SB',cards:['8♠','3♥'],paid:1000},{name:'BB',cards:['A♠','A♥'],paid:1000}].map(p=>({...p,cash:0,won:0}))
 settle(ps,board,0,{dead:200,unit:100})
 assert.equal(ps[2].won,3200)
}
// アンティはメインポットに入り、サイドポットには入らない。BBはメインだけを取る。
{
 const ps=[{name:'BTN',cards:['K♠','K♥'],paid:30000},{name:'SB',cards:['8♠','3♥'],paid:30000},{name:'BB',cards:['A♠','A♥'],paid:1000}].map(p=>({...p,cash:0,won:0}))
 const pots=settle(ps,board,0,{dead:200,unit:100})
 assert.deepEqual(pots.map(p=>p.size),[3200,58000]);assert.equal(ps[2].won,3200);assert.equal(ps[0].won,58000)
}
// BBがBBに満たない場合は全額をBBに充て、アンティは0
{
 const p=[{name:'A',cash:9000},{name:'B',cash:9000},{name:'C',cash:700}]
 const h=new Hand(p,0,1000,{ante:1000,unit:100})
 assert.equal(p[2].paid,700);assert.equal(h.dead,0)
}
// 全員がBBへフォールドしたら、BBは自分のアンティも含めて回収する(返却はアンティを含まない差額だけ)
{
 const p=[{name:'A',cash:9000},{name:'B',cash:9000},{name:'C',cash:9000}]
 const h=new Hand(p,0,1000,{ante:1000,unit:100})
 assert(h.move(p[0],'fold'));assert(h.move(p[1],'fold'))
 assert(h.end);assert.equal(p[2].cash,9000+500+1000-1000+1000-1000+0+0+0+500-500+0) // = 9,500(SBの500を得る)
 assert.equal(p.reduce((t,q)=>t+q.cash,0),27000)
}
// 2. 端数チップ: 最小チップ単位で割り、余りはボタンの左隣から1単位ずつ
assert.deepEqual(split(325,2,25),[175,150])
assert.deepEqual(split(30,2,10),[20,10])
assert.deepEqual(split(35,2,10),[25,10]) // 単位未満の端数5もボタンの左隣へ
assert.deepEqual(split(400,3,100),[200,100,100])
assert.deepEqual(split(7,3,1),[3,2,2])
{
 const tie=['T♠','J♦','Q♥','K♣','A♠'],mk=()=>[{name:'P0',cards:['2♣','3♦'],paid:100},{name:'P1',cards:['4♣','5♦'],paid:100},{name:'P2',cards:['6♣','7♦'],paid:100}].map(p=>({...p,cash:0,won:0}))
 let ps=mk();settle(ps,tie,0,{dead:25,unit:25})
 assert.deepEqual(ps.map(p=>p.won),[100,125,100]) // 325を3人で: 25×13単位 → 4単位ずつ、余り1単位はボタン(P0)の左のP1
 ps=mk();settle(ps,tie,1,{dead:25,unit:25})
 assert.deepEqual(ps.map(p=>p.won),[100,100,125]) // ボタンがP1ならP2
}
// 3. ヘッズアップ移行時のボタン補正
assert.equal(nextButton([0,4,7],0,7),4)          // 3人以上は普通に次の席へ
assert.equal(nextButton([4,7],0,7),7)            // ボタンの人が抜けて2人に: 前回BBだった7をボタンにし、7が2回続けてBBにならない
assert.equal(nextButton([4,7],7,4),4)            // ヘッズアップ中は交互
assert.equal(nextButton([0,4],4,7),0)            // 前回BBが抜けた場合は普通に次の席へ
// 4. 乱数試験: アンティあり・100点単位で、総額が保たれ、全員の持ち点が単位の倍数のまま
for(let i=0;i<12000;i++){
 let n=2+i%8,players=Array.from({length:n},(_,name)=>({cash:100*(1+Math.floor(Math.random()*300)),name})),sum=()=>players.reduce((t,p)=>t+p.cash,0),total=sum()
 let h=new Hand(players,i%n,1000,{sb:500,ante:1000,unit:100})
 if(!h.end)assert.equal(sum()+players.reduce((t,p)=>t+p.paid,0)+h.dead,total)
 for(let j=0;!h.end;j++){
  assert(j<500)
  let p=players[h.turn],{min,max,can}=h.limits(p)
  assert(h.move(p,Math.random()<.17?'fold':can&&Math.random()<.24?'raise':'call',Math.random()<.5?min:max))
 }
 assert.equal(sum(),total);assert(players.every(p=>p.cash>=0&&p.cash%100===0))
 assert.equal(h.pots.reduce((t,p)=>t+p.size,0),players.reduce((t,p)=>t+p.paid,0)+h.dead)
}
console.log('BBA / odd chip / heads-up button PASS')
