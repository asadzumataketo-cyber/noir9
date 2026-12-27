// 参加無料の大会と、保有チップの通信試験。試験用の空のDBで実行する。サーバーは試験の中で起動する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない):
//   NOIR_TEST_DB=postgres://.../noirtest node work/prizetest.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until,fund}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,RULES=/VERSION='([^']+)'/.exec(require('fs').readFileSync(__dirname+'/tourrules.mjs','utf8'))[1]
const row=(id,size,base)=>({id,size,base,days:[0,1,2,3,4,5,6],from:'00:00',to:'24:00'}),env={DATABASE_URL:DB,RENDER:'1',NOIR_DAILY:'off',NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'}
;(async()=>{
 let db=new Client(DB);await db.connect();let plan={ask:[],limit:2,rows:[row('k1',3,1e8),row('k2',5,3e5),row('k3',9,1e6),{...row('k4',3,5e5),perDay:1}]}
 let sv=await serve({plan,env}),{client,api,host}=sv
 await until(async()=>(await sv.get('/tournaments')).body.list.length===4,20000,'一覧')
 let acc=[],pid=[];for(let i=0;i<6;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 // 最初の分 20万と、今日のログインの 5万は今までどおり
 for(let t of acc){let w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert.equal(w.today,50000);pid.push((await db.query('select id from players where public_id=$1',[t.split('.')[0]])).rows[0].id)}
 for(let t of acc)await fund(t,0)   // 全員の残高を0にする
 let bal=async(i,s=sv)=>(await s.api('/api/wallet',acc[i])).chips,join=(id,i,x={})=>client({cmd:'join',id,rules:RULES,...(i!=null&&{auth:acc[i]}),...x})
 let runs=async i=>(await db.query('select count(*)::int n from tourney_entries where player_id=$1',[pid[i]])).rows[0].n
 let play=async cs=>until(()=>{for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return cs[0].s?.t?.over},90000,'終わる')
 // アカウントのない人と、決まりを見ていない人は参加できない。残高0で参加でき、減らない
 assert.match((await join('k1')).err,/アカウント/);assert.match((await join('k1',0,{rules:null})).err,/決まり/)
 let a=await join('k1',0);assert(!a.err,a.err);assert.equal(await bal(0),0);let code=a.s.t.code
 assert.match((await join(code,0)).err,/すでに/)
 // 同時に押しても1席だけ。やめて入り直しても、回数は減らない(始まった大会だけ数える)
 let two=await Promise.all([join(code,1),join(code,1)]);assert.equal(two.filter(x=>x.s).length,1);let b=two.find(x=>x.s)
 send(b,{cmd:'leave'});await wait(400);b=await join(code,1);assert(b.s,b.err);assert.equal(await runs(1),0)
 // 3人目と4人目が同時に押しても、3人で始まる
 let [c,o]=await Promise.all([join(code,2),join(code,4)]);await until(()=>a.s.t.started,8000,'3人で自動で始まる');let ci=c.s?.t?.code===code?2:4;if(ci===4)[c,o]=[o,c];if(o.s)send(o,{cmd:'leave'})
 // 総額は基準額 × 倍率だけで決まる。通信が切れてつなぎ直しても、同じ結果・同じ席で、記録も増えない
 let sp=a.s.t.spin,same=x=>JSON.stringify({...x.s.t.spin,ago:0});assert.equal(sp.base,1e8);assert.equal(sp.total,1e7*sp.m)
 let was=same(b);for(let i=0;i<3;i++){let tk=b.token;b.terminate();await wait(150);b=await client(i%2?{cmd:'resume',token:tk}:{cmd:'join',id:'k1',rules:RULES,auth:acc[1]});assert.equal(b.s?.t?.code,code,b.err);assert.equal(same(b),was)}
 await until(async()=>await runs(1)===1,5000);assert.equal((await db.query('select kind from tourney_entries where player_id=$1',[pid[1]])).rows[0].kind,'k1');await play([a,b,c]);assert.equal(a.s.t.places.find(x=>x.place===1).prize,sp.total)
 let sum=async()=>{let s=0;for(let i=0;i<6;i++)s+=await bal(i);return s}
 await until(async()=>await sum()===sp.total,8000,'賞金');await wait(1500);assert.equal(await sum(),sp.total,'1回しか入らない')
 // 賞金の入金は、もう一度流しても増えない。払った記録(entry)は1つもない
 {let {Store}=await import('./store/store.mjs'),st=new Store(DB,{items:[]});assert.equal(await st.settle(code,sp.total,3,[{playerId:pid[0],amount:sp.total,place:1}]),false);await st.close()}
 assert.equal(await sum(),sp.total);assert.equal((await db.query("select count(*)::int n from wallet_transactions where kind='entry'")).rows[0].n,0)
 // 1日2回まで。2回出たら、どの種類にも入れない。ほかの種類で待っている席も数える
 let w=await join('k3',0);assert(w.s,w.err);assert.match((await join('k2',0)).err,/今日出られる回数\(2回\)/);send(w,{cmd:'leave'});await wait(300)
 // 5人卓: 1位と2位に配る(たまに総取り)。順位ごとの合計は総額と同じ
 let before=await sum(),five=[];for(let i=0;i<5;i++)five.push(await join('k2',i));assert(five.every(x=>x.s),five.map(x=>x.err).join());await until(()=>five[0].s?.t?.started,8000);sp=five[0].s.t.spin
 assert.equal(sp.total,3e4*sp.m);assert.equal(sp.prizes.reduce((s,x)=>s+x,0),sp.total);assert.equal(sp.prizes.length,sp.all?1:2)
 await play(five);assert.equal(five[0].s.t.places.reduce((s,x)=>s+(x.prize||0),0),sp.total);await until(async()=>await sum()===before+sp.total,8000,'5人卓の賞金')
 for(let i of [0,1])assert.match((await join('k3',i)).err,/今日出られる回数/);assert((await join('k3',5)).s)
 // 種類ごとの回数: 1日1回の大会に出ると、同じ大会には入れず、ほかの大会には入れる
 await db.query('delete from tourney_entries');{let g=[];for(let i of [0,1,2])g.push(await join('k4',i));assert(g.every(x=>x.s),g.map(x=>x.err).join());await until(()=>g[0].s?.t?.started,8000);await play(g);await until(async()=>await runs(0)===1,5000);assert.match((await join('k4',0)).err,/この大会に今日出られる回数\(1回\)/);let x=await join('k3',0);assert(x.s,x.err);send(x,{cmd:'leave'});await wait(1500)}
 // 途中でサーバーが止まった大会: 賞金は出ず、回数にも数えない。残高は変わらない。前の参加費の大会(記録だけ作る)は、参加費が1回だけ戻る
 await db.query('delete from tourney_entries');before=await sum()
 let t3=[];for(let i of [0,1,2])t3.push(await join('k1',i));await until(()=>t3[0].s?.t?.started,8000);code=t3[0].s.t.code;await until(async()=>await runs(0)===1&&(await db.query('select 1 from admin_settings where key=$1',['tourney:'+code])).rowCount,5000)
 await db.query("update wallets set chips=chips-200000 where player_id=$1",[pid[3]]).catch(()=>{});await fund(acc[3],50000)
 await db.query("insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,-200000,50000,'entry','t:OLDFEE22:entry:1:1','OLDFEE22')",[pid[3]])
 let b3=await bal(3),mid=await sum();await sv.kill();sv=await serve({plan,env})
 await until(async()=>await bal(3,sv)===b3+200000,15000,'前の参加費の払い戻し');await until(async()=>(await db.query('select value from admin_settings where key=$1',['tourney:'+code])).rows[0].value.state==='stopped',8000,'中断の印')
 let total=0;for(let i=0;i<6;i++)total+=await bal(i,sv);assert.equal(total,mid+200000)
 await until(async()=>(await sv.get('/tournaments')).body.list.length===4,20000,'再起動のあとの一覧');let r2=[];for(let i=0;i<2;i++){let x=await sv.client({cmd:'join',id:i?'k2':'k3',rules:RULES,auth:acc[0]});r2.push(x)}assert(r2.every(x=>x.s),'中断した回は数えない '+r2.map(x=>x.err))
 await sv.kill();sv=await serve({plan,env});await wait(1500);assert.equal(await bal(3,sv),b3+200000,'2回は戻らない')
 // 退会すると、大会の記録も消える
 let g=await sv.api('/api/account/delete',acc[2],{confirm:'退会する'});assert(!g.error,g.error);assert.equal(await runs(2),0)
 await sv.kill();await db.end();console.log('PASS prizetest');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
