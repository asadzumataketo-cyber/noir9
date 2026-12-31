// ホーム画面に追加したとき用。HTMLは毎回サーバーから取り、つながらないときだけ保存分を出す。
const V='noir9-v2',SHELL=['/','/solo','/club.glb','/manifest.webmanifest','/icon-192.png','/icon-512.png']
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))})
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))})
// 3Dデータ(.glb、約11MB)は端末に残し、サーバーには「変わったか」だけを聞く。同じ(304)なら残してある分を使い、変わったときだけ取り直す。
// つながらない・エラーのときも残してある分を出す
async function model(e){
 const c=await caches.open(V),old=await c.match(e.request.url),tag=old&&old.headers.get('etag')
 let r;try{r=await fetch(e.request.url,tag?{headers:{'If-None-Match':tag},cache:'no-store'}:{cache:'no-store'})}catch(err){if(old)return old;throw err}
 if(r.status===304||!r.ok&&old)return old
 if(r.ok)e.waitUntil(c.put(e.request.url,r.clone()).catch(()=>{}))
 return r
}
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin||u.searchParams.has('state'))return   // Google から戻った住所(1回限りのコード入り)は残さない
 if(u.pathname.endsWith('.glb')&&!e.request.headers.has('range'))return e.respondWith(model(e))
 if(u.pathname.startsWith('/icon-'))return e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){let c=r.clone();caches.open(V).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request)))
})
