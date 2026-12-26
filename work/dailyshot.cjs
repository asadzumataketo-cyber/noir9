// 今日のチップの撮影(スマホ横)。NOIR_TEST_DB と NOIR_CHROME が要る: node work/dailyshot.cjs 出力フォルダ
const {chromium}=require('playwright'),fs=require('fs'),{Client}=require('pg'),{serve,wait,send,until}=require('./testserver.cjs'),out=process.argv[2]||'dailyshots';fs.mkdirSync(out,{recursive:true})
;(async()=>{
 let sv=await serve({env:{DATABASE_URL:process.env.NOIR_TEST_DB,RENDER:'1',NOIR_S1:'trial'}}),t=await until(async()=>(await sv.api('/api/register',null,{picks:{}})).token,15000),db=new Client(process.env.NOIR_TEST_DB);await db.connect();await sv.api('/api/daily',t)
 let id=(await db.query('select id from players where public_id=$1',[t.split('.')[0]])).rows[0].id,day=new Date(Date.now()+9*3600e3).toISOString().slice(0,10),set=(h,w,m)=>db.query('insert into daily_progress(player_id,day,hands,won,mode,last) values($1,$2,$3,$4,$5,$6) on conflict(player_id) do update set hands=$3,won=$4,mode=$5,last=$6',[id,day,h,w,m,'x'])
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}),p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(60000)
 await p.addInitScript(t=>{localStorage.noirQuality='low';if(t)localStorage.noirToken=t;else localStorage.clear()},t);await set(3,true,false)
 let shot=async n=>{await wait(500);await p.screenshot({path:out+'/'+n+'.png'});console.log(n)},tap=x=>p.evaluate(x=>document.querySelector(x).click(),x)
 await p.goto('http://'+sv.host+'/');await p.waitForSelector('#daily:not([hidden])',{state:'attached'});await p.evaluate(()=>document.getElementById('boot')?.click());await wait(7000);await shot('1-ホーム');await tap('#daily');await p.waitForSelector('.dtask');await shot('2-今日のチップ')
 await tap('#close');await tap('#tour');await p.waitForSelector('#tdaily:not([hidden])');await wait(600);await shot('3-大会の一覧から');await set(5,true,true);await tap('#tdaily');await p.waitForSelector('#dback');await shot('4-3つ終わった')
 await tap('#close');await set(4,true,true);await tap('#botmatch');await p.waitForSelector('#game:not([hidden])')
 // 自分の番は必ず降りる。1回終わると5回目になり、次の対戦が配られた時に帯が出る
 let end=Date.now()+100000;while(Date.now()<end&&!await p.$('#lvup.show')){await p.evaluate(()=>{let f=document.getElementById('fold');if(!document.getElementById('actions').hidden)f.click()});await wait(150)}
 await wait(500);await p.screenshot({path:out+'/5-卓での知らせ.png'});console.log(await p.evaluate(()=>document.getElementById('lvup')?.textContent),errs.join('|')||'画面のエラーなし');await b.close();await db.end();await sv.kill();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
