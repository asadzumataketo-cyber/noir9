// NOIR 9 が開く大会の通信試験: 運営だけの操作・中止と払い戻し・席の取り置き・再起動・2つのサーバー・AIで補う回。
// 試験用の空のDBで実行する(本番のDBには向けないこと): NOIR_TEST_DB=postgres://.../noirtest node work/officialflow.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,env={DATABASE_URL:DB,NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'}
;(async()=>{
 let db=new Client(DB);await db.connect()
 let clear=()=>db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{});await clear()
 let sv=await serve({rules:{min:3},env}),{api,client}=sv,list=async(s=sv)=>(await s.get('/tournaments')).body
 await until(async()=>(await list()).soon.length>0,20000,'最初の予定')
 let acc=[];for(let i=0;i<4;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 let bal=async(i,s=sv)=>(await s.api('/api/wallet',acc[i])).chips
 // 運営のアカウントでなければ、見ることも変えることもできない
 for(let t of [null,acc[0],'x.y']){let r=await api('/api/tourneys',t);assert([401,404].includes(r.status));r=await api('/api/tourneys',t,{op:'add',row:{title:'x',preset:'hyper',size:9,buyIn:0,at:Date.now()+3e6}});assert([401,404].includes(r.status))}
 assert(!(await api('/api/wallet',acc[0])).admin)
 await db.query('update players set is_admin=true where public_id=$1',[acc[3].split('.')[0]])
 assert.equal((await api('/api/wallet',acc[3])).admin,true)
 let v=await api('/api/tourneys',acc[3]);assert.equal(v.rows.length,6)
 let op=b=>api('/api/tourneys',acc[3],b),add=async(title,min,x)=>{let r=await op({op:'add',row:{title,preset:'hyper',size:9,buyIn:0,ai:false,at:Date.now()+min*60000,...x}});assert.equal(r.status,200,r.error);return r.next.find(o=>o.title===title)}
 assert.equal((await op({op:'add',row:{title:'',preset:'hyper'}})).status,400)
 // 特別な大会 → 一覧に載る → 参加 → 中止で払い戻しとお知らせ
 let cup=await add('試しの杯',20,{buyIn:2e5}),e=await until(async()=>(await list()).list.find(x=>x.name==='試しの杯'))
 let p=await client({cmd:'join',id:e.code,auth:acc[0]});assert(!p.err,p.err);assert.equal(await bal(0),50000)
 // 通信が切れても席は残り、もう一度エントリーすると同じ席に戻る(二重に払わない)
 p.terminate();await wait(400);assert.equal((await list()).list.find(x=>x.code===e.code).entries,1)
 p=await client({cmd:'join',id:e.code,auth:acc[0]});assert(p.s&&!p.err,p.err);assert.equal(p.s.t.entries,1);assert.equal(await bal(0),50000)
 let dup=await client({cmd:'join',id:e.code,auth:acc[0]});assert.match(dup.err,/すでに/)
 // 同じアカウントで同時に押しても1席・1回分だけ
 let two=await Promise.all([client({cmd:'join',id:e.code,auth:acc[1]}),client({cmd:'join',id:e.code,auth:acc[1]})]);assert.equal(two.filter(x=>x.s).length,1);assert.equal(await bal(1),50000)
 v=await op({op:'cancel',key:cup.key});assert.equal(v.next.find(o=>o.key===cup.key).state,'cancelled')
 await until(()=>p.err);assert.match(p.err,/中止しました。参加費は戻しました/);assert(p.note);await until(async()=>await bal(0)===250000&&await bal(1)===250000)
 assert(!(await list()).list.length)
 // 予定の変更と、始まる前の再起動: 受付中の参加費は戻り、同じ回の受付がやり直しになる。中止した回は中止のまま
 let r=await op({op:'row',row:{...v.rows[0],time:'20:30'}});assert.equal(r.rows[0].time,'20:30')
 let b=await add('再起動の杯',20,{buyIn:2e5});e=await until(async()=>(await list()).list.find(x=>x.name==='再起動の杯'))
 p=await client({cmd:'join',id:e.code,auth:acc[0]});assert.equal(await bal(0),50000)
 await sv.kill();sv=await serve({rules:{min:3},env})
 let e2=await until(async()=>(await list()).list.find(x=>x.name==='再起動の杯'),20000);assert.notEqual(e2.code,e.code);assert.equal(e2.entries,0);assert.equal((await list()).list.length,1)
 await until(async()=>await bal(0,sv)===250000,15000,'払い戻し')
 v=await sv.api('/api/tourneys',acc[3]);assert.equal(v.rows[0].time,'20:30');assert.equal(v.next.find(o=>o.key===cup.key).state,'cancelled')
 await sv.kill();await clear()
 // 同じ予定の2つのサーバー(入れ替えの重なり)。両方に人がそろっても、始まるのは1つだけで、もう片方は払い戻す
 let now=Date.now(),plan={rows:[],extra:[{id:'w',title:'重なり',at:now,preset:'hyper',size:9,buyIn:2e5,ai:false}]}
 let S=await Promise.all([serve({plan,rules:{min:2},env}),serve({plan,rules:{min:2},env})]),C=[]
 for(let k=0;k<2;k++){let x=await until(async()=>(await list(S[k])).list[0],20000);C.push(await Promise.all([0,1].map(i=>S[k].client({cmd:'join',id:x.code,auth:acc[k*2+i]}))))}
 await until(()=>C.filter(c=>c.some(x=>x.s?.t?.started)).length===1&&C.filter(c=>c.every(x=>x.err)).length===1,15000,'片方だけ始まる')
 let lose=C[0].every(x=>x.err)?0:1;await until(async()=>await bal(lose*2,S[0])===250000&&await bal(lose*2+1,S[0])===250000)
 let win=C[1-lose];await until(()=>{for(let k of win){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return win.some(k=>k.s?.t?.over)},60000,'最後まで')
 await until(async()=>{let w=[await bal((1-lose)*2,S[0]),await bal((1-lose)*2+1,S[0])].sort((a,b)=>b-a);return w[0]===450000&&w[1]===50000},8000,'賞金')
 let row=await until(async()=>{let r=(await db.query("select value from admin_settings where key like 'tourney:x-w%'")).rows;return r[0]?.value.state==='done'&&r},5000,'記録');assert.equal(row.length,1)
 await Promise.all(S.map(s=>s.kill()))
 // 終わった回は、起動し直しても開かない
 sv=await serve({plan,rules:{min:2},env});await wait(2500);assert.equal((await list()).list.length,0);await sv.kill()
 // 無料の回は、1人でもAIが入って6人で始まる。AIにはAIの印が付き、練習の目安は出ない
 plan={rows:[],extra:[{id:'f',title:'AIの回',at:Date.now(),preset:'hyper',size:9,buyIn:0,ai:true}]}
 sv=await serve({plan,env});e=await until(async()=>(await list()).list[0],20000);assert(e.fill)
 p=await sv.client({cmd:'join',id:e.code});await until(()=>p.s.t.started,8000);assert.equal(p.s.t.entries,6);assert.equal(p.s.seats.filter(x=>x.ai).length,5)
 let d=(await sv.get('/tournaments/'+e.code)).body;assert.equal(d.players.filter(x=>x.ai).length,5)
 await until(()=>{let v=p.s;if(v?.limits&&v.turn===v.me){assert.equal(v.t.guide,null);send(p,{cmd:v.limits.can?'raise':'call',n:v.limits.max,no:v.no,seq:v.seq})}return v?.t?.over||p.rail?.over},90000,'AIの回が終わる')
 let pl=(p.s?.t||p.rail).places;assert.equal(pl.length>=6,true);assert.equal(pl.filter(x=>!x.ai&&!/1回目/.test(x.name)).length,1)
 await sv.kill();await clear();await db.end()
 console.log('PASS officialflow');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
