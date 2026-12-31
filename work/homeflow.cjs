// ホームと毎日のボーナスの通し試験(本物のブラウザ): 残高の「+5万」、赤い丸、受け取る、通信切れ、日付の変わり目、二重に入らないこと、申請の丸、ラウンジで撮った自分の姿。
//   NOIR_TEST_DB=postgres://.../空の試験用DB NOIR_CHROME=chromium の場所 node work/homeflow.cjs [画面を撮るフォルダ]
const assert=require('assert/strict'),{chromium}=require('playwright'),fs=require('fs'),{Client}=require('pg'),{serve,wait,until}=require('./testserver.cjs'),out=process.argv[2]
;(async()=>{
 const DB=process.env.NOIR_TEST_DB,sv=await serve({env:{DATABASE_URL:DB,RENDER:'1',NOIR_S1:'trial',NOIR_OFFICIAL:'off'}}),reg=picks=>until(async()=>(await sv.api('/api/register',null,{picks})).token,15000)
 const cat=(await sv.api('/api/catalog')),t=await reg({avatar:cat.starters.avatar[1],outfit:cat.starters.outfit[1]}),o=await reg({}),db=new Client(DB);await db.connect()
 const id=(await db.query('select id from players where public_id=$1',[t.split('.')[0]])).rows[0].id,tx=async()=>(await db.query("select count(*)::int n,sum(amount)::int s from wallet_transactions where player_id=$1",[id])).rows[0]
 const b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']})
 const open=async(tok,w=844,h=390)=>{const c=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,isMobile:true,hasTouch:true}),p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.setDefaultTimeout(40000);await p.addInitScript(t=>{localStorage.noirBooted='1';localStorage.noirQuality='low';if(t&&!localStorage.noirToken)localStorage.noirToken=t},tok);await p.goto('http://'+sv.host+'/');await p.waitForFunction(()=>!document.querySelector('#home.booting')&&!document.getElementById('daily').hidden);await wait(700);return p}
 const see=p=>p.evaluate(()=>{const d=x=>{const e=document.querySelector(x);return e.hidden?0:+e.textContent};return {name:mename.textContent,chips:mechips.textContent,plus:meplus.hidden?'':meplus.textContent,daily:d('#daily .dot'),ticket:d('#ticket .dot'),social:d('#socdot'),fig:mefig.getAttribute('src'),ok:mefig.naturalWidth>0}})
 const shot=async(p,n)=>{if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/'+n+'.png'})}}
 // 1. 開いた時: チップはもう入っている。画面では「20万 +5万」と、赤い丸1つ
 let p=await open(t),v=await see(p);assert.deepEqual([v.chips,v.plus,v.daily,v.social],['20万','+5万',1,0]);assert(/^art\/home\/me\/\w+-[\w-]+\.webp$/.test(v.fig)&&v.ok,v.fig);let first=await tx();assert.equal(first.s,250000);await shot(p,'1-ホーム')
 // 2. 通信が切れた時: 消えず、もう一度押せる
 await p.evaluate(()=>daily.click());await p.waitForSelector('#dget');await shot(p,'2-ボーナス');await p.route('**/api/daily/open',r=>r.abort());await p.evaluate(()=>dget.click());await p.waitForFunction(()=>/もう一度押して/.test(dmsg.textContent)&&!dget.disabled);assert.deepEqual(await tx(),first)
 // サーバーには届いたのに、返事だけ切れた時
 await p.unroute('**/api/daily/open');await p.route('**/api/daily/open',async r=>{await r.fetch();await r.abort()});await p.evaluate(()=>dget.click());await p.waitForFunction(()=>!dget.disabled);await p.unroute('**/api/daily/open')
 // 3. もう一度押すと受け取れて、1つに合わさる。丸が消える。お金の記録は増えない
 await p.evaluate(()=>dget.click());await p.waitForFunction(()=>!document.getElementById('dget'));await wait(1000);v=await see(p);assert.deepEqual([v.chips,v.plus,v.daily],['25万','',0]);assert.deepEqual(await tx(),first);await shot(p,'3-受け取ったあと')
 // 4. 開き直しても、別の端末でも、受け取り済み
 await p.reload();await wait(1800);v=await see(p);assert.deepEqual([v.chips,v.plus,v.daily],['25万','',0]);let q=await open(t);v=await see(q);assert.equal(v.daily,0);assert.deepEqual(await tx(),first);assert.deepEqual(q.errs,[]);await q.context().close()
 // 5. 日付が変わった時: きのうの画面から押しても、今日の分が残る
 await db.query("update daily_opened set day='2020-01-01' where player_id=$1",[id]);await p.reload();await wait(1500);await p.evaluate(()=>daily.click());await p.waitForSelector('#dget');await p.route('**/api/daily/open',r=>r.continue({postData:JSON.stringify({day:'2020-01-01'})}));await p.evaluate(()=>dget.click());await p.waitForFunction(()=>/日付が変わりました/.test(dmsg.textContent));assert(await p.$('#dget'));assert.equal((await see(p)).daily,1);await p.unroute('**/api/daily/open');await p.evaluate(()=>dget.click());await p.waitForFunction(()=>!document.getElementById('dget'));assert.deepEqual(await tx(),first)
 // 6. フレンドの申請が届いたら、交流に丸。返事をしたら消える
 const me=await sv.api('/api/profile/me',t);assert(!(await sv.api('/api/social/request',o,{tag:me.me.tag})).error);await p.reload();await wait(1800);assert.equal((await see(p)).social,1);const from=(await sv.api('/api/profile/me',t)).friends.find(x=>x.kind==='received');await sv.api('/api/social/accept',t,{tag:from.tag});await p.reload();await wait(1800);assert.equal((await see(p)).social,0)
 // 7. 仮面と衣装だけの人は、用意した細かい絵のまま(iPhoneの3倍の画面でも引き伸ばさない)。ラウンジを開いても撮らない
 v=await see(p);assert(/art\/home\/me\//.test(v.fig)&&v.ok,v.fig);assert(await p.evaluate(()=>mefig.naturalHeight>=1320),'絵が小さい');await p.goto('http://'+sv.host+'/lounge');await wait(6000);assert.equal(await p.evaluate(async()=>(await indexedDB.databases()).some(d=>d.name==='noir-me')?new Promise(r=>{const q=indexedDB.open('noir-me');q.onsuccess=()=>{const g=q.result.transaction('p').objectStore('p').get('me');g.onsuccess=()=>{q.result.close();r(!!g.result)}}}):false),false)
 // 衣装の色を替えた人は、絵にない姿なので、ラウンジを開くと1枚撮り、ホームはその絵になる
 await db.query('insert into user_avatar_settings(player_id,settings) values($1,$2) on conflict(player_id) do update set settings=user_avatar_settings.settings||$2',[id,{dye:3}])
 await p.goto('http://'+sv.host+'/lounge');await until(()=>p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('noir-me');q.onsuccess=()=>{try{const g=q.result.transaction('p').objectStore('p').get('me');g.onsuccess=()=>{q.result.close();r(g.result?.blob?.size||0)}}catch{q.result.close();r(0)}};q.onupgradeneeded=()=>q.result.createObjectStore('p');q.onerror=()=>r(0)})),25000,'姿を撮る');await p.goto('http://'+sv.host+'/');await wait(2200);v=await see(p);assert(v.fig.startsWith('blob:')&&v.ok,v.fig);await shot(p,'4-撮った姿のホーム');assert.deepEqual(p.errs,[])
 // 8. アカウントがない人
 let g=await open('');v=await see(g);assert.deepEqual([v.name,v.chips,v.plus,v.daily,v.ticket,v.social],['ゲスト','2,000','',0,0,0]);await g.evaluate(()=>daily.click());await g.waitForSelector('#dacc');assert.equal(await g.$('#dget'),null);await shot(g,'5-アカウントなし');assert.deepEqual(g.errs,[])
 console.log('PASS homeflow');await b.close();await db.end();await sv.kill();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
