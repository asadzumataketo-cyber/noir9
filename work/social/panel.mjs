import { loungeLink } from '../account/return.mjs'
import { server } from '../mobile.mjs'
import { card as makeImage, formats, shareLink } from './share.mjs'
import { card, cardCss, esc } from '../account/card.mjs'
export { installInviteLinks } from './share.mjs'

const css=`
:host{all:initial;--n-ja:"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",system-ui,sans-serif;--gold:linear-gradient(115deg,#f6dfaa,#d1a35c);--line:#ddbd7966}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
dialog{width:min(800px,94vw);height:min(560px,93dvh);max-height:none;margin:auto;padding:0;color:#f7f1e3;background:linear-gradient(100deg,#050b0880 40%,#050b08c4 66%,#050b0899),#050b08 url(art/home/lacquer.webp) 100% 100%/cover no-repeat;border:1px solid #ddbd7980;border-radius:14px;font:500 14px/1.5 var(--n-ja);overflow:hidden;box-shadow:0 20px 60px #000,inset 0 1px 0 #fff3}
dialog[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto}dialog::backdrop{background:#010403c7;backdrop-filter:blur(3px)}
header,.row,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{justify-content:space-between;height:max(12.5dvh,48px);padding:0 8px 0 20px;background:linear-gradient(#15241f,#070d0b);border-bottom:1px solid var(--line)}header b{font:600 max(26px,8dvh)/1 'Noir A','Bodoni Moda',Georgia,serif;font-synthesis:none;color:transparent;background:linear-gradient(180deg,#fffaf0,#f6dfa6 30%,#d9ab5a 50%,#a8742c 56%,#ecca82 74%,#c08c3e);-webkit-background-clip:text;background-clip:text;padding:0 .08em}header span{flex:1;font-size:15px;font-weight:600;letter-spacing:.06em;margin-left:6px}
button,a,input,select{min-height:44px;border-radius:9px;padding:0 14px;font:600 14px var(--n-ja);color:inherit;background:linear-gradient(#182721f2,#0a1310f2);border:1px solid var(--line);text-decoration:none;cursor:pointer}a{display:inline-flex;align-items:center}
button{transition:scale .15s,filter .15s}button:active{scale:.98;filter:brightness(1.2)}:is(button,a,input,select):focus-visible{outline:1.5px solid #f3d795;outline-offset:1.5px}
button:disabled{opacity:.5}input,select{background:#040907d9;font-weight:500}input{width:min(240px,48vw);font-size:16px;letter-spacing:.03em}input[type=checkbox]{flex:none;width:22px;height:22px;min-height:0;margin:0;padding:0;appearance:none;-webkit-appearance:none;border-radius:6px;border-color:#ddbd79a6}input[type=checkbox]:checked{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%2322170b' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 10.5l3.600 3.700 7.400-8'/%3E%3C/svg%3E") center/contain no-repeat,var(--gold);border-color:#ffe7b1}
.gold{background:var(--gold);color:#22170b;font-weight:800;border-color:#ffe7b1;box-shadow:inset 0 0 0 2px #deba7a,inset 0 0 0 3px #7c4b2455,0 3px 12px #0006}header button,.plain{background:none;border-color:transparent;font-size:14px}
main{display:grid;grid-template-columns:132px minmax(0,1fr);min-height:0}nav{overflow:auto;scrollbar-width:none;padding:8px 8px 8px 12px;background:linear-gradient(90deg,#040907b3,#04090766);border-right:1px solid #ddbd7933}
nav button{position:relative;display:block;width:100%;margin:0;padding:0 6px 0 12px;min-height:44px;text-align:left;font-size:13.5px;background:none;border-color:transparent;color:#cdbb94}nav .active{color:#ffeac0;background:linear-gradient(90deg,#d9ab5a3d,#d9ab5a0a);border-color:#ddbd7959}nav .active:before{content:"";position:absolute;left:0;top:22%;bottom:22%;width:3px;border-radius:2px;background:linear-gradient(#f6dfaa,#b98236)}
section{overflow:auto;scrollbar-width:thin;scrollbar-color:#8a5c22 #0000;padding:12px 18px}
footer{border-top:1px solid #ddbd7933;padding:7px 18px;font-size:13px;color:#ffe3a6;background:#040907cc}footer:empty{display:none}
h2{font:600 18px/1.4 var(--n-ja);margin:0;color:#fff3d6;overflow-wrap:anywhere}p{margin:4px 0 10px}p,small{color:#d9caa8}small{display:block;font-size:12px;line-height:1.5}.row{padding:9px 0;border-bottom:1px solid #ddbd7926}.row b{color:#fff3d6;font-size:15px}.grow{flex:1;min-width:108px;overflow-wrap:anywhere}.pic{max-height:46dvh;max-width:56%;object-fit:contain;border-radius:8px;box-shadow:0 0 0 1px var(--line),0 8px 20px #0009}label{display:block;margin:8px 0}
.me{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:20px;min-height:100%;align-items:center}.me>div{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;justify-items:stretch;min-width:0}.id{display:flex;align-items:center;justify-content:space-between;gap:8px;font:500 16px Cinzel,Georgia,serif;letter-spacing:.06em;color:#f6dfa6;white-space:nowrap}.id button{flex:none}
.me label{margin:0;font-size:13px;color:#d9caa8}.me #name{width:100%;margin-top:4px}.me .chk{display:flex;align-items:center;gap:10px;min-height:44px;line-height:1.4}.me .go{display:grid;grid-template-columns:1fr auto auto;gap:8px}.me .go button{padding:0 9px;white-space:nowrap;font-size:13px}
.facts{display:flex;flex-wrap:wrap;gap:2px 18px;white-space:nowrap;font-size:12px;color:#d9caa8}.facts b{color:#fff3d6;font-size:14px;margin-left:4px}
${cardCss()}
.card{width:100%;max-width:min(100%,86dvh);rotate:none;box-shadow:0 0 0 1px #f0cf88,0 10px 26px #000c}
@media(max-width:700px){main{grid-template-columns:104px minmax(0,1fr)}section{padding:10px 12px}nav{padding:6px 4px 6px 8px}nav button{padding:0 4px 0 9px;font-size:12.5px}button,select{font-size:13px;padding:0 9px}.me{gap:12px}.id{font-size:13px;letter-spacing:.02em}.me .go{grid-template-columns:1fr 1fr}.me .go .gold{grid-column:1/-1}}
@media(min-height:600px) and (min-width:901px){dialog{width:min(1040px,90vw);height:min(680px,86vh);font-size:17px}main{grid-template-columns:180px minmax(0,1fr)}button,a,select{font-size:17px;min-height:52px}nav button{font-size:17px}header span{font-size:19px}section{padding:20px 28px}h2{font-size:23px}small,.facts,.me label{font-size:15px}.facts b,.row b{font-size:18px}input{min-height:52px;font-size:18px}.me{gap:30px}.me>div{gap:14px}.me .go button{font-size:16px}.id{font-size:20px}}
@media(max-height:350px){.me{align-items:start}}
`
const actions={request:'申請する',accept:'承認',reject:'拒否',cancel:'申請取消',remove:'解除',block:'ブロック',unblock:'ブロック解除',report:'通報',invite:'招待する',dismiss:'閉じる'}
const tabs={me:'会員証',friends:'フレンド',find:'ID検索',requests:'申請',invites:'招待',blocks:'ブロック',share:'画像シェア',reports:'通報の確認'}
const btn=(op,title,kind='')=>`<button type="button" class="${kind}" data-op="${op}">${esc(title)}</button>`
async function api(path,body) {
  const token=localStorage.noirToken
  const r=await fetch(server().http+'/api/'+path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  const v=await r.json()
  if(localStorage.noirToken!==token)throw Error('アカウントが変わりました。開き直してください。')
  if(!r.ok)throw Object.assign(Error(v.error||'接続できません。'),{status:r.status})
  return v
}
export function inviteButtons(copy,code) {
  const b=document.createElement('button')
  b.textContent='フレンドに招待を送る・画像を作る'
  b.onclick=()=>openClub({code})
  copy.after(b)
}
export function openClub({join,code,tag:initialTag}={}) {
  const host=document.createElement('div')
  host.dataset.noirClub=''
  document.body.append(host)
  const root=host.attachShadow({mode:'open'})
  root.innerHTML=`<style>${css}</style><dialog aria-label="NOIR 9 交流"><header><b>CLUB</b><span>会員証とフレンド</span>${btn('close','閉じる','plain')}</header><main><nav></nav><section></section></main><footer role="status"></footer></dialog>`
  const q=s=>root.querySelector(s),d=q('dialog'),area=q('section')
  let tab=code?'friends':initialTag?'find':'me',data,busy=false,imageURL,file,index=0
  const openedAs=localStorage.noirToken
  const say=t=>q('footer').textContent=t
  const clear=()=>{if(imageURL)URL.revokeObjectURL(imageURL);imageURL=file=null}
  d.onclose=()=>{clear();host.remove()}
  d.showModal()
  function row(person){
    const {kind,tag,name,code:room}=person
    const ops={friend:code?['invite']:['remove','report','block'],sent:['cancel','block'],received:['accept','reject','report','block'],new:['request','report','block'],blocked:['unblock'],invite:['join','dismiss','block']}[kind]
    return `<div class="row" data-tag="${esc(tag)}" data-room="${esc(room||'')}"><div class="grow"><b>${esc(name)}</b><small>#${esc(tag)}${person.recent?' ・ 5分以内に利用':''}${room?' ・ '+esc(room):''}</small></div>${ops.map(op=>btn(op,op==='join'?'卓を確認':actions[op],['invite','accept','request','join'].includes(op)?'gold':'')).join('')}</div>`
  }
  async function search(tag){
    q('#result').replaceChildren()
    if(tag===data.me.tag) return say('自分の会員証です。')
    const v=await api('social/find',{tag})
    q('#result').innerHTML=row({...v.person,kind:v.kind})
  }
  async function render() {
    clear()
    const {me,friends,invites,blocks}=data
    q('nav').innerHTML=Object.keys(tabs).filter(k=>code?['friends','share'].includes(k):k!=='reports'||data.admin).map(k=>{
      const n=k==='requests'?friends.filter(x=>x.kind==='received').length:k==='invites'?invites.length:0
      return btn('tab-'+k,tabs[k]+(n?' '+n:''),tab===k?'active':'')
    }).join('')
    area.scrollTop=0
    if(tab==='me') {
      area.innerHTML=`<div class="me"><div>${card({face:'art/home/lg-mask-'+me.mask+'.webp',label:me.joined.slice(0,10)+' 登録',name:me.name})}
        <div class="id"><span>#${esc(me.tag)}</span>${btn('copy','IDをコピー')}</div></div>
        <div><div class="facts"><span>所持品<b>${me.owned}種類</b></span><span>シーズン対象ハンド<b>${me.counted}回</b></span></div>
        <label>表示名<input maxlength="24" id="name" value="${esc(me.name)}" autocomplete="off"></label>
        <small>2〜12文字。次の着席から反映。同名の人がいる卓では別名になります。</small>
        <label class="chk"><input type="checkbox" id="activity" ${me.activity?'checked':''}><span>フレンドに直近5分の利用を表示する</span></label>
        <div class="go">${btn('save','保存','gold')}${btn('share','会員証をシェア')}${btn('refresh','更新')}</div></div></div>`
    } else if(tab==='reports' && data.admin) {
      area.innerHTML='<h2>未確認の通報</h2><p>読み込み中…</p>'
      const {reports}=await api('social/reports')
      if(!d.open)return
      area.innerHTML='<div class="row"><h2 class="grow">未確認の通報</h2>'+btn('refresh','更新')+'</div>'+
        '<small>古い順に最大100件。確認済みにしても利用は制限されません。</small>'+
        (reports.map(r=>`<div class="row" data-reporter="${esc(r.reporter)}" data-target="${esc(r.target)}" data-version="${esc(r.version)}">
        <div class="grow"><b>${esc(r.reason)}</b>　${esc(r.reported_name||r.name)}<small>対象 #${esc(r.target)}${r.reported_name&&r.reported_name!==r.name?'　現在の名前 '+esc(r.name):''}</small>
        <small>${esc(new Date(r.reported_at).toLocaleString('ja-JP'))}</small></div>${btn('review','確認済みにする')}</div>`).join('')||'<p>未確認の通報はありません。</p>')
    } else if(tab==='find') {
      area.innerHTML=`<h2>フレンドを探す</h2><p>相手の会員証にある公開IDを入力してください。</p><div class="row"><input aria-label="公開ID" placeholder="#N9XXXXXXXX" maxlength="11" autocapitalize="characters" autocomplete="off">${btn('find','検索','gold')}</div><div id="result"></div>`
      if(initialTag){
        const tag=initialTag
        initialTag=null
        q('input').value=tag
        await search(tag)
      }
    } else if(tab==='share'){
      area.innerHTML=`<div class="row"><select aria-label="画像サイズ">${formats.map(([w,h,t],i)=>`<option value="${i}" ${i===index?'selected':''}>${t}　${w}×${h}</option>`).join('')}</select></div><div id="preview" class="row">作成中…</div>`
      const made=await makeImage(me,code,index)
      if(!d.open)return
      file=made;imageURL=URL.createObjectURL(file)
      q('#preview').innerHTML=`<img alt="共有画像" class="pic" src="${imageURL}"><div class="grow"><p>${code?'招待コードが含まれます。参加してほしい人だけに送ってください。':'公開IDと表示名が入ります。QRでID検索が開きます。'}</p><div class="row">${navigator.canShare?.({files:[file]})?btn('send','共有する','gold'):''}${btn('link','リンクを共有')}<a download="${file.name}" href="${imageURL}">画像を保存</a></div></div>`
    } else {
      const list=tab==='blocks'?blocks:tab==='invites'?invites:friends.filter(x=>tab==='requests'?x.kind!=='friend':x.kind==='friend')
      area.innerHTML=`<div class="row"><h2 class="grow">${code?'卓 '+esc(code):tabs[tab]}</h2>${btn('refresh','更新')}</div>`+
        (list.map(row).join('')||'<p>まだありません。</p>')+(tab==='invites'?'<small>招待は10分間表示します。参加時に空席を確認します。</small>':'')
    }
  }
  async function refresh(){
    data=await api('profile/me')
    if(d.open)await render()
  }
  async function run(task) {
    if(busy)return
    if(openedAs!==localStorage.noirToken)return d.close()
    busy=true;say('')
    try {await task()} catch(e){
      if(e.status===401) registration(true)
      else say(e.name==='AbortError'?'キャンセルしました。':e.message||'通信できませんでした。')
    }
    finally {busy=false}
  }
  d.onchange=e=>{if(e.target.matches('select'))run(async()=>{index=Number(e.target.value);await render()})}
  d.onclick=e=>{
    const op=e.target.closest('button')?.dataset.op
    if(!op)return
    if(op==='close')return d.close()
    run(async()=>{
      if(op==='refresh')return refresh()
      if(op.startsWith('tab-')||op==='share'){tab=op==='share'?'share':op.slice(4);return render()}
      if(op==='link')return say(await shareLink(data.me,code))
      if(op==='send')return navigator.share({files:[file],title:'NOIR 9'})
      if(op==='copy'){await navigator.clipboard.writeText('#'+data.me.tag);return say('公開IDをコピーしました。')}
      if(op==='save'){
        await api('profile/edit',{name:q('#name').value,activity:q('#activity').checked})
        await refresh();return say('保存しました。')
      }
      if(op==='review' && data.admin){
        const {reporter,target,version}=e.target.closest('[data-reporter]').dataset
        if(!confirm('#'+target+' への通報を確認済みにしますか？'))return
        await api('social/review',{reporter,target,version})
        await render()
        return say('確認済みにしました。')
      }
      if(op==='find')return search(q('input').value.trim().toUpperCase().replace(/^#/,''))
      const target=e.target.closest('[data-tag]'),tag=target.dataset.tag
      if(op==='join'){d.close();join(target.dataset.room);return}
      if(op==='report'){
        target.innerHTML='<b>通報理由</b>'+['不適切な名前','迷惑行為','不正なプレイ','なりすまし'].map(r=>btn('submit-report',r)).join('')+btn('refresh','やめる')
        return
      }
      if(['remove','block','unblock','submit-report'].includes(op)&&!confirm('#'+tag+'　'+(op==='submit-report'?'「'+e.target.textContent+'」で通報':actions[op])+'しますか？'))return
      const action=op==='submit-report'?'report':op
      await api('social/'+action,{tag,...(action==='report'?{reason:e.target.textContent}:{}),...(action==='invite'?{code}:{})})
      await refresh();say(action==='invite'?'招待しました。相手は「交流」から確認できます。':action==='report'?'通報を受け付けました。':'更新しました。')
    })
  }
  function registration(expired) {
    clear()
    q('nav').replaceChildren()
    const heading=expired?'ログインし直してください':'会員証を作る'
    const next=initialTag?'登録・引き継ぎ後に #'+esc(initialTag)+' の検索結果に戻ります。申請は確認してから送れます。':'ラウンジでゲスト登録するか、以前のデータを引き継いでください。'
    area.innerHTML='<h2>'+heading+'</h2><p>'+next+'</p>'+(code?'卓の招待URLはこの画面を閉じると共有できます。':'<a class="gold" href="'+loungeLink(initialTag,window.NOIR_SERVER)+'">ラウンジへ</a>')
  }
  if(!localStorage.noirToken) registration(false)
  else {
    area.innerHTML=btn('refresh','再読み込み')
    run(refresh)
  }
}
