// NOIR 9 が開く大会の通信試験: 運営だけの操作・未定の間は開かない・受付を閉じた時・席の取り置き・再起動・記録。
// 試験用の空のDBで実行する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない): NOIR_TEST_DB=postgres://.../noirtest node work/officialflow.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,env={DATABASE_URL:DB,RENDER:'1',NOIR_DAILY:'off',NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005'},DAY=[0,1,2,3,4,5,6],RULES=/VERSION='([^']+)'/.exec(require('fs').readFileSync(__dirname+'/tourrules.mjs','utf8'))[1]
const OLD={rows:[{size:3,buyIn:2e5,on:true,days:DAY,from:'00:00',to:'24:00'}]}
;(async()=>{
 let db=new Client(DB);await db.connect()
 let clear=()=>db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{});await clear()
 // 1. 今の既定(決まりが未定)では、運営が基準額を入れても開かない。参加費があった時の予定が残っていても読まず、消さない
 let sv=await serve({env}),{api}=sv;await wait(1500);await db.query("insert into admin_settings(key,value) values('tourney_schedule',$1) on conflict(key) do update set value=excluded.value",[JSON.stringify(OLD)])
 let acc=[];for(let i=0;i<6;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 let row={id:'k5',size:5,base:2e5,on:true,days:DAY,from:'00:00',to:'24:00'},call=(t,b)=>sv.api('/api/tourneys',t,b),op=b=>call(acc[5],b),list=async()=>(await sv.get('/tournaments')).body,find=async id=>(await list()).list.find(x=>x.id===id&&x.status==='open')
 // 運営のアカウントでなければ、見ることも変えることもできない
 for(let t of [null,acc[0],'x.y'])for(let b of [undefined,{op:'row',row},{op:'limit',limit:5}])assert([401,404].includes((await call(t,b)).status))
 assert(!(await api('/api/wallet',acc[0])).admin)
 await db.query('update players set is_admin=true where public_id=$1',[acc[5].split('.')[0]]);assert.equal((await api('/api/wallet',acc[5])).admin,true)
 let v=await call(acc[5]);assert.equal(v.rows.length,8);assert(v.rows.every(r=>!r.open));assert.equal(v.rows.filter(r=>r.base).length,4);assert.equal(v.limit,3);assert(v.missing.length>=1);let ask=v.ask.length
 v=await op({op:'row',row});assert.equal(v.rows.find(r=>r.id==='k5').base,2e5);v=await op({op:'limit',limit:2});assert.equal(v.missing.length,ask);await wait(1500)
 if(ask){assert(!v.rows.some(r=>r.open));let l=await list();assert.deepEqual([l.list,l.soon],[[],[]])}
 for(let x of [{op:'row',row:{...row,size:6}},{op:'row',row:{...row,base:123}},{op:'row',row:{...row,days:[]}},{op:'row',row:{...row,from:'10:00',to:'09:00'}},{op:'row',row:{...row,id:'k77'}},{op:'limit',limit:999},{op:'add'},{}])assert.equal((await op(x)).status,400,JSON.stringify(x))
 // 2. 決まりが全部決まったら開く(ask を空にした、保存した予定で起動)
 let kept=(await db.query("select value from admin_settings where key='tourney_plan_free'")).rows[0].value;assert.equal(kept.limit,2);await sv.kill()
 // 予定を DB から読む道も通すため、決まりだけを空にしたサーバーを使う
 let boot=async()=>{sv=await serve({env:{...env,NOIR_OFFICIAL_ASK:'none'}})};await boot()
 let bal=async i=>(await sv.api('/api/wallet',acc[i])).chips,join=(i,id='k5')=>sv.client({cmd:'join',id,rules:RULES,adult:true,auth:acc[i]});for(let i=0;i<5;i++)await bal(i)
 await until(()=>find('k5'),20000,'保存した予定で開く');{let l=await list(),none=v.rows.filter(r=>!r.base).map(r=>r.id);assert(![...l.list,...l.soon].some(x=>none.includes(x.id)),'基準額のない種類は出ない')}
 // 参加 → 通信が切れても席は残り、もう一度参加すると同じ席に戻る
 let p=await join(0);assert(!p.err,p.err);p.terminate();await wait(400);assert.equal((await find('k5')).entries,1);p=await join(0);assert(p.s&&!p.err,p.err);assert.equal(p.s.t.entries,1);assert.match((await join(0)).err,/すでに/)
 let q=await join(1);assert.equal((await call(acc[5])).rows.find(r=>r.id==='k5').waiting,2)
 // 受付中に基準額を変えると、前の内容のまま始まらず、待っている人に知らせて開き直す
 await op({op:'row',row:{...row,base:3e5}});await until(()=>p.err&&q.err);assert.match(p.err,/内容が変わりました/);assert(p.note);let e=await until(()=>find('k5'));assert.equal(e.base,3e5);assert.equal(e.entries,0)
 // お休みにすると閉じる
 p=await join(0);v=await op({op:'row',row:{...row,on:false}});assert.equal(v.rows.find(r=>r.id==='k5').on,false);await until(()=>p.err);assert.match(p.err,/始まりませんでした/);assert(!await find('k5'))
 // 種類を足す。予定は再起動しても残る
 v=await op({op:'row',row:{...row,id:undefined,size:3,base:1e6,perDay:1}});assert.equal(v.rows.at(-1).id,'k9');assert.equal(v.rows.at(-1).perDay,1);{let d=(await sv.get('/tournaments/k9')).body;assert.equal(d.perDay,1)};await op({op:'row',row});await sv.kill();await boot();await until(()=>find('k9'),20000);await until(()=>find('k5'),20000)
 // 5人そろうと始まり、結果(目の番号・倍率・総額・順位)が記録に残る。大会1回ごとに別の番号になる
 let c=[];for(let i=0;i<5;i++)c.push(await join(i));assert(c.every(x=>x.s),c.map(x=>x.err).join());await until(()=>c[0].s.t.started,8000)
 let t=c[0].s.t,sp=t.spin,rec=async()=>(await db.query('select value from admin_settings where key=$1',['tourney:'+t.code])).rows[0]?.value;assert.equal(t.id,'k5');assert.notEqual(await until(async()=>(await find('k5'))?.code),t.code)
 let r=await until(rec,5000);assert.equal(r.state,'started');assert.deepEqual([r.id,r.slot,r.m,r.all,r.total,r.base,r.free],['k5',sp.slot,sp.m,sp.all,sp.total,2e5,true])
 await until(()=>{for(let k of c){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return c.some(k=>k.s?.t?.over)},90000,'最後まで')
 await until(async()=>{let s=0;for(let i=0;i<5;i++)s+=await bal(i);return s===1250000+sp.total},8000,'賞金');r=await until(async()=>{let x=await rec();return x.state==='done'&&x},5000);assert.equal(r.places.length,5)
 assert.deepEqual((await db.query("select value from admin_settings where key='tourney_schedule'")).rows[0].value,OLD,'前の予定はそのまま')
 await sv.kill();await clear();await db.end();console.log('PASS officialflow');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
