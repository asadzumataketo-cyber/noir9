// 本番の今の版から新しい版へ移るときに、残高・持ち物・装備・アバター・賞金の記録・引き継ぎが残るかの試験(作り物のデータだけを使う)
// 試験用の空のDBで実行する。本番のDBには向けないこと。古い版のサーバーは、本番と同じ出力(outputs/NOIR9)を別の場所に取り出して渡す:
//   git archive origin/main outputs/NOIR9 | tar -x -C /tmp/old
//   NOIR_TEST_DB=postgres://.../空の試験用DB OLD=/tmp/old/outputs/NOIR9 node work/migrateflow.cjs
// 流れ: 古い版で3人を作って遊んだ形を作る → 新しい版で開く(表と列が足される) → 何も消えていない・変わっていないか →
//       新しい版でパスと毎日の課題を進める → 古い版に戻して開けるか(元へ戻す手順の確かめ) → もう一度新しい版で、新しい記録も残っているか
const {spawn}=require('child_process'),path=require('path'),assert=require('assert/strict'),{Client}=require('pg')
const DB=process.env.NOIR_TEST_DB,OLD=process.env.OLD,NEW=process.env.NEW||path.join(__dirname,'../outputs/NOIR9')
if(!DB||!OLD){console.log('NOIR_TEST_DB と OLD がないので省略');process.exit(0)}
const wait=n=>new Promise(r=>setTimeout(r,n)),procs=new Set()
process.on('exit',()=>{for(const p of procs)try{p.kill()}catch{}})
async function serve(dir,port){
 const p=spawn(process.execPath,[path.join(dir,'server.cjs')],{cwd:dir,env:{...process.env,DATABASE_URL:DB,PORT:String(port),RENDER:'',NOIR_S1:''},stdio:['ignore','pipe','pipe']});procs.add(p)
 let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d)
 for(let i=0;i<200&&!/DB ready/.test(log);i++){if(p.exitCode!==null)throw new Error('起動できない\n'+log);await wait(100)}
 if(!/DB ready/.test(log))throw new Error('DB ready が出ない\n'+log)
 const api=async(u,token,body)=>{const r=await fetch('http://127.0.0.1:'+port+u,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Forwarded-For':'10.9.'+(Math.random()*250|0)+'.'+(Math.random()*250|0),...(token&&{Authorization:'Bearer '+token})},body:body&&JSON.stringify(body)});return {status:r.status,body:await r.json().catch(()=>null)}}
 return {api,kill:()=>new Promise(r=>{p.on('exit',r);p.kill()}),log:()=>log}
}
// 古い版にある表の中身を、決まった順で取り出す(新しい版で足された列は比べない)
const OLDTABLES={players:'id',player_devices:'id',transfer_codes:'code_hash',cosmetic_items:'id',user_inventory:'player_id,item_id',user_equipment:'player_id',user_avatar_settings:'player_id',inventory_transactions:'id',user_achievements:'player_id',bot_profiles:'id',bot_equipment:'bot_id',season_rewards:'season_id',admin_settings:'key',wallets:'player_id',wallet_transactions:'id',tourney_settlements:'event'}
async function snap(cols){const c=new Client(DB);await c.connect();const out={},have={}
 for(const [t,ord] of Object.entries(OLDTABLES)){
  const cs=(await c.query("select column_name from information_schema.columns where table_name=$1 order by ordinal_position",[t])).rows.map(r=>r.column_name)
  if(!cs.length)continue;have[t]=cs
  const use=(cols?.[t]||cs).filter(x=>cs.includes(x)&&!['last_seen_at','updated_at'].includes(x))
  // 並べ替えの列がない表(古い版の作りの違い)は、全部の列で並べる
  const o=ord.split(',').every(x=>cs.includes(x))?ord:use.join(',')
  out[t]=(await c.query('select '+use.map(x=>'"'+x+'"').join(',')+' from '+t+' order by '+o)).rows.map(r=>JSON.stringify(r))
 }
 await c.end();return {rows:out,cols:have}}
const sql=async(q,a)=>{const c=new Client(DB);await c.connect();try{return (await c.query(q,a)).rows}finally{await c.end()}}
;(async()=>{
 // 1) 古い版(本番と同じ)で遊んだ形を作る
 let o=await serve(OLD,8811),acc=[]
 for(let i=0;i<3;i++){const r=await o.api('/api/register',null,{picks:{}});assert.equal(r.status,200,'古い版で登録');acc.push(r.body.token)}
 for(const t of acc){assert.equal((await o.api('/api/me',t)).status,200);assert.equal((await o.api('/api/wallet',t)).status,200)}
 const cat=(await o.api('/api/catalog')).body,items=(cat.items||cat).map?.(x=>x.id||x)||[]
 // 残高は補充の線より上にしておく(補充で数字が動かないように)。賞金・払い戻し・参加費の記録も1件ずつ
 const ids=(await sql("select id,public_id from players order by id")).map(r=>r.id)
 const bal=[123456,9876543,250000]
 for(let i=0;i<3;i++){await sql("update wallets set chips=$2 where player_id=$1",[ids[i],bal[i]]);await sql("insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,$2,$3,'prize',$4,'ev-old')",[ids[i],5000,bal[i],'prize:ev-old:'+i])}
 await sql("insert into tourney_settlements(event,pool,entries) values('ev-old',15000,3)")
 // 参加費を払ったまま始まらなかった大会(前の版のまま止まった形)。新しい版の最初の起動で1回だけ戻る
 await sql("insert into wallet_transactions(player_id,amount,balance,kind,ref,event,created_at) values($1,-20000,$2,'entry','entry:ev-orphan',' ev-orphan',now()-interval '1 hour')".replace("' ev-orphan'","'ev-orphan'"),[ids[2],bal[2]-20000]);bal[2]-=20000;await sql("update wallets set chips=$2 where player_id=$1",[ids[2],bal[2]])
 // 持ち物を1つ足し、装備を変え、アバターを変える(古い版の普通の操作で)
 const me0=(await o.api('/api/me',acc[0])).body
 const extra=items.find(x=>!me0.inventory.includes(x))
 if(extra){await sql("insert into inventory_transactions(player_id,item_id,kind,source_key,note) values($1,$2,'grant','test:old','移行の試験')",[ids[0],extra]);await sql("insert into user_inventory(player_id,item_id,source_key) values($1,$2,'test:old')",[ids[0],extra])}
 const av=await o.api('/api/avatar',acc[1],{settings:{...(await o.api('/api/me',acc[1])).body.avatar}});assert.ok(av.status<500)
 const code=(await o.api('/api/transfer',acc[2],{})).body.code;assert.ok(code,'引き継ぎコード')
 const before=await snap(),meOld=[];for(const t of acc)meOld.push((await o.api('/api/me',t)).body)
 await o.kill()
 // 2) 新しい版で開く。古い表の中身は1行も変わらない(足されるのは新しい表と列だけ)
 let n=await serve(NEW,8812)
 const after=await snap(before.cols)
 // 遊ぶ人の記録は1行も変わらない。アイテムの一覧・BOT・運営の設定は、起動のたびに新しい版の中身へそろうので、古い物が消えていないかだけ見る
 const SHARED=['cosmetic_items','season_rewards','admin_settings','bot_profiles','bot_equipment'],GROW=['wallet_transactions','tourney_settlements','wallets']
 for(const t in before.rows){if(SHARED.includes(t)){const k=OLDTABLES[t].split(',')[0],key=r=>JSON.parse(r)[k],now=new Set(after.rows[t].map(key));for(const r of before.rows[t])assert.ok(now.has(key(r)),t+' から '+key(r)+' が消えた')}else if(GROW.includes(t)){if(t==='wallets')continue;const now=new Set(after.rows[t]);for(const r of before.rows[t])assert.ok(now.has(r),t+' の前の行が変わった '+r)}else assert.deepEqual(after.rows[t],before.rows[t],t+' が変わった')}
 for(let i=0;i<3;i++){
  const me=(await n.api('/api/me',acc[i])).body,w=(await n.api('/api/wallet',acc[i])).body
  // 新しい版では、その日はじめて開くと「ログインの5万」が1回だけ入る。それ以外で残高は動かない
  const add=await sql("select kind,amount,ref from wallet_transactions where player_id=$1 and id>(select max(id) from wallet_transactions where ref like 'prize:ev-old:%' or ref='entry:ev-orphan')",[ids[i]])
  // 新しい版で入るのは、ログインの5万(1日1回)と、止まった大会の参加費の払い戻し(1回だけ)だけ
  assert.ok(add.every(x=>x.kind==='login'||(x.kind==='refund'&&i===2&&Number(x.amount)===20000)),'ほかの入金 '+JSON.stringify(add));assert.ok(add.filter(x=>x.kind==='login').length<=1);assert.equal(add.filter(x=>x.kind==='refund').length,i===2?1:0,'払い戻しは1回')
  assert.equal(w.chips,bal[i]+add.reduce((a,x)=>a+Number(x.amount),0),'残高 '+i)
  for(const x of meOld[i].inventory)assert.ok(me.inventory.includes(x),'持ち物 '+x)
  assert.deepEqual(me.equipment,meOld[i].equipment,'装備 '+i);assert.deepEqual(me.avatar,meOld[i].avatar,'アバター '+i)
 }
 const r=await n.api('/api/redeem',null,{code});assert.equal(r.status,200,'古い版で出した引き継ぎコードが新しい版で使える');assert.ok(r.body.token.startsWith(acc[2].split('.')[0]))
 // 会員番号は、作った順に1から
 assert.deepEqual((await sql("select member_no from players order by id")).map(x=>Number(x.member_no)),[1,2,3])
 // 3) 新しい版で、パスと毎日の課題を進めた形を作る(作り物の買い物の記録も1件)
 const sv=(await n.api('/api/season',acc[0]));assert.equal(sv.status,200,'パスの画面')
 const sid=(await sql("select to_char(now() at time zone 'Asia/Tokyo','YYYY-MM') s"))[0].s
 await sql("insert into season_players(season_id,player_id) values($1,$2) on conflict do nothing",[sid,ids[0]])
 await sql("insert into season_clears(season_id,player_id,mission,source) values($1,$2,'test-1','answer'),($1,$2,'test-2','hands')",[sid,ids[0]])
 await sql("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,purchased_at,price) values('test-tx-1','apple','Sandbox',$1,'test.season',$2,now(),480)",[ids[1],sid])
 await sql("insert into daily_progress(player_id,day,hands,won,mode,last) values($1,'2026-12-26',3,true,false,'h1')",[ids[2]])
 await sql("insert into tickets(player_id,rarity,source) values($1,'RARE','login:2026-12:1')",[ids[0]])
 await sql("insert into tourney_entries(event,player_id) values('ev-free-1',$1)",[ids[1]])
 assert.deepEqual((await sql("select name from schema_migrations where name in ('006_tickets','007_tourney_entries') order by name")).map(x=>x.name),['006_tickets','007_tourney_entries'])
 const newRows=async()=>JSON.stringify(await sql("select (select json_agg(x order by mission) from season_clears x) a,(select json_agg(y) from purchases y) b,(select json_agg(z) from daily_progress z) c,(select json_agg(json_build_object('p',player_id,'s',source)) from tickets) d,(select json_agg(json_build_object('e',event,'p',player_id)) from tourney_entries) e"))
 const keep=await newRows(),wNew=[];for(const t of acc)wNew.push((await n.api('/api/wallet',t)).body.chips)
 await n.kill()
 // 4) 元へ戻す: 古い版をそのまま同じDBで開けるか(新しい表と列は古い版から見えないだけで、邪魔にならない)
 o=await serve(OLD,8813)
 for(let i=0;i<3;i++){const w=(await o.api('/api/wallet',acc[i])).body;assert.equal(w.chips,wNew[i],'戻したあとの残高 '+i);assert.equal((await o.api('/api/me',acc[i])).status,200)}
 await o.kill()
 // 5) もう一度新しい版へ。新しい版で増えた記録も残っている
 n=await serve(NEW,8814)
 assert.equal(await newRows(),keep,'パス・買い物・毎日の課題の記録');for(let i=0;i<3;i++)assert.equal((await n.api('/api/wallet',acc[i])).body.chips,wNew[i])
 await n.kill()
 console.log('PASS migrateflow',JSON.stringify({tables:Object.keys(before.rows).length,rows:Object.values(before.rows).reduce((a,b)=>a+b.length,0),chips:wNew}))
})().catch(e=>{console.error('FAIL migrateflow',e.message.slice(0,1500));process.exit(1)})
