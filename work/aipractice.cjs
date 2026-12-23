// AIと練習(段階5)の通信試験。時計とAIの思考を速めたサーバーに対して実行する:
//   NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.004 PORT=8793 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8793 node work/aipractice.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host})
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else if(d.rail){c.rail=d.rail;c.s=null}else{c.s=d;c.rail=null}})
 for(let i=0;!c.s&&!c.err&&!c.rail&&i<300;i++)await wait(30);return c
}
const send=(c,o)=>c.readyState===1&&c.send(JSON.stringify(o))
async function play(humans,limit=600000){
 let t0=Date.now(),guides=0,turns=0
 while(Date.now()-t0<limit){
  if(humans.some(c=>c.s?.t.over||c.rail?.over))break
  for(let c of humans){let v=c.s;if(!v?.limits||v.turn!==v.me)continue
   turns++;if(v.t.guide){guides++;let g=v.t.guide;assert(g.eq>=0&&g.eq<=1&&g.need>=0&&g.need<=1&&g.bf>0&&g.action)}
   let r=Math.random();send(c,r<.3?{cmd:'fold',no:v.no,seq:v.seq}:{cmd:'call',no:v.no,seq:v.seq});c.s={...v,limits:null}}
  await wait(30)
 }
 return {guides,turns,ms:Date.now()-t0}
}
;(async()=>{
 // 1. 1人+AI 8人の1卓。目安が出て、最後まで進み、全員に順位が付く
 let me=await client({cmd:'tourney',preset:'turbo',size:9,ai:8})
 assert.equal(me.s.t.entries,9);assert.equal(me.s.seats.filter(x=>x.ai).length,8);assert(me.s.seats.every(x=>x.online))
 send(me,{cmd:'start'});await wait(500)
 let r1=await play([me]);let t=(me.s?.t||me.rail);assert(t.over,'practice finished');assert.equal(t.places.length,9)
 assert(r1.guides>0&&r1.guides===r1.turns,'guide on every own turn '+JSON.stringify(r1))
 send(me,{cmd:'leave'})
 // 2. 友達2人+AI 5人: 目安は出ない(対人戦)
 let a=await client({cmd:'tourney',preset:'turbo',size:9,ai:5}),b=await client({cmd:'join',id:a.s.t.code})
 assert.equal(a.s.t.entries,7);send(a,{cmd:'start'});await wait(500)
 let r2=await play([a,b]);assert.equal(r2.guides,0);assert((a.s?.t||a.rail).over)
 send(a,{cmd:'leave'});send(b,{cmd:'leave'})
 // 3. 1人+AI 17人の複数卓(9人卓×2)。ファイナルテーブルまで進んで終わる
 let m=await client({cmd:'tourney',preset:'turbo',size:9,ai:17})
 send(m,{cmd:'start'});await wait(500);assert.equal(m.s.t.tables,2)
 let r3=await play([m]);let t3=m.s?.t||m.rail;assert(t3.over);assert.equal(t3.places.length,18)
 send(m,{cmd:'leave'})
 console.log('ai practice PASS',JSON.stringify({one:r1,friends:r2,mtt:r3}))
 process.exit(0)
})().catch(e=>{console.log('FAIL',e.stack);process.exit(1)})
