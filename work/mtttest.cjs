// 複数卓トーナメントの通信試験(ブラウザ不要)。tourtest.cjs と同じく、時計を速めたサーバーに対して実行する:
//   NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.004 PORT=8793 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8793 node work/mtttest.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host})
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else if(d.rail){c.rail=d.rail;c.s=null}else{c.s=d;c.rail=null}})
 for(let i=0;!c.s&&!c.err&&!c.rail&&i<300;i++)await wait(30);return c
}
const send=(c,o)=>c.readyState===1&&c.send(JSON.stringify(o))
;(async()=>{
 let a=[await client({cmd:'tourney',preset:'turbo',size:6})],code=a[0].s.t.code
 for(let i=0;i<13;i++)a.push(await client({cmd:'join',id:code}))
 assert.equal(a[13].s.t.entries,14);assert(a.every(c=>c.s.t.code===code))
 assert.equal(new Set(a.map(c=>c.s.id)).size,3) // 受付中は6人ずつの卓に座る
 send(a[0],{cmd:'start'});await wait(600)
 let ids=new Set(a.map(c=>c.s.id));assert.equal(ids.size,3);assert.equal(a[0].s.t.tables,3)
 let sizes=[...ids].map(id=>a.filter(c=>c.s.id===id).length).sort();assert.deepEqual(sizes,[4,5,5]) // 均等に卓割り
 for(let c of a)assert(c.s.seats.every(x=>x.seat<6))
 // レイトレジスト
 let late=await client({cmd:'join',id:code});assert(late.s?.t.started,'late registration');assert.equal(late.s.t.entries,15);a.push(late)
 let seen={moved:0,h4h:0,ft:0,maxTables:3,minTables:3,rail:0,reentered:0,race:0},reentry=null
 for(let step=0;step<40000;step++){
  let live=a.filter(c=>c.s||c.rail);if(a.some(c=>c.s?.t.over||c.rail?.over))break
  for(let c of a){
   if(c.rail){seen.rail++;if(c.rail.canReenter&&!reentry){reentry=c;send(c,{cmd:'reenter'})}continue}
   let v=c.s;if(!v)continue
   if(v.t.moved!=null)seen.moved++;if(v.t.h4h)seen.h4h++;if(v.t.ft)seen.ft++;if(v.t.race)seen.race++
   seen.maxTables=Math.max(seen.maxTables,v.t.tables);seen.minTables=Math.min(seen.minTables,v.t.tables)
   if(v.phase==='play')assert(v.seats.filter(x=>!x.out).length<=6)
   if(v.limits&&v.turn===v.me){let r=Math.random(),{can,max,min}=v.limits;send(c,r<.25?{cmd:'fold',no:v.no,seq:v.seq}:can&&r<.5?{cmd:'raise',n:r<.42?max:min,no:v.no,seq:v.seq}:{cmd:'call',no:v.no,seq:v.seq})}
  }
  await wait(25)
 }
 if(reentry){await wait(300);seen.reentered=1}
 let fin=a.map(c=>c.s?.t||c.rail).find(t=>t?.over),places=fin.places
 let entries=(a.find(c=>c.s?.t.over)?.s.t.entries)??fin.entries
 assert(fin.over,'finished');assert.equal(places.length,entries,'everyone placed');assert.equal(places.filter(p=>p.place===1).length,1)
 let win=a.find(c=>c.s?.t.over&&c.s.seats.find(x=>x.seat===c.s.me&&x.out===1))
 if(win)assert.equal(win.s.seats.find(x=>x.seat===win.s.me).cash,win.s.t.field.total)
 assert(seen.ft>0,'final table');assert(seen.minTables===1)
 // 途中参加の締め切り後は入れない
 let after=await client({cmd:'join',id:code});assert.match(after.err||'',/始まって/)
 console.log('mtt PASS',JSON.stringify({entries,...seen,places:places.slice(0,4).map(p=>p.place+':'+p.name).join(' ')}))
 for(let c of a)send(c,{cmd:'leave'})
 process.exit(0)
})().catch(e=>{console.log('FAIL',e.stack);process.exit(1)})
