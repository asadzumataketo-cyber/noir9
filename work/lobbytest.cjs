// 大会の一覧・詳細と「一覧に載る大会は NOIR 9 だけが開く」の通信試験(ブラウザ・保存先は不要)。サーバーは試験の中で起動する: node work/lobbytest.cjs
const assert=require('assert/strict'),{serve,wait,send,until}=require('./testserver.cjs')
;(async()=>{
 let now=Date.now(),o=(id,at,x)=>({id,title:'大会'+id,at,preset:'hyper',size:9,buyIn:0,ai:false,...x})
 let sv=await serve({plan:{rows:[],extra:[o('a',now),o('b',now+20*60000,{preset:'standard',ai:true}),o('c',now+5*3600e3,{preset:'deep',buyIn:1000})]},rules:{min:3},env:{NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.005',DATABASE_URL:''}})
 let {client,get}=sv,list=async()=>(await get('/tournaments')).body
 await until(async()=>(await list()).list.length===2)
 let l=await list(),a=l.list.find(x=>x.name==='大会a'),b=l.list.find(x=>x.name==='大会b')
 assert(l.list.every(x=>x.host==='NOIR 9'&&x.status==='open'));assert.equal(b.kind,'スタンダード');assert(b.fill&&!a.fill);assert(b.startMs>0)
 // これからの回と、その詳細
 assert.equal(l.soon.length,1);assert.equal(l.soon[0].name,'大会c');assert.equal(l.soon[0].status,'soon')
 let c=(await get('/tournaments/'+encodeURIComponent(l.soon[0].code))).body;assert.equal(c.name,'大会c');assert(c.rows[4].brk===5&&c.rows[9].late);assert.equal((await get('/tournaments/x@y')).status,404);assert.equal((await get('/tournaments/%E0%A4%A')).status,404)
 // 遊ぶ人は、一覧に載る大会も参加費のある大会も作れない
 for(let m of [{pub:true},{buyIn:1000},{pub:true,buyIn:5000},{official:{title:'x'},pub:1}]){let x=await client({cmd:'tourney',preset:'turbo',...m});assert.match(x.err||'',/NOIR 9 が開きます/,JSON.stringify(m))}
 // 招待コードの友達戦とAI練習は作れるが、一覧に載らず、参加費もない。official を付けて送っても効かない
 let priv=await client({cmd:'tourney',preset:'standard',anteFrom:3,late:'break',official:{title:'偽物'}}),ai=await client({cmd:'tourney',preset:'turbo',ai:3,pub:true,buyIn:1000})
 assert(priv.s.t.host&&!priv.s.t.pub&&priv.s.t.name==='スタンダード');assert.equal(priv.s.t.lateMode,'break');assert.equal(priv.s.t.lateLevel,6);assert.equal(ai.s.t.buyIn,0);assert.equal(ai.s.t.entries,4)
 assert.equal((await list()).list.length,2);for(let x of [priv,ai])assert.equal((await get('/tournaments/'+x.s.t.code)).status,404)
 let friend=await client({cmd:'join',id:priv.s.t.code});assert.equal(friend.s.t.entries,2)
 // 途中参加の締切とアンティの開始レベル(友達戦)
 send(priv,{cmd:'start'});await until(()=>priv.s.t.started);let bad=0
 for(let i=0;i<220;i++){await wait(50);for(let k of [priv,friend]){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:v.limits.call?'fold':'call',no:v.no,seq:v.seq})}let t=priv.s?.t;if(t?.started&&!t.onBreak&&t.level&&(t.level<3?t.ante!==0:t.ante!==t.bb))bad++;if(t?.level>=4)break}
 assert.equal(bad,0);assert(priv.s.t.level>=3)
 // 運営の大会: 主催者はおらず、時刻を過ぎて人数がそろうと自動で始まる
 let p=[await client({cmd:'join',id:a.code}),await client({cmd:'join',id:a.code})];assert(p.every(x=>!x.s.t.host));assert.equal(p[0].s.t.people,3)
 for(let x of p)send(x,{cmd:'start'});await wait(1500);assert(!p[0].s.t.started,'遊ぶ人は開始できない')
 // 開始前に全員が抜けても、受付は続く
 for(let x of p)send(x,{cmd:'leave'});await wait(400);assert.equal((await list()).list.find(x=>x.code===a.code).entries,0)
 p=[];for(let i=0;i<3;i++)p.push(await client({cmd:'join',id:a.code}))
 await until(()=>p[0].s.t.started,8000,'3人で始まる')
 let seen=new Set();await until(async()=>{for(let k of p){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'fold',no:v.no,seq:v.seq})}let x=(await list()).list.find(x=>x.code===a.code);if(x)seen.add(x.status);return seen.has('running')||seen.has('over')},60000)
 assert(seen.has('late'));let late=await client({cmd:'join',id:a.code});assert(late.err)
 let st=(await list()).list.map(x=>x.status),order={open:0,late:1,running:2,over:3};for(let i=1;i<st.length;i++)assert(order[st[i-1]]<=order[st[i]])
 // 保存先のないサーバーでは、参加費のある大会も無料で出る
 assert.equal(c.buyIn,0)
 console.log('lobbytest ok',[...seen].join(','));await sv.kill();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
