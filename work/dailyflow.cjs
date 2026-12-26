// 毎日の課題の通信試験: BOT卓で遊ぶと3つ終わり、チップが1回だけ入る。友達の卓でも回数は数える。アカウントのない人、お試し用の動きも見る。
//   NOIR_TEST_DB=postgres://.../空の試験用DB node work/dailyflow.cjs
const assert=require('assert/strict'),{serve,wait,send,until}=require('./testserver.cjs'),fast={NOIR_PACE:'0.02',NOIR_OFFICIAL:'off'}
const auto=c=>{let v=c.s;if(v?.limits&&v.turn===v.me)send(c,{cmd:'call',no:v.no,seq:v.seq});if(v&&!v.t&&v.seats.find(p=>p.seat===v.me)?.cash===0)send(c,{cmd:'buy'})}
const day=(sv,t)=>sv.api('/api/daily',t),have=async(sv,t)=>(await day(sv,t)).tasks.map(x=>x.have)
const watch=c=>{c.got=[];c.on('message',x=>{let d=JSON.parse(x);if(d.daily)c.got.push(...d.daily.got.map(g=>g.title))});return c}
async function run(sv,token,chips){
 let c=watch(await sv.client({cmd:'botmatch',auth:token}));await until(()=>{auto(c);return c.got.length===3},80000,'BOT卓で3つ終わる');assert.deepEqual(await have(sv,token),[5,1,1]);assert.equal(new Set(c.got).size,3);if(chips)assert.equal(await chips(),310000);let no=c.s.no;await until(()=>{auto(c);return c.s.no>=no+2},30000);if(chips)assert.equal(await chips(),310000,'2回は入らない');assert.equal(c.got.length,3);send(c,{cmd:'leave'})
}
;(async()=>{
 let jobs=[]
 jobs.push((async()=>{let sv=await serve({env:{...fast,DATABASE_URL:'',NOIR_S1:'trial'}}),t='trial.'+'a'.repeat(48),v=await day(sv,t);assert(v.on&&v.me&&v.trial);await run(sv,t);await sv.kill()
  sv=await serve({env:{...fast,DATABASE_URL:'',NOIR_S1:''}});assert.equal((await day(sv,t)).on,false);await sv.kill()})())
 if(process.env.NOIR_TEST_DB)jobs.push((async()=>{
  let sv=await serve({env:{...fast,DATABASE_URL:process.env.NOIR_TEST_DB,RENDER:'1'}}),reg=()=>until(async()=>(await sv.api('/api/register',null,{picks:{}})).token),a=await reg(),b=await reg(),v=await day(sv,null);assert.equal(v.me,false);assert.equal(v.tasks.length,3);assert.equal(v.login,50000)
  await until(async()=>(await day(sv,a)).me);assert.equal((await sv.api('/api/wallet',a)).chips,250000)
  // 友達の卓: 回数と勝ちは数え、「大会かBOT卓」は数えない。見ているだけ(時間切れ)の人は数えない
  let x=await sv.client({cmd:'create',auth:b}),y=await sv.client({cmd:'join',id:x.s.id});await until(()=>{auto(x);auto(y);return x.s.no>=4},40000);let q=await have(sv,b);assert(q[0]>=2&&q[2]===0,q.join());send(x,{cmd:'leave'});send(y,{cmd:'leave'})
  await run(sv,a,async()=>(await sv.api('/api/wallet',a)).chips);await sv.kill()})())
 await Promise.all(jobs);console.log('PASS dailyflow');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
