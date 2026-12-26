// 再エントリーで参加費をもう一度払う流れの通信試験(参加費があるのは NOIR 9 が開く大会だけ)。試験用の空のDBで実行する。サーバーは試験の中で起動する(本番のDBには向けないこと):
//   NOIR_TEST_DB=postgres://.../noirtest node work/reentrytest.cjs
const assert=require('assert/strict'),{serve,wait,send,until,fund}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
;(async()=>{
 let sv=await serve({plan:{rows:[],extra:[{id:'d',title:'d',at:Date.now(),preset:'deep',size:9,buyIn:2e5,ai:false}]},rules:{min:3},env:{DATABASE_URL:process.env.NOIR_TEST_DB,NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.01'}}),{client,api,host}=sv
 let code=await until(async()=>(await sv.get('/tournaments')).body.list[0]?.code,20000)
 let acc=[];for(let i=0;i<3;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 for(let t of acc){await api('/api/wallet',t);await fund(t,1e6)}
 let bal=async i=>(await api('/api/wallet',acc[i])).chips
 // ディープ(途中参加はレベル10まで)、参加費 1,000。A と B は毎ハンドオールインし合い、C は降りる
 let a=await client({cmd:'join',id:code,auth:acc[0]})
 let b=await client({cmd:'join',id:code,auth:acc[1]}),c=await client({cmd:'join',id:code,auth:acc[2]})
 await until(()=>a.s.t.started,8000)
 let cs=[a,b,c],loser=null,end=Date.now()+120000
 while(Date.now()<end&&!loser){
  for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me){if(k===c)send(k,{cmd:v.limits.call?'fold':'call',no:v.no,seq:v.seq});else send(k,v.limits.can?{cmd:'raise',n:v.limits.max,no:v.no,seq:v.seq}:{cmd:'call',no:v.no,seq:v.seq})}}
  loser=cs.find(k=>k.s?.t?.canReenter)
  await wait(100)
 }
 assert(loser,'敗退して再エントリーできる');assert(!loser.s.t.over)
 let i=cs.indexOf(loser),before=await bal(i)
 assert.equal(before,8e5)
 send(loser,{cmd:'reenter'})
 for(let j=0;j<50&&loser.s.t.out;j++)await wait(100)
 assert(!loser.s.t.out,'再エントリーで卓に戻る');assert.equal(loser.s.t.entries,4)
 assert.equal(await bal(i),6e5,'参加費をもう一度払う')
 let l=(await (await fetch('http://'+host+'/tournaments')).json()).list.find(x=>x.code===code);assert.equal(l.pool,8e5,'賞金総額に入る')
 // 2回目の再エントリーはない
 assert(!loser.s.t.canReenter)
 console.log('reentrytest ok',i,l.pool)
 await sv.kill();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
