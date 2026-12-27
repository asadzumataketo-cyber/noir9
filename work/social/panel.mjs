import { loungeLink } from '../account/return.mjs'
import { server } from '../mobile.mjs'
import { card, formats, shareLink } from './share.mjs'
export { installInviteLinks } from './share.mjs'

const css=`
:host{all:initial}dialog{width:min(760px,92vw);height:min(450px,90dvh);margin:auto;padding:0;color:#f7efdd;background:radial-gradient(ellipse at top left,#183c31,#0d1916 64%);border:1px solid #897347;border-radius:18px;font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;overflow:hidden}
dialog::backdrop{background:#010706d9}header,nav,.row,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between;padding:6px 16px;border-bottom:1px solid #b69a5a40;color:#e4c58c;letter-spacing:.12em;font:18px Georgia,serif}
button,a,input,select{box-sizing:border-box;min-height:42px;border-radius:9px;padding:9px 13px;font:inherit;color:inherit;background:#172722;border:1px solid #86744d;text-decoration:none;cursor:pointer}
button:disabled{opacity:.5}input{width:min(220px,48vw);background:#071310;letter-spacing:.03em}input[type=checkbox]{min-height:0;width:auto;accent-color:#cfb67e}
.active,.gold{background:#dfc28a;color:#16150f;font-weight:600}header button,.plain{background:none;border-color:transparent;color:#ddc99e}
main{display:grid;grid-template-columns:136px 1fr;height:calc(100% - 94px)}nav{display:block;overflow:auto;padding:10px 6px;border-right:1px solid #b69a5a33}nav button{display:block;width:100%;margin:0 0 5px;text-align:left;border-color:transparent}
section{overflow:auto;padding:14px 18px}footer{border-top:1px solid #b69a5a40;padding:5px 14px;font-size:12px;color:#eed298;min-height:22px}h2{font:22px Georgia,serif;margin:0 0 5px;overflow-wrap:anywhere}p,small{color:#c1cfbf}small{display:block;font-size:12px}.row{padding:8px 0;border-bottom:1px solid #b69a5a26}.grow{flex:1;min-width:108px;overflow-wrap:anywhere}.pic{max-height:37dvh;max-width:48%;object-fit:contain}.mask{width:74px;height:74px;object-fit:contain}label{display:block;margin:8px 0}
@media(max-width:640px){main{grid-template-columns:110px 1fr}section{padding:10px}button,select{font-size:13px;padding:7px}header{padding:3px 12px}.mask{width:48px;height:48px}}
`
const actions={request:'申請する',accept:'承認',reject:'拒否',cancel:'申請取消',remove:'解除',block:'ブロック',unblock:'ブロック解除',report:'通報',invite:'招待する',dismiss:'閉じる'}
const tabs={me:'会員証',friends:'フレンド',find:'ID検索',requests:'申請',invites:'招待',blocks:'ブロック',share:'画像シェア',reports:'通報の確認'}
const esc=v=>String(v).replace(/[&<>"']/g,c=>('&#'+c.charCodeAt(0)+';'))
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
  root.innerHTML=`<style>${css}</style><dialog aria-label="NOIR 9 交流"><header>NOIR 9　/　CLUB ${btn('close','閉じる','plain')}</header><main><nav></nav><section></section></main><footer role="status"></footer></dialog>`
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
      area.innerHTML=`<div class="row"><img class="mask" alt="" src="art/home/lg-mask-${esc(me.mask)}.webp"><div class="grow"><h2>${esc(me.name)}</h2>#${esc(me.tag)}<small>${esc(me.joined.slice(0,10))} 登録</small></div>${btn('copy','IDをコピー')}</div>
        <p>所持品 ${me.owned}種類　・　シーズン対象ハンド  ${me.counted}回</p>
        <label>表示名　<input maxlength="24" id="name" value="${esc(me.name)}" autocomplete="off"></label>
        <small>2〜12文字。次の着席から反映。同名の人がいる卓では別名になります。</small>
        <label><input type="checkbox" id="activity" ${me.activity?'checked':''}> フレンドに直近5分の利用を表示する</label>
        <div class="row">${btn('save','保存','gold')}${btn('refresh','更新')}${btn('share','会員証をシェア')}</div>`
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
      const made=await card(me,code,index)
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
