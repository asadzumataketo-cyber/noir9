// API の回数制限と送り元の見分け方、サービスワーカーの3Dデータの残し方の試験(サーバー・ブラウザ不要)
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {limited,clientIp,createApi} from './api.mjs'
{ // 一覧を何度見ても、登録と引き継ぎの回数は減らない。それぞれ1分10回まで、ほかは60回まで
 const t=1e6
 for(let i=0;i<60;i++)assert.equal(limited('a','/api/catalog',t),false)
 assert.equal(limited('a','/api/wallet',t),true)
 for(const p of ['/api/me','/api/profile/me','/api/daily','/api/daily/open']){for(let i=0;i<120;i++)assert.equal(limited('a',p,t),false);assert.equal(limited('a',p,t),true)}   // ホームを開くたびに読む物は別に数える(同じWi-Fiの人が多くても、ほかの操作を止めない)
 for(const p of ['/api/register','/api/redeem']){for(let i=0;i<10;i++)assert.equal(limited('a',p,t),false);assert.equal(limited('a',p,t),true)}
 assert.equal(limited('b','/api/register',t),false)            // 別の人には響かない
 assert.equal(limited('a','/api/register',t+60001),false)      // 1分たてば戻る
 for(let i=0;i<30000;i++)limited('x'+i,'/api/catalog',t+70000)  // 送り元が多くても止まらない
}
{ // 送り元: 公開先(Render)では cf-connecting-ip、手元では接続の番号。書き換えられる x-forwarded-for では増やせない
 const req=(h,a='9.9.9.9')=>({headers:h,socket:{remoteAddress:a}})
 assert.equal(clientIp(req({'x-forwarded-for':'1.1.1.1'}),false),'9.9.9.9')
 assert.equal(clientIp(req({'cf-connecting-ip':'1.1.1.1'}),false),'9.9.9.9')
 assert.equal(clientIp(req({'cf-connecting-ip':'2.2.2.2','x-forwarded-for':'1.1.1.1, 2.2.2.2'}),true),'2.2.2.2')
 assert.equal(clientIp(req({'x-forwarded-for':'3.3.3.3, 10.0.0.1'}),true),'3.3.3.3')
}
{ // createApi を通しても同じ: 一覧を50回 → 登録10回は通り、11回目だけ 429。番号を偽っても 429 のまま
 let made=0
 const store={register:async()=>({token:'t'+ ++made}),auth:async()=>({id:1}),me:async()=>({})}
 const api=createApi({store,catalog:{items:[],byId:new Map(),starters:{}},allowOrigin:()=>true})
 const call=(path,method,h={})=>new Promise(ok=>{const req={method,headers:h,socket:{remoteAddress:'7.7.7.7'},on(n,f){if(n==='end')setImmediate(f);return req},[Symbol.asyncIterator]:async function*(){}};let code;api(req,{writeHead:c=>code=c,end:()=>ok(code)},path)})
 for(let i=0;i<50;i++)assert.equal(await call('/api/catalog','GET'),200)
 const got=[];for(let i=0;i<12;i++)got.push(await call('/api/register','POST',{'x-forwarded-for':'10.0.0.'+i}))
 assert.deepEqual(got.map(c=>c===429),[...Array(10).fill(false),true,true])
}
{ // sw.js を作り物の caches と fetch で動かす
 const store=new Map(),log=[],on={};let net
 const cache={match:async u=>store.get(typeof u==='string'?u:u.url)?.clone(),put:async(u,r)=>void store.set(typeof u==='string'?u:u.url,r),addAll:async()=>{}}
 const env={caches:{open:async()=>cache,match:cache.match,keys:async()=>['noir9-v1','noir9-v2'],delete:async k=>log.push('del '+k)},location:{origin:'https://x'},self:{addEventListener:(n,f)=>on[n]=f,skipWaiting(){},clients:{claim(){}}},fetch:(u,o)=>net(typeof u==='string'?u:u.url,o||{})}
 new Function(...Object.keys(env),readFileSync(new URL('./sw.js',import.meta.url),'utf8'))(...Object.values(env))
 const get=async p=>{let r,w=[];on.fetch({request:new Request('https://x'+p),respondWith:x=>r=x,waitUntil:x=>w.push(x)});r=await r;await Promise.all(w);return r}
 let ver='v1',sent=0;const server=async(u,o)=>{const t='"'+ver+'"';if(o.headers?.['If-None-Match']===t)return new Response(null,{status:304});sent++;return new Response(ver,{status:200,headers:{etag:t}})}
 net=server
 assert.equal(await(await get('/noir-club.glb')).text(),'v1');assert.equal(sent,1)
 for(let i=0;i<5;i++)assert.equal(await(await get('/noir-club.glb')).text(),'v1');assert.equal(sent,1)   // 2回目からは中身を取り直さない
 ver='v2';assert.equal(await(await get('/noir-club.glb')).text(),'v2');assert.equal(sent,2)                // 更新したら取り直す
 assert.equal(await(await get('/noir-club.glb')).text(),'v2');assert.equal(sent,2)
 net=async()=>{throw Error('offline')};assert.equal(await(await get('/noir-club.glb')).text(),'v2')           // 圏外でも出る
 net=async()=>new Response('',{status:503});assert.equal(await(await get('/noir-club.glb')).text(),'v2')
 assert.equal((await get('/venue.glb')).status,503)                                                          // 残していないものはエラーのまま
 net=server;await get('/');assert(store.has('https://x/'))                                                   // HTML は今まで通り毎回取る
 let p;on.activate({waitUntil:x=>p=x});await p;assert.deepEqual(log,['del noir9-v1'])
}
console.log('PASS apitest: 回数制限は機能ごと、送り元の偽装は効かない、3Dデータは更新時だけ取り直す')
process.exit(0)
