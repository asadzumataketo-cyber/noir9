// 登録の方法(Apple・Google・メール)の画面側。決めるのはサーバー(identity.mjs)。
// 使えない方法は ways() に出さないので、鍵や部品がない間はボタンも出ない:
//   Apple  iPhone のアプリで、部品と Apple の許可が入っている時
//   Google ブラウザでは、サーバーに Google の設定がある時。アプリでは、さらに Google の部品が入っている時
//   メール サーバーに、メールを送る設定がある時
import { server, plug } from '../mobile.mjs'
import { apple, canApple, post } from '../shop/client.mjs'
import { authenticate, settle, randomHex } from './session.mjs'

const RETURN = 'noirGoogle', current = () => localStorage.getItem('noirToken') || ''
const digest = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const hex = a => Array.from(a, b => b.toString(16).padStart(2, '0')).join('')
const b64 = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

let google = null
export async function ways() {
  try {
    const r = await fetch(server().http + '/api/signin', { cache: 'no-store' }), v = r.ok ? await r.json() : {}
    google = v.google
    return [v.apple && canApple() && 'apple', google && (!server().app || window.NOIR_SIGNIN?.google && plug('GoogleSignIn')?.signIn) && 'google', v.email && 'email'].filter(Boolean)
  } catch { return [] }
}

export function signIn(way, mode, picks) {
  const extra = mode === 'enter' ? { picks } : {}
  if (way === 'apple') return apple(mode, extra)
  if (!server().app) return leaveForGoogle(mode, extra)
  const P = plug('GoogleSignIn')
  // Google の証明には、合言葉のハッシュの方を入れる(サーバーは元の値で確かめる)
  return authenticate({ provider: 'google', mode, post, extra, plugin: { signIn: async ({ nonce }) => { await P.initialize({ clientId: google }); return P.signIn({ nonce: hex(await digest(nonce)) }) } } })
}

// ブラウザ: Google の画面へ移り、/lounge に戻ってくる。戻った時に使う値は、このタブだけに置く
async function leaveForGoogle(mode, extra) {
  const keep = { mode, extra, state: randomHex(16), nonce: randomHex(24), verifier: randomHex(32), hash: location.hash, who: current().split('.')[0], at: Date.now() }
  const q = new URLSearchParams({ client_id: google, redirect_uri: location.origin + '/lounge', response_type: 'code', scope: 'openid', state: keep.state, nonce: hex(await digest(keep.nonce)), code_challenge: b64(await digest(keep.verifier)), code_challenge_method: 'S256', prompt: 'select_account' })
  sessionStorage.setItem(RETURN, JSON.stringify(keep))
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q)
  return new Promise(ok => addEventListener('pageshow', e => e.persisted && ok({ cancel: true }), { once: true }))   // 「戻る」で帰ってきた時
}
// 開いた時に1回呼ぶ。Google から戻った所でなければ null
export async function googleReturn() {
  const q = new URLSearchParams(location.search), raw = sessionStorage.getItem(RETURN)
  if (!q.has('state') || !q.has('code') && !q.has('error')) return null
  let keep = null; try { keep = JSON.parse(raw) } catch {}
  sessionStorage.removeItem(RETURN)
  history.replaceState(null, '', location.pathname + (keep?.hash || ''))   // 住所にコードを残さない
  if (!keep || keep.state !== q.get('state') || Date.now() - keep.at > 600000) return { error: 'Googleの確認が途中で切れました。もう一度お試しください。' }
  if (q.has('error')) return { mode: keep.mode, ...(q.get('error') === 'access_denied' ? { cancel: true } : { error: 'Googleの認証ができませんでした。もう一度お試しください。' }) }
  if (current().split('.')[0] !== keep.who) return { error: 'アカウントが変更されました。もう一度お試しください。' }
  return { mode: keep.mode, ...await settle({ provider: 'google', mode: keep.mode, post, current: current(), body: { ...keep.extra, code: q.get('code'), verifier: keep.verifier, nonce: keep.nonce } }) }
}

// メール: 番号を送る → 届いた6桁を入れる
export const mailCode = (email, mode) => post('email/start', { email, ...(mode === 'link' && { link: true }) }).catch(e => ({ error: e.message }))
export const mailEnter = (flow, code, mode, picks) => settle({ provider: 'email', mode, post, current: current(), body: { flow, code, ...(mode === 'enter' && { picks }) } })
