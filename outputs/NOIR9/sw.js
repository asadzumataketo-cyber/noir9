// ホーム画面に追加したとき用。HTMLは毎回サーバーから取り、つながらないときだけ保存分を出す。
const V='noir9-v1',SHELL=['/','/solo','/club.glb','/manifest.webmanifest','/icon-192.png','/icon-512.png']
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))})
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))})
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin)return
 if(u.pathname==='/club.glb'||u.pathname.startsWith('/icon-'))return e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){let c=r.clone();caches.open(V).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request)))
})
