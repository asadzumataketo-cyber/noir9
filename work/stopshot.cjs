// 「人を止める・戻す」と、止まった人が見る画面の確認撮影(スマホ横)。画面の操作だけで、止める → 本人の画面 → 戻す、まで通す。
//   NOIR_TEST_DB=postgres://.../空の試験用DB NOIR_CHROME=/path/chromium node work/stopshot.cjs [出力フォルダ]
const assert=require('assert/strict'),{chromium}=require('playwright'),{Client}=require('pg'),fs=require('fs'),{serve,wait,until}=require('./testserver.cjs')
const out=process.argv[2]||'stopshots',DB=process.env.NOIR_TEST_DB;fs.mkdirSync(out,{recursive:true})
;(async()=>{
 let sv=await serve({env:{DATABASE_URL:DB,RENDER:'1'}}),db=new Client(DB);await db.connect()
 let reg=async name=>{let t=await until(async()=>(await sv.api('/api/register',null,{picks:{}})).token,20000);await sv.api('/api/wallet',t);await sv.api('/api/profile/me',t);let id=(await db.query('update players set display_name=$2 where public_id=$1 returning id',[t.split('.')[0],name])).rows[0].id;return {t,id}}
 let boss=await reg('うんえい見本'),man=await reg('見本のAさん');await db.query('update players set is_admin=true where id=$1',[boss.id])
 for(let [ev,n,pl] of [['SAMPLE01',300000,1],['SAMPLE02',0,3]]){
  await db.query("insert into admin_settings(key,value) values($1,$2)",['tourney:'+ev,JSON.stringify({state:'done',free:true,size:3,places:[{place:pl,pid:man.id,name:'見本のAさん'},{place:pl===1?3:1,name:'見本のBさん'},{place:2,name:'見本のCさん'}].sort((a,b)=>a.place-b.place)})])
  await db.query("insert into tourney_entries(event,kind,player_id) values($1,'k1',$2)",[ev,man.id])
  if(n){await db.query('update wallets set chips=chips+$2 where player_id=$1',[man.id,n]);await db.query("insert into wallet_transactions(player_id,amount,balance,kind,ref,event) select $1,$2,chips,'prize','t:'||$3||':prize:1',$3 from wallets where player_id=$1",[man.id,n,ev])}}
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}),errs=[]
 let open=async(who,path='/')=>{let x=await b.newContext({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),p=await x.newPage();p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(50000);await p.addInitScript(t=>{localStorage.noirQuality='low';if(t&&!sessionStorage.once){localStorage.noirToken=t;sessionStorage.once=1}},who.t);await p.goto('http://'+sv.host+path);return p}
 let shot=async(p,n)=>{await wait(500);await p.screenshot({path:out+'/'+n+'.png'});console.log(n)},tap=(p,x)=>p.evaluate(x=>document.querySelector(x).click(),x),has=(p,t)=>p.waitForFunction(t=>document.querySelector('dialog[open]')?.textContent.includes(t),t)
 let p=await open(boss);await wait(2500);await tap(p,'#tour');await p.waitForFunction(()=>document.querySelector('#tadmin')&&!document.querySelector('#tadmin').hidden);await tap(p,'#tadmin');await p.waitForSelector('#tstop');await tap(p,'#tstop');await p.waitForSelector('#sq')
 await p.fill('#sq','見本');await tap(p,'#sgo');await p.waitForSelector('[data-man]');await shot(p,'1-人を探す');await tap(p,'[data-man]');await p.waitForSelector('#sact');await shot(p,'2-1人分の記録')
 await tap(p,'[data-void]');await p.waitForSelector('#swhy');assert.equal(await p.$eval('#sok',x=>x.disabled),true);await p.fill('#swhy','仲間どうしで勝たせ合い');await shot(p,'3-賞金を取り消す');await tap(p,'#sok');await has(p,'取り消し済み')
 await tap(p,'#sact');await p.waitForSelector('#swhy');await p.fill('#swhy','大会で仲間どうしの勝たせ合いが確かめられたため');await shot(p,'4-止める');await tap(p,'#sok');await has(p,'停止中');await shot(p,'5-止めたあと')
 let h=await open(man);await has(h,'アカウントが止まっています');await shot(h,'6-本人のホーム')
 let l=await open(man,'/lounge');await has(l,'アカウントが止まっています');await shot(l,'7-本人のラウンジ');await tap(l,'#bye');await has(l,'すべて消して');await tap(l,'#x');await has(l,'アカウントが止まっています');assert.equal(await l.evaluate(()=>localStorage.noirToken),man.t,'合言葉は端末に残る')
 let se=await open(man,'/season');await se.waitForFunction(()=>/運営が止めています/.test(document.body.innerText)||/シーズンはありません/.test(document.body.innerText)).catch(()=>console.log('シーズンの画面の文を確かめられない'));await shot(se,'8-本人のシーズン')
 await tap(p,'#sact');await p.waitForSelector('#swhy');await p.fill('#swhy','確かめ直したら間違いだった');await tap(p,'#sok');await has(p,'このアカウントを止める');await tap(p,'[data-void]');await p.waitForSelector('#swhy');await p.fill('#swhy','間違いだったため');await tap(p,'#sok');await has(p,'取り消したあと、戻した');await shot(p,'9-戻したあと')
 await h.reload();await wait(3000);assert(!await h.evaluate(()=>document.querySelector('dialog[open]')?.textContent.includes('止まっています')),'戻すと出ない')
 console.log(errs.length?'画面のエラー '+errs.join('\n'):'画面のエラーなし');await b.close();await sv.kill();await db.end();process.exit(errs.length?1:0)
})().catch(e=>{console.error(e);process.exit(1)})
