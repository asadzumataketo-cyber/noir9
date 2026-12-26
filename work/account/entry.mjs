import { apple } from '../shop/client.mjs'
import { changeSession } from './session.mjs'

const returnHome = () => location.replace(window.NOIR_SERVER ? 'index.html' : '/')
export async function bindAccount(d, api, notify) {
  const original = localStorage.noirToken
  const status = d.querySelector('#account-state')
  const protect = d.querySelector('#apl'), back = d.querySelector('#apb'), out = d.querySelector('#signout')
  let linked = false, busy = false
  function update() {
    status.textContent = linked ? 'Apple連携済み' : 'ゲスト・Apple未連携'
    if (protect) protect.hidden = linked
    if (out) out.hidden = !linked
    if (back) back.hidden = false
  }
  function bind(b, task) {
    if (!b) return
    b.onclick = async () => {
      if (busy || original !== localStorage.noirToken) return
      busy = true
      const buttons = [...d.querySelectorAll('button:not(:disabled)')]
      buttons.forEach(x => x.disabled = true)
      const wait = e => e.preventDefault()
      d.addEventListener('cancel', wait)
      try { await task() } catch { notify('通信を確認してもう一度お試しください。') }
      finally { buttons.forEach(x => x.disabled = false); busy = false; d.removeEventListener('cancel', wait) }
    }
  }
  bind(protect, async () => {
    const r = await apple('link')
    if (r.linked) { linked = true; update(); notify('Appleと連携しました。') }
    else if (r.other) notify('別のデータと連携済みです。今のデータを残すには先に引き継ぎコードを発行してください。')
    else notify(r.error || '連携をキャンセルしました。')
  })
  bind(back, async () => {
    if (!linked && !confirm('現在は未連携のゲストです。引き継ぎコードを控えていないと戻れません。切り替えますか？')) return
    if (linked && !confirm('別のApple連携済みデータに切り替えますか？ 持ち物とチップは合算されません。')) return
    const r = await apple('login')
    if (r.token) location.reload()
    else notify(r.error || '切り替えをやめました。')
  })
  bind(out, async () => {
    if (!confirm('この端末だけログアウトしますか？ 戻るには連携したAppleアカウントが必要です。')) return
    const r = await api('profile/logout', { confirm: 'logout' })
    if (r.ok) { changeSession('',original); returnHome() }
  })
  try {
    const r = await api('profile/status')
    if (status.isConnected && typeof r.linked === 'boolean') { linked = r.linked; update() }
  } catch { status.textContent = '連携状態を確認できません。もう一度開いてください。' }
}
