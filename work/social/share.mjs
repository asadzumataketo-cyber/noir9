import { friendTag } from '../account/return.mjs'
import QR from 'qrcode'
import { server, asset, plug } from '../mobile.mjs'

export const formats = [[1080,1920,'ストーリー'],[1080,1350,'投稿'],[1200,675,'横長'],[1080,1080,'正方形']]
export function inviteCode(value, origin) {
  try {
    const u = new URL(value)
    if (u.origin !== origin || u.username || u.password || u.search) return null
    return (u.pathname === '/' ? u.hash.match(/^#([A-HJ-NP-Z2-9]{8})$/) :
      !u.hash && u.pathname.match(/^\/join\/([A-HJ-NP-Z2-9]{8})$/))?.[1] || null
  } catch { return null }
}
export function profileTag(value, origin) {
  try {
    const u = new URL(value)
    if (u.origin !== origin || u.pathname !== '/' || u.username || u.password || u.search) return null
    return friendTag(u.hash)
  } catch { return null }
}
export const shareURL=(me,code)=>server().http+'/#'+(code||'friend='+me.tag)
export async function shareLink(me,code) {
  const data={title:'NOIR 9',text:code?'NOIR 9 の卓に招待します。 '+code:'NOIR 9 でフレンドになろう。 #'+me.tag,url:shareURL(me,code)}
  const native=plug('Share')
  if(native) await native.share(data)
  else if(navigator.share) await navigator.share(data)
  else { await navigator.clipboard.writeText(data.text+' '+data.url); return 'リンクをコピーしました。' }
  return ''
}
export function installInviteLinks(enter,find) {
  const app=plug('App')
  const route = evt => {
    const code = inviteCode(evt?.url,server().http)
    if(code) return enter(code)
    const tag=profileTag(evt?.url,server().http)
    if(tag) find(tag)
  }
  function localRoute() {
    const tag=friendTag(location.hash)
    if (tag) find(tag)
    else route({url:location.href})
  }
  addEventListener('hashchange',localRoute)
  if (location.hash.startsWith('#friend=')) queueMicrotask(localRoute)
  if (!app) return
  app.addListener('appUrlOpen',route)?.catch?.(()=>{})
  app.getLaunchUrl?.().then(route).catch(()=>{})
}
export async function card(me, code, index) {
  const [w,h]=formats[index], c=document.createElement('canvas')
  c.width=w; c.height=h
  const ctx=c.getContext('2d'), side=w>h, u=Math.min(w,h)/100
  const light=ctx.createRadialGradient(w*.48,h*.26,0,w*.48,h*.26,h*.85)
  light.addColorStop(0,'#1f493a');light.addColorStop(1,'#040c0b')
  ctx.fillStyle=light;ctx.fillRect(0,0,w,h)
  for(const [inset,line] of [[3,.21],[3.7,.07]]) {
    ctx.lineWidth=u*line;ctx.strokeStyle='#c3a46e';ctx.strokeRect(inset*u,inset*u,w-2*inset*u,h-2*inset*u)
  }
  const x=side?w*.32:w/2, qx=side?w*.79:w/2
  const label=(t,y,size,color='#f8e8c9',at=x,font='Georgia')=>{
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.font=size*u+'px '+font;ctx.fillText(t,at,y*h,(side?.47:.84)*w)
  }
  label('N O I R   9',side?.16:.105,5.1,'#e6c88b')
  const img = new Image()
  img.src=asset('art/home/lg-mask-'+me.mask+'.webp')
  try {
    await img.decode()
    const z=Math.min(.28*h,38*u)/Math.max(img.width,img.height)
    ctx.drawImage(img,x-img.width*z/2,h*(side?.405:.294)-img.height*z/2,img.width*z,img.height*z)
  } catch { label('♠',side?.405:.294,16) }
  label(code?'卓への招待':me.name,side?.65:.49,6,'#fff6e5',x,'sans-serif')
  label(code||'#'+me.tag,side?.79:.575,4.3,'#d9ba83',x,'monospace')
  const qr=document.createElement('canvas')
  await QR.toCanvas(qr,shareURL(me,code),{width:420,margin:4,errorCorrectionLevel:'M'})
  const d=Math.floor(Math.min(h*(side?.39:.23),w*.3))
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(qr,Math.floor(qx-d/2),Math.floor(h*(side?.46:.755)-d/2),d,d)
  label(code?'招待コードで参加':'会員証を開く',side?.755:.91,2.85,'#ede3cc',qx,'sans-serif')
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))
  c.width=c.height=0
  if(!blob) throw Error('画像を作れませんでした。')
  return new File([blob],code?'NOIR9-invite.png':'NOIR9-profile.png',{type:'image/png'})
}
