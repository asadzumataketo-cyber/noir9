// アカウントの停止(stops.mjs)の通信試験: 運営だけ・理由・止まっている間にできない事・席から外れる事・何も消えない事・戻した時・賞金の取り消し・退会。
// 試験用の空のDBで実行する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない): NOIR_TEST_DB=postgres://.../noirtest node work/stoptest.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,RULES=/VERSION='([^']+)'/.exec(require('fs').readFileSync(__dirname+'/tourrules.mjs','utf8'))[1]
const row=(id,size,base)=>({id,size,base,days:[0,1,2,3,4,5,6],from:'00:00',to:'24:00'}),env={DATABASE_URL:DB,RENDER:'1',NOIR_PACE:'0.3',NOIR_S1:'trial'}
;(async()=>{
 let db=new Client(DB);await db.connect();let q=async(s,a)=>(await db.query(s,a)).rows
 let sv=await serve({plan:{ask:[],limit:0,rows:[row('k1',3,3e5),row('k2',5,5e5)]},env}),{api,client}=sv;await until(async()=>(await sv.get('/tournaments')).body.list.length===2,20000,'一覧')
 let acc=[],id=[];for(let i=0;i<7;i++){acc.push((await api('/api/register',null,{picks:{}})).token);await api('/api/wallet',acc[i]);await api('/api/profile/me',acc[i]);id.push((await q('select id from players where public_id=$1',[acc[i].split('.')[0]]))[0].id)}
 let A=acc[6],B=1,op=(b,t=A)=>api('/api/players',t,b),stop=(i,reason='わざと負けた記録')=>op({op:'stop',id:id[i],reason}),back=(i,reason='確かめたら間違い')=>op({op:'restore',id:id[i],reason})
 // 運営だけ
 for(let t of [null,acc[0],'x.y'])for(let b of [{op:'find',q:''},{op:'stop',id:id[1],reason:'x'}])assert([401,404].includes((await op(b,t)).status));assert.equal((await q("select count(*)::int n from players where status='suspended'"))[0].n,0)
 await db.query('update players set is_admin=true where id=any($1)',[[id[5],id[6]]])
 // 探す: 公開ID、名前、止まっている人
 let tag=(await q('select tag from social_profiles where player_id=$1',[id[B]]))[0].tag,name=(await q('select display_name n from players where id=$1',[id[B]]))[0].n
 assert.deepEqual((await op({op:'find',q:'#'+tag.toLowerCase()})).list.map(x=>x.id),[id[B]]);assert((await op({op:'find',q:name.slice(0,2)})).list.some(x=>x.id===id[B]));assert.deepEqual((await op({op:'find',q:''})).list,[]);assert.deepEqual((await op({op:'find',q:'%'})).list,[])
 // 理由がない・長すぎる・運営・いない人・変な操作は断る
 for(let b of [{op:'stop',id:id[B]},{op:'stop',id:id[B],reason:'  '},{op:'stop',id:id[B],reason:'あ'.repeat(201)},{op:'stop',id:id[5],reason:'x'},{op:'stop',id:'999999',reason:'x'},{op:'stop',id:'1 or 1=1',reason:'x'},{op:'restore',id:id[B],reason:'x'},{op:'del',id:id[B],reason:'x'},{}])assert.equal((await op(b)).status,400,JSON.stringify(b))
 // 持ち物などの控え(止める前と、戻したあとで比べる)
 let tables=(await q("select table_name t from information_schema.columns where column_name='player_id' and table_schema='public' and table_name<>'account_stops' order by 1")).map(x=>x.t);assert(tables.length>12)
 let snap=async i=>{let o={};for(let t of tables)o[t]=(await q(`select to_jsonb(x)-'last_seen_at' r from ${t} x where player_id=$1`,[id[i]])).map(x=>JSON.stringify(x.r)).sort();o.me=(await q("select to_jsonb(x)-'last_seen_at'-'status' r from players x where id=$1",[id[i]]))[0].r;return o}
 let code=(await api('/api/transfer',acc[B],{})).code
 // 3つの席(ふつうの卓、受付中の大会、始まった大会)に座っている人を止める
 let j=(i,m)=>client({...m,auth:acc[i]}),t=[];for(let i of [0,B,2])t.push(await j(i,{cmd:'join',id:'k1',rules:RULES,adult:true}));assert(t.every(x=>x.s),t.map(x=>x.err).join());await until(()=>t[0].s.t.started,8000,'始まる')
 let w=await j(B,{cmd:'join',id:'k2',rules:RULES,adult:true}),cash=await j(B,{cmd:'create'});assert(w.s,w.err);assert(cash.s,cash.err);await until(async()=>(await q('select 1 from tourney_entries where player_id=$1',[id[B]])).length===1,8000);await wait(300)
 let before=await snap(B),r=await Promise.all([1,2,3,4].map(()=>stop(B,'わざと負けた<b>記録</b>')));assert.equal(r.filter(x=>x.status===200).length,1,'同時に押しても1回');assert.equal(r.find(x=>x.status===200).person.stopped,true)
 await until(()=>[t[1],w,cash].every(x=>/運営が止めています/.test(x.err)&&x.note),5000,'席から外れて理由が出る');assert.match(cash.err,/わざと負けた/)
 assert.equal((await sv.get('/tournaments')).body.list.find(x=>x.id==='k2').entries,0);assert(!t[0].err&&!t[2].err&&!t[0].s.t.over,'ほかの人の大会は続く')
 // 止まっている間: どの操作も理由つきで断る。合言葉は使えるまま(401 にしない)
 for(let [p,b] of [['me'],['wallet'],['daily'],['season'],['ticket'],['season/answer',{id:'M01',choice:0}],['ticket/open',{}],['equip',{change:{}}],['avatar',{settings:{}}],['transfer',{}],['shop/ready',{}],['shop/purchase',{jws:'x'}],['apple/link',{}],['profile/me'],['social/find',{tag}],['players',{op:'find'}]]){let x=await api('/api/'+p,acc[B],b);assert.equal(x.status,403,p);assert.equal(x.stopped.reason,'わざと負けた<b>記録</b>');assert.match(x.error,/問い合わせ先/)}
 for(let m of [{cmd:'quick'},{cmd:'botmatch'},{cmd:'create'},{cmd:'join',id:'k2',rules:RULES,adult:true},{cmd:'join',id:t[0].s.t.code}]){let x=await j(B,m);assert(!x.s);assert.match(x.err,/運営が止めています/)}
 assert.match((await client({cmd:'resume',token:cash.token})).err,/保留時間/)
 let red=await api('/api/redeem',null,{code});assert.equal(red.status,200);assert(red.stopped&&!red.me,'引き継いでも止まったまま');assert.equal((await api('/api/me',red.token)).status,403)
 assert.deepEqual((await op({op:'find',q:''})).list.map(x=>x.id),[id[B]])
 // 戻す: 同じ合言葉で、前と同じ持ち物・チップ・進み
 let after=await snap(B);for(let o of [before,after]){delete o.player_devices;delete o.transfer_codes}assert.deepEqual(after,before,'止めても何も変わらない')
 r=await Promise.all([back(B),back(B)]);assert.equal(r.filter(x=>x.status===200).length,1);let me=await api('/api/me',acc[B]);assert.equal(me.status,200);let s2=await snap(B);for(let k of ['user_inventory','user_equipment','season_players','wallets','purchases','user_avatar_settings'])if(before[k])assert.deepEqual(s2[k],before[k],k)
 let again=await j(B,{cmd:'create'});assert(again.s);send(again,{cmd:'leave'})
 let log=(await op({op:'person',id:id[B]})).log;assert.deepEqual(log.map(x=>x.act),['restore','stop']);assert(log.every(x=>x.by&&x.reason&&Date.now()-x.at<120000))
 // 賞金の取り消し: その大会の分だけ、1回だけ。残高は0より下にならない
 let give=async(i,ev,n)=>{await db.query('insert into tourney_entries(event,kind,player_id) values($1,$2,$3)',[ev,'k1',id[i]]);await db.query("with w as (update wallets set chips=chips+$2 where player_id=$1 returning chips) insert into wallet_transactions(player_id,amount,balance,kind,ref,event) select $1,$2,chips,'prize','t:'||$3||':prize:1',$3 from w",[id[i],n,ev])},chips=async i=>Number((await q('select chips from wallets where player_id=$1',[id[i]]))[0].chips)
 await give(3,'EVA',300000);await give(3,'EVB',500000);let c0=await chips(3),V=(o,event,i=3)=>op({op:o,id:id[i],event,reason:'仲間どうし'})
 r=await Promise.all([1,2,3].map(()=>V('void','EVA')));assert.equal(r.filter(x=>x.status===200).length,1);assert.equal(await chips(3),c0-300000);for(let [e,i] of [['EVA',3],['NONE',3],['EVA',4]])assert.equal((await V('void',e,i)).status,400)
 let pr=(await op({op:'person',id:id[3]})).runs;assert.deepEqual(pr.map(x=>[x.event,x.prize,x.void,x.back]).sort(),[['EVA',300000,300000,false],['EVB',500000,null,false]])
 r=await Promise.all([V('unvoid','EVA'),V('unvoid','EVA')]);assert.equal(r.filter(x=>x.status===200).length,1);assert.equal(await chips(3),c0);assert.equal((await V('void','EVA')).status,400);assert.equal((await V('unvoid','EVB')).status,400)
 await db.query('update wallets set chips=120000 where player_id=$1',[id[3]]);assert.equal((await V('void','EVB')).status,200);assert.equal(await chips(3),0);assert.equal((await V('unvoid','EVB')).status,200);assert.equal(await chips(3),120000,'引いた分だけ戻る')
 await give(4,'EVC',10000);await db.query('update wallets set chips=0 where player_id=$1',[id[4]]);assert.equal((await V('void','EVC',4)).status,400);assert.equal(await chips(4),0)
 // 止まったまま退会できる。退会した人は戻せず、探しても出ない。記録は残る
 assert.equal((await stop(4)).status,200);let bye=await api('/api/account/delete',acc[4],{confirm:'退会する'});assert.equal(bye.ok,true,bye.error);assert.equal((await q('select status from players where id=$1',[id[4]]))[0].status,'deleted');assert.equal((await back(4)).status,400);assert.equal((await api('/api/me',acc[4])).status,401);assert.equal((await q('select count(*)::int n from account_stops where player_id=$1',[id[4]]))[0].n,1)
 // 運営でなくなった人は、もう操作できない
 await db.query('update players set is_admin=false where id=$1',[id[6]]);assert.equal((await stop(2)).status,404)
 // 起動し直しても止まったまま
 await db.query('update players set is_admin=true where id=$1',[id[6]]);await stop(0);await sv.kill();sv=await serve({env});await until(async()=>(await sv.api('/api/me',acc[0])).status===403,8000);assert.equal((await sv.api('/api/me',acc[2])).status,200)
 await sv.kill();await db.end();console.log('PASS stoptest');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
