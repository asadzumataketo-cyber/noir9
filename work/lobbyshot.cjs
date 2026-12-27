// k2 と k6 の基準額は撮影用(ふだんは空)。
// 大会の一覧・詳細・決まり・待つ画面・ルーレット・運営メニューの確認撮影(スマホ横)。サーバーは中で起動し、時計を金曜の夜に合わせる。
//   NOIR_TEST_DB=postgres://.../noirtest NOIR_CHROME=/path/chromium node work/lobbyshot.cjs [出力フォルダ]
const assert=require('assert/strict')
const {chromium}=require('playwright'),{Client}=require('pg'),fs=require('fs'),os=require('os'),path=require('path'),{serve,wait,until}=require('./testserver.cjs')
const out=process.argv[2]||'lobbyshots',FRI=Date.parse('2027-01-01T21:10:00+09:00');fs.mkdirSync(out,{recursive:true})
const RULES=/VERSION='([^']+)'/.exec(fs.readFileSync(__dirname+'/tourrules.mjs','utf8'))[1],BASE=[3e5,6e5,null,null,5e5,1e6,1e7,9e5]
const shift=path.join(os.tmpdir(),'noir-shift.cjs'),off=FRI-Date.now()
fs.writeFileSync(shift,"const r=Date.now.bind(Date);Date.now=()=>r()+("+off+")")
;(async()=>{
 let db=new Client(process.env.NOIR_TEST_DB);await db.connect();await db.query("delete from admin_settings where key like 'tourney%'").catch(()=>{})
 let sv=await serve({env:{DATABASE_URL:process.env.NOIR_TEST_DB,RENDER:'1',NOIR_OFFICIAL_ASK:process.env.SHOT_ASK||'none',NODE_OPTIONS:'--require '+shift}}),{api,client,host}=sv
 let reg=async()=>{let t=await until(async()=>(await api('/api/register',null,{picks:{}})).token,20000);await api('/api/wallet',t);return t}
 let me=await reg();await db.query('update players set is_admin=true where public_id=$1',[me.split('.')[0]])
 let op=b=>api('/api/tourneys',me,b),plan=await until(async()=>{let v=await op();return v.rows&&v},20000),put=b=>until(async()=>!(await op(b)).error,20000)
 if(!process.env.SHOT_ASK)for(let [i,r] of plan.rows.entries())await put({op:'row',row:{...r,base:BASE[i]}});if(!process.env.SHOT_ASK)await put({op:'limit',limit:3})
 if(!process.env.SHOT_ASK)await until(async()=>(await sv.get('/tournaments')).body.list.length,20000)
 let seat=async(id,n)=>{for(let i=0;i<n;i++){let c=await client({cmd:'join',id,rules:RULES,adult:true,auth:await reg()});if(c.err)throw new Error(id+' '+c.err)}}
 if(!process.env.SHOT_ASK){await seat('k2',3);await wait(1500);await seat('k2',1);await seat('k1',2);await seat('k5',3);await seat('k6',1)}
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']})
 let p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(60000)
 await p.addInitScript(([o,t])=>{const r=Date.now.bind(Date);Date.now=()=>r()+o;localStorage.noirQuality='low';localStorage.noirToken=t},[off,me])
 let shot=async n=>{await wait(500);await p.screenshot({path:out+'/'+n+'.png'});console.log(n)}
 let scroll=()=>p.evaluate(()=>{modal.scrollTop=9999}),tap=x=>p.evaluate(x=>document.querySelector(x).click(),x)
 await p.goto('http://'+host+'/');await wait(3000);await tap('#tour')
 if(process.env.SHOT_ASK){await p.waitForSelector('.tnone');await wait(800);await shot('0-今の一覧(準備中)');await tap('#tadmin');await p.waitForSelector('[data-row]');await shot('0b-今の運営メニュー');await b.close();await sv.kill();process.exit(0)}   // SHOT_ASK=real: 決まりが未定の、今の既定の画面だけ撮る
 await p.waitForSelector('.tcell');await wait(800);await shot('1-一覧');await scroll();await shot('2-一覧の下')
 await tap('.tcell[data-code="k6"]');await p.waitForSelector('.tabs');await shot('3-詳細');await tap('[data-tab=prize]');await p.waitForSelector('.otab');await shot('4-賞金と確率');await tap('[data-tab=rules]');await p.waitForSelector('.trules');await shot('4b-決まり');await tap('#tback');await p.waitForSelector('.tcell')
 await tap('.tcell[data-code="k7"]');await p.waitForSelector('.tabs');await tap('[data-tab=prize]');await p.waitForSelector('.otab');await shot('5-9人卓の賞金と確率');await tap('#tback');await p.waitForSelector('.tcell')
 await tap('#close');await tap('#tour');await p.waitForSelector('#tadmin:not([hidden])');await tap('#tadmin');await p.waitForSelector('[data-row]');await shot('6-運営メニュー')
 await tap('[data-row="k6"]');await p.waitForSelector('#fok');await shot('7-基準額と時間');await tap('#fno');await p.waitForSelector('#tpre');await tap('#tpre');await p.waitForSelector('.trules');await shot('7b-決まりと要確認');await scroll();await shot('7c-決まりの下');await tap('#close');await tap('#tour');await p.waitForSelector('.tcell')
 await tap('.tcell[data-code="k6"]');await p.waitForSelector('#tjoin');await tap('#tjoin');await p.waitForSelector('#tgo');await shot('8a-参加する前の決まり');await scroll();assert.equal(await p.$eval('#tgo',b=>b.disabled),true,'押すまで参加できない');await tap('.tage');assert.equal(await p.$eval('#tgo',b=>b.disabled),false);await shot('8b-決まりの下');await tap('#tgo');await p.waitForSelector('#game:not([hidden])');await wait(6000);await shot('8-席がそろうのを待つ画面')
 await seat('k6',3);await p.waitForSelector('#spin');await p.screenshot({path:out+'/9-本物の流れでルーレット.png'});await p.waitForSelector('#spin',{state:'detached'});await wait(4000);await shot('10-ルーレットのあと')
 await tap('#invite');await shot('11-卓情報')
 console.log(errs.join(' | ')||'画面のエラーなし');await b.close();await sv.kill();await db.end();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
