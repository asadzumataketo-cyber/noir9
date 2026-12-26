// NOIR 9 が開く大会の通信試験: 運営だけの操作・受付を閉じた時の払い戻し・席の取り置き・同時押し・再起動・記録。
// 試験用の空のDBで実行する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない): NOIR_TEST_DB=postgres://.../noirtest node work/officialflow.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,env={DATABASE_URL:DB,RENDER:'1',NOIR_DAILY:'off',NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'},DAY=[0,1,2,3,4,5,6]
;(async()=>{
 let db=new Client(DB);await db.connect()
 let clear=()=>db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{});await clear()
 let sv=await serve({env}),{api,client}=sv,list=async(s=sv)=>(await s.get('/tournaments')).body,find=async(size,buyIn)=>(await list()).list.find(x=>x.size===size&&x.buyIn===buyIn&&x.status==='open')
 await until(()=>find(3,2e5),20000,'最初の予定(3人卓は終日)')
 let acc=[];for(let i=0;i<5;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 let bal=async(i,s=sv)=>(await s.api('/api/wallet',acc[i])).chips,row={size:5,buyIn:2e5,on:true,days:DAY,from:'00:00',to:'24:00'};for(let i=0;i<5;i++)await bal(i)
 // 運営のアカウントでなければ、見ることも変えることもできない
 for(let t of [null,acc[0],'x.y']){let r=await api('/api/tourneys',t);assert([401,404].includes(r.status));r=await api('/api/tourneys',t,{op:'row',row});assert([401,404].includes(r.status))}
 assert(!(await api('/api/wallet',acc[0])).admin)
 await db.query('update players set is_admin=true where public_id=$1',[acc[3].split('.')[0]]);assert.equal((await api('/api/wallet',acc[3])).admin,true)
 let op=b=>api('/api/tourneys',acc[3],b),v=await api('/api/tourneys',acc[3]);assert.equal(v.rows.length,8);assert.equal(v.buyIns.length,7);assert.deepEqual(v.sizes,[3,5,9])
 for(let x of [{op:'row',row:{...row,size:6}},{op:'row',row:{...row,buyIn:123}},{op:'row',row:{...row,days:[]}},{op:'row',row:{...row,from:'10:00',to:'09:00'}},{op:'add'},{}])assert.equal((await op(x)).status,400,JSON.stringify(x))
 // 運営が開くと一覧に出る。参加 → 運営がお休みにする → 払い戻しとお知らせ
 v=await op({op:'row',row});assert(v.rows.find(r=>r.size===5&&r.buyIn===2e5).open);let e=await until(()=>find(5,2e5)),id='5x200000'
 let p=await client({cmd:'join',id,auth:acc[0]});assert(!p.err,p.err);assert.equal(await bal(0),50000)
 // 通信が切れても席は残り、もう一度エントリーすると同じ席に戻る(二重に払わない)
 p.terminate();await wait(400);assert.equal((await find(5,2e5)).entries,1)
 p=await client({cmd:'join',id,auth:acc[0]});assert(p.s&&!p.err,p.err);assert.equal(p.s.t.entries,1);assert.equal(await bal(0),50000)
 assert.match((await client({cmd:'join',id,auth:acc[0]})).err,/すでに/)
 // 同じアカウントで同時に押しても1席・1回分だけ
 let two=await Promise.all([client({cmd:'join',id,auth:acc[1]}),client({cmd:'join',id,auth:acc[1]})]);assert.equal(two.filter(x=>x.s).length,1);assert.equal(await bal(1),50000)
 assert.equal((await api('/api/tourneys',acc[3])).rows.find(r=>r.size===5&&r.buyIn===2e5).waiting,2)
 v=await op({op:'row',row:{...row,on:false}});assert.equal(v.rows.find(r=>r.size===5&&r.buyIn===2e5).on,false)
 await until(()=>p.err);assert.match(p.err,/席がそろわなかった.*参加費は全部戻しました/);assert(p.note);await until(async()=>await bal(0)===250000&&await bal(1)===250000);assert(!await find(5,2e5))
 // 予定は保存され、再起動しても残る。受付中の参加費は戻り、新しい卓で受付をやり直す
 await op({op:'row',row:{...row,buyIn:2e5}});e=await until(()=>find(5,2e5));p=await client({cmd:'join',id,auth:acc[0]});assert.equal(await bal(0),50000)
 await sv.kill();sv=await serve({env});let e2=await until(()=>find(5,2e5),20000);assert.notEqual(e2.code,e.code);assert.equal(e2.entries,0);await until(async()=>await bal(0,sv)===250000,15000,'払い戻し')
 // 5人そろうと始まり、結果(目の番号・倍率・総額・順位)が記録に残る
 let c=[];for(let i=0;i<5;i++)c.push(await sv.client({cmd:'join',id,auth:acc[i]}));assert(c.every(x=>x.s),c.map(x=>x.err).join());await until(()=>c[0].s.t.started,8000)
 let t=c[0].s.t,sp=t.spin,rec=async()=>(await db.query('select value from admin_settings where key=$1',['tourney:'+t.code])).rows[0]?.value
 let r=await until(rec,5000);assert.equal(r.state,'started');assert.deepEqual([r.slot,r.m,r.all,r.total,r.buyIn],[sp.slot,sp.m,sp.all,sp.total,2e5])
 await until(()=>{for(let k of c){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return c.some(k=>k.s?.t?.over)},60000,'最後まで')
 await until(async()=>{let s=0;for(let i=0;i<5;i++)s+=await bal(i,sv);return s===250000+sp.total},8000,'賞金');r=await until(async()=>{let x=await rec();return x.state==='done'&&x},5000);assert.equal(r.places.length,5)
 // 打っている途中でサーバーが止まった時: 次の起動で参加費が全員に戻る(賞金と二重にはならない)
 for(let i=0;i<3;i++)await db.query('update wallets set chips=250000 where player_id=(select id from players where public_id=$1)',[acc[i].split('.')[0]])
 c=[];for(let i=0;i<3;i++)c.push(await sv.client({cmd:'join',id:'3x200000',auth:acc[i]}));await until(()=>c[0].s?.t?.started,8000);assert.equal(await bal(0,sv),50000)
 await sv.kill();sv=await serve({env});await until(async()=>await bal(0,sv)===250000&&await bal(1,sv)===250000&&await bal(2,sv)===250000,15000,'途中で止まった大会の払い戻し')
 await sv.kill();await clear();await db.end();console.log('PASS officialflow');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
