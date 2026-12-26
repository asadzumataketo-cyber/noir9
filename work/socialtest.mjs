import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { Store } from './store/store.mjs'
import { Shop } from './shop/shop.mjs'
import { createApi } from './api.mjs'
import { loadCatalog } from './cosmetics/load.mjs'
import { authenticate } from './account/session.mjs'
import { inviteCode, profileTag } from './social/share.mjs'

import { friendHome, loungeLink } from './account/return.mjs'
const friendHash='#friend=N9ABCDEFGH'
assert.equal(friendHome(friendHash,true),'index.html'+friendHash)
assert.equal(friendHome(friendHash,false),'/'+friendHash)
assert.equal(loungeLink('N9ABCDEFGH',true),'lounge.html'+friendHash)
assert.equal(loungeLink('N9ABCDEFGH',false),'/lounge'+friendHash)
for (const bad of ['https://example.org',friendHash+'&next=other', '#ABCDEFGH', '']) {
  assert.equal(friendHome(bad,false),null)
  assert.equal(loungeLink(bad,true),'lounge.html')
}

const origin = 'https://game.invalid'
assert.equal(inviteCode(origin+'/#ABCDEFGH',origin),'ABCDEFGH')
for (const u of [origin+'/#ABCD',origin+'.example/#ABCDEFGH',origin+'/?x=1#ABCDEFGH'])
  assert.equal(inviteCode(u,origin),null)
assert.equal(profileTag(origin+'/#friend=N9ABCDEFGH',origin),'N9ABCDEFGH')
assert.equal(profileTag(origin+'.example/#friend=N9ABCDEFGH',origin),null)
const storage = () => {
  const map = new Map()
  return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
}
const ls=storage(), ss=storage()
ls.setItem('noirToken','guest')
ls.setItem('noirGear','old')
ss.setItem('seat','old')
const opt={ls,ss,mode:'login',plugin:{signIn:async ({nonce})=>({idToken:'fake',nonce})}}
assert((await authenticate({...opt,plugin:{signIn:async()=>{throw {code:'SIGN_IN_CANCELED'}}}})).cancel)
assert((await authenticate({...opt,post:async()=>({error:'失敗'})})).error)
assert.equal(ls.getItem('noirToken'),'guest')
await authenticate({...opt,post:async(path,body)=>{
  assert.equal(path,'apple/login')
  assert.match(body.nonce,/^[a-f0-9]{48}$/)
  return {token:'new'}
}})
assert.equal(ls.getItem('noirToken'),'new')
assert(!ss.getItem('seat') && !ls.getItem('noirGear'))

const db=process.env.NOIR_TEST_DB
if (!db) { console.log('NOIR_TEST_DB がないので保存試験は省略'); process.exit(0) }
const catalog=loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests',import.meta.url)))
const store=new Store(db,catalog)
const shop=new Shop({store,book:null})
const api=createApi({store,shop,catalog,allowOrigin:()=>true})
const server=createServer((req,res)=>api(req,res,req.url))
try {
  await store.init()
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const call=async (user,path,body,status=200)=>{
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    const data=await res.json()
    if(status)assert.equal(res.status,status,path+' '+(data.error||''))
    return data
  }
  const me=u=>call(u,'profile/me')
  const act=(u,action,v,extra={},status)=>call(u,'social/'+action,{tag:v.tag,...extra},status)
  const create=async()=>{
    const u=await store.register()
    return {...u,tag:(await me(u)).me.tag}
  }
  await call({token:'invalid'},'profile/me',undefined,401)
  const a=await create(), b=await create(), c=await create()
  assert.notEqual(a.tag,b.tag)
  await call(a,'profile/edit',{name:'ＡＤＭＩＮ',activity:true},400)
  await call(a,'profile/edit',{name:'黒猫９',activity:true})
  await call(a,'profile/edit',{name:'連続',activity:true},400)
  assert.deepEqual((await act(b,'find',a)).person,{name:'黒猫9',tag:a.tag})
  await act(a,'request',a,{},400)
  await act(a,'invite',b,{code:'ABCDEFGH'},400)
  const race=await Promise.all([act(a,'request',b,{},0),act(b,'request',a,{},0)])
  assert.equal(race.filter(x=>x.ok).length,1)
  const [from,to]=race[0].ok?[a,b]:[b,a]
  await act(from,'accept',to,{},400)
  await act(to,'accept',from)
  assert.equal((await me(b)).friends[0].recent,true)
  assert.equal((await me(a)).friends[0].recent,false)
  assert.deepEqual((await me(c)).friends,[])
  await act(a,'invite',b,{code:'bad'},400)
  await act(a,'invite',b,{code:'ABCDEFGH'})
  assert.equal((await me(b)).invites[0].code,'ABCDEFGH')
  await act(b,'dismiss',a)
  assert.deepEqual((await me(b)).invites,[])
  await act(b,'invite',a,{code:'ABCDEFGH'})
  await act(b,'report',a,{reason:'迷惑行為'})
  await act(b,'report',a,{reason:'迷惑行為'},400)
  await call(a,'social/reports',undefined,400)
  await store.q('update players set is_admin=true where id=$1',[c.player.id])
  const {reports}=await call(c,'social/reports')
  assert(reports.some(r=>r.reporter===b.tag && r.target===a.tag && r.reason==='迷惑行為'))
  const report=reports.find(r=>r.reporter===b.tag && r.target===a.tag)
  assert.equal(report.reported_name,'黒猫9')
  assert.equal((await me(a)).admin,false)
  assert.equal((await me(c)).admin,true)
  await call(a,'social/review',report,400)
  await call(c,'social/review',{...report,version:'0'},400)
  await call(c,'social/review',report)
  await call(c,'social/review',report,400)
  assert(!(await call(c,'social/reports')).reports.some(r=>r.target===a.tag))
  await store.q("update social_profiles set reported_at=null where player_id=$1",[b.player.id])
  await act(b,'report',a,{reason:'不適切な名前'})
  await call(c,'social/review',report,400)
  assert((await call(c,'social/reports')).reports.some(r=>r.target===a.tag && r.reason==='不適切な名前'))
  await act(a,'block',b)
  assert.deepEqual((await me(a)).invites,[])
  assert.deepEqual((await me(b)).friends,[])
  await act(b,'find',a,{},400)
  await act(b,'request',a,{},400)
  await act(a,'unblock',b)
  assert.equal((await act(a,'find',b)).kind,'new')
  await act(c,'request',a)
  await act(a,'reject',c)
  await call(a,'profile/logout',{confirm:'logout'},400)
  const user=await store.auth(a.token)
  await store.q("insert into player_identities(provider,subject,player_id) values('apple','fake',$1)",[user.id])
  const other=await store.redeem((await store.transferCode(user)).code)
  await call(a,'profile/logout',{confirm:'logout'})
  assert.equal(await store.auth(a.token),null)
  assert((await call(other,'profile/status')).linked)
  await act(other,'block',b)
  assert((await shop.leave(user)).ok)
  for (const t of ['social_links','social_invites','social_blocks','social_reports'])
    assert.equal((await store.q('select 1 from '+t+' where player_id=$1 or peer_id=$1',[user.id])).rowCount,0)
  assert.equal(await store.auth(other.token),null)
  console.log('socialtest PASS')
} finally {server.close(); await store.pool.end()}
