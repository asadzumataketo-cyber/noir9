// 大会の一覧・詳細・待つ画面・ルーレット・運営メニューの確認撮影(スマホ横)。サーバーは中で起動し、時計を金曜の夜に合わせる。
//   NOIR_TEST_DB=postgres://.../noirtest NOIR_CHROME=/path/chromium node work/lobbyshot.cjs [出力フォルダ]
const {chromium}=require('playwright'),{Client}=require('pg'),fs=require('fs'),os=require('os'),path=require('path'),{serve,wait,until,fund}=require('./testserver.cjs')
const out=process.argv[2]||'lobbyshots',FRI=Date.parse('2027-01-01T21:10:00+09:00');fs.mkdirSync(out,{recursive:true})
const shift=path.join(os.tmpdir(),'noir-shift.cjs'),off=FRI-Date.now()
fs.writeFileSync(shift,"const r=Date.now.bind(Date);Date.now=()=>r()+("+off+")")
;(async()=>{
 let db=new Client(process.env.NOIR_TEST_DB);await db.connect();await db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{})
 let sv=await serve({env:{DATABASE_URL:process.env.NOIR_TEST_DB,RENDER:'1',NODE_OPTIONS:'--require '+shift}}),{api,client,host}=sv
 let reg=async(n)=>{let t=(await api('/api/register',null,{picks:{}})).token;await api('/api/wallet',t);if(n)await fund(t,n);return t}
 await until(async()=>(await sv.get('/tournaments')).body.list.length,20000)
 let seat=async(id,n,chips)=>{for(let i=0;i<n;i++){let c=await client({cmd:'join',id,auth:await reg(chips)});if(c.err)throw new Error(id+' '+c.err)}}
 await seat('3x500000',3,5e6);await seat('3x500000',1,5e6);await seat('3x200000',2,1e6);await seat('5x200000',3,1e6);await seat('5x500000',1,1e6)
 let me=await reg(1.35e6);await db.query('update players set is_admin=true where public_id=$1',[me.split('.')[0]])
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']})
 let p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(60000)
 await p.addInitScript(([o,t])=>{const r=Date.now.bind(Date);Date.now=()=>r()+o;localStorage.noirQuality='low';localStorage.noirToken=t},[off,me])
 let shot=async n=>{await wait(500);await p.screenshot({path:out+'/'+n+'.png'});console.log(n)}
 let scroll=()=>p.evaluate(()=>{modal.scrollTop=9999}),tap=x=>p.evaluate(x=>document.querySelector(x).click(),x)
 await p.goto('http://'+host+'/');await wait(3000);await tap('#tour');await p.waitForSelector('.tcell');await wait(800);await shot('1-一覧');await scroll();await shot('2-一覧の下')
 await tap('.tcell[data-code="5x500000"]');await p.waitForSelector('.tabs');await shot('3-詳細');await tap('[data-tab=prize]');await p.waitForSelector('.otab');await shot('4-賞金と確率');await tap('#tback');await p.waitForSelector('.tcell')
 await tap('.tcell[data-code="9x500000"]');await p.waitForSelector('.tabs');await tap('[data-tab=prize]');await p.waitForSelector('.otab');await shot('5-9人卓の賞金と確率');await tap('#tback');await p.waitForSelector('.tcell')
 await tap('#close');await tap('#tour');await p.waitForSelector('#tadmin:not([hidden])');await tap('#tadmin');await p.waitForSelector('[data-row]');await shot('6-運営メニュー')
 await tap('[data-row="5x500000"]');await p.waitForSelector('#fok');await shot('7-開く曜日と時間');await tap('#close');await tap('#tour');await p.waitForSelector('.tcell')
 await tap('.tcell[data-code="5x500000"]');await p.waitForSelector('#tjoin');await tap('#tjoin');await p.waitForSelector('#game:not([hidden])');await wait(6000);await shot('8-席がそろうのを待つ画面')
 await seat('5x500000',3,1e6);await p.waitForSelector('#spin');await p.screenshot({path:out+'/9-本物の流れでルーレット.png'});await p.waitForSelector('#spin',{state:'detached'});await wait(4000);await shot('10-ルーレットのあと')
 await tap('#invite');await shot('11-卓情報')
 console.log(errs.join(' | ')||'画面のエラーなし');await b.close();await sv.kill();await db.end();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
