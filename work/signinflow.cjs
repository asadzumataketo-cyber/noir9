// 登録の画面を、本物のブラウザで最後まで動かす試験と撮影。Apple・Google・メールは作り物(account/fakes.mjs)。
//   先に NOIR_SERVER=https://example.invalid node work/pack.cjs で出力を作る
//   NOIR_TEST_DB=postgres://…/空の試験用DB NOIR_CHROME=/path/chromium node work/signinflow.cjs [出力フォルダ]
const assert=require('assert/strict'),{chromium}=require('playwright'),fs=require('fs'),path=require('path'),{createServer}=require('http')
if(!process.env.NOIR_TEST_DB){console.log('NOIR_TEST_DB がないので省略');process.exit(0)}
const out=process.argv[2],TYPE={'.webp':'image/webp','.png':'image/png','.glb':'model/gltf-binary','.woff2':'font/woff2','.mp3':'audio/mpeg','.webmanifest':'application/json','.js':'text/javascript','.html':'text/html; charset=utf-8'}
const wait=n=>new Promise(r=>setTimeout(r,n))
;(async()=>{
 const [{Store},{Shop},{Stops},{createApi},{loadCatalog},{fakes,WEB}]=await Promise.all(['store/store','shop/shop','stops','api','cosmetics/load','account/fakes'].map(x=>import('./'+x+'.mjs')))
 const cat=loadCatalog(path.join(__dirname,'assets/cosmetics/manifests')),st=new Store(process.env.NOIR_TEST_DB,cat);await st.init()
 const F=fakes(st),shop=new Shop({store:st,book:null,ids:F.ids}),stops=new Stops({store:st});let keys=true
 const plain=new Shop({store:st,book:null}),api=createApi({store:st,shop,stops,catalog:cat,allowOrigin:()=>true}),bare=createApi({store:st,shop:plain,stops,catalog:cat,allowOrigin:()=>true}),root=path.join(__dirname,'../outputs')
 // /app/ の下は、アプリ版の中身(window.NOIR_SERVER 入り)
 const sv=createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.startsWith('/api/')){Object.defineProperty(q.socket,'remoteAddress',{configurable:true,value:'t'+(calls++/40|0)});return (keys?api:bare)(q,r,p)}   // 何台もの端末が1つの送り元に見えて、回数の制限にかからないように
  let f=p.startsWith('/app/')?path.join(root,'app-web',p.slice(5)):path.join(root,'NOIR9',p==='/'?'Lobby.html':p==='/lounge'?'Lounge.html':p);if(!f.startsWith(root)||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);return r.end()}
  r.writeHead(200,{'Content-Type':TYPE[path.extname(f)]||'application/octet-stream','Referrer-Policy':'no-referrer'});r.end(fs.readFileSync(f))})
 await new Promise(r=>sv.listen(0,'127.0.0.1',r));const host='http://127.0.0.1:'+sv.address().port
 const b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}),errs=[]
 let sub='g1',calls=0,deny=false,asked=0
 const open=async({look,...o}={})=>{const x=await b.newContext({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',...o}),p=await x.newPage();p.setDefaultTimeout(15000);await p.addInitScript(()=>{localStorage.noirQuality='low'});if(!look||!out)await x.route('**/*.glb',r=>r.abort());   // 人物の3Dは撮る時だけ読む(この試験の環境では描くのが遅い)
  p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept())
  // Google の画面の代わり: 頼まれた値を確かめて、1回限りのコードを付けて戻す
  await x.route('https://accounts.google.com/**',async r=>{asked++;const q=new URL(r.request().url()).searchParams;assert.equal(q.get('client_id'),WEB);assert.equal(q.get('scope'),'openid');assert.equal(q.get('response_type'),'code');assert.equal(q.get('code_challenge_method'),'S256');assert.equal(q.get('redirect_uri'),host+'/lounge');assert.match(q.get('nonce'),/^[a-f0-9]{64}$/)
   const code='flow'+asked;F.codes.set(code,{token:F.token('google',sub,{nonce:q.get('nonce')}),redirect:q.get('redirect_uri'),challenge:q.get('code_challenge')});await r.fulfill({status:302,headers:{location:q.get('redirect_uri')+'?state='+q.get('state')+(deny?'&error=access_denied':'&code='+code)}})})
  return p}
 const has=(p,t)=>p.waitForFunction(t=>document.getElementById('modal').innerText.includes(t)||document.getElementById('toast').innerText.includes(t)&&!document.getElementById('toast').hidden,t,{polling:100}),tap=(p,s)=>p.evaluate(s=>document.querySelector(s).click(),s)
 const ok=(p,way)=>p.waitForFunction(w=>document.querySelector('.rows .'+w+' em')?.textContent==='登録済み',way,{polling:100})
 const t0=Date.now(),shot=async(p,n)=>{console.log(((Date.now()-t0)/1000).toFixed(0)+'秒',n);if(!out)return;fs.mkdirSync(out,{recursive:true});await wait(700);await p.screenshot({path:path.join(out,n+'.png')})}
 const fits=async(p,n)=>{const r=await p.evaluate(()=>{const d=document.getElementById('modal').getBoundingClientRect(),m=document.getElementById('modal');const g=m.querySelector('.g-r'),cut=[...m.querySelectorAll('.links,.rows,.card .n,.card .n b,#facts')].filter(x=>x.offsetParent&&(x.scrollWidth>x.clientWidth+1||x.scrollHeight>x.clientHeight+2)).map(x=>x.className||x.id||x.textContent);return{cut,over2:g?g.scrollHeight-g.clientHeight:0,w:d.right<=innerWidth&&d.left>=0,h:d.bottom<=innerHeight&&d.top>=0,over:m.scrollHeight-m.clientHeight,side:m.scrollWidth-m.clientWidth,small:[...m.querySelectorAll('button:not([hidden])')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<43).map(b=>b.textContent)}});assert(r.w&&r.h&&r.side<=0&&!r.cut.length,n+JSON.stringify(r));assert.deepEqual(r.small,[],n);return r.over+r.over2}
 const me=async p=>st.auth(await p.evaluate(()=>localStorage.noirToken||'x.y'))

 // 鍵がない所: 登録のボタンは1つも出ず、ゲストで始められる
 keys=false;{const p=await open();await p.goto(host+'/lounge');await has(p,'ゲストで始める');await wait(800);assert.equal(await p.locator('[data-way]').count(),0);await shot(p,'0-鍵がない時');await tap(p,'#ok');await has(p,'アカウントを作りました');await tap(p,'#account');await has(p,'ゲストで遊んでいます');assert.equal(await p.locator('[data-way]').count(),0);assert(await p.locator('#swap').isHidden());await p.context().close()}
 keys=true
 // メール: 見た目を選ぶ → 番号 → 完了
 if(out){const z=await open({look:true});await z.goto(host+'/lounge');await z.waitForSelector('[data-way=email]');await wait(6000);await shot(z,'1-最初の画面');await z.context().close()}
 const p=await open();await p.goto(host+'/lounge');await p.waitForSelector('[data-way=email]');assert.deepEqual(await p.locator('[data-way]').evaluateAll(l=>l.map(x=>x.dataset.way)),['google','email'],'ブラウザに Apple は出ない');await wait(500);console.log('はみ出し 最初',await fits(p,'最初'))
 await p.locator('.faces [data-s=outfit]').nth(1).click();const outfit=await p.locator('.faces .on[data-s=outfit]').getAttribute('data-id')
 await tap(p,'[data-way=email]');await has(p,'6桁の番号を送ります');await tap(p,'#back');await p.waitForSelector('[data-way=email]');assert.equal(await p.locator('.faces .on[data-s=outfit]').getAttribute('data-id'),outfit,'戻っても選んだ見た目は残る')
 await tap(p,'[data-way=email]');await p.fill('#mail','taro@example.com');await fits(p,'メール');await shot(p,'2-メールの入力');await p.press('#mail','Enter');await has(p,'番号を入れる');const code=F.box.at(-1).code
 await p.fill('#num',code==='000000'?'000001':'000000');await has(p,'あと4回');await fits(p,'番号');await tap(p,'#more');await has(p,'1分に1回');await p.fill('#num','');const wide=[...code].map(c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));await p.type('#num',wide.slice(0,5).join(''));assert.equal(await p.inputValue('#num'),code.slice(0,5));await shot(p,'3-番号の入力');await p.type('#num',wide[5])   // 6桁そろうと、そのまま進む
 await has(p,'登録が完了しました');await shot(p,'4-登録の完了');const A=await me(p);assert.equal((await st.me(A)).equipment.outfit,outfit)
 // 同じ人が Google も足す → 画面が戻って完了。住所にコードは残らない
 await tap(p,'#account');await ok(p,'email');console.log('はみ出し アカウント',await fits(p,'アカウント'));await shot(p,'5-アカウント画面');await tap(p,'[data-way=google]');await has(p,'登録が完了しました');await ok(p,'google');await ok(p,'email');assert.equal(p.url(),host+'/lounge');assert.equal((await me(p)).id,A.id);assert.equal(await p.evaluate(()=>sessionStorage.noirGoogle),undefined)
 await shot(p,'6-Googleも登録');await tap(p,'#signout');await p.waitForURL(host+'/');assert.equal(await p.evaluate(()=>localStorage.noirToken),undefined)
 // 別の端末: Google で続ける → 前のデータ。やめた時は最初の画面のまま
 const q=await open();await q.goto(host+'/lounge#friend=N9ABCDEFGH');await q.waitForSelector('[data-way=google]');deny=true;await tap(q,'[data-way=google]');await q.waitForURL(u=>u.hash==='#friend=N9ABCDEFGH'&&!u.search);await q.waitForSelector('[data-way=google]');assert.equal(await me(q),null);deny=false
 await tap(q,'[data-way=google]');await q.waitForURL(host+'/#friend=N9ABCDEFGH');assert.equal((await me(q)).id,A.id,'フレンドの招待へ戻り、前のデータで入る');await q.context().close()
 // ゲストで遊んだあとに登録。もう使われている Google は断り、切り替えはできる。登録していない時は注意を出す
 const r=await open();await r.goto(host+'/lounge');await r.waitForSelector('[data-way=google]');await tap(r,'#guest');await has(r,'アカウントを作りました');const G=await me(r);await tap(r,'#account');await has(r,'まだゲストです');await shot(r,'7-ゲストのアカウント画面');await tap(r,'[data-way=google]');await has(r,'別のデータとつながっています');assert.equal((await me(r)).id,G.id);await fits(r,'別のデータ')
 await tap(r,'#swap');await has(r,'戻れなくなります');await fits(r,'切り替え');await shot(r,'8-切り替え');await tap(r,'[data-way=google]');await has(r,'前のデータに戻りました');assert.equal((await me(r)).id,A.id)
 // 別の画面が作った偽の戻り(login CSRF): 何もしない
 {const z=await open();F.codes.set('evil',{token:F.token('google','evil'),redirect:host+'/lounge',challenge:'x'});await z.goto(host+'/lounge?code=evil&state=evil');await has(z,'途中で切れました');assert.equal(await me(z),null);assert.equal(z.url(),host+'/lounge');await z.context().close()}
 // 止まったアカウント: Google で入ると、理由と退会だけ
 await st.q("update players set status='suspended' where id=$1",[A.id]);{const z=await open();await z.goto(host+'/lounge');await z.waitForSelector('[data-way=google]');await tap(z,'[data-way=google]');await has(z,'アカウントが止まっています');await z.context().close()}await st.q("update players set status='active' where id=$1",[A.id])

 // アプリ版(部品は作り物)。印がない版では Apple も Google も出ない
 const native=(p,flags)=>p.addInitScript(([flags,h])=>{const go=(k,sub)=>async o=>{const r=await fetch(h+'/token',{method:'POST',body:JSON.stringify({k,sub,nonce:o.nonce})});return{idToken:await r.text()}};window.Capacitor={getPlatform:()=>'ios',isNativePlatform:()=>true,Plugins:{AppleSignIn:{signIn:go('apple','ap1')},GoogleSignIn:{initialize:async o=>{window.gid=o.clientId},signIn:go('google','gp1')}}};window.__flags=flags;if(flags)window.NOIR_SIGNIN=flags},[flags,'https://token.invalid'])
 const {createHash}=require('crypto'),sha=s=>createHash('sha256').update(s).digest('hex')
 const app=async flags=>{const p=await open();await p.route('https://token.invalid/**',x=>{const d=JSON.parse(x.request().postData());return x.fulfill({headers:{'access-control-allow-origin':'*'},body:F.token(d.k,d.sub,{nonce:d.k==='apple'?sha(d.nonce):d.nonce})})});await p.route('**/app/*.html',async x=>{const f=path.join(root,'app-web',path.basename(new URL(x.request().url()).pathname));await x.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(f,'utf8').replace(/window\.NOIR_SERVER="[^"]*"/,'window.NOIR_SERVER='+JSON.stringify(host))})});await native(p,flags);return p}
 {const z=await app(null);await z.goto(host+'/app/lounge.html');await z.waitForSelector('[data-way]');assert.deepEqual(await z.locator('[data-way]').evaluateAll(l=>l.map(x=>x.dataset.way)),['email']);await z.context().close()}
 const n=await app({apple:true,google:true});await n.goto(host+'/app/lounge.html');await n.waitForSelector('[data-way=apple]');assert.equal(await n.locator('[data-way]').count(),3);await wait(800);console.log('はみ出し アプリ',await fits(n,'アプリ'));await shot(n,'9-アプリの最初の画面');await tap(n,'[data-way=apple]');await has(n,'登録が完了しました');const N1=await me(n)
 await tap(n,'#account');await ok(n,'apple');await tap(n,'[data-way=google]');await has(n,'登録が完了しました。');assert.equal(await n.evaluate(()=>window.gid),WEB);assert.equal((await me(n)).id,N1.id);await shot(n,'10-アプリのアカウント画面')
 {const z=await app({apple:true,google:true});await z.goto(host+'/app/lounge.html');await z.waitForSelector('[data-way=google]');await tap(z,'[data-way=google]');await has(z,'前のデータに戻りました');assert.equal((await me(z)).id,N1.id);await z.context().close()}
 // 小さいiPhone(667×375)と、小さい画面でも、押す所が画面の外に出ない
 for(const [w,h] of [[667,375],[568,320],[932,430],[1024,768],[1366,1024]]){const z=await open({viewport:{width:w,height:h}});await z.goto(host+'/lounge');await z.waitForSelector('[data-way]');await wait(1200);console.log('はみ出し',w,await fits(z,w+''));await shot(z,'11-'+w);await z.context().close()}
 assert.deepEqual(errs,[]);await b.close();sv.close();await st.close();console.log('signinflow PASS')
})().catch(e=>{console.error(e);process.exit(1)})
