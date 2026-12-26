// 1卓トーナメントの通信試験(ブラウザ不要)。別ターミナルで次のように起動してから実行する:
//   NOIR_PACE=0.05 NOIR_CLOCK_SCALE=0.0005 PORT=8793 node outputs/NOIR9/server.cjs
//   NOIR_HOST=127.0.0.1:8793 node work/tourtest.cjs
const WS=require('ws'),assert=require('assert/strict')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n))
async function client(msg){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.log=[]
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error)c.err=d.error;else{c.s=d;c.log.push(d)}})
 for(let i=0;!c.s&&!c.err&&i<200;i++)await wait(30);return c
}
const send=(c,o)=>c.send(JSON.stringify(o))
;(async()=>{
 let a=[await client({cmd:'tourney',preset:'turbo'})]
 assert(a[0].s.t&&!a[0].s.t.started&&a[0].s.t.host);assert.equal(a[0].s.seats[0].cash,20000)
 for(let i=0;i<4;i++)a.push(await client({cmd:'join',id:a[0].s.id}))
 assert.equal(a[4].s.t.host,false)
 send(a[1],{cmd:'start'});await wait(400);assert.equal(a[0].s.t.started,false) // 主催者以外は開始できない
 send(a[0],{cmd:'start'});await wait(400);assert(a[0].s.t.started);assert.equal(a[0].s.t.field.entries,5)
 // 開始直後はレイトレジストで参加できる(初期点はそのまま)
 let late=await client({cmd:'join',id:a[0].s.id});assert(late.s?.t.started,'late registration');assert.equal(late.s.t.entries,6);assert.equal(late.s.t.field.total,120000)   // 座った瞬間に配り終わっていることがあるので、本人の持ち点ではなく全体の量で確かめる
 a.push(late)
 // 1人は途中で回線を切って戻る、1人は退席する(席は残り、ブラインドを払い続ける)
 let levels=new Set(),antes=0,checks=0,races=new Set(),dealt=0,dealtNo=0
 for(let step=0;step<20000&&!a[0].s.t.over;step++){
  if(step===40){let tok=a[2].token;a[2].close();await wait(300);a[2]=await client({cmd:'resume',token:tok});assert(a[2].s.t.started)}
  if(step===80)send(a[3],{cmd:'leave'})
  for(let c of a){let v=c.s;if(!v||c.readyState!==1)continue
   if(v.t.level)levels.add(v.t.level)
   if(v.phase==='play'&&v.no!==dealtNo&&c===a[0]){dealtNo=v.no;dealt=Math.max(dealt,v.t.level||0)}
   if(v.t.race){races.add(v.t.race.level);assert(v.seats.every(p=>p.cash%v.t.race.to===0))}
   if(v.logs.some(l=>l.includes('ANTE')))antes++
   if(v.phase==='play'){let total=v.seats.reduce((t,p)=>t+p.cash,0)+v.pot;assert.equal(total,v.t.field.total,'chips');checks++}
   if(v.limits&&v.turn===v.me){let r=Math.random(),{can,max,min}=v.limits;send(c,r<.2?{cmd:'fold',no:v.no,seq:v.seq}:can&&r<.55?{cmd:'raise',n:r<.4?max:min,no:v.no,seq:v.seq}:{cmd:'call',no:v.no,seq:v.seq})}
  }
  await wait(40)
 }
 let t=a[0].s.t
 assert(t.over,'tournament finished');assert.equal(t.places.length,t.entries);assert.equal(t.places[0].place,1)
 assert(t.places.every(p=>p.place>=1&&p.place<=t.entries))
 let after=await client({cmd:'join',id:a[0].s.t.code});assert.match(after.err||'',/始まって/) // 締め切り後は参加できない
 assert(levels.size>=2,'blinds rose: '+[...levels]);assert(antes>0,'ante posted')
 let win=a[0].s.seats.find(p=>p.name===t.places[0].name);assert.equal(win.cash,t.field.total)
 if(dealt>=12)assert(races.size>0,'chip race after level 10')
 // 既存の招待卓とクイック参加は従来どおり(2,000点・トーナメント情報なし)
 let q=await client({cmd:'quick'});assert.equal(q.s.t,null);assert.equal(q.s.seats.find(p=>p.seat===q.s.me).cash,2000)
 let inv=await client({cmd:'create'});assert(inv.s.priv&&inv.s.t===null)
 console.log('tournament PASS',{races:[...races].join(','),levels:[...levels].join(','),places:t.places.map(p=>p.place+':'+p.name).join(' '),checks})
 for(let c of [...a,q,inv])try{send(c,{cmd:'leave'})}catch{}
 process.exit(0)
})().catch(e=>{console.log('FAIL',e.message);process.exit(1)})
