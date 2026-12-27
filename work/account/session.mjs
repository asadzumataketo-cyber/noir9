// 同じ端末の別アカウントに前の装備や対戦復帰情報を渡さない。
export function changeSession(next, expected, ls = localStorage, ss = sessionStorage) {
  if ((ls.getItem('noirToken') || '') !== expected) throw Error('アカウントが切り替わりました。開き直してください。')
  if (next === expected) return
  if (next) ls.setItem('noirToken', next)
  else ls.removeItem('noirToken')
  for (const k of ['noirGear', 'noirTrial']) ls.removeItem(k)
  ss.removeItem('seat')
}

export async function authenticate({ plugin, mode, post, ls = localStorage, ss = sessionStorage }) {
  const current = ls.getItem('noirToken') || ''
  if (!plugin || !['login', 'link'].includes(mode)) return { error: 'この端末ではApple連携を利用できません。' }
  if (mode === 'link' && !current) return { error: '先にゲストで始めてください。' }
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2,'0')).join('')
  let result
  try { result = await plugin.signIn({ nonce, scopes: [] }) }
  catch (e) {
    return e?.code === 'SIGN_IN_CANCELED' || e?.code === 'CANCELED' || e?.code === '1001' ? { cancel: true } : { error: 'Appleの認証ができませんでした。もう一度お試しください。' }
  }
  if (!result?.idToken) return { error: 'Appleの認証結果を確認できませんでした。' }
  if ((ls.getItem('noirToken') || '') !== current) return { error: 'アカウントが変更されました。開き直してください。' }
  try {
    const r = await post('apple/' + mode, { token: result.idToken, nonce })
    if (r?.error || r?.other) return r
    if (mode === 'link' && r?.linked) return r
    if (mode !== 'login' || typeof r?.token !== 'string' || !r.token) return { error: 'サインインを確認できませんでした。' }
    changeSession(r.token, current, ls, ss)
    return r
  } catch { return { error: '接続とアカウントを確認し、もう一度お試しください。' } }
}
