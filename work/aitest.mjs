import {decide,equity,percentile,pushRange,strength} from './ai.mjs'
import {score,deck} from './game.mjs'
import {Hand} from './multi.mjs'
import {ladder} from './icm.mjs'
import assert from 'node:assert/strict'
// 手札の順位: AA が最上位、72o は最下位付近
assert(percentile('A♠','A♥')<.01);assert(percentile('7♣','2♦')>.9);assert(percentile('A♠','K♠')<percentile('A♠','K♦'))
// 速い役の表は、決着に使う score といつも同じ答えを返す(5〜7枚を10万組と、同じ色だけの全部)
{let d=deck();for(let i=0;i<1e5;i++){let n=5+i%3;for(let k=0;k<n;k++){let j=k+Math.floor(Math.random()*(52-k));[d[k],d[j]]=[d[j],d[k]]}let c=d.slice(0,n);assert.equal(strength(c),score(c).n,c.join(' '))}
let sp=deck().slice(0,13);for(let m=0;m<8192;m++){let c=sp.filter((_,i)=>m>>i&1);if(c.length>4&&c.length<8)assert.equal(strength(c),score(c).n)}}
// 勝率: AA 対 1人で約85%
let e=equity(['A♠','A♥'],[],1,1,3000);assert(e>.8&&e<.9,'AA '+e)
assert(pushRange(5)>pushRange(15));assert(pushRange(8,2.5)<pushRange(8,1))
// ICM: 同じ手、同じ相手の全額勝負でも、バブル(仮の価値あり)ではコールが減る。設計書 5.1 の局面(P2 が P1 の全額にコール)
const view=(cards,pay)=>({cards,board:[],pot:18000+300,call:18000-300,min:18000,max:18000,can:false,bet:300,stack:17700,bb:600,unit:100,
 opps:[{index:0,stack:0,bet:18000,allin:true}],raised:true,stacks:[25000,18000,11000,6000],pay,hero:1})
let calls=(pay,cards)=>{let c=0;for(let i=0;i<40;i++)if(decide(view(cards,pay)).cmd!=='fold')c++;return c}
let chipOnly=calls(null,['A♠','J♦']),bubbleIcm=calls([5000,3000,2000],['A♠','J♦'])
assert(chipOnly>bubbleIcm,'ICMで慎重になる '+chipOnly+' vs '+bubbleIcm)
assert.equal(calls([5000,3000,2000],['A♠','A♦']),40) // AA はバブルでもコール
let d=decide(view(['A♠','J♦'],[5000,3000,2000]));assert(d.bf>2.5&&d.need>.7,'BF '+d.bf)
// AI どうしで1卓トーナメントを最後まで: 不正な手を出さず、総額が変わらない
for(let t=0;t<60;t++){
 let n=2+t%8,ps=Array.from({length:n},(_,i)=>({name:'P'+i,cash:10000})),button=0,bb=200
 for(let hands=0;ps.length>1&&hands<3000;hands++){
  if(hands%15===14)bb=Math.round(bb*1.4/100)*100
  let h=new Hand(ps,button%ps.length,bb,{ante:bb,unit:100})
  for(let j=0;!h.end;j++){assert(j<400)
   let p=ps[h.turn],l=h.limits(p),live=ps.filter(q=>q!==p&&!q.fold)
   let v={cards:p.cards,board:h.board,pot:ps.reduce((s,q)=>s+q.paid,0)+h.dead,call:l.call,min:l.min,max:l.max,can:l.can,bet:p.bet,stack:p.cash,bb,unit:100,
    opps:live.map(q=>({index:ps.indexOf(q),stack:q.cash,bet:q.bet,allin:!q.cash})),raised:h.high>bb||h.board.length>0&&h.high>0,stacks:ps.map(q=>q.cash+q.paid),pay:ladder(n).slice(0,ps.length),hero:ps.indexOf(p)}
   let a=decide(v);assert(h.move(p,a.cmd,a.n),'legal '+JSON.stringify(a)+' '+JSON.stringify(l))
  }
  assert.equal(ps.reduce((s,q)=>s+q.cash,0),n*10000);ps=ps.filter(q=>q.cash>0);button++
 }
}
console.log('ai PASS',{chipOnly,bubbleIcm})
