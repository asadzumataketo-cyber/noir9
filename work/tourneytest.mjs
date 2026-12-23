import {LEVELS,PRESETS,Clock,placeBusted,fieldInfo,unit,chipRace} from './tourney.mjs'
import {Hand} from './multi.mjs'
import assert from 'node:assert/strict'
// 段階表: 1.2〜1.5倍のなだらかな上昇、BBアンティ=BB、すべて最小チップの倍数
assert.deepEqual(LEVELS.slice(0,5).map(l=>[l.sb,l.bb,l.ante]),[[100,200,200],[200,300,300],[200,400,400],[300,500,500],[300,600,600]])
for(let i=1;i<LEVELS.length;i++){let r=LEVELS[i].bb/LEVELS[i-1].bb;assert(r>=1.2&&r<=1.5,'ratio '+i+' '+r)}
for(let l of LEVELS){assert.equal(l.ante,l.bb);assert(l.sb<l.bb&&l.sb*2>=l.bb);for(let x of [l.sb,l.bb])assert.equal(x%unit,0)}
// 初期BB比(設計書 1.2): ディープ250BB、スタンダード150BB、ターボ100BB、ハイパー50BB
assert.deepEqual(Object.values(PRESETS).map(p=>p.stack/LEVELS[0].bb),[250,150,100,50])
// 時計: スタンダードは10分レベル、6レベルごとに5分休憩
{
 const m=60000,c=new Clock('standard',0)
 let a=c.at(0);assert.equal(a.level,1);assert.equal(a.msLeft,10*m);assert.equal(a.msToBreak,60*m)
 a=c.at(10*m+1);assert.equal(a.level,2);assert.equal(a.next.level,3)
 a=c.at(60*m+1);assert(a.onBreak);assert.equal(a.level,7);assert.equal(a.msLeft,5*m-1)
 a=c.at(65*m);assert(!a.onBreak);assert.equal(a.level,7);assert.equal(a.msToBreak,60*m)
 // 一時停止中は進まない(ハンドフォーハンドや切断保護で使う)
 c.pause(70*m);assert.equal(c.at(80*m).msLeft,c.at(70*m).msLeft);c.resume(80*m);assert.equal(c.at(81*m).level,c.at(71*m).level)
 // 最後のレベルで止まる
 assert.equal(c.at(1e12).level,LEVELS.length)
}
{const c=new Clock('hyper',0);assert.equal(c.at(3*60000).level,2);assert.equal(c.at(0).msToBreak,null)}
// 同時敗退: 持ち点の多い方が上位、同じなら同順位
assert.deepEqual(placeBusted([{name:'A',startStack:500},{name:'B',startStack:1200}],6).map(p=>[p.name,p.place]),[['B',5],['A',6]])
assert.deepEqual(placeBusted([{name:'A',startStack:800},{name:'B',startStack:800},{name:'C',startStack:300}],4).map(p=>[p.name,p.place]),[['A',2],['B',2],['C',4]])
assert.deepEqual(placeBusted([{name:'A',startStack:9}],2).map(p=>p.place),[2])
assert.deepEqual(fieldInfo([30000,0,15000,45000],4,600),{left:3,entries:4,total:90000,avg:30000,avgBB:50})
assert.deepEqual(fieldInfo([29000,0,15000,45000],4,600,90000),{left:3,entries:4,total:90000,avg:30000,avgBB:50}) // ハンド中はポットも含める
// 1卓トーナメントを最後まで: ブラインドが上がり、毎ハンド総額が変わらず、1人が残る
for(let t=0;t<300;t++){
 const preset=['deep','standard','turbo','hyper'][t%4],n=2+t%8,c=new Clock(preset,0)
 let ps=Array.from({length:n},(_,i)=>({name:'P'+i,cash:PRESETS[preset].stack})),total=n*PRESETS[preset].stack,places=[],button=0,now=0
 for(let hands=0;ps.length>1;hands++){
  assert(hands<20000)
  let L=c.at(now);if(L.onBreak){now+=L.msLeft;continue}
  let start=ps.map(p=>p.cash),h=new Hand(ps,button%ps.length,L.bb,{sb:L.sb,ante:L.ante,unit})
  for(let j=0;!h.end;j++){assert(j<500);let p=ps[h.turn],{min,max,can}=h.limits(p);h.move(p,Math.random()<.25?'fold':can&&Math.random()<.3?'raise':'call',Math.random()<.5?min:max)}
  assert.equal(ps.reduce((s,p)=>s+p.cash,0),total)
  let busted=ps.map((p,i)=>({name:p.name,startStack:start[i],cash:p.cash})).filter(p=>!p.cash)
  places.push(...placeBusted(busted,ps.length));ps=ps.filter(p=>p.cash>0);button++;now+=30000
 }
 places.push({name:ps[0].name,place:1})
 assert.equal(places.length,n);assert(places.every(p=>p.place>=1&&p.place<=n))
}
// カラーアップ: 最小チップは上がるだけで、そのレベル以降のブラインドはすべて割り切れる
for(let i=0;i<LEVELS.length;i++){let L=LEVELS[i];if(i)assert(L.chip>=LEVELS[i-1].chip);for(let M of LEVELS.slice(i))assert.equal(M.sb%L.chip+M.bb%L.chip,0)}
assert.equal(LEVELS[9].bb,2000);assert.equal(LEVELS[9].chip,500);assert.equal(LEVELS[8].chip,100)
{const c=new Clock('turbo',0);assert.equal(c.at(8*5*60000).colorUp,500);assert.equal(c.at(0).colorUp,0)}
// チップレース
{
 let r=chipRace([12300,800,400,15000],100,500,()=>.5)
 assert.deepEqual(r.map(x=>x.odd),[300,300,400,0]);assert.deepEqual(r.map(x=>x.cards.length),[3,3,4,0])
 assert.equal(r.filter(x=>x.won).length,2) // 端数1,000 ÷ 500 = 2枚
 for(let x of r){assert.equal(x.after%500,0);assert(x.won<=500)}
 let s=chipRace([300,0,9000],100,500);assert(s[0].after===500);assert.equal(s[1].after,0) // 端数だけの人も敗退しない
 // 1枚のチップは1人まで、カードは重複しない
 for(let k=0;k<2000;k++){let st=Array.from({length:9},()=>100*Math.floor(Math.random()*400)),x=chipRace(st,100,500)
  let cards=x.flatMap(y=>y.cards);assert.equal(new Set(cards).size,cards.length)
  let pool=x.reduce((t,y)=>t+y.odd,0);assert.equal(x.filter(y=>y.won).length,Math.min(x.filter(y=>y.odd).length,Math.round(pool/500)))
  for(let y of x)assert(y.after%500===0&&(y.cash===0||y.after>0))}
}
console.log('tourney PASS')
