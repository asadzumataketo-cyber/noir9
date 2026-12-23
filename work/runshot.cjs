// 段階3の確認撮影(ブラウザのみ、サーバーの通信は固定状態に差し替え)。node work/runshot.cjs <URL> [出力フォルダ]
// オールイン → 手札公開 → ターン → 最後の1枚をゆっくりめくる(逆転の目がある場面)→ 決着、と設定画面。
const {chromium}=require('playwright'),fs=require('fs')
const url=process.argv[2]||'http://127.0.0.1:8790/',out=process.argv[3]||'runshots',wait=n=>new Promise(r=>setTimeout(r,n))
fs.mkdirSync(out,{recursive:true})
const seat=(i,o)=>({seat:i,name:['リゲル','ゼノ','ベガ'][i],cash:0,online:true,active:true,bet:0,fold:false,label:'',won:0,rank:null,cards:null,out:0,...o})
// フロップでオールイン。自分(A♠A♦)対 ゼノ(5♥6♥、ハートのフラッシュドロー)。ハートが落ちれば逆転。
const play={id:'NOIRTEST',priv:true,no:7,ms:20000,phase:'play',turn:-1,button:1,board:['2♥','9♥','K♣'],pot:4000,logs:[],pots:[],seq:12,me:0,limits:null,t:null,
 seats:[seat(0,{cards:['A♠','A♦'],label:'ALL IN'}),seat(1,{label:'ALL IN'}),seat(2,{cash:2000,fold:true,label:'FOLD'})]}
const end={...play,phase:'end',ms:8000,board:['2♥','9♥','K♣','J♠','4♥'],seq:13,pots:[{size:4000,winners:['ゼノ'],refund:false}],
 seats:[seat(0,{cards:['A♠','A♦'],label:'ALL IN',rank:'ワンペア'}),seat(1,{cards:['5♥','6♥'],label:'ALL IN',cash:4000,won:4000,rank:'フラッシュ'}),seat(2,{cash:2000,fold:true,label:'FOLD'})]}
;(async()=>{
 let b=await chromium.launch(process.env.NOIR_CHROME?{executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}:{channel:'msedge'})
 let p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(120000)
 let sock;await p.routeWebSocket(/\/play$/,ws=>{sock=ws;ws.onMessage(()=>{ws.send(JSON.stringify({token:'fixture'}));ws.send(JSON.stringify(play))})})
 await p.goto(url);await p.evaluate(()=>{localStorage.noirLite='0';localStorage.removeItem('noirFx')});await p.reload();await wait(2500)
 await p.click('#quick');await p.waitForSelector('#game:not([hidden])');await wait(6000)
 sock.send(JSON.stringify(end));T0=Date.now()
 for(let [ms,name] of [[350,'1-hands-shown'],[1550,'2-turn'],[2000,'3-river-start'],[2700,'4-river-peel'],[5600,'5-result']]){let t0=Date.now();await wait(Math.max(0,ms-(Date.now()-T0)));await p.screenshot({path:out+'/'+name+'.png'})}
 await p.click('#menu');await wait(400);await p.screenshot({path:out+'/6-settings.png'})
 await b.close();console.log(errs.length?'ERR '+errs.join(' / '):'shots saved to '+out);process.exit(errs.length?1:0)
})().catch(e=>{console.log('FAIL',e.message);process.exit(1)})
var T0=0
