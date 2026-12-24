// 再エントリーで参加費をもう一度払う流れの通信試験。試験用の空のDBにつないだサーバーで実行する(本番のDBには向けないこと):
//   DATABASE_URL=postgres://.../noirtest NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.01 PORT=8795 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8795 node work/reentrytest.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
const api=async(p,token,body)=>{let r=await fetch('http://'+host+p,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Forwarded-For':'10.8.'+Math.floor(Math.random()*250)+'.'+Math.floor(Math.random()*250),...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});return r.json()}
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host})
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else if(d.notice)c.notice=d.notice;else if(d.rail)c.rail=d.rail;else c.s=d})
 for(let i=0;!c.s&&!c.err&&i<300;i++)await wait(30);return c
}
const send=(c,o)=>c.send(JSON.stringify(o))
;(async()=>{
 let acc=[];for(let i=0;i<3;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 let bal=async i=>(await api('/api/wallet',acc[i])).chips
 // ディープ(途中参加はレベル10まで)、参加費 1,000。A と B は毎ハンドオールインし合い、C は降りる
 let a=await client({cmd:'tourney',preset:'deep',pub:true,buyIn:1000,auth:acc[0]}),code=a.s.t.code
 let b=await client({cmd:'join',id:code,auth:acc[1]}),c=await client({cmd:'join',id:code,auth:acc[2]})
 send(a,{cmd:'start'})
 let cs=[a,b,c],loser=null,end=Date.now()+120000
 while(Date.now()<end&&!loser){
  for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me){if(k===c)send(k,{cmd:v.limits.call?'fold':'call',no:v.no,seq:v.seq});else send(k,v.limits.can?{cmd:'raise',n:v.limits.max,no:v.no,seq:v.seq}:{cmd:'call',no:v.no,seq:v.seq})}}
  loser=cs.find(k=>k.s?.t?.canReenter)
  await wait(100)
 }
 assert(loser,'敗退して再エントリーできる');assert(!loser.s.t.over)
 let i=cs.indexOf(loser),before=await bal(i)
 assert.equal(before,9000)
 send(loser,{cmd:'reenter'})
 for(let j=0;j<50&&loser.s.t.out;j++)await wait(100)
 assert(!loser.s.t.out,'再エントリーで卓に戻る');assert.equal(loser.s.t.entries,4)
 assert.equal(await bal(i),8000,'参加費をもう一度払う')
 let l=(await (await fetch('http://'+host+'/tournaments')).json()).list.find(x=>x.code===code);assert.equal(l.pool,4000,'賞金総額に入る')
 // 2回目の再エントリーはない
 assert(!loser.s.t.canReenter)
 console.log('reentrytest ok',i,l.pool)
 process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
