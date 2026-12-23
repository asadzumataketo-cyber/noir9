const {chromium}=require('playwright'),WS=require('ws'),assert=require('assert/strict')
const wait=n=>new Promise(r=>setTimeout(r,n))
const host=process.env.NOIR_HOST||'127.0.0.1:8790'
async function client(msg={cmd:'quick'}){
 let c=new WS('ws://'+host+'/play',{origin:'http://'+host})
 c.on('open',()=>c.send(JSON.stringify(msg)))
 c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else c.s=d})
 while(!c.s)await wait(30);return c
}
;(async()=>{
// 既定は Edge。別のChromiumは NOIR_CHROME に実行ファイルのパス。GPUのない環境では NOIR_WAIT(ミリ秒)で待ち時間を延ばす。
let b=await chromium.launch(process.env.NOIR_CHROME?{executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}:{channel:'msedge',args:['--enable-unsafe-swiftshader']})
try{
let p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
p.on('pageerror',e=>console.log('ERR',e.message));p.setDefaultTimeout(Number(process.env.NOIR_WAIT||15000))
await p.goto('http://'+host+'/')
let shot=async name=>p.screenshot({path:'work/'+name+'.png'})
await wait(1600);await shot('home');await p.setViewportSize({width:667,height:375});await shot('small');await p.setViewportSize({width:844,height:390});await p.click('#solo');await p.waitForSelector('#hand .card',{state:'attached'});await wait(1700);await shot('soloWide');await p.click('#menu');await p.click('#lite');await p.click('#lite');await p.click('#close');await p.click('#raise');await p.click('#all');await p.click('#confirm');await p.waitForSelector('#next');await p.click('#friends');await p.waitForSelector('#home');await p.click('#demo');await wait(1000);await shot('royal')
for(let i=0;i<10;i++)await p.locator('#options button').nth(i).click()
await p.click('#back');await p.click('#quick');await p.waitForSelector('#game')
let a=[];for(let i=0;i<9;i++)a.push(await client())
assert.equal(a[0].s.seats.length,9);assert.notEqual(a[8].s.id,a[0].s.id)
let last=a.pop();last.send(JSON.stringify({cmd:'leave'}))
await wait(13000)
console.log(a[0].s.phase,a[0].s.turn,a[0].s.seats.length)
assert.equal(a[0].s.phase,'play')
for(let c of a)assert.equal(c.s.seats.filter(x=>x.cards).length,1)
let first=a[0],token=first.token;first.close();await wait(350)
a[0]=await client({cmd:'resume',token});assert.equal(a[0].s.me,first.s.me)
await shot('nine')
for(let j=0;j<50&&a[0].s.phase==='play';j++){
 let v=a[0].s,c=a.find(o=>o.s.me===v.turn)
 if(c)c.send(JSON.stringify({cmd:v.board.length&&v.turn===1?'raise':'call',n:1980,no:v.no,seq:v.seq}))
 else {await wait(1150);await shot('myTurn');await p.click('#call')}
 await wait(200)
 if(v.board.length===0&&a[0].s.board.length){await wait(950);await shot('flop9')}
}
assert.equal(a[0].s.phase,'end');assert.equal(a[0].s.seats.reduce((t,p)=>t+p.cash,0),18000)
await wait(1200);await shot('end9')
await p.click('#history');await shot('history')
for(let c of a)c.send(JSON.stringify({cmd:'leave'}))
await p.click('#close');await p.click('#menu');await p.click('#exit')
await p.click('#create');await p.waitForSelector('#game');await p.click('#invite')
let key=(await p.innerText('#share')).split('#')[1]
let q=await client({cmd:'join',id:key});assert(q.s.priv&&q.s.seats.length===2);q.send(JSON.stringify({cmd:'leave'}));await p.click('#exit')
console.log('PASS')
}finally{await b.close();process.exitCode=0}
})().then(()=>process.exit(0)).catch(e=>{console.log(e.message);process.exit(1)})



