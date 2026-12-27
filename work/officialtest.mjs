// NOIR 9 が開く大会(9人卓・5人卓・3人卓)の予定・進行と、賞金のルーレットの試験(サーバー・ブラウザ不要)
import assert from 'node:assert/strict'
import {Official,cleanPlan,cleanRow,hours,DEFAULT,BASE,SIZES,RULES} from './official.mjs'
import {rules,undecided,APPLE,CONTACT} from './tourrules.mjs'
import {WHEEL,POCKETS,SPLIT,TAKEALL,spin,share,stopShare,odds,total,allRate} from './roulette.mjs'
import {chips} from './money.mjs'
const M=60000,H=60*M,D=24*H,at=s=>Date.parse(s+'+09:00')
{ // 盤: 目の数=確率。平均はちょうど1倍
 assert.equal(POCKETS.length,100);for(let {m,n} of WHEEL)assert.equal(POCKETS.filter(x=>x===m).length,n)
 assert.equal(WHEEL.reduce((a,x)=>a+x.n,0),100);assert.equal(WHEEL.reduce((a,x)=>a+x.n*x.m,0),1000,'平均1倍')
 // 基準額と人数の全部の目で、順位ごとの合計は総額とぴったり、1万単位、上の順位ほど多く、0の順位はない
 for(let size of SIZES)for(let base of [1e5,2e5,3e5,7e5,1.5e6,1e7,1e9])for(let slot=0;slot<100;slot++)for(let r2 of [0,99]){
  let k=0,s=spin(size,base,()=>k++?r2:slot);assert.equal(s.m,POCKETS[slot]);assert.equal(s.total,base/10*s.m);assert.equal(s.base,base)
  assert.equal(s.prizes.reduce((a,b)=>a+b,0),s.total);assert(s.prizes.every((p,i)=>p%1e4===0&&p>0&&(!i||s.prizes[i-1]>=p)),size+' '+base+' '+s.prizes)
  assert.equal(s.all,r2===0||size===3);assert.equal(s.prizes.length,s.all?1:SPLIT[size].length)
  // 参加する前に見せた表と、抽選の結果が同じ
  let o=odds(size,base).find(o=>o.m===s.m);assert.equal(o.total,s.total);if(!s.all||size===3)assert.deepEqual(o.prizes,s.prizes)
 }
 for(let size of SIZES)assert.equal(odds(size,1e6).reduce((a,o)=>a+o.n,0),100,'確率の合計')
 assert.equal(odds(9,1e8).at(-1).total,5e8);assert.equal(allRate(3),100);assert.equal(allRate(9),TAKEALL)
 // 何回も回すと、確率どおりで、平均は1倍に寄る
 let N=200000,sum=0,all=0,c={};for(let i=0;i<N;i++){let s=spin(9,1e6,n=>Math.floor(Math.random()*n));sum+=s.total/s.base;all+=s.all;c[s.m]=(c[s.m]||0)+1}
 assert(Math.abs(sum/N-1)<.01);assert(Math.abs(all/N-.1)<.005);for(let {m,n} of WHEEL)assert(Math.abs(c[m]/N-n/100)<.006)
 assert.deepEqual(share(1000000,[100/3,100/3,100/3]),[340000,330000,330000])
}
{ // 予定: 曜日と時刻は日本時間。終日は切れ目なく開く。基準額がなければ開かない
 let p=cleanPlan(null);assert.equal(p.limit,3);assert.deepEqual(p.rows.filter(r=>r.perDay).map(r=>[r.id,r.size,r.base,r.perDay]),[['k7',9,1e7,1]],'土日の1,000万だけ1日1回');assert.equal(p.rows.length,8);assert.deepEqual(p.rows.filter(r=>r.base).map(r=>[r.size,r.base,r.days.length]),[[3,3e5,7],[5,5e5,7],[9,1e7,2],[9,9e5,5]],'本人が決めた基準額');assert(!hours({...p.rows[0],base:null},at('2027-01-03T21:30')).open);assert.equal(new Set(p.rows.map(r=>r.id)).size,8)
 let r=k=>({...p.rows.find(r=>r.id===k),base:1e6})
 assert(hours(r('k1'),at('2026-12-28T04:00')).open);assert.equal(hours(r('k1'),at('2026-12-28T23:59')).until,null)
 let h=hours(r('k3'),at('2026-12-28T19:59'));assert(!h.open);assert.equal(h.next,at('2026-12-28T20:00'))
 h=hours(r('k3'),at('2026-12-28T20:00'));assert(h.open);assert.equal(h.until,at('2026-12-29T00:00'));assert(!hours(r('k3'),at('2026-12-29T00:00')).open)
 assert.equal(hours(r('k7'),at('2026-12-28T12:00')).next,at('2027-01-02T21:00'));assert.equal(hours({...r('k7'),on:false},at('2027-01-03T21:30')).open,false)
 assert.equal(hours({...DEFAULT[0],base:1e6,on:true,days:[6,0]},at('2026-12-26T10:00')).until,at('2026-12-28T00:00'),'土日の終日は続けて開く')
 for(let bad of [{size:6},{size:2},{base:123},{base:0},{base:-1e5},{base:1.5e5+1},{base:2e9},{base:'1000000'},{perDay:0},{perDay:1.5},{perDay:99},{id:'x'},{id:'k0'},{id:null},{days:[]},{days:[7]},{from:'24:00'},{from:'9:00'},{to:'24:01'},{from:'20:00',to:'20:00'}])assert.equal(cleanRow({...DEFAULT[0],...bad}),null,JSON.stringify(bad))
 assert.equal(cleanPlan({rows:[DEFAULT[0],{...DEFAULT[0],on:false}]}).rows.length,1)
}
// 作り物の大会と保存先で、時計を進める
class Ev{constructor(o){Object.assign(this,{...o,code:'C'+Ev.all.length,n:0,started:false,over:false,closed:false,places:[],title:'x'});Ev.all.push(this)}
 players(){return Array(this.n)}ready(){return this.n===this.size}start(){this.started=true;return true}cancel(w){this.why=w;this.closed=true}close(){this.closed=true}}
Ev.all=[]
const mem=()=>{let kv=new Map();return {kv,async setting(k){return kv.get(k)??null},async saveSetting(k,v){kv.set(k,v)},async markRun(k,v){kv.set('t:'+k,v)},async startRun(k,kind,pids,v){kv.set('t:'+k,v);kv.set('e:'+k,pids)}}}
const PLAN=(over={},limit=3)=>({limit,rows:DEFAULT.map((r,i)=>({...r,base:(i+1)*1e5,...over[r.id]}))})
const boot=async(store,{plan=PLAN(),ask=[]}={})=>{if(plan&&!store.kv.has('tourney_plan_free'))store.kv.set('tourney_plan_free',plan);let f=new Official({make:o=>new Ev(o),store,ask});await f.load();return f}
{ // 決まっていない事が1つでもあれば、開かず、これからの一覧にも出ない
 let t=at('2027-01-03T21:30'),n=Ev.all.length
 for(let o of [{ask:['x']},{plan:PLAN({},null)}]){let f=await boot(mem(),o);f.tick(t);assert.equal(f.open.size,0);assert.deepEqual(f.soon(t),[]);assert.equal(f.missing().length,1)}
 {let f=await boot(mem(),{plan:null});f.tick(t);assert.deepEqual([...f.open.values()].map(e=>[e.size,e.base]),[[3,3e5],[5,5e5],[9,1e7]],'決まりがそろえば、本人の決めた額で開く');for(let e of f.open.values())e.close();Ev.all.length=n}
 let f=new Official({make:o=>new Ev(o),store:mem()});await f.load();f.tick(t);assert.equal(f.open.size,0);assert(f.missing().length>=1,'最初は未定が残っている');assert.equal(Ev.all.length,n)
 assert.deepEqual(undecided(),CONTACT?[]:['問い合わせ先のメール']);assert.equal(rules().find(r=>r.key==='host').text.some(x=>x.includes('問い合わせ先')),!!CONTACT);assert(rules({size:9,limit:2}).some(r=>r.text.includes(APPLE)));for(let k of ['host','who','rank','prize','stop'])assert(rules().some(r=>r.key===k&&r.text.length))
}
let now=at('2026-12-28T19:00');const run=(f,to)=>{for(;now<to;now+=1000)f.tick(now)}
{ // 席がそろうと始まり、次の卓がすぐ開く。終わると5分後に片付く。待っている卓は種類ごとに1つだけ
 let st=mem(),f=await boot(st);f.tick(now);assert.deepEqual([...f.open.keys()],['k1','k2'])
 let e=f.open.get('k1');e.n=2;run(f,at('2026-12-28T19:10'));assert(!e.started,'2人では始まらない');e.n=3;run(f,at('2026-12-28T19:11'))
 assert(e.started);let e2=f.open.get('k1');assert(e2!==e&&!e2.started);assert.equal(Ev.all.length,3)
 e2.n=3;run(f,at('2026-12-28T19:12'));assert(e2.started&&f.live.size===2,'同じ種類が同時に何卓でも進む')
 e.over=true;e.places=[{place:1,name:'ルナ'}];e.spin={m:7};run(f,at('2026-12-28T19:13'));await new Promise(r=>setTimeout(r,20));assert.equal(st.kv.get('t:'+e.code).state,'done');assert.equal(st.kv.get('t:'+e.code).m,7);assert(!e.closed);run(f,at('2026-12-28T19:19'));assert(e.closed);assert.equal(f.live.size,1)
 // 20時に100万の3人卓と5人卓が開き、24時に閉じる。待っていた人には返す。始まった卓は最後まで続く
 run(f,at('2026-12-28T20:01'));assert(f.open.has('k3')&&f.open.has('k5')&&!f.open.has('k7'))
 let w=f.open.get('k5'),g=f.open.get('k3');w.n=4;g.n=3;run(f,at('2026-12-28T23:59')+59000);assert(!w.closed&&g.started)
 run(f,at('2026-12-29T00:01'));assert(w.closed);assert.match(w.why,/始まりませんでした/);assert(!g.closed&&!f.open.has('k5')&&f.open.has('k1'))
 // これからの種類
 let soon=f.soon(now);assert.equal(soon[0].at,at('2026-12-29T20:00'));assert(soon.some(t=>t.size===9&&t.at===at('2027-01-02T21:00')));assert(!soon.some(t=>t.id==='k1'))
}
{ // 運営の変更: 基準額・開く・閉じる・種類を足す・1日の回数。再起動しても残る。前の予定の記録には触らない
 let st=mem();st.kv.set('tourney_schedule',{old:1});let f=await boot(st);now=at('2026-12-28T12:00');f.tick(now);let e=f.open.get('k2');e.n=1;let base={size:3,on:true,days:[0,1,2,3,4,5,6],from:'00:00',to:'24:00'}
 let v=await f.admin({op:'row',row:{...base,id:'k2',base:9e5}},now);assert(e.closed);assert.match(e.why,/内容が変わりました/);let e2=f.open.get('k2');assert.equal(e2.base,9e5)
 v=await f.admin({op:'row',row:{...base,id:'k2',base:9e5,on:false}},now);assert(e2.closed);assert.equal(v.rows.find(r=>r.id==='k2').open,false)
 v=await f.admin({op:'row',row:{...base,id:'k1',base:null}},now);assert(!f.open.has('k1'),'基準額を消すと閉じる')
 v=await f.admin({op:'row',row:{size:9,base:1e8,days:[1],from:'10:00',to:'14:00'}},now);assert.equal(v.rows.at(-1).id,'k9');assert.equal(v.rows.at(-1).open,true);assert(f.open.has('k9'))
 v=await f.admin({op:'limit',limit:0},now);assert.equal(v.limit,0)
 for(let x of [{op:'row',row:{...base,id:'k1',size:4,base:1e6}},{op:'row',row:{...base,id:'k99',base:1e6}},{op:'x'},{op:'limit',limit:-1},{op:'limit'},{op:'row'}])assert((await f.admin(x)).error,JSON.stringify(x))
 let g=await boot(st);g.tick(now);assert(g.open.has('k9')&&!g.open.has('k2')&&!g.open.has('k1'));assert.equal(g.plan.limit,0);assert.deepEqual(st.kv.get('tourney_schedule'),{old:1})
}
{ // 1日の回数: 記録した分と、ほかの種類で待っている席と、記録前の大会を数える。種類ごとの回数もある
 let st=mem();st.runsToday=async()=>['k1'];let f=await boot(st,{plan:PLAN({k2:{perDay:1}},3)});f.tick(now);let e=f.open.get('k1'),two=f.open.get('k2');assert.equal(await f.block(7,e),null)
 two.players=()=>[{pid:7}];assert.equal(await f.block(7,e),null);f.live.add({id:'k2',players:()=>[{pid:7}]});assert.match(await f.block(7,e),/回数\(3回\)/);assert.equal(await f.block(8,e),null)
 st.extraEntries=async()=>1;assert.match(await f.block(7,e),/回数/)
 const prev=st.runsToday;st.runsToday=async()=>['k1','k1','k1']
 assert.equal(await f.block(8,e),null);assert.match(await f.block(8,two),/回数/);st.runsToday=prev;delete st.extraEntries
 two.players=()=>[];assert.equal(await f.block(7,e),null);assert.match(await f.block(7,two),/この大会に.*1回/);f.plan.limit=0;assert.equal(await f.block(7,e),null);assert.match(await f.block(7,two),/この大会に/)
}
{ // サーバーが止まった大会: 残っていた人で等分。先に決まった順位の賞金はそのまま。どの場合も総額を超えず、余りは人数より少ない
 let S=(p,pl,al)=>stopShare(p,pl,al).map(x=>[x.playerId,x.amount,x.place]),P=(...a)=>a.map(([pid,place])=>({pid,place}))
 assert.deepEqual(S([3e5],[],[1,2,3]),[[1,1e5,'stop'],[2,1e5,'stop'],[3,1e5,'stop']]);assert.deepEqual(S([3e5],P([3,3]),[1,2]),[[1,15e4,'stop'],[2,15e4,'stop']])
 assert.deepEqual(S([1e6],[],[1,2,3]).map(x=>x[1]),[333333,333333,333333],'端数は切り捨て')
 assert.deepEqual(S([5e6,3e6,2e6],P([9,9],[8,8],[7,7],[6,6],[5,5],[4,4],[3,3]),[1,2]),[[3,2e6,3],[1,4e6,'stop'],[2,4e6,'stop']],'9人卓の3位は決まった賞金');assert.deepEqual(S([1e7],P([3,3]),[1,2]),[[1,5e6,'stop'],[2,5e6,'stop']],'総取りの回も等分')
 assert.deepEqual(S([65e4,35e4],P([2,2],[1,1],[3,3]),[]),[[2,35e4,2],[1,65e4,1]],'終わっていれば順位どおり');assert.deepEqual(S([65e4,35e4],[],[]),[])
 for(let size of [3,5,9])for(let {m} of WHEEL)for(let all of [0,1])for(let left=1;left<=size;left++){let sum=total(5e5,m),pr=share(sum,all?[100]:SPLIT[size]),out=stopShare(pr,Array.from({length:size-left},(_,i)=>({pid:100+i,place:size-i})),Array.from({length:left},(_,i)=>i+1)),got=out.reduce((a,x)=>a+x.amount,0);assert(got<=sum&&sum-got<left,[size,m,all,left,sum,got].join())}
}
{ // 記録: 始まった時に出た人と一緒に残し、動いている間は30秒ごとに書き、終わったら done。書けない間はやり直し、いつも一番新しい中身を書く
 let st=mem(),seen=[],bad=1,sr=st.startRun;st.startRun=async(...a)=>{if(bad-->0)throw Error('down');seen.push('start');return sr(...a)};let mr=st.markRun;st.markRun=async(...a)=>{seen.push(a[1].state);return mr(...a)}
 let f=await boot(st,{plan:PLAN({},3)}),t=at('2026-12-28T19:00');f.tick(t);let e=f.open.get('k1'),men=[1,2,3].map(pid=>({pid}));e.players=()=>men;e.n=3;e.entrants=[1,2,3];f.tick(t+1000);assert(e.started&&!e.recorded)
 men[2].out=3;e.places=[{place:3,name:'c',p:men[2]}];f.record(e);await new Promise(r=>setTimeout(r,2300));let v=st.kv.get('t:'+e.code);assert(e.recorded);assert.deepEqual([v.state,v.alive,v.places[0].pid],['started',[1,2],3]);assert.deepEqual(st.kv.get('e:'+e.code),[1,2,3])
 seen.length=0;for(let i=2;i<=62;i++){f.tick(t+i*1000);await 0;await 0;await 0;await 0}await new Promise(r=>setTimeout(r,20));assert.deepEqual(seen,['started','started'],'30秒ごと');e.closed=true;f.tick(t+63000);await new Promise(r=>setTimeout(r,20));v=st.kv.get('t:'+e.code);assert.deepEqual([v.state,v.alive],['done',[]])
}
{ // 予定を読めるまでは何も開かない
 let f=new Official({make:o=>new Ev(o),store:{setting:async()=>{throw Error('down')}}});await assert.rejects(f.load());f.tick(now);assert.equal(f.open.size,0);assert.deepEqual(f.soon(now),[]);assert((await f.admin({op:'row'})).error)
}
for(let [n,t] of [[0,'0'],[2000,'2,000'],[200000,'20万'],[1234567,'123万4,567'],[5e6,'500万'],[1e7,'1,000万'],[1e8,'1億'],[1.2e8,'1億2,000万'],[3000000050,'30億50'],[-50000,'-5万']])assert.equal(chips(n),t)
console.log('PASS officialtest: 確率表と抽選の一致・配分の合計・未定なら開かない・開く時間・席がそろうと開始・運営の変更・1日の回数')
