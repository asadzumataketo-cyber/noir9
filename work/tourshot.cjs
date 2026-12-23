// トーナメント画面の確認撮影。node work/tourshot.cjs [出力フォルダ]  (NOIR_HOST、NOIR_CHROME は wide.cjs と同じ)
const {chromium}=require('playwright'),WS=require('ws'),fs=require('fs')
const host=process.env.NOIR_HOST||'127.0.0.1:8790',out=process.argv[2]||'tourshots',wait=n=>new Promise(r=>setTimeout(r,n))
fs.mkdirSync(out,{recursive:true})
async function client(msg){let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.on('open',()=>c.send(JSON.stringify(msg)));c.on('message',x=>{let d=JSON.parse(x);if(!d.token&&!d.error)c.s=d});while(!c.s)await wait(30);return c}
;(async()=>{
 let b=await chromium.launch(process.env.NOIR_CHROME?{executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}:{channel:'msedge'})
 let p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),errs=globalThis.ERRS=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(120000)
 await p.goto('http://'+host+'/');await wait(1500)
 await p.click('#tour');await wait(500);await p.screenshot({path:out+'/1-lobby-dialog.png'})
 if(process.env.NOIR_SIZE==='6')await p.click('#tsize');await p.click('#t-turbo');await p.waitForSelector('#game:not([hidden])');await wait(4000)
 let id=(await p.innerText('#mode'));let code=await p.evaluate(()=>location.hash)
 // 招待コードはページの卓情報から取る
 await p.click('#invite');let key=(await p.innerText('#share')).split('#')[1];await p.click('#close')
 let bots=[];for(let i=0;i<Number(process.env.NOIR_BOTS||5);i++)bots.push(await client({cmd:'join',id:key}))
 await wait(2500);await p.screenshot({path:out+'/2-before-start.png'})
 await p.click('#next');await wait(20000)
 // 自分以外はコールかチェックで進める
 let run=true;(async()=>{while(run){for(let c of bots){let v=c.s;if(v?.limits&&v.turn===v.me)c.send(JSON.stringify({cmd:'call',no:v.no,seq:v.seq}))}await wait(300)}})()
 await p.waitForSelector('#actions:not([hidden])');await wait(1500);await p.screenshot({path:out+'/3-play-minibar.png'})
 await p.click('#tbar');await wait(800);await p.screenshot({path:out+'/4-clock.png'});await p.click('#close')
 // NOIR_RACE=1 のときは、カラーアップ(レベル10)のチップレース画面まで進めて撮る(NOIR_CLOCK_SCALE で時計を速めたサーバーで使う)
 if(process.env.NOIR_RACE){let auto=true;(async()=>{while(auto){try{if(await p.isVisible('#actions:not([hidden]) #call'))await p.click('#call',{timeout:2000})}catch{}await wait(500)}})()
  await p.waitForFunction(()=>document.querySelector('dialog[open] #racelist'),null,{timeout:240000,polling:100}).catch(async e=>{console.log('state',await p.innerText('#blinds'),await p.innerText('#tbar'),await p.innerText('#status'));throw e});auto=false;await p.screenshot({path:out+'/5-chip-race.png'});await p.click('#close');await p.click('#tbar');await wait(600);await p.screenshot({path:out+'/6-clock-after-race.png'});await p.click('#close')}
 run=false;for(let c of bots)c.send(JSON.stringify({cmd:'leave'}))
 await b.close();console.log(errs.length?'ERR '+errs.join(' / '):'shots saved to '+out);process.exit(errs.length?1:0)
})().catch(e=>{console.log('FAIL',e.message,globalThis.ERRS||'');process.exit(1)})
