// 買う画面の側(work/shop/client.mjs)と受け口を、つないで通す試験。NOIR_TEST_DB=postgres://…(試験用の空の PostgreSQL)と openssl が要る。
// iPhone の店の代わりに、@capgo/native-purchases 9.0.1 の iOS の中身(Swift)と同じ返し方をする偽物を置く。本物の Apple での購入は、これでは確かめられない。
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadCatalog } from './cosmetics/load.mjs'
import { createApi } from './api.mjs'
import { MISSIONS } from './season/missions.mjs'
import { Book } from './season/book.mjs'
import { Shop, BUNDLE, PRODUCT } from './shop/shop.mjs'
import { chain } from './shop/testkeys.mjs'
const db = process.env.NOIR_TEST_DB; if (!db) { console.log('NOIR_TEST_DB がないので省略'); process.exit(0) }

// ── 受け口(本物と同じ createApi・Shop・PostgreSQL。信じる証明書だけ、試験用の物) ──
const K = chain('buy'), cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))), { Store } = await import('./store/store.mjs'), st = new Store(db, cat); await st.init()
const month = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7), book = new Book({ store: st, catalog: cat, first: month, sale: true }), shop = new Shop({ store: st, book, sandbox: true, root: K.root })
const api = createApi({ store: st, catalog: cat, allowOrigin: () => true, book, shop }); let net = 'ok', posts = 0, ip = 0
const http = createServer((q, r) => {
  const path = q.url.split('?')[0]; q.headers['cf-connecting-ip'] = '10.1.' + (++ip >> 8) + '.' + (ip & 255); if (path === '/api/shop/purchase') { posts++
    if (net === 'cut') return q.socket.destroy()                                   // 届く前に切れた
    if (net === '500') { r.writeHead(500); return r.end('{"error":"x"}') }
    if (net === 'lost') { const w = r.end.bind(r); r.end = () => { r.socket.destroy(); return r }; void w }   // サーバーは書いたが、返事が届かない
  }
  void api(q, r, path)
}); process.env.RENDER = '1'; await new Promise(ok => http.listen(0, '127.0.0.1', ok))

// ── 偽物の店と端末 ──
class Shelf {   // 1つの Apple のアカウントの購入の記録
  constructor() { Object.assign(this, { all: [], mode: 'buy', sheets: 0, syncs: 0, away: [], ear: null }) }
  make(token, o = {}) { const id = String(Date.now() * 100 + Math.floor(Math.random() * 100)) + this.all.length, now = Date.now(); return { id, done: false, jws: K.sign({ transactionId: id, originalTransactionId: id, bundleId: BUNDLE, productId: PRODUCT.s1, environment: 'Sandbox', purchaseDate: now, originalPurchaseDate: now, signedDate: now, appAccountToken: token, ...o }) } }
  view(t) { return { transactionId: t.id, jwsRepresentation: t.jws, productIdentifier: PRODUCT.s1, productType: 'inapp' } }
  plugin() {
    const self = this
    return {
      async purchaseProduct(o) {
        assert.equal(o.autoAcknowledgePurchases, false); assert.equal(o.quantity, 1); assert.equal(o.productIdentifier, PRODUCT.s1); self.sheets++; await new Promise(ok => setTimeout(ok, 30))
        if (self.mode === 'cancel') throw Error('User cancelled'); if (self.mode === 'ask') { self.token = o.appAccountToken; throw Error('Transaction pending') }
        if (self.mode === 'none') throw Error('Cannot find product for id ' + o.productIdentifier); if (self.mode === 'offline') throw Error('ネットワークに接続できません')
        let t = self.all.find(t => !t.away); if (!t) self.all.push(t = self.make(o.appAccountToken)); return { ...self.view(t), needsFinish: true }   // 消えない買い切りは、2度目も前の記録が返る(お金はかからない)
      },
      async acknowledgePurchase({ purchaseToken }) { assert(/^\d+$/.test(purchaseToken)); const t = self.all.find(t => t.id === purchaseToken); if (!t) throw Error('Transaction not found or already finished'); t.done = true },
      async getUnfinishedTransactions() { return { transactions: self.all.filter(t => !t.done && !t.away).map(t => ({ ...self.view(t), needsFinish: true })) } },
      async getPurchases() { return { purchases: self.all.filter(t => !t.away).map(t => self.view(t)) } },
      async restorePurchases() { self.syncs++; if (self.mode === 'cancel') throw Error('要求がキャンセルされました'); if (self.mode === 'offline') throw Error('ネットワークに接続できません'); for (const t of self.all) t.away = false },
      addListener(n, f) { assert.equal(n, 'transactionUpdated'); self.ear = f }
    }
  }
}
const box = {}; globalThis.localStorage = new Proxy(box, { get: (o, k) => k === 'getItem' ? n => o[n] ?? null : k === 'setItem' ? (n, v) => o[n] = String(v) : k === 'removeItem' ? n => { delete o[n] } : o[k] })
globalThis.sessionStorage = { getItem: () => null, removeItem() {}, setItem() {} }
let shelf = new Shelf(), platform = 'ios'; globalThis.location = { origin: 'http://127.0.0.1:' + http.address().port, host: '127.0.0.1:' + http.address().port, protocol: 'http:', search: '', hash: '' }
globalThis.window = { NOIR_SERVER: location.origin, Capacitor: { getPlatform: () => platform, get Plugins() { return { NativePurchases: shelf.plugin() } } } }
globalThis.addEventListener = () => {}
const C = await import('./shop/client.mjs')
const person = async () => { const r = await st.register(), u = await st.auth(r.token); box.noirToken = r.token; shelf = new Shelf(); await book.view(u.id); return { ...u, token: r.token } }
const chips = async u => Number((await st.wallet(u.id)).chips), slips = async u => (await st.q('select count(*)::int n from tickets where player_id=$1', [u.id])).rows[0].n, prem = async u => (await book.view(u.id)).me.premium, rows = async u => (await st.q('select count(*)::int n from purchases where player_id=$1', [u.id])).rows[0].n
const same = async (u, f) => { const a = [await chips(u), await slips(u)]; await f(); assert.deepEqual([await chips(u), await slips(u)], a, '購入の前後で、チップもくじ券も変わらない') }
const birth = '1990-04'

// 買う: 生まれた年と月 → 店 → サーバー → 済み
let u = await person(); assert.deepEqual(await C.buyPass(), { need: 'birth' }); assert.equal(shelf.sheets, 0)
for (const m of MISSIONS.slice(0, 20)) await st.q("insert into season_clears(season_id,player_id,mission,source) values($1,$2,$3,'answer') on conflict do nothing", [month, u.id, m.id]); await book.view(u.id)
await same(u, async () => { const r = await C.buyPass(birth); assert(r.ok && r.fresh); assert(await prem(u)); assert(shelf.all[0].done) })
assert.equal(await rows(u), 1); assert(/もう買って/.test((await C.buyPass()).error)); assert.equal(shelf.sheets, 1)
const sold = u, soldShelf = shelf

// 途中でやめる・商品がまだない・店につながらない: 何も残らず、もう一度買える
u = await person(); for (const [m, want] of [['cancel', { cancel: true }], ['none', { error: 'この商品は、まだ準備中です' }], ['offline', { error: '購入は終わっていません。もう一度お試しください' }]]) { shelf.mode = m; assert.deepEqual(await C.buyPass(birth), want); assert.equal(await prem(u), false); assert.equal(await rows(u), 0) }
// 二重に押す: 買う画面は1つ、記録は1件
shelf.mode = 'buy'; const s0 = shelf.sheets; await same(u, async () => { const two = await Promise.all([C.buyPass(), C.buyPass(), C.buyPass()]); assert.equal(two.filter(r => r.ok).length, 1); assert.equal(two.filter(r => r.cancel).length, 2) }); assert.equal(shelf.sheets, s0 + 1); assert.equal(await rows(u), 1)

// 支払いのあとで通信が切れる(3通り): 済みにせず、次に開いた時に届く。届くのは1回だけ
for (const cut of ['cut', '500', 'lost']) {
  u = await person(); await same(u, async () => {
    net = cut; assert.deepEqual(await C.buyPass(birth), { wait: 'net' }); assert.equal(shelf.all[0].done, false); assert.equal(await prem(u), cut === 'lost'); assert.equal(await C.resume(), false)
    net = 'ok'; assert.equal(await C.resume(), cut !== 'lost'); assert(await prem(u)); assert(shelf.all[0].done); const n = posts; assert.equal(await C.resume(), false); assert.equal(posts, n); assert.equal(await rows(u), 1)
  })
}
// 承認待ち: まだ開かない。承認が下りた知らせで開く。同じ知らせが2回来ても1回だけ
u = await person(); shelf.mode = 'ask'; let bells = 0; await same(u, async () => {
  C.onBought(() => bells++); assert.deepEqual(await C.buyPass(birth), { wait: 'ask' }); assert.equal(await prem(u), false); assert.equal(await C.resume(), false)
  const t = shelf.make(shelf.token); shelf.all.push(t); for (let i = 0; i < 2; i++) shelf.ear({ ...shelf.view(t), needsFinish: true }); for (let i = 0; i < 100 && !(bells && t.done); i++) await new Promise(ok => setTimeout(ok, 20))
  await new Promise(ok => setTimeout(ok, 100)); assert.equal(bells, 1); assert(t.done); assert(await prem(u)); assert.equal(await rows(u), 1)
})
// 承認が、アプリを閉じている間に下りた: 次に開いた時に届く
u = await person(); shelf.mode = 'ask'; await C.buyPass(birth); shelf.all.push(shelf.make(shelf.token)); assert.equal(await C.resume(), true); assert(await prem(u))

// 復元: 端末に記録があれば Apple に聞かずに戻る。なければ聞いて戻る。何もない・やめた・つながらない
box.noirToken = sold.token; shelf = soldShelf; assert((await C.restore()).ok); assert.equal(shelf.syncs, 0); shelf.all[0].away = true; assert((await C.restore()).ok); assert.equal(shelf.syncs, 1); assert.equal(await rows(sold), 1)
u = await person(); assert(/見つかりません/.test((await C.restore()).error)); shelf.mode = 'cancel'; assert.deepEqual(await C.restore(), { cancel: true }); shelf.mode = 'offline'; assert(/確かめられません/.test((await C.restore()).error))
// 別の NOIR 9 のアカウントでは戻せない。店の記録も「済み」にしない
shelf = soldShelf; assert(/別のアカウント/.test((await C.restore()).error)); assert.equal(await prem(u), false)

// 返金: 有料の物だけ外れる。返金された購入は、復元しても戻らない。返金の取り消しで戻る
box.noirToken = sold.token; const j = soldShelf.all[0], notice = (type, at) => fetch(location.origin + '/api/apple/notifications', { method: 'POST', body: JSON.stringify({ signedPayload: K.sign({ notificationType: type, signedDate: at, data: { signedTransactionInfo: j.jws } }) }) }).then(r => r.json())
await same(sold, async () => { assert.equal((await notice('REFUND', Date.now())).status, 'refunded'); assert.equal(await prem(sold), false); assert(/返金/.test((await C.restore()).error)); assert.equal(await prem(sold), false); assert.equal((await notice('REFUND_REVERSED', Date.now() + 10)).status, 'active'); assert(await prem(sold)) })

// 売っていない時(ふだんの設定)・Android・ブラウザ: 買う画面は開かない。買った人の届け直しは、売っていなくても通る
u = await person(); book.saleOn = false; assert(/販売していません/.test((await C.buyPass(birth)).error)); assert.equal(shelf.sheets, 0); shelf.all.push(shelf.make((await (async () => { const { buyerToken } = await import('./shop/shop.mjs'); return buyerToken(u.publicId) })()))); assert.equal(await C.resume(), true)
for (const p of ['android', 'web']) { platform = p; assert.equal(C.canBuy(), false); assert((await C.buyPass()).error); assert((await C.restore()).error); assert.equal(await C.resume(), false) }

// アプリの設定: 部品の版は固定、店の記録を部品が先に「済み」にしない
const conf = f => JSON.parse(readFileSync(new URL('../mobile/' + f, import.meta.url))); assert.equal(conf('package.json').dependencies['@capgo/native-purchases'], '9.0.1'); assert.equal(conf('capacitor.config.json').plugins.NativePurchases.autoFinishTransactions, false)
http.close(); http.closeAllConnections(); await st.close(); console.log('buytest PASS(買う・やめる・二重に押す・通信切れ3通り・承認待ち・復元・返金と取り消し・チップとくじ券は増えない)')
