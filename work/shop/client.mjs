// 買う・前に買った物を戻す・Apple でサインイン・退会(画面の側)。決めるのはサーバー。
// アプリに購入の部品(NativePurchases)とサインインの部品(AppleSignIn)が入っている時だけ動く。ブラウザ版では「アプリ版で」と出す。
import { server, plug } from '../mobile.mjs'
const LS = localStorage
export async function post(path, body = {}) {
  const r = await fetch(server().http + '/api/' + path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(LS.noirToken && { Authorization: 'Bearer ' + LS.noirToken }) }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (!r.ok && !j.error) throw Error('つながりませんでした。もう一度お試しください'); return j
}
export const canBuy = () => !!plug('NativePurchases')
const finish = id => plug('NativePurchases').acknowledgePurchase({ purchaseToken: id }).catch(() => {})
// サーバーが受け取るまで、店の記録は「済み」にしない。途中で通信が切れても、次に開いた時にもう一度送れる
async function hand(t) { const r = await post('shop/purchase', { jws: t.jwsRepresentation }); if (r.ok) await finish(t.transactionId); return r }

// 戻り値: { ok } / { need:'birth' } / { cancel } / { wait } / { error }
export async function buyPass(birth) {
  const P = plug('NativePurchases'); if (!P) return { error: '購入はアプリ版でできます' }
  const r = await post('shop/ready', birth ? { birth } : {}); if (!r.ok) return r
  let t; try { t = await P.purchaseProduct({ productIdentifier: r.product, productType: 'inapp', quantity: 1, appAccountToken: r.token, autoAcknowledgePurchases: false }) } catch (e) { return /cancel/i.test(e?.message || e?.code || '') ? { cancel: true } : /pending/i.test(e?.message || '') ? { wait: true } : { error: '購入は終わっていません。もう一度お試しください' } }
  try { return await hand(t) } catch { return { wait: true } }
}
export async function restore() {
  const P = plug('NativePurchases'); if (!P) return { error: 'アプリ版で戻せます' }
  try { await P.restorePurchases(); const { purchases } = await P.getPurchases({ productType: 'inapp' }); let last = { error: '戻せる購入は見つかりませんでした' }; for (const t of purchases) if (t.jwsRepresentation) { last = await hand(t); if (last.ok) return last } return last } catch (e) { return { error: '確かめられませんでした。時間をおいてください' } }
}
// 前に途中で切れた購入を、開いた時に届け直す
export async function resume() { const P = plug('NativePurchases'); if (!P || !LS.noirToken) return false; try { const { purchases } = await P.getPurchases({ productType: 'inapp' }); let ok = false; for (const t of purchases) if (t.jwsRepresentation && (await hand(t)).fresh) ok = true; return ok } catch { return false } }

export const canApple = () => !!plug('AppleSignIn')
// mode: 'link' 今のアカウントを守る / 'login' 前のアカウントに戻る
export async function apple(mode) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('')
  let r; try { r = await plug('AppleSignIn').signIn({ nonce, scopes: [] }) } catch (e) { return { cancel: true } }
  const j = await post('apple/' + mode, { token: r.idToken, nonce }); if (j.token) LS.noirToken = j.token; return j
}
export async function leave() { const r = await post('account/delete', { confirm: '退会する' }); if (r.ok) for (const k of ['noirToken', 'noirGear', 'noirTrial']) delete LS[k]; return r }
