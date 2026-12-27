// 大会の一覧・詳細と「一覧に載る大会は NOIR 9 だけが開く」「席がそろうと始まる」「お試し用のAI」の通信試験(ブラウザ・保存先は不要)。サーバーは試験の中で起動する: node work/lobbytest.cjs
const assert=require('assert/strict'),{serve,wait,send,until}=require('./testserver.cjs')
const DAY=[0,1,2,3,4,5,6],row=(id,size,base,x)=>({id,size,base,days:DAY,from:'00:00',to:'24:00',...x}),fast={NOIR_PACE:'0.02',NOIR_CLOCK_SCALE:'0.0005',DATABASE_URL:''},RULES=/VERSION='([^']+)'/.exec(require('fs').readFileSync(__dirname+'/tourrules.mjs','utf8'))[1]
const play=cs=>{for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}}
;(async()=>{
 let other=[(new Date(Date.now()+9*3600e3).getUTCDay()+2)%7]
 let sv=await serve({plan:{ask:[],limit:0,rows:[row('k1',3,2e5),row('k2',5,1e8),row('k3',9,5e5,{days:other,from:'21:00',to:'23:00'}),row('k4',3,5e6,{on:false}),row('k5',3,null)]},env:fast}),{client,get}=sv,list=async()=>(await get('/tournaments')).body
 await until(async()=>(await list()).list.length===2)
 let l=await list(),a=l.list.find(x=>x.size===3),b=l.list.find(x=>x.size===5)
 assert(l.list.every(x=>x.host==='NOIR 9'&&x.status==='open'&&x.entries===0));assert.equal(a.name,'3人卓の大会');assert.deepEqual([a.id,a.base,b.id,b.base],['k1',2e5,'k2',1e8]);assert.equal(a.pool,0);assert.equal(a.max,3);assert.equal(a.trial,1)
 // これから開く種類、休みの種類、ない種類の詳細
 assert.equal(l.soon.length,1);assert.equal(l.soon[0].code,'k3')
 let c=(await get('/tournaments/k3')).body;assert.equal(c.status,'soon');assert.equal(c.odds.length,5);assert.equal(c.odds.reduce((s,o)=>s+o.n,0),100);assert.equal(c.odds[0].prizes.length,3)
 // 休みの種類、基準額のない種類、ない種類は「ない」
 for(let x of ['k4','k5','k9','3x200000','k1x','x@y','%E0%A4%A'])assert.equal((await get('/tournaments/'+x)).status,404,x)
 // 遊ぶ人は、一覧に載る大会も賞金のある大会も作れない
 for(let m of [{pub:true},{buyIn:2e5},{pub:true,buyIn:1e8},{official:{title:'x'},pub:1},{base:1e6},{size:9,official:true,base:2e5}]){let x=await client({cmd:'tourney',preset:'turbo',...m});assert.match(x.err||'',/NOIR 9 が開きます/,JSON.stringify(m))}
 // 招待コードの友達戦とAI練習は作れるが、一覧に載らず、賞金もない。official を付けて送っても効かない
 let priv=await client({cmd:'tourney',preset:'standard',anteFrom:3,late:'break',official:{title:'偽物'}}),ai=await client({cmd:'tourney',preset:'turbo',ai:3,pub:true,base:1e6})
 assert(priv.s.t.host&&!priv.s.t.pub&&!priv.s.t.official&&priv.s.t.name==='スタンダード');assert.equal(priv.s.t.lateMode,'break');assert.equal(priv.s.t.lateLevel,6);for(let x of [priv,ai]){assert.equal(x.s.t.pool,0);assert.equal(x.s.t.base,undefined);assert.deepEqual(x.s.t.prizes,[])};assert.equal(ai.s.t.entries,4)
 assert.equal((await list()).list.length,2);for(let x of [priv,ai])assert.equal((await get('/tournaments/'+x.s.t.code)).status,404)
 let friend=await client({cmd:'join',id:priv.s.t.code});assert.equal(friend.s.t.entries,2);send(ai,{cmd:'leave'})
 // 途中参加の締切とアンティの開始レベル(友達戦は今までどおり。賞金のルーレットはない)
 send(priv,{cmd:'start'});await until(()=>priv.s.t.started);assert(!priv.s.t.spin);let bad=0
 for(let i=0;i<220;i++){await wait(20);for(let k of [priv,friend]){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:v.limits.call?'fold':'call',no:v.no,seq:v.seq})}let t=priv.s?.t;if(t?.started&&!t.onBreak&&t.level&&(t.level<3?t.ante!==0:t.ante!==t.bb))bad++;if(t?.level>=4)break}
 assert.equal(bad,0);assert(priv.s.t.level>=3)
 // 運営の大会: 主催者はおらず、3人そろうと自動で始まる。2人の間は始まらず、抜けても受付は続く
 for(let rules of [undefined,'x'])assert.match((await client({cmd:'join',id:'k1',rules})).err,/決まりを確かめて/)
 let p=[await client({cmd:'join',id:'k1',rules:RULES,adult:true}),await client({cmd:'join',id:a.code,rules:RULES,adult:true})];assert(p.every(x=>!x.s.t.host&&x.s.t.official));assert.deepEqual(p[0].s.spots,[0,3,6]);assert.equal(p[0].s.t.entries,2)
 for(let x of p)send(x,{cmd:'start'});await wait(1500);assert(!p[0].s.t.started,'遊ぶ人は開始できない')
 for(let x of p)send(x,{cmd:'leave'});await until(async()=>(await list()).list.find(x=>x.code===a.code)?.entries===0)
 p=[];for(let i=0;i<4;i++)p.push(await client({cmd:'join',id:'k1',rules:RULES,adult:true}))   // 4人目は、次の卓に座る
 assert(p.every(x=>x.s),p.map(x=>x.err).join());await until(()=>p[0].s.t.started,8000,'3人で始まる');assert(!p[3].s.t.started);assert.notEqual(p[3].s.t.code,p[0].s.t.code)
 // ルーレット: 基準額 × 倍率、3人卓は1位の総取り。全員に同じ結果が届く
 let sp=p[0].s.t.spin;assert.equal(sp.base,2e5);assert.equal(sp.total,2e4*sp.m);assert.deepEqual(sp.prizes,[sp.total]);assert.equal(sp.all,true);await until(()=>p.slice(0,3).every(x=>x.s.t.spin?.slot===sp.slot))
 assert(p.slice(0,3).every(x=>x.s.seats.every(q=>[0,3,6].includes(q.seat))))
 l=await list();assert.equal(l.list.filter(x=>x.size===3&&x.status==='open').length,1);assert.equal(l.list.find(x=>x.code===a.code).status,'running')
 // 途中で切れてつなぎ直しても、同じ結果のまま
 let tk=p[1].token,was=JSON.stringify({...p[1].s.t.spin,ago:0});p[1].terminate();await wait(200);p[1]=await client({cmd:'resume',token:tk});assert.equal(JSON.stringify({...p[1].s.t.spin,ago:0}),was)
 let late=await client({cmd:'join',id:a.code,rules:RULES,adult:true});assert.match(late.err,/すでに始まって/)
 await until(()=>{play(p.slice(0,3));return p[0].s?.t?.over},40000,'最後まで')
 assert.equal(p[0].s.t.places.find(x=>x.place===1).prize,sp.total);assert.equal(p[0].s.t.canReenter,false)
 let d=(await get('/tournaments/'+a.code)).body;assert.equal(d.status,'over');assert.equal(d.spin.total,sp.total)
 // 始まったあとに全員が席を立つと、順位を決めて終わる
 p=[p[3],await client({cmd:'join',id:'k1',rules:RULES,adult:true}),await client({cmd:'join',id:'k1',rules:RULES,adult:true})];await until(()=>p.every(x=>x.s?.t?.started),8000)
 let code=p[0].s.t.code;for(let x of p)send(x,{cmd:'leave'});await until(async()=>!(await list()).list.some(x=>x.code===code),8000)
 await sv.kill()
 // お試し用のページ: 10秒そろわなければAIが入って始まる(AIの印が付く)。普通のサーバーでは入らない
 sv=await serve({plan:{ask:[],limit:1,rows:[row('k1',5,1e6)]},env:{...fast,NOIR_TRIAL_AI:'1'}});await until(async()=>(await sv.get('/tournaments')).body.list.length)
 let q=await sv.client({cmd:'join',id:'k1',rules:RULES,adult:true});assert.equal(q.s.t.trial,2);await until(()=>q.s.t.started,16000,'AIが入って始まる')
 assert.equal(q.s.seats.filter(x=>x.ai).length,4);assert.equal(q.s.t.spin.base,1e6);await until(()=>{let v=q.s;assert(!v.t.guide);if(v?.limits&&v.turn===v.me)send(q,{cmd:v.limits.can?'raise':'call',n:v.limits.max,no:v.no,seq:v.seq});return v.t.over},60000,'AIの卓が終わる')
 assert.equal(q.s.t.places.reduce((s,x)=>s+(x.prize||0),0),q.s.t.spin.total)
 await sv.kill()
 // 決まっていない事が残っている間(今の既定)は、一覧にもこれからの予定にも出ない
 sv=await serve({env:{...fast,NOIR_TRIAL_AI:'1'}});await wait(2500);l=(await sv.get('/tournaments')).body;assert.deepEqual([l.list,l.soon],[[],[]]);assert.equal((await sv.get('/tournaments/k1')).status,404);assert.match((await sv.client({cmd:'join',id:'k1',rules:RULES,adult:true})).err,/見つからない/)
 console.log('PASS lobbytest');await sv.kill();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
