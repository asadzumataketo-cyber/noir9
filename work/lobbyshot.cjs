// 大会の一覧・詳細・待っている画面・運営メニューの確認撮影(スマホ横)。サーバーは中で起動し、時計を金曜の夜に合わせる。
//   NOIR_TEST_DB=postgres://.../noirtest NOIR_CHROME=/path/chromium node work/lobbyshot.cjs [出力フォルダ]
const {chromium}=require('playwright'),{Client}=require('pg'),fs=require('fs'),os=require('os'),path=require('path'),{serve,wait,until}=require('./testserver.cjs')
const out=process.argv[2]||'lobbyshots',FRI=Date.parse('2027-01-01T20:59:50+09:00');fs.mkdirSync(out,{recursive:true})
const shift=path.join(os.tmpdir(),'noir-shift.cjs'),off=path.join(os.tmpdir(),'noir-shift.txt'),t0=Date.now(),setOff=ms=>fs.writeFileSync(off,String(ms))
fs.writeFileSync(shift,"const f=require('fs'),r=Date.now.bind(Date);let o=0;const g=()=>{try{o=+f.readFileSync("+JSON.stringify(off)+",'utf8')||o}catch{}};g();setInterval(g,200).unref();Date.now=()=>r()+o")
;(async()=>{
 let base=FRI-t0;setOff(base)
 let db=new Client(process.env.NOIR_TEST_DB);await db.connect();await db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{})
 let sv=await serve({env:{DATABASE_URL:process.env.NOIR_TEST_DB,NODE_OPTIONS:'--require '+shift}}),{api,client,host}=sv
 let list=async()=>(await sv.get('/tournaments')).body.list,reg=async()=>(await api('/api/register',null,{picks:{}})).token
 let daily=await until(async()=>(await list())[0],20000);for(let i=0;i<5;i++)await client({cmd:'join',id:daily.code})
 await until(async()=>(await list())[0].status==='late',20000,'デイリーが始まる')
 base+=33*60000;setOff(base)   // 21時33分ごろ: デイリーは進行中、金曜ナイトは受付中
 let fri=await until(async()=>(await list()).find(e=>e.name==='金曜ナイト'),20000);for(let i=0;i<6;i++)await client({cmd:'join',id:fri.code,auth:await reg()})
 let me=await reg();await db.query('update players set is_admin=true where public_id=$1',[me.split('.')[0]])
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']})
 let p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(60000)
 await p.addInitScript(([o,t])=>{const r=Date.now.bind(Date);Date.now=()=>r()+o;localStorage.noirQuality='low';if(t)localStorage.noirToken=t},[base,me])
 let shot=async n=>{await wait(500);await p.screenshot({path:out+'/'+n+'.png'});console.log(n)}
 await p.goto('http://'+host+'/');await wait(3000);await p.evaluate(()=>document.getElementById('tour').click());await p.waitForSelector('.trow');await wait(600);await shot('1-一覧')
 let scroll=()=>p.evaluate(()=>{for(let e of [modal,document.getElementById('tlist')])if(e)e.scrollTop=9999}),tap=x=>p.evaluate(x=>document.querySelector(x).click(),x)
 await scroll();await shot('2-一覧の下')
 await tap('.trow[data-code="'+fri.code+'"]');await p.waitForSelector('.tabs');await shot('3-詳細')
 await scroll();await shot('4-詳細の下');await tap('[data-tab=places]');await wait(500);await shot('5-賞金')
 await tap('#tback');await p.waitForSelector('.tsoon');await tap('.tsoon~.trow');await p.waitForSelector('.tabs');await shot('6-これからの回')
 await tap('#tback');await p.waitForSelector('.trow');await tap('#tmake');await shot('7-友達戦とAI練習')
 await tap('#close');await tap('#tour');await p.waitForSelector('#tadmin:not([hidden])');await tap('#tadmin');await p.waitForSelector('.tnext');await shot('8-運営メニュー');await scroll();await shot('9-運営メニューの下')
 await tap('[data-row="1"]');await p.waitForSelector('#fok');await shot('10-予定を変える')
 await tap('#fno');await tap('#tadd');await p.waitForSelector('#fday');await shot('11-特別な大会')
 await tap('#close');await tap('#tour');await p.waitForSelector('.trow');await tap('.trow[data-code="'+fri.code+'"]');await p.waitForSelector('#tjoin');await tap('#tjoin');await p.waitForSelector('#game:not([hidden])');await wait(6000);await shot('12-開始を待つ画面')
 console.log(errs.join(' | ')||'画面のエラーなし');await b.close();await sv.kill();await db.end();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
