// NOIR 9 が開く大会の予定と進行の試験(サーバー・ブラウザ不要)
import assert from 'node:assert/strict'
import {Official,occurrences,cleanPlan,cleanRow,cleanExtra,decide,DEFAULT,RULES} from './official.mjs'
const M=60000,H=60*M,D=24*H,at=s=>Date.parse(s+'+09:00')
{ // 予定 → 回。曜日と時刻は日本時間(サーバーの時刻帯によらない)
 let p=cleanPlan(null),w=occurrences(p,at('2026-12-28T00:00'),at('2027-01-04T00:00'))   // 月〜日
 assert.equal(w.filter(o=>o.row==='daily').length,6);assert.equal(w.length,10)
 let f=w.find(o=>o.row==='c50');assert.equal(f.at,at('2027-01-01T22:00'));assert.equal(f.key,'c50@2027-01-01T22:00');assert.equal(f.buyIn,5e5)
 // 月の最後・第2の曜日
 let big=occurrences(p,at('2027-01-01T00:00'),at('2027-07-01T00:00')).filter(o=>o.row==='c500').map(o=>o.key.slice(5,15));assert.deepEqual(big,['2027-01-31','2027-02-28','2027-03-28','2027-04-25','2027-05-30','2027-06-27'])
 let second=occurrences({rows:[{...DEFAULT[0],days:[0],week:2}],extra:[]},at('2027-01-01T00:00'),at('2027-04-01T00:00')).map(o=>o.key.slice(6,16));assert.deepEqual(second,['2027-01-10','2027-02-14','2027-03-14'])
 for(let i=1;i<w.length;i++)assert(w[i].at>=w[i-1].at)
 let e=cleanPlan({rows:[{...DEFAULT[0],days:[0],time:'00:05'}]});assert.equal(occurrences(e,at('2026-12-26T23:50'),at('2026-12-27T00:06'))[0].at,at('2026-12-27T00:05'))   // 日付をまたぐ
 assert.equal(occurrences({rows:[{...DEFAULT[0],on:false}],extra:[]},0,30*D).length,0)
}
{ // 入力の確かめ
 let r=DEFAULT[0];assert(cleanRow(r))
 for(let bad of [{days:[]},{days:[7]},{time:'24:00'},{time:'9:00'},{preset:'constructor'},{size:7},{buyIn:123},{week:6},{title:''},{id:'A B'}])assert.equal(cleanRow({...r,...bad}),null,JSON.stringify(bad))
 assert.equal(cleanRow({...r,buyIn:2e5,ai:true}).ai,false,'参加費のある大会にAIは入らない')
 assert.equal(cleanRow({...r,title:'<b>あ'}).title,'bあ')
 assert.equal(cleanExtra({...r,at:NaN}),null);assert.equal(cleanExtra({...r,id:'a',at:90001}).at,M)
}
{ // 人数の決まり
 let o={at:1000*M},f={...o,ai:true}
 assert.equal(decide(o,o.at-1,9),'open');assert.equal(decide(o,o.at,4),'start');assert.equal(decide(o,o.at,3),'wait');assert.equal(decide(o,o.at+10*M-1,3),'wait');assert.equal(decide(o,o.at+10*M,3),'cancel')
 let big={at:o.at,buyIn:5e6};assert.equal(decide(big,o.at,5),'wait');assert.equal(decide(big,o.at,6),'start')
 assert.equal(decide(f,o.at,1),'start');assert.equal(decide(f,o.at,0),'wait');assert.equal(decide(f,o.at+10*M,0),'cancel')
}
// 作り物の大会と保存先で、時計を進める
const realNow=Date.now;let now=0;Date.now=()=>now
const flush=async()=>{for(let i=0;i<20;i++)await null}
class Ev{constructor(o){Object.assign(this,{o,code:'C'+Ev.n++,n:0,ais:0,started:false,over:false,closed:false,places:[],buyIn:o.buyIn,entries:0});Ev.all.push(this)}
 present(){return this.n}players(){return Array(this.n+this.ais)}dropAbsent(){}fill(k){this.ais=k-this.n}start(){if(this.n+this.ais<2)return false;this.started=true;this.entries=this.n+this.ais;return true}cancel(w){this.why=w;this.closed=true}close(){this.closed=true}}
Ev.n=0;Ev.all=[]
const mem=()=>{let kv=new Map();return {kv,down:false,async setting(k){return kv.get(k)??null},async saveSetting(k,v){kv.set(k,v)},async claimRun(k,v){if(this.down)throw Error('down');if(kv.has('t:'+k))return false;kv.set('t:'+k,v);return true},async markRun(k,v){kv.set('t:'+k,v)},async dropRun(k){kv.delete('t:'+k)},async runs(){return [...kv].filter(([k])=>k.startsWith('t:')).map(([k,v])=>({key:k.slice(2),value:v}))}}}
const boot=async(store,plan)=>{let f=new Official({make:o=>new Ev(o),store});if(plan)f.plan=cleanPlan(plan);await f.load();return f}
const run=async(f,to,step=1000)=>{for(;now<to;now+=step){f.tick(now);await flush()}}
{ // 受付 → 開始 → 終了 → 片付け → 次の回
 Ev.all=[];now=at('2026-12-28T20:29');let st=mem(),f=await boot(st);f.tick(now);assert.equal(f.live.size,0,'受付は30分前から')
 assert.equal(f.soon(now)[0].key,'daily@2026-12-28T21:00')
 await run(f,at('2026-12-28T20:31'));assert.equal(Ev.all.length,1);let e=Ev.all[0];assert(!f.soon(now).some(o=>o.key==='daily@2026-12-28T21:00'))
 e.n=5;await run(f,at('2026-12-28T20:59'));assert(!e.started,'時刻の前には始まらない')
 await run(f,at('2026-12-28T21:00')+2000);assert(e.started);assert.equal(e.ais,0,'4人以上ならAIは入らない');assert.equal(st.kv.get('t:daily@2026-12-28T21:00').state,'started')
 await run(f,at('2026-12-28T21:30'));e.over=true;e.places=[{name:'ルナ',place:1}];await run(f,at('2026-12-28T21:32'));assert.equal(st.kv.get('t:daily@2026-12-28T21:00').winner,'ルナ');assert(!e.closed,'終わってすぐは結果を見られる')
 await run(f,at('2026-12-28T21:45'));assert(e.closed);assert.equal(Ev.all.length,1,'同じ回は開き直さない')
 await run(f,at('2026-12-29T20:31'),M);assert.equal(Ev.all.length,2,'次の日の回');assert.equal(Ev.all[1].o.key,'daily@2026-12-29T21:00')
}
{ // 足りない時: 無料はAIで6人に、参加費のある大会は10分待って中止
 Ev.all=[];now=at('2027-01-01T20:40');let f=await boot(mem());await run(f,at('2027-01-01T20:41'));Ev.all[0].n=1
 await run(f,at('2027-01-01T21:01'));assert(Ev.all[0].started);assert.equal(Ev.all[0].ais,5)
 await run(f,at('2027-01-01T21:35'));let e=Ev.all[1];assert.equal(e.o.row,'c50');e.n=3
 await run(f,at('2027-01-01T22:09')+59000);assert(!e.closed&&!e.started);await run(f,at('2027-01-01T22:10')+2000);assert(e.closed&&!e.started);assert.match(e.why,/人数が足りなかった.*参加費は戻しました/)
 await run(f,at('2027-01-01T22:30'));assert.equal(Ev.all.length,2,'中止した回は開き直さない')
}
{ // 待っている間に人がそろえば始まる
 Ev.all=[];now=at('2027-01-01T21:59');let f=await boot(mem(),null);f.runs.set('daily@2027-01-01T21:00',{state:'done'});await run(f,at('2027-01-01T22:05'));let e=Ev.all[0];e.n=4;await run(f,at('2027-01-01T22:05')+3000);assert(e.started)
}
{ // 再起動: 始まる前なら受付をやり直す。始まったあとは同じ回を開き直さない。遅れて起きても10分以内なら開く
 Ev.all=[];now=at('2026-12-28T20:50');let st=mem(),f=await boot(st);await run(f,at('2026-12-28T20:51'));assert.equal(Ev.all.length,1)
 let g=await boot(st);await run(g,at('2026-12-28T20:52'));assert.equal(Ev.all.length,2);Ev.all[1].n=4;await run(g,at('2026-12-28T21:01'));assert(Ev.all[1].started)
 let h=await boot(st);await run(h,at('2026-12-28T21:09'));assert.equal(Ev.all.length,2,'始まった回は開き直さない')
 now=at('2026-12-29T21:06');let i=await boot(st);await run(i,at('2026-12-29T21:07'));assert.equal(Ev.all.length,3)
 now=at('2026-12-30T21:11');let j=await boot(st);await run(j,at('2026-12-30T21:12'));assert.equal(Ev.all.length,3,'10分を過ぎた回は開かない')
}
{ // 2つのサーバーが重なっても、始まるのは1つだけ
 Ev.all=[];now=at('2026-12-28T20:50');let st=mem(),a=await boot(st),b=await boot(st);a.tick(now);b.tick(now);for(let e of Ev.all)e.n=4
 for(;now<at('2026-12-28T21:01');now+=1000){a.tick(now);b.tick(now);await flush()}
 assert.equal(Ev.all.filter(e=>e.started).length,1);assert.equal(Ev.all.filter(e=>e.closed).length,1)
}
{ // 保存先が止まっている間は始めず、10分で中止。戻れば始まる
 Ev.all=[];now=at('2026-12-28T20:50');let st=mem(),f=await boot(st);f.tick(now);Ev.all[0].n=4;st.down=true;await run(f,at('2026-12-28T21:03'));assert(!Ev.all[0].started);st.down=false;await run(f,at('2026-12-28T21:04'));assert(Ev.all[0].started)
 now=at('2026-12-29T20:50');f.tick(now);let e=Ev.all.at(-1);e.n=4;st.down=true;await run(f,at('2026-12-29T21:12'));assert(!e.started)
}
{ // 運営の操作: 中止と取り消し、予定の変更、特別な大会。再起動のあとも残る
 Ev.all=[];now=at('2026-12-28T20:50');let st=mem(),f=await boot(st);await run(f,at('2026-12-28T20:51'));let e=Ev.all[0];e.n=2
 let k='daily@2026-12-28T21:00',v=await f.admin({op:'cancel',key:k});assert.equal(v.next.find(o=>o.key===k).state,'cancelled');assert.match(e.why,/中止/)
 assert((await f.admin({op:'cancel',key:k})).error)
 let g=await boot(st);await run(g,at('2026-12-28T20:53'));assert.equal(Ev.all.length,1,'中止は再起動しても残る')
 assert(!(await g.admin({op:'restore',key:k})).error);await run(g,at('2026-12-28T20:54'));assert.equal(Ev.all.length,2)
 // 受付中に予定を変えると、前の受付は払い戻して閉じ、新しい時刻で開く
 let row={...g.plan.rows[0],time:'21:10'};assert(!(await g.admin({op:'row',row})).error);await run(g,at('2026-12-28T20:55'));assert(Ev.all[1].closed);assert.equal(Ev.all[2].o.at,at('2026-12-28T21:10'))
 assert((await g.admin({op:'row',row:{...row,id:'zzz'}})).error);assert((await g.admin({op:'row',row:{...row,preset:'x'}})).error);assert((await g.admin({op:'boom'})).error)
 assert((await g.admin({op:'add',row:{title:'x',preset:'turbo',size:9,buyIn:0,at:now-H}})).error)
 v=await g.admin({op:'add',row:{title:'お正月杯',preset:'turbo',size:6,buyIn:1e6,ai:true,at:at('2027-01-01T13:00')}});assert(v.next.some(o=>o.title==='お正月杯'&&o.ai===false))
 let h=await boot(st);assert.equal(h.plan.rows[0].time,'21:10');assert(h.soon(now,20).some(o=>o.title==='お正月杯'))
 // 始まった回は中止できない
 Ev.all[2].n=4;await run(g,at('2026-12-28T21:11'));assert(Ev.all[2].started);assert((await g.admin({op:'cancel',key:Ev.all[2].o.key})).error)
}
{ // 予定を読めるまでは何も開かない
 let f=new Official({make:o=>new Ev(o),store:{setting:async()=>{throw Error('down')}}});await assert.rejects(f.load());assert.equal(f.tick(now),undefined);assert.deepEqual(f.soon(now),[]);assert((await f.admin({op:'add'})).error)
}
Date.now=realNow
{ // 大きい数の書き方
 const {chips}=await import('./money.mjs')
 for(let [n,t] of [[0,'0'],[2000,'2,000'],[200000,'20万'],[1234567,'123万4,567'],[5e6,'500万'],[1e7,'1,000万'],[1e8,'1億'],[1.2e8,'1億2,000万'],[3000000050,'30億50'],[-50000,'-5万']])assert.equal(chips(n),t)
}
console.log('PASS officialtest: 予定・受付・開始・中止・再起動・二重に開かない・運営の操作')
