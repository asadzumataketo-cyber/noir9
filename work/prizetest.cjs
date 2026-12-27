// 参加無料の大会と、保有チップの通信試験。試験用の空のDBで実行する。サーバーは試験の中で起動する(本番のDBには向けないこと。ほかの試験と同じDBを同時に使わない):
//   NOIR_TEST_DB=postgres://.../noirtest node work/prizetest.cjs
const assert=require('assert/strict'),{Client}=require('pg'),{serve,wait,send,until,fund}=require('./testserver.cjs')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const DB=process.env.NOIR_TEST_DB,RULES=/VERSION='([^']+)'/.exec(require('fs').readFileSync(__dirname+'/tourrules.mjs','utf8'))[1]
const row=(id,size,base)=>({id,size,base,days:[0,1,2,3,4,5,6],from:'00:00',to:'24:00'}),env={DATABASE_URL:DB,RENDER:'1',NOIR_DAILY:'off',NOIR_PACE:'0.05',NOIR_CLOCK_SCALE:'0.0005',NOIR_STALE:'3'}
;(async()=>{
 let db=new Client(DB);await db.connect();let plan={ask:[],limit:2,rows:[row('k1',3,1e8),row('k2',5,3e5),row('k3',9,1e6),{...row('k4',3,5e5),perDay:1}]}
 let sv=await serve({plan,env}),{client,api,host}=sv
 await until(async()=>(await sv.get('/tournaments')).body.list.length===4,20000,'一覧')
 let acc=[],pid=[];for(let i=0;i<6;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 // 最初の分 20万と、今日のログインの 5万は今までどおり
 for(let t of acc){let w=await api('/api/wallet',t);assert.equal(w.chips,250000);assert.equal(w.today,50000);pid.push((await db.query('select id from players where public_id=$1',[t.split('.')[0]])).rows[0].id)}
 for(let t of acc)await fund(t,0)   // 全員の残高を0にする
 let bal=async(i,s=sv)=>(await s.api('/api/wallet',acc[i])).chips,join=(id,i,x={})=>client({cmd:'join',id,rules:RULES,adult:true,...(i!=null&&{auth:acc[i]}),...x})
 let runs=async i=>(await db.query('select count(*)::int n from tourney_entries where player_id=$1',[pid[i]])).rows[0].n
 let play=async cs=>until(()=>{for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}return cs[0].s?.t?.over},90000,'終わる')
 // アカウントのない人と、決まりを見ていない人は参加できない。残高0で参加でき、減らない
 assert.match((await join('k1')).err,/アカウント/);assert.match((await join('k1',0,{rules:null})).err,/決まり/);for(let adult of [undefined,false,1,'true'])assert.match((await join('k1',0,{adult})).err,/18歳以上で、日本に住んでいる人だけ/)
 let a=await join('k1',0);assert(!a.err,a.err);assert.equal(await bal(0),0);let code=a.s.t.code
 assert.match((await join(code,0)).err,/すでに/)
 // 同時に押しても1席だけ。やめて入り直しても、回数は減らない(始まった大会だけ数える)
 let two=await Promise.all([join(code,1),join(code,1)]);assert.equal(two.filter(x=>x.s).length,1);let b=two.find(x=>x.s)
 send(b,{cmd:'leave'});await wait(400);b=await join(code,1);assert(b.s,b.err);assert.equal(await runs(1),0)
 // 3人目と4人目が同時に押しても、3人で始まる
 let [c,o]=await Promise.all([join(code,2),join(code,4)]);await until(()=>a.s.t.started,8000,'3人で自動で始まる');let ci=c.s?.t?.code===code?2:4;if(ci===4)[c,o]=[o,c];if(o.s)send(o,{cmd:'leave'})
 // 総額は基準額 × 倍率だけで決まる。通信が切れてつなぎ直しても、同じ結果・同じ席で、記録も増えない
 let sp=a.s.t.spin,same=x=>JSON.stringify({...x.s.t.spin,ago:0});assert.equal(sp.base,1e8);assert.equal(sp.total,1e7*sp.m)
 let was=same(b);for(let i=0;i<3;i++){let tk=b.token;b.terminate();await wait(150);b=await client(i%2?{cmd:'resume',token:tk}:{cmd:'join',id:'k1',rules:RULES,adult:true,auth:acc[1]});assert.equal(b.s?.t?.code,code,b.err);assert.equal(same(b),was)}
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
 // 途中でサーバーが止まった大会: 残っていた人で総額を等分し、回数に数える。前の参加費の大会(記録だけ作る)は、参加費が1回だけ戻る
 let val=async c=>(await db.query('select value from admin_settings where key=$1',['tourney:'+c])).rows[0]?.value,all=async s=>{let r=[];for(let i=0;i<6;i++)r.push(await bal(i,s));return r},gain=(x,y)=>x.map((v,i)=>v-y[i])
 // ここだけは、途中の大会が勝手に終わらない速さで動かす
 await db.query('delete from tourney_entries');await sv.kill();let slow={...env,NOIR_PACE:'0.5',NOIR_CLOCK_SCALE:'1',NOIR_STALE:'2'};sv=await serve({plan,env:slow});await until(async()=>(await sv.get('/tournaments')).body.list.length===4,20000,'一覧')
 join=(id,i)=>sv.client({cmd:'join',id,rules:RULES,adult:true,auth:acc[i]})
 let five2=[];for(let i of [3,4,5])five2.push(await join('k1',i));await until(()=>five2[0].s?.t?.started,8000);let code2=five2[0].s.t.code,sp2=five2[0].s.t.spin   // こちらは1人が負けるまで進める
 {let gone=()=>five2[0].s.t.places.length;await until(()=>{for(let k of five2){let v=k.s;if(!gone()&&v?.limits&&v.turn===v.me)send(k,{cmd:k===five2[2]?'fold':v.limits.can?'raise':'call',n:v.limits.max,no:v.no,seq:v.seq})}return gone()},90000,'1人負ける')}
 assert(!five2[0].s.t.over);await until(async()=>(await val(code2)).alive.length===2,5000,'負けた人の記録')
 let t3=[];for(let i of [0,1,2])t3.push(await join('k1',i));await until(()=>t3[0].s?.t?.started,8000);code=t3[0].s.t.code;sp=t3[0].s.t.spin;await until(async()=>(await val(code))?.alive?.length===3&&await runs(0)===1,5000)
 let wait1=await join('k2',0);assert(wait1.s,wait1.err)   // 席がそろう前の大会
 await db.query("insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,-200000,50000,'entry','t:OLDFEE22:entry:1:1','OLDFEE22')",[pid[3]])
 // 動いている間は、もう1つサーバーが起きても(入れ替えの重なり)、止まった大会とは見なさない
 let b0=await all(sv);b0[3]+=200000;let sv2=await serve({plan,env:slow});await wait(3500);assert.deepEqual(await all(sv2),b0,'動いている大会は配らない');assert.equal((await val(code)).state,'started')
 let last=await val(code2);await sv.kill();sv=await serve({plan,env:slow})   // 1台が起きたまま、もう1台も起きる: それでも1回だけ
 await until(async()=>(await val(code)).state==='stopped'&&(await val(code2)).state==='stopped',20000,'中断の印');await wait(2500)
 let g1=gain(await all(sv),b0),each=Math.floor(sp.total/3);assert.deepEqual(g1.slice(0,3),[each,each,each]);assert(sp.total-each*3<3)
 {let half=sp2.total/2;assert.deepEqual(g1.slice(3),[3,4,5].map(i=>last.alive.map(String).includes(String(pid[i]))?half:0),'負けた人には入らない');assert.equal(last.alive.length,2)}
 assert.deepEqual([await runs(0),await runs(3)],[1,1],'席がそろう前の大会は数えない')
 // 途中で止まった回も1回と数える(1日2回まで)
 await until(async()=>(await sv.get('/tournaments')).body.list.length===4,20000,'再起動のあとの一覧');{let x=await sv.client({cmd:'join',id:'k3',rules:RULES,adult:true,auth:acc[0]});assert(x.s,x.err);let y=await sv.client({cmd:'join',id:'k2',rules:RULES,adult:true,auth:acc[0]});assert.match(y.err,/今日出られる回数/);send(x,{cmd:'leave'})}
 b0=await all(sv);await Promise.all([sv.kill(),sv2.kill()]);let up=await Promise.all([serve({plan,env:slow}),serve({plan,env:slow})]);await wait(3500);assert.deepEqual(await all(up[0]),b0,'もう一度起動しても増えない');await up[1].kill();sv=up[0]
 // 保存した記録から: 9人卓の3位が決まっていた場合、退会した人がいる場合、終わったのに賞金を渡す前に止まった場合、書く前に止まって記録がない場合
 {let {Store}=await import('./store/store.mjs'),st=new Store(DB,{items:[]}),old=c=>db.query("update admin_settings set updated_at=now()-interval '5 minutes' where key=$1",['tourney:'+c]),V={state:'started',free:true,id:'k3',size:9,base:1e7,total:1e7,prizes:[5e6,3e6,2e6],places:[],alive:[]}
  b0=await all(sv);await st.startRun('T9',"k3",pid.slice(0,4),{...V,places:[{place:3,pid:pid[2]},{place:4,pid:pid[3]}],alive:pid.slice(0,2)});await old('T9')
  await st.startRun('TGONE','k3',pid.slice(4,6),{...V,size:3,total:1e6,prizes:[1e6],alive:pid.slice(3,6)});await old('TGONE')   // pid[3] は記録がない=退会した人と同じ
  await st.startRun('TEND','k2',pid.slice(0,2),{...V,state:'done',size:5,total:1e6,prizes:[65e4,35e4],places:[{place:1,pid:pid[1]},{place:2,pid:pid[0]}]});await old('TEND')
  await st.startRun('TLIVE','k3',pid.slice(0,2),{...V,alive:pid.slice(0,2)})
  let runs2=await Promise.all([st.stopRuns({sec:90}),st.stopRuns({sec:90}),st.stopRuns({sec:90})]);assert.equal(runs2.flatMap(r=>r.paid).length,3,'同時に3回呼んでも1回ずつ');assert(runs2.every(r=>r.left===1))
  assert.deepEqual(gain(await all(sv),b0),[4e6+35e4,4e6+65e4,2e6,0,5e5,5e5]);assert.equal((await val('TEND')).state,'done');assert.equal((await val('T9')).state,'stopped')
  await st.markRun('T9',{...V});assert.equal((await val('T9')).state,'stopped','配り終えた記録は戻らない');await old('TLIVE');assert.equal((await st.stopRuns({sec:90,live:['TLIVE']})).paid.length,0,'自分が動かしている大会は見ない')
  assert.equal((await st.stopRuns({sec:90})).paid.length,1);assert.deepEqual(await st.stopRuns({sec:90}),{paid:[],left:0});
  // 同じ人たちの財布を逆の順に持つ大会を、3つの処理で同時に配る: 待ち合って止まらず、1回ずつ入る
  b0=await all(sv);for(let i=0;i<30;i++)await st.startRun('TD'+i,'k1',pid.slice(0,2),{...V,size:3,total:2e5,prizes:[2e5],alive:i%2?[pid[0],pid[1]]:[pid[1],pid[0]]});await db.query("update admin_settings set updated_at=now()-interval '5 minutes' where key like 'tourney:TD%'")
  assert.equal((await Promise.all([0,1,2].map(()=>st.stopRuns({sec:90})))).flatMap(r=>r.paid).length,30);assert.deepEqual(gain(await all(sv),b0),[3e6,3e6,0,0,0,0]);await st.close()}
 // 退会すると、大会の記録も消える
 let g=await sv.api('/api/account/delete',acc[2],{confirm:'退会する'});assert(!g.error,g.error);assert.equal(await runs(2),0)
 await sv.kill();await db.end();console.log('PASS prizetest');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
