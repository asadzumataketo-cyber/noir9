// 参加費(保有チップ)とルーレットの賞金の通信試験(参加費があるのは NOIR 9 が開く大会だけ)。試験用の空のDBで実行する。サーバーは試験の中で起動する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない):
//   NOIR_TEST_DB=postgres://.../noirtest node work/prizetest.cjs
const assert=require('assert/strict'),{serve,wait,send,until,fund}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const row=(size,buyIn)=>({size,buyIn,days:[0,1,2,3,4,5,6],from:'00:00',to:'24:00'})
;(async()=>{
 let sv=await serve({plan:{rows:[row(3,1e8),row(9,5e7),row(5,5e7),row(3,2e5),row(5,1e8),row(9,2e5)]},env:{DATABASE_URL:process.env.NOIR_TEST_DB,RENDER:'1',NOIR_DAILY:'off',NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'}}),{client,api,host}=sv
 let list=async()=>(await sv.get('/tournaments')).body.list
 await until(async()=>(await list()).length===6,20000,'一覧')
 // ラウンジで作るのと同じゲスト登録。最初の分 20万と、今日のログインの 5万(1日1回だけ)
 let acc=[];for(let i=0;i<5;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 for(let t of acc){let w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert.equal(w.today,50000);w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert(!w.today)}
 // 大きい数でも崩れないことを見るため、30億にそろえて 1億の大会で試す(acc[3] は1億だけ)
 const B=3e9,F=1e8;for(let i=0;i<5;i++)await fund(acc[i],i!==3?B:F)
 let bal=async i=>(await api('/api/wallet',acc[i])).chips,join=(id,i)=>client({cmd:'join',id,...(i!=null&&{auth:acc[i]})})
 let a=await join('3x100000000',0);assert(!a.err,a.err);assert.equal(a.s.t.buyIn,F);assert.equal(a.s.t.trial,0);assert.equal(await bal(0),B-F);let code=a.s.t.code
 // アカウントのない人は参加できない。同じアカウントの2席目も不可
 let g=await join(code);assert(g.err&&/アカウント/.test(g.err));let dup=await join(code,0);assert(dup.err&&/すでに/.test(dup.err))
 // AI練習と招待トーナメントは参加費なし
 let p=await client({cmd:'tourney',preset:'hyper',pub:true,ai:3,buyIn:1000,auth:acc[3]});assert.equal(p.s.t.buyIn,0);send(p,{cmd:'leave'})
 // 開始前に抜けると参加費が戻り、入り直すともう一度払う
 let b=await join(code,1);assert.equal(await bal(1),B-F);assert.equal((await list()).find(x=>x.code===code).pool,2*F)
 send(b,{cmd:'leave'});await wait(500);assert.equal(await bal(1),B);b=await join(code,1);assert.equal(await bal(1),B-F)
 // つないですぐ切った人も、次のエントリーで必ず払う(払わずに座れない)
 {let q=new (require('ws'))('ws://'+host+'/play',{origin:'http://'+host});await new Promise(r=>q.on('open',r));q.send(JSON.stringify({cmd:'join',id:'9x50000000',auth:acc[2]}));setTimeout(()=>q.terminate(),4);await wait(900)}
 let z=await join('9x50000000',2);assert(!z.err,z.err);assert.equal(await bal(2),B-5e7);send(z,{cmd:'leave'});await wait(500);assert.equal(await bal(2),B)
 // 残高不足: 5,000万の大会を2つで残り0。20万の大会にも入れない
 let x1=await join('9x50000000',3),x2=await join('5x50000000',3);assert(!x1.err&&!x2.err);let x3=await join('3x200000',3);assert(/足りません\(参加費 20万、残り 0\)/.test(x3.err||''),x3.err)
 assert.equal(await bal(3),0);send(x1,{cmd:'leave'});send(x2,{cmd:'leave'});await wait(800);assert.equal(await bal(3),F)
 // 3人目と4人目が同時に押しても、3人で始まり、あふれた人は次の卓か払い戻し(払ったまま席なしにならない)
 let [c,o]=await Promise.all([join(code,2),join(code,4)]);await until(()=>a.s.t.started,8000,'3人で自動で始まる')
 let ci=c.s?.t?.code===code?2:4;if(ci===4)[c,o]=[o,c];let oi=6-ci;assert(o.err,'4人目は入れない');await until(async()=>await bal(oi)===B,5000,'あふれた人の払い戻し')
 // 最後まで遊ぶ。総額はルーレットのとおり、受け取るのは1位だけ
 let sp=a.s.t.spin,cs=[a,b,c];assert.equal(sp.fees,3*F);assert.equal(sp.total,3e7*sp.m)
 await until(()=>{for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return a.s?.t?.over},90000,'終わる')
 assert.equal(a.s.t.places.find(x=>x.place===1).prize,sp.total);let w
 await until(async()=>{w=[await bal(0),await bal(1),await bal(ci)];return w.reduce((s,x)=>s+x,0)===3*B-3*F+sp.total},5000,'賞金');assert(w.includes(B-F+sp.total))
 // 途中で通信が切れても席は残り、同じ種類にエントリーすると、払い直さずその席に戻る。始まったあとに全員が席を立っても参加費は戻さず、総額を配る
 a=await join('3x100000000',0);b=await join('3x100000000',1);c=await join('3x100000000',2);await until(()=>a.s?.t?.started&&c.s?.t?.started,8000);sp=a.s.t.spin
 let before=[await bal(0),await bal(1),await bal(2)];c.terminate();await wait(300);let c2=await join('3x100000000',2);assert.equal(c2.s?.t?.code,a.s.t.code,c2.err);assert.equal(await bal(2),before[2])
 send(c2,{cmd:'leave'});await wait(200);let c3=await join('3x100000000',2);assert.equal(c3.s?.t?.code,a.s.t.code);assert.equal(await bal(2),before[2])
 for(let x of [a,b,c3])send(x,{cmd:'leave'})
 await until(async()=>(await bal(0))+(await bal(1))+(await bal(2))===before.reduce((s,x)=>s+x,0)+sp.total,5000,'席を立っても配る')
 // 5人卓: 1位と2位に配る(たまに総取り)
 for(let i=0;i<5;i++)await fund(acc[i],B);let five=[];for(let i=0;i<5;i++)five.push(await join('5x100000000',i));await until(()=>five[0].s?.t?.started,8000);sp=five[0].s.t.spin
 assert.equal(sp.prizes.reduce((s,x)=>s+x,0),sp.total);assert.equal(sp.prizes.length,sp.all?1:2)
 await until(()=>{for(let k of five){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return five[0].s?.t?.over},90000,'5人卓が終わる')
 await until(async()=>{let s=0;for(let i=0;i<5;i++)s+=await bal(i);return s===5*B-5*F+sp.total},5000,'5人卓の賞金')
 // 参加費を払ったまま、始まる前にサーバーが止まると、次の起動で戻る
 let now=await bal(3),left=await join('9x200000',3);assert(!left.err);assert.equal(await bal(3),now-2e5)
 await sv.kill();sv=await serve({plan:{rows:[row(3,2e5)]},env:{DATABASE_URL:process.env.NOIR_TEST_DB}})
 await until(async()=>(await sv.api('/api/wallet',acc[3])).chips===now,15000,'再起動で払い戻し')
 await sv.kill();console.log('PASS prizetest');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
