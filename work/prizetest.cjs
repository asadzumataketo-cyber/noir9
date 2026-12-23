// 参加費(保有チップ)と賞金の通信試験。試験用の空のDBにつないだサーバーで実行する(本番のDBには向けないこと):
//   DATABASE_URL=postgres://.../noirtest NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.0005 PORT=8794 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8794 node work/prizetest.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
const api=async(p,token,body)=>{let r=await fetch('http://'+host+p,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Forwarded-For':'10.9.'+Math.floor(Math.random()*250)+'.'+Math.floor(Math.random()*250),...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});return r.json()}
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.log=[]
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else if(d.notice)c.notice=d.notice;else if(d.rail)c.rail=d.rail;else{c.s=d;c.log.push(d)}})
 for(let i=0;!c.s&&!c.err&&i<300;i++)await wait(30);return c
}
const send=(c,o)=>c.send(JSON.stringify(o))
;(async()=>{
 // ラウンジで作るのと同じゲスト登録。初期の保有チップは 10,000(試験では呼び出しごとに送り元を変えて、回数の制限にかからないようにする)
 let acc=[];for(let i=0;i<4;i++)acc.push((await api('/api/register',null,{picks:{}})).token)
 for(let t of acc)assert.equal((await api('/api/wallet',t)).chips,10000)
 let bal=async i=>(await api('/api/wallet',acc[i])).chips
 // 参加費 1,000 の公開トーナメント
 let a=await client({cmd:'tourney',preset:'hyper',pub:true,buyIn:1000,auth:acc[0]});assert(!a.err,a.err)
 assert.equal(a.s.t.buyIn,1000);assert.equal(await bal(0),9000)
 let code=a.s.t.code
 // アカウントのない人は参加できない。同じアカウントの2席目も不可
 let g=await client({cmd:'join',id:code});assert(g.err&&/アカウント/.test(g.err))
 let dup=await client({cmd:'join',id:code,auth:acc[0]});assert(dup.err&&/すでに/.test(dup.err))
 // AI練習と招待トーナメントは参加費なし
 let p=await client({cmd:'tourney',preset:'hyper',pub:true,ai:3,buyIn:1000,auth:acc[3]});assert.equal(p.s.t.buyIn,0);send(p,{cmd:'leave'})
 let b=await client({cmd:'join',id:code,auth:acc[1]}),c=await client({cmd:'join',id:code,auth:acc[2]})
 assert.equal(await bal(1),9000);assert.equal(await bal(2),9000)
 let l=(await (await fetch('http://'+host+'/tournaments')).json()).list.find(x=>x.code===code);assert.equal(l.pool,3000)
 // 開始前に抜けると参加費が戻る
 send(c,{cmd:'leave'});await wait(500);assert.equal(await bal(2),10000)
 c=await client({cmd:'join',id:code,auth:acc[2]});assert.equal(await bal(2),9000)
 // 残高不足: 5,000 の大会を2つで残り0。3つ目の前に1日1回の補充で 2,000 になるが、5,000 には足りない
 let x1=await client({cmd:'tourney',preset:'deep',pub:true,buyIn:5000,auth:acc[3]});assert(!x1.err)
 let x2=await client({cmd:'tourney',preset:'standard',pub:true,buyIn:5000,auth:acc[3]});assert(!x2.err,x2.err)
 let x3=await client({cmd:'tourney',preset:'turbo',pub:true,buyIn:5000,auth:acc[3]});assert(x3.err&&/足りません/.test(x3.err),x3.err)
 assert.equal(await bal(3),2000)
 send(x1,{cmd:'leave'});send(x2,{cmd:'leave'});await wait(800);assert.equal(await bal(3),12000)
 // 3人で開始し、最後まで遊ぶ(コールかチェック)
 send(a,{cmd:'start'})
 let cs=[a,b,c],end=Date.now()+180000
 while(Date.now()<end&&!a.s?.t?.over){for(let k of cs){let v=k.s;if(v?.limits&&v.turn===v.me)send(k,{cmd:'call',no:v.no,seq:v.seq})}await wait(120)}
 assert(a.s.t.over,'終わる')
 await wait(1500)
 let first=a.s.t.places.find(x=>x.place===1);assert.equal(first.prize,3000)
 let w=[await bal(0),await bal(1),await bal(2)];assert.equal(w.reduce((s,x)=>s+x,0),30000,'合計は変わらない(手数料なし)')
 assert(w.includes(12000),'優勝は参加費の総額 3,000 を受け取る')
 console.log('prizetest ok',w.join(','),'code='+code)
 // 再起動の試験用: 参加費を払ったまま開始前の大会を残す
 let o=await client({cmd:'tourney',preset:'deep',pub:true,buyIn:2000,auth:acc[3]});assert(!o.err);assert.equal(await bal(3),10000)
 console.log('ORPHAN '+acc[3])
 process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
