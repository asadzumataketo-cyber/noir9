// 同じ端末の別アカウントに前の装備や対戦復帰情報を渡さない。
export function changeSession(next, expected, ls = localStorage, ss = sessionStorage) {
  if ((ls.getItem('noirToken') || '') !== expected) throw Error('アカウントが切り替わりました。開き直してください。')
  if (next === expected) return
  if (next) ls.setItem('noirToken', next)
  else ls.removeItem('noirToken')
  for (const k of ['noirGear', 'noirTrial']) ls.removeItem(k)
  ss.removeItem('seat')
}

export const LABEL = { apple: 'Apple', google: 'Google', email: 'メール' }
export const randomHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,'0')).join('')

// 確かめる物(body)をサーバーへ送り、返ってきたアカウントにこの端末を切り替える。3つの方法で共通。
// mode: link 今のアカウントに付ける / login 前のアカウントに戻る / enter 前の物があれば戻り、なければ作る
export async function settle({ provider, mode, body, current, post, ls = localStorage, ss = sessionStorage }) {
  if ((ls.getItem('noirToken') || '') !== current) return { error: 'アカウントが変更されました。開き直してください。' }
  try {
    const r = await post(provider + '/' + mode, body)
    if (r?.error || r?.other) return r
    if (mode === 'link' && r?.linked) return r
    if (mode === 'link' || typeof r?.token !== 'string' || !r.token) return { error: 'サインインを確認できませんでした。' }
    changeSession(r.token, current, ls, ss)
    return r
  } catch { return { error: '接続とアカウントを確認し、もう一度お試しください。' } }
}

// アプリの部品で本人を確かめる(Apple・Google)。plugin.signIn は { idToken } を返す
export async function authenticate({ plugin, provider = 'apple', mode, post, extra = {}, ls = localStorage, ss = sessionStorage }) {
  const current = ls.getItem('noirToken') || '', name = LABEL[provider]
  if (!plugin || !['login', 'link', 'enter'].includes(mode)) return { error: 'この端末では' + name + '連携を利用できません。' }
  if (mode === 'link' && !current) return { error: '先にゲストで始めてください。' }
  const nonce = randomHex(24)
  let result
  try { result = await plugin.signIn({ nonce, scopes: [] }) }
  catch (e) {
    return e?.code === 'SIGN_IN_CANCELED' || e?.code === 'CANCELED' || e?.code === '1001' ? { cancel: true } : { error: name + 'の認証ができませんでした。もう一度お試しください。' }
  }
  if (!result?.idToken) return { error: name + 'の認証結果を確認できませんでした。' }
  return settle({ provider, mode, post, current, ls, ss, body: { ...extra, token: result.idToken, nonce } })
}
