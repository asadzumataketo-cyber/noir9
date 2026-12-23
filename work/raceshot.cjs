// チップレースの結果画面の確認撮影(通信は固定状態に差し替え)。node work/raceshot.cjs <URL> [出力フォルダ]
const {chromium}=require('playwright'),fs=require('fs')
const url=process.argv[2]||'http://127.0.0.1:8790/',out=process.argv[3]||'raceshots',wait=n=>new Promise(r=>setTimeout(r,n))
fs.mkdirSync(out,{recursive:true})
const names=['リゲル','ゼノ','ベガ','ノヴァ','シリウス']
const seat=(i,o)=>({seat:i,name:names[i],cash:0,online:true,active:true,bet:0,fold:false,label:'',won:0,rank:null,cards:null,out:0,...o})
const T={preset:'turbo',name:'ターボ',stack:20000,started:true,over:false,host:true,places:[],level:9,sb:800,bb:1600,ante:1600,next:{level:10,sb:1000,bb:2000,ante:2000,chip:500},msLeft:90000,msToBreak:null,onBreak:false,paused:false,chip:100,colorUp:500,field:{left:5,entries:5,total:100000,avg:20000,avgBB:12.5},rank:2,out:0,race:null}
const cash=[24300,18800,31200,9400,16300]
const end={id:'NOIRTEST',priv:true,no:20,ms:7000,phase:'end',turn:-1,button:2,board:['3♣','8♦','Q♠','5♥','J♣'],pot:4800,logs:[],seq:30,me:0,limits:null,pots:[{size:4800,winners:['ゼノ'],refund:false}],t:T,seats:cash.map((c,i)=>seat(i,{cash:c,fold:i>1,cards:i<2?[['A♣','9♦'],['Q♦','T♣']][i]:null,won:i===1?4800:0}))}
const race={...end,ms:7000,t:{...T,level:10,sb:1000,bb:2000,ante:2000,next:{level:11,sb:1500,bb:3000,ante:3000,chip:500},chip:500,colorUp:0,field:{...T.field,total:100000,avgBB:10},
 race:{level:10,from:100,to:500,rows:[{name:'リゲル',cards:['K♠','4♦','9♣'],odd:300,won:500,saved:false},{name:'ゼノ',cards:['7♥','J♦','2♣'],odd:300,won:500,saved:false},{name:'ベガ',cards:['5♠','Q♥'],odd:200,won:0,saved:false},{name:'ノヴァ',cards:['8♠','3♥','T♦','6♣'],odd:400,won:500,saved:false},{name:'シリウス',cards:['A♦','2♠','6♥'],odd:300,won:0,saved:false}]}},
 seats:[24500,19300,31000,9500,16000].map((c,i)=>seat(i,{cash:c,active:false}))}
;(async()=>{
 let b=await chromium.launch(process.env.NOIR_CHROME?{executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}:{channel:'msedge'})
 let p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(60000)
 let sock;await p.routeWebSocket(/\/play$/,ws=>{sock=ws;ws.onMessage(()=>{ws.send(JSON.stringify({token:'fixture'}));ws.send(JSON.stringify(end))})})
 await p.goto(url);await wait(2500);await p.click('#quick');await p.waitForSelector('#game:not([hidden])');await wait(4000)
 await p.click('#tbar');await wait(600);await p.screenshot({path:out+'/1-clock-colorup-notice.png'});await p.click('#close')
 sock.send(JSON.stringify(race));await p.waitForSelector('dialog[open] #racelist',{timeout:20000});await wait(500);await p.screenshot({path:out+'/2-chip-race.png'})
 await b.close();console.log(errs.length?'ERR '+errs.join(' / '):'shots saved to '+out);process.exit(errs.length?1:0)
})().catch(e=>{console.log('FAIL',e.message);process.exit(1)})
