// 登録の画面の部品。最初の画面・アカウント画面・切り替え・メールの番号(ラウンジの窓の中に出す)
import { changeSession, LABEL } from './session.mjs'
import { ways, signIn, mailCode, mailEnter } from './methods.mjs'
import { page, wayButtons, wayRows } from './gate.mjs'

export const DONE = '登録が完了しました'
const OTHER = way => 'この' + LABEL[way] + 'は、前に作った別のデータとつながっています。そちらを使うときは「前のデータに切り替える」を押してください。'

// 押している間は、二重に押せないようにして、窓も閉じない
function locker(d, notice) {
  let busy = false
  return async task => {
    if (busy) return
    busy = true
    const on = [...d.querySelectorAll('button:not(:disabled)')], wait = e => e.preventDefault()
    on.forEach(x => x.disabled = true); d.addEventListener('cancel', wait)
    try { await task() } catch { notice('通信を確認してもう一度お試しください。') }
    finally { on.forEach(x => x.disabled = false); busy = false; d.removeEventListener('cancel', wait) }
  }
}

// box の中の方法のボタンを働かせる。ui: { dialog, notice }。done(r, way) は、できた時に呼ぶ。back は、メールの画面から戻る所
export function bindWays(d, box, ui, { mode, picks = () => ({}), done, back }) {
  const lock = locker(d, ui.notice)
  box.onclick = e => {
    const way = e.target.closest('[data-way]')?.dataset.way
    if (!way) return
    if (way === 'email') return mailDialog(ui, { mode, picks: picks(), done, back })
    lock(async () => {
      const r = await signIn(way, mode, picks())
      if (r.token || r.linked) return done(r, way)
      ui.notice(r.other ? OTHER(way) : r.error || LABEL[way] + 'の画面を閉じました。')
    })
  }
}

// メール: 住所 → 6桁の番号
const VERB = { enter: '続ける', link: '登録する', login: '切り替える' }
export function mailDialog(ui, o) {
  const d = ui.dialog(page(ui.left(), '<h2>メールで' + VERB[o.mode] + '</h2><p>6桁の番号を送ります。パスワードはいりません。</p><form><input id="mail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" maxlength="254" placeholder="メールアドレス" aria-label="メールアドレス" required><button class="cta">番号を送る</button></form><div class="links"><button id="back"><span>‹　戻る</span></button></div>'), 'mail')
  const lock = locker(d, ui.notice)
  d.querySelector('#back').onclick = o.back
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const email = d.querySelector('#mail').value.trim(); lock(async () => { const r = await mailCode(email, o.mode); r.flow ? codeDialog(ui, o, email, r) : ui.notice(r.error) }) }
  d.querySelector('#mail').focus()
}
function codeDialog(ui, o, email, sent) {
  const d = ui.dialog(page(ui.left(), '<h2>番号を入れる</h2><p id="to"></p><form><input id="num" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000" aria-label="6桁の番号" required><button class="cta">' + VERB[o.mode] + '</button></form><div class="links"><button id="back"><span>‹　メールを直す</span></button><button id="more"><span>もう一度送る</span></button></div>'), 'code')
  const lock = locker(d, ui.notice), num = d.querySelector('#num')
  d.querySelector('#to').textContent = email + ' に送りました。' + sent.minutes + '分以内に入れてください。'
  num.oninput = () => { num.value = num.value.normalize('NFKC').replace(/\D/g, ''); if (num.value.length === 6) d.querySelector('form').requestSubmit?.() }   // 全角で打っても通る。6桁そろったら、そのまま進む
  d.querySelector('#back').onclick = () => mailDialog(ui, o)
  d.querySelector('#more').onclick = () => lock(async () => { const r = await mailCode(email, o.mode); if (r.flow) { sent = r; num.value = '' } ui.notice(r.flow ? '新しい番号を送りました。前の番号ではなく、新しい方を入れてください。' : r.error) })
  d.querySelector('form').onsubmit = e => { e.preventDefault(); lock(async () => { const r = await mailEnter(sent.flow, num.value, o.mode, o.picks); if (r.token || r.linked) return o.done(r, 'email'); ui.notice(r.other ? OTHER('email') : r.error) }) }
  num.focus()
}

const returnHome = () => location.replace(window.NOIR_SERVER ? 'index.html' : '/')
// アカウント画面: 今の登録の様子、足せる方法、切り替え、ログアウト。reopen はこの画面を開き直す。arrive は切り替えたあと
export async function bindAccount(d, api, ui, { reopen, arrive }) {
  const original = localStorage.noirToken, state = d.querySelector('#account-state'), box = d.querySelector('#ways'), swap = d.querySelector('#swap'), out = d.querySelector('#signout')
  const lock = locker(d, ui.notice)
  let mine
  const [list, r] = await Promise.all([ways(), api('profile/status').catch(() => null)])
  if (!state.isConnected || original !== localStorage.noirToken) return
  if (!r) return void (state.textContent = '登録の状態を確認できません。もう一度開いてください。')
  ui.facts(d, r)
  mine = r.methods || (r.linked ? ['apple'] : [])
  state.textContent = mine.length ? '機種を変えても、続きから遊べます。' :
    list.length ? 'まだゲストです。登録すると、機種を変えても続きから遊べます。今のチップと持ち物はそのまま残ります。' : 'ゲストで遊んでいます。'
  box.innerHTML = wayRows(list, mine)
  box.hidden = !box.innerHTML
  swap.hidden = !list.length; out.hidden = !mine.length
  bindWays(d, box, ui, { mode: 'link', back: reopen, done: async () => { await reopen(); ui.notice(DONE + '。') } })
  swap.onclick = () => {
    const x = ui.dialog(page(ui.left(), '<h2>前のデータに切り替える</h2><p>前に登録した方法を選んでください。<br>今のデータと合わさることはありません。' + (mine.length ? '' : '<b>今のデータはまだ登録していないので、切り替えると戻れなくなります。</b>') + '</p><div class="ways">' + wayButtons(list, 'で切り替える') + '</div><div class="links"><button id="back"><span>‹　やめる</span></button></div>'), 'swap')
    x.querySelector('#back').onclick = reopen
    bindWays(x, x.querySelector('.ways'), ui, { mode: 'login', back: reopen, done: arrive })
  }
  out.onclick = () => lock(async () => {
    if (!confirm('この端末だけログアウトしますか？ 戻るときは、' + mine.map(w => LABEL[w]).join('か') + 'で入ってください。')) return
    const r = await api('profile/logout', { confirm: 'logout' })
    if (r.ok) { changeSession('', original); returnHome() }
  })
}
