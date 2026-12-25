// 決着の表示の試験: 引き分け・サイドポット・返却・席を立った勝者。配分(settle)が変わっていないことも、別に書いた計算と突き合わせる。
import assert from 'node:assert/strict'
import {settle,split} from './multi.mjs'
import {score,deck} from './game.mjs'
import {potResults,winnersText,winnersTelop} from './runout.mjs'
const P=(name,seat,cards,paid,fold=false)=>({name,seat,cards:cards.split(' '),paid,fold,cash:0,won:0,rank:null})
const view=(ps,pots)=>({pots,seats:ps.map(p=>({seat:p.seat,name:p.name,rank:p.rank?.name||null,cards:p.cards,won:p.won}))})
const board='A♠ K♦ 8♣ 4♥ 2♠'.split(' ')
{ // 1人勝ち
 let ps=[P('A',0,'A♥ K♥',100),P('B',3,'Q♥ Q♣',100)],g=potResults(view(ps,settle(ps,board,0)))
 assert.equal(g.length,1);assert.equal(winnersText(g),'A　獲得');assert.deepEqual(winnersTelop(g),[{pot:'',who:'',text:'TWO PAIR'}])
}
{ // 引き分け: 2人とも出る
 let ps=[P('A',0,'A♥ Q♥',100),P('B',3,'A♦ Q♣',100),P('C',5,'9♥ 9♣',100)],g=potResults(view(ps,settle(ps,board,0)))
 assert.deepEqual(g[0].seats.map(s=>s.name).sort(),['A','B']);assert(g[0].tie)
 assert.equal([...winnersText(g).replace('　引き分け','').split('・')].sort().join(),'A,B');assert.deepEqual(winnersTelop(g),[{pot:'SPLIT POT',who:'',text:'ONE PAIR'}])
}
{ // メインは短いオールインの A、サイドは B。C の余りは返却で、勝者に数えない
 let ps=[P('A',0,'A♥ K♥',50),P('B',3,'K♣ Q♥',200),P('C',5,'9♥ 9♣',500)],g=potResults(view(ps,settle(ps,board,0)))
 assert.deepEqual(g.map(x=>[x.size,x.names.join()]),[[150,'A'],[300,'B']])
 assert.equal(winnersText(g),'メイン A　サイド B');assert.deepEqual(winnersTelop(g),[{pot:'MAIN POT',who:'A',text:'TWO PAIR'},{pot:'SIDE POT',who:'B',text:'ONE PAIR'}])
}
{ // 同じ勝者が続くポットは1つにまとめる
 let ps=[P('A',0,'9♥ 9♣',50),P('B',3,'A♥ K♥',200),P('C',5,'Q♣ Q♥',200)],g=potResults(view(ps,settle(ps,board,0)))
 assert.equal(g.length,1);assert.equal(g[0].size,450);assert.equal(winnersText(g),'B　獲得')
}
{ // フォールド決着
 let ps=[P('A',0,'9♥ 9♣',20,true),P('B',3,'A♥ K♥',40)],g=potResults(view(ps,settle(ps,[],0)))
 assert.equal(winnersText(g),'B　獲得');assert.equal(g[0].rank,null)
}
{ // 同じ名前の人がいても席で見分ける / 席を立った勝者は名前だけ残る / 席の番号がない古いサーバーの形も読める
 let ps=[P('A',0,'9♥ 9♣',100),P('A',3,'A♥ K♥',100)],pots=settle(ps,board,0),v=view(ps,pots)
 assert.equal(potResults(v)[0].seats[0].seat,3)
 assert.equal(winnersText(potResults({...v,seats:v.seats.slice(0,1)})),'A　獲得')
 let qs=[P('A',0,'9♥ 9♣',100),P('B',3,'A♥ K♥',100)],old=settle(qs,board,0).map(({seats,...p})=>p)
 assert.equal(potResults(view(qs,old))[0].seats[0].name,'B')
}
{ // 5人以上の引き分けは人数で書く
 let ps=Array.from({length:6},(_,i)=>P('P'+i,i,'2♥ 3♦',10)),pots=[{size:60,winners:ps.map(p=>p.name),seats:ps.map(p=>p.seat),refund:false}]
 assert.equal(winnersText(potResults(view(ps,pots))),'6人　引き分け')
}
// 無作為 20,000 ハンド: 配分を別の書き方(1人ずつポットを積む)で計算し直して一致を見る。表示の勝者=返却以外で受け取った人
let ties=0,sides=0
for(let t=0;t<20000;t++){
 let d=deck();for(let i=51;i>0;i--){let j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}
 let n=2+t%8,b=t%3?d.splice(0,5):'T♠ J♦ Q♠ K♥ A♣'.split(' ');d=d.filter(c=>!b.includes(c))
 let ps=Array.from({length:n},(_,i)=>P('P'+i,i,d.splice(0,2).join(' '),10*(1+Math.floor(Math.random()*6)),i>1&&Math.random()<.3)),dealer=t%n
 let want=ps.map(()=>0),back=new Set(),levels=[...new Set(ps.map(p=>p.paid))].sort((a,b)=>a-b),prev=0
 for(let l of levels){
  let pay=ps.filter(p=>p.paid>=l),size=pay.length*(l-prev);prev=l
  let el=pay.filter(p=>!p.fold);if(!el.length)el=ps.filter(p=>!p.fold)
  let val=p=>score([...p.cards,...b]).n,best=Math.max(...el.map(val)),w=el.filter(p=>val(p)===best).sort((x,y)=>((x.seat-dealer-1+n)%n)-((y.seat-dealer-1+n)%n))
  split(size,w.length,10).forEach((s,i)=>want[w[i].seat]+=s);if(pay.length>1)w.forEach(p=>back.add(p.seat))
 }
 let pots=settle(ps,b,dealer,{unit:10}),g=potResults(view(ps,pots))
 assert.deepEqual(ps.map(p=>p.won),want)
 assert.deepEqual([...new Set(g.flatMap(x=>x.seats.map(s=>s.seat)))].sort(),[...back].sort())
 assert.equal(g.reduce((a,x)=>a+x.size,0)+pots.filter(p=>p.refund).reduce((a,p)=>a+p.size,0),ps.reduce((a,p)=>a+p.paid,0))
 if(g.some(x=>x.tie))ties++;if(g.length>1)sides++
}
assert(ties>1000&&sides>1000)
console.log('PASS wintest: 引き分け',ties,'/ メインとサイドで勝者が違う',sides,'/ 配分は別計算と20,000ハンド一致')
