// 参加費と賞金の画面の確認撮影。試験用DBにつないだサーバーで: NOIR_HOST=… NOIR_CHROME=… node work/feeshot.cjs [出力フォルダ]
const {chromium}=require('playwright'),WS=require('ws');const host=process.env.NOIR_HOST||'127.0.0.1:8790',wait=n=>new Promise(r=>setTimeout(r,n)),out=process.argv[2]||'feeshots'
require('fs').mkdirSync(out,{recursive:true})
const reg=async()=>(await (await fetch('http://'+host+'/api/register',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'10.7.'+Math.floor(Math.random()*250)+'.3'},body:'{}'})).json()).token
async function client(msg){let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.on('open',()=>c.send(JSON.stringify(msg)));c.on('message',x=>{let d=JSON.parse(x);if(!d.token&&!d.error)c.s=d});while(!c.s)await wait(30);return c}
;(async()=>{
 let t1=await reg(),t2=await reg(),me=await reg()
 let a=await client({cmd:'tourney',preset:'standard',pub:true,buyIn:1000,auth:t1});await client({cmd:'join',id:a.s.t.code,auth:t2})
 await client({cmd:'tourney',preset:'turbo',pub:true,auth:t2})
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--in-process-gpu']})
 let p=await b.newPage({viewport:{width:844,height:390}});p.setDefaultTimeout(120000)
 await p.goto('http://'+host+'/');await p.evaluate(t=>localStorage.noirToken=t,me);await p.reload();await wait(2000)
 await p.click('#tour');await p.waitForSelector('.trow');await wait(800);await p.screenshot({path:out+'/1-一覧(参加費).png'})
 await p.click('.trow[data-code="'+a.s.t.code+'"]');await p.waitForSelector('.tabs');await wait(300);await p.screenshot({path:out+'/2-詳細(参加費).png'})
 await p.click('[data-tab=places]');await wait(500);await p.screenshot({path:out+'/3-賞金の配分.png'})
 await p.click('#tback');await p.waitForSelector('#tmake');await p.click('#tmake');await p.click('#tfee');await p.click('#tfee');await wait(800);await p.screenshot({path:out+'/4-作成(参加費).png'})
 await b.close();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
