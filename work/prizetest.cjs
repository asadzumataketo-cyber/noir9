// 参加費(保有チップ)と賞金の通信試験(参加費があるのは NOIR 9 が開く大会だけ)。試験用の空のDBで実行する。サーバーは試験の中で起動する(本番のDBには向けないこと):
//   NOIR_TEST_DB=postgres://.../noirtest node work/prizetest.cjs
const assert=require('assert/strict'),{serve,wait,send,until,fund}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
;(async()=>{
 let now=Date.now(),o=(id,preset,buyIn,at=now)=>({id,title:id,at,preset,size:9,buyIn,ai:false}),later=now+20*60000
 let sv=await serve({plan:{rows:[],extra:[o('main','hyper',1e8),o('x1','deep',5e7,later),o('x2','standard',5e7,later),o('x3','turbo',2e5,later),o('left','deep',2e5,later)]},rules:{min:3,minBig:3},env:{DATABASE_URL:process.env.NOIR_TEST_DB,NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'}}),{client,api,host}=sv
 let list=async()=>(await sv.get('/tournaments')).body.list,codeOf=async n=>(await list()).find(x=>x.name===n)?.code
 await until(async()=>(await list()).length===5,20000,'一覧')
 // ラウンジで作るのと同じゲスト登録。最初の分 20万と、今日のログインの 5万(1日1回だけ)
 let acc=[];for(let i=0;i<4;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 for(let t of acc){let w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert.equal(w.today,50000);w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert(!w.today)}
 // 大きい数でも崩れないことを見るため、30億にそろえて 1億の大会で試す(acc[3] は1億だけ)
 const B=3e9,F=1e8;for(let i=0;i<4;i++)await fund(acc[i],i<3?B:F)
 let bal=async i=>(await api('/api/wallet',acc[i])).chips
 // 参加費 1億のトーナメント
 let a=await client({cmd:'join',id:await codeOf('main'),auth:acc[0]});assert(!a.err,a.err)
 assert.equal(a.s.t.buyIn,F);assert.equal(await bal(0),B-F)
 let code=a.s.t.code
 // アカウントのない人は参加できない。同じアカウントの2席目も不可
 let g=await client({cmd:'join',id:code});assert(g.err&&/アカウント/.test(g.err))
 let dup=await client({cmd:'join',id:code,auth:acc[0]});assert(dup.err&&/すでに/.test(dup.err))
 // AI練習と招待トーナメントは参加費なし
 let p=await client({cmd:'tourney',preset:'hyper',pub:true,ai:3,buyIn:1000,auth:acc[3]});assert.equal(p.s.t.buyIn,0);send(p,{cmd:'leave'})
 let b=await client({cmd:'join',id:code,auth:acc[1]})
 assert.equal(await bal(1),B-F)
 let l=(await list()).find(x=>x.code===code);assert.equal(l.pool,2*F)
 // 開始前に抜けると参加費が戻り、入り直すともう一度払う
 send(b,{cmd:'leave'});await wait(500);assert.equal(await bal(1),B)
 b=await client({cmd:'join',id:code,auth:acc[1]});assert.equal(await bal(1),B-F)
 // つないですぐ切った人も、次のエントリーで必ず払う(払わずに座れない)
 {let q=new (require('ws'))('ws://'+host+'/play',{origin:'http://'+host});await new Promise(r=>q.on('open',r));q.send(JSON.stringify({cmd:'join',id:await codeOf('x1'),auth:acc[2]}));setTimeout(()=>q.terminate(),4);await wait(900)}
 let z=await client({cmd:'join',id:await codeOf('x1'),auth:acc[2]});assert(!z.err,z.err);assert.equal(await bal(2),B-5e7);send(z,{cmd:'leave'});await wait(500);assert.equal(await bal(2),B)
 let c
 c=await client({cmd:'join',id:code,auth:acc[2]});assert.equal(await bal(2),B-F)
 // 残高不足: 5,000万の大会を2つで残り0。20万の大会にも入れない
 let x1=await client({cmd:'join',id:await codeOf('x1'),auth:acc[3]});assert(!x1.err)
 let x2=await client({cmd:'join',id:await codeOf('x2'),auth:acc[3]});assert(!x2.err,x2.err)
 let x3=await client({cmd:'join',id:await codeOf('x3'),auth:acc[3]});assert(x3.err&&/足りません\(参加費 20万、残り 0\)/.test(x3.err),x3.err)
 assert.equal(await bal(3),0)
 send(x1,{cmd:'leave'});send(x2,{cmd:'leave'});await wait(800);assert.equal(await bal(3),F)
 // 3人で開始し、最後まで遊ぶ(コールかチェック)
 await until(()=>a.s.t.started,8000,'3人で自動で始まる')
 let cs=[a,b,c],end=Date.now()+180000
 while(Date.now()<end&&!a.s?.t?.over){for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}await wait(120)}
 assert(a.s.t.over,'終わる')
 await wait(1500)
 let first=a.s.t.places.find(x=>x.place===1);assert.equal(first.prize,3*F)
 let w=[await bal(0),await bal(1),await bal(2)];assert.equal(w.reduce((s,x)=>s+x,0),3*B,'合計は変わらない(手数料なし)')
 assert(w.includes(B+2*F),'優勝は参加費の総額 3億 を受け取る')
 console.log('prizetest ok',w.join(','),'code='+code)
 // 参加費を払ったまま開始前にサーバーが止まると、次の起動で戻る
 let left=await client({cmd:'join',id:await codeOf('left'),auth:acc[3]});assert(!left.err);assert.equal(await bal(3),F-2e5)
 await sv.kill();sv=await serve({plan:{rows:[],extra:[]},env:{DATABASE_URL:process.env.NOIR_TEST_DB}})
 await until(async()=>(await sv.api('/api/wallet',acc[3])).chips===F,15000,'再起動で払い戻し')
 await sv.kill()
 process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
