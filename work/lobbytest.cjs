// トーナメント一覧・詳細・アンティの開始レベル・途中参加の締切の通信試験(ブラウザ不要)。別ターミナルで次のように起動してから実行する:
//   NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.0005 PORT=8793 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8793 node work/lobbytest.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
const get=async p=>{let r=await fetch('http://'+host+p);return {status:r.status,body:await r.json()}}
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.log=[]
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else{c.s=d;c.log.push(d)}})
 for(let i=0;!c.s&&!c.err&&i<200;i++)await wait(30);return c
}
const send=(c,o)=>c.send(JSON.stringify(o))
;(async()=>{
 // 公開(アンティはレベル3から、途中参加は最初の休憩の終わりまで)と、招待だけのトーナメント
 let pub=await client({cmd:'tourney',preset:'standard',size:9,ai:3,pub:true,anteFrom:3,late:'break'})
 let priv=await client({cmd:'tourney',preset:'turbo'})
 assert(pub.s.t.pub&&!priv.s.t.pub)
 let {body:l}=await get('/tournaments'),e=l.list.find(x=>x.code===pub.s.t.code)
 assert(e,'公開トーナメントが一覧にある');assert(!l.list.some(x=>x.code===priv.s.t.code),'招待トーナメントは一覧に出ない')
 assert.equal(e.status,'open');assert.equal(e.entries,4);assert.equal(e.anteFrom,3);assert.equal(e.lateLevel,6);assert.equal(e.lateMode,'break')
 assert.equal((await get('/tournaments/'+priv.s.t.code)).status,404)
 let {body:d}=await get('/tournaments/'+e.code)
 assert.equal(d.rows[0].ante,0);assert.equal(d.rows[1].ante,0);assert.equal(d.rows[2].ante,d.rows[2].bb);assert(d.rows[5].late&&d.rows[5].brk===5)
 assert.equal(d.players.length,4);assert.equal(d.players.filter(p=>p.ai).length,3)
 // 一覧から(コードで)エントリー
 let b=await client({cmd:'join',id:e.code});assert(!b.err,b.err);assert.equal(b.s.t.entries,5)
 // ターボには休憩がないので、'break' を選んでもプリセットどおりになる
 let tb=await client({cmd:'tourney',preset:'turbo',pub:true,late:'break'});assert.equal(tb.s.t.lateMode,'preset');assert.equal(tb.s.t.lateLevel,6)
 send(pub,{cmd:'start'})
 let seen=new Set(),bad=0
 for(let i=0;i<400;i++){
  await wait(50)
  let t=pub.s?.t;if(t?.started&&!t.onBreak&&t.level){if(t.level<3&&t.ante!==0)bad++;if(t.level>=3&&t.ante!==t.bb)bad++}
  let x=(await get('/tournaments')).body.list.find(x=>x.code===e.code);if(x)seen.add(x.status)
  if(seen.has('running'))break
 }
 assert.equal(bad,0,'アンティはレベル3から')
 assert(seen.has('late'),'開始後しばらくは途中参加OK');assert(seen.has('running'),'締切のあとは進行中')
 // 締切のあとはコードで来ても入れない
 let c=await client({cmd:'join',id:e.code});assert(c.err)
 // 状態の順(受付中が先)
 let {body:l2}=await get('/tournaments'),st=l2.list.map(x=>x.status),order={open:0,late:1,running:2,over:3}
 for(let i=1;i<st.length;i++)assert(order[st[i-1]]<=order[st[i]])
 console.log('lobbytest ok',[...seen].join(','))
 process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
