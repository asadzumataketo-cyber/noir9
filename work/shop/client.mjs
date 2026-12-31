// 買う・前に買った物を戻す・Apple でサインイン・退会(画面の側)。決めるのはサーバー。
// アプリに購入の部品(NativePurchases)とサインインの部品(AppleSignIn)が入っている時だけ動く。ブラウザ版では「アプリ版で」と出す。
import { server, plug } from '../mobile.mjs'
const LS = localStorage
export async function post(path, body = {}) {
  const r = await fetch(server().http + '/api/' + path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(LS.noirToken && { Authorization: 'Bearer ' + LS.noirToken }) }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (r.status >= 500 || !r.ok && !j.error) throw Error('つながりませんでした。もう一度お試しください'); return j
}
// 買えるのは iPhone のアプリだけ(サーバーが確かめられるのは Apple の記録だけ)
export const canBuy = () => window.Capacitor?.getPlatform?.() === 'ios' && !!plug('NativePurchases')?.purchaseProduct
const finish = id => plug('NativePurchases').acknowledgePurchase({ purchaseToken: id }).catch(() => {})
// サーバーが受け取るまで、店の記録は「済み」にしない。途中で通信が切れても、次に開いた時にもう一度送れる
// (部品が先に「済み」にしないように、mobile/capacitor.config.json で autoFinishTransactions を false にしてある)
async function hand(t) { const r = await post('shop/purchase', { jws: t.jwsRepresentation }); if (r.ok) await finish(t.transactionId); return r }
const word = e => (e?.message || '') + ' ' + (e?.code || ''), stopped = e => /cancel|キャンセル/i.test(word(e))

// 戻り値: { ok } / { need:'birth' } / { cancel } / { wait:'ask' 承認待ち } / { wait:'net' 支払いは済み、届けるのはこれから } / { error }
let busy = false   // 二重に押しても、買う画面は1つだけ
export async function buyPass(birth) {
  if (!canBuy()) return { error: '購入はアプリ版でできます' }
  if (busy) return { cancel: true }
  busy = true
  try {
    const P = plug('NativePurchases'), r = await post('shop/ready', birth ? { birth } : {}); if (!r.ok) return r
    let t; try { t = await P.purchaseProduct({ productIdentifier: r.product, productType: 'inapp', quantity: 1, appAccountToken: r.token, autoAcknowledgePurchases: false }) } catch (e) { return stopped(e) ? { cancel: true } : /pending/i.test(word(e)) ? { wait: 'ask' } : /cannot find product/i.test(word(e)) ? { error: 'この商品は、まだ準備中です' } : { error: '購入は終わっていません。もう一度お試しください' } }
    try { return await hand(t) } catch { return { wait: 'net' } }
  } finally { busy = false }
}
// 先に、この端末にある記録だけで戻す。無ければ Apple に問い合わせる(この時だけ、Apple の確認の画面が出ることがある)
export async function restore() {
  if (!canBuy()) return { error: 'アプリ版で戻せます' }
  const P = plug('NativePurchases'), all = async () => { let last = null; for (const t of (await P.getPurchases({ productType: 'inapp' })).purchases) if (t.jwsRepresentation) { last = await hand(t); if (last.ok) return last } return last }
  try { const r = await all(); if (r?.ok) return r; await P.restorePurchases(); return await all() || { error: '戻せる購入は見つかりませんでした' } } catch (e) { return stopped(e) ? { cancel: true } : { error: '確かめられませんでした。時間をおいてください' } }
}
// まだ「済み」になっていない購入を、開いた時に届け直す
export async function resume() { if (busy || !canBuy() || !LS.noirToken) return false; try { const { transactions } = await plug('NativePurchases').getUnfinishedTransactions(); let ok = false; for (const t of transactions) if (t.jwsRepresentation && (await hand(t)).fresh) ok = true; return ok } catch { return false } }
// 開いている間に届いた購入(保護者の承認が下りた時など)
export function onBought(f) { try { if (canBuy()) plug('NativePurchases').addListener('transactionUpdated', t => { if (LS.noirToken && t?.jwsRepresentation && !t.revocationDate) hand(t).then(r => r.fresh && !busy && f(), () => {}) }) } catch {} }

// NOIR_SIGNIN は、アプリを作る時に入る印(pack.cjs)。Apple の許可が入っていない版では、押しても必ず失敗するので出さない
export const canApple = () => window.Capacitor?.getPlatform?.() === 'ios' && !!window.NOIR_SIGNIN?.apple && !!plug('AppleSignIn')?.signIn
// mode と、ほかの方法(Google・メール)は account/methods.mjs
import { authenticate } from '../account/session.mjs'
export function apple(mode, extra) {
  return authenticate({ plugin: plug('AppleSignIn'), mode, post, extra })
}
export async function leave() { const r = await post('account/delete', { confirm: '退会する' }); if (r.ok) for (const k of ['noirToken', 'noirGear', 'noirTrial']) delete LS[k]; return r }
