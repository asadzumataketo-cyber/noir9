// 買い物・返金・復元・Apple でサインイン・退会の試験。NOIR_TEST_DB=postgres://…(試験用の空の PostgreSQL)と openssl が要る。
// Apple の代わりに、その場で作った証明書で署名する(本物の Apple の証明書ではないので、ふだんの設定では必ず断られることも確かめる)。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, generateKeyPairSync, sign, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCatalog } from './cosmetics/load.mjs'
import { REWARDS } from './season/rewards.mjs'
import { MISSIONS } from './season/missions.mjs'
import { order } from './season/pass.mjs'
import { Book } from './season/book.mjs'
import { verifyJws, AppleId } from './shop/apple.mjs'
import { Shop, BUNDLE, PRODUCT, buyerToken, ageAt, cap } from './shop/shop.mjs'
const db = process.env.NOIR_TEST_DB; if (!db) { console.log('NOIR_TEST_DB がないので省略'); process.exit(0) }

// ── 証明書3枚 ──
const dir = mkdtempSync(join(tmpdir(), 'noir-shop-')), f = n => join(dir, n), ssl = (...a) => execFileSync('openssl', a, { stdio: ['ignore', 'pipe', 'pipe'] })
function chain(tag, leafOid = '1.2.840.113635.100.6.11.1') {
  for (const n of ['r', 'm', 'l']) ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', f(tag + n + '.key'))
  ssl('req', '-x509', '-new', '-key', f(tag + 'r.key'), '-subj', '/CN=Test Root ' + tag, '-days', '900', '-out', f(tag + 'r.pem'))
  const issue = (n, by, ext) => { writeFileSync(f(tag + n + '.ext'), ext); ssl('req', '-new', '-key', f(tag + n + '.key'), '-subj', '/CN=Test ' + n + tag, '-out', f(tag + n + '.csr')); ssl('x509', '-req', '-in', f(tag + n + '.csr'), '-CA', f(tag + by + '.pem'), '-CAkey', f(tag + by + '.key'), '-CAcreateserial', '-days', '800', '-extfile', f(tag + n + '.ext'), '-out', f(tag + n + '.pem')) }
  issue('m', 'r', 'basicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=DER:0500\n'); issue('l', 'm', `basicConstraints=critical,CA:FALSE\n${leafOid}=DER:0500\n`)
  const c = ['l', 'm', 'r'].map(n => new X509Certificate(readFileSync(f(tag + n + '.pem')))), key = createPrivateKey(readFileSync(f(tag + 'l.key')))
  const e = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  return { root: createHash('sha256').update(c[2].raw).digest('hex'), sign: (body, x5c = c.map(x => x.raw.toString('base64')), alg = 'ES256') => { const d = e({ alg, x5c }) + '.' + e(body); return d + '.' + sign('sha256', Buffer.from(d), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url') }, c }
}
const A = chain('a'), B = chain('b'), C = chain('c', '1.2.3.4'), O = { root: A.root }
let now = Date.now() + 5000; const body = { a: 1, signedDate: Date.now() }, ok = A.sign(body)
assert.deepEqual(verifyJws(ok, { ...O, now }), body)
const bad = (j, o = O, m) => assert.throws(() => verifyJws(j, { ...o, now }), m)
bad(ok, {}, /Apple の証明書ではない/)                                             // ふだんの設定(本物の Apple だけ)では、作った証明書は通らない
bad(B.sign(body)); bad(C.sign(body), { root: C.root }, /用途/); bad(ok.replace(/\.[^.]+\./, '.' + Buffer.from('{"a":2}').toString('base64url') + '.'), O, /署名/)   // 別の証明書、用途違い、中身の書き換え
bad(A.sign(body, [...B.c.slice(0, 2), A.c[2]].map(x => x.raw.toString('base64')))); bad(A.sign(body, undefined, 'none')); bad('a.b'); bad(null); bad(A.sign({ signedDate: Date.parse('2060-01-01') }))

// ── 店 ──
const cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))), { Store } = await import('./store/store.mjs'), st = new Store(db, cat); await st.init()
const J = s => Date.parse(s + '+09:00'); now = Math.max(Date.now(), 0); const month = new Date(now + 9 * 3600e3).toISOString().slice(0, 7), clock = () => now
const book = new Book({ store: st, catalog: cat, first: month, sale: true, now: clock }), shopOpts = { store: st, book, sandbox: true, root: A.root, now: clock }, shop = new Shop(shopOpts), reg = async () => st.auth((await st.register()).token)
let n = Date.now(); const buy = (u, o = {}) => A.sign({ transactionId: String(++n), originalTransactionId: String(n), bundleId: BUNDLE, productId: PRODUCT.s1, environment: 'Sandbox', purchaseDate: now, originalPurchaseDate: now, appAccountToken: buyerToken(u.publicId), signedDate: now, ...o }), note = (type, t, at = now) => A.sign({ notificationType: type, signedDate: at, data: { signedTransactionInfo: t } })

// 売るのは、有料の10個が全部できてから
assert.equal(REWARDS.every(r => r.track === 'free' || r.ready), book.sale().on); const u = await reg(); if (!book.sale().on) assert((await shop.ready(u)).error); book.sale = () => ({ on: true, price: 480 })
// 年齢: 1回だけ聞く。後から変えられない。上限
assert.deepEqual(await shop.ready(u), { need: 'birth' }); assert((await shop.ready(u, '2030-13')).error); const y = new Date(now).getUTCFullYear()
const r0 = await shop.ready(u, (y - 14) + '-01'); assert(r0.ok && /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/.test(r0.token)); await shop.ready(u, '1980-01'); assert.equal((await st.q('select birth from buyer_births where player_id=$1', [u.id])).rows[0].birth, (y - 14) + '-01')
assert.equal(ageAt('2010-05', J('2026-05-31T12:00:00')), 15); assert.equal(ageAt('2010-05', J('2026-06-01T00:00:00')), 16); assert.deepEqual([15, 16, 17, 18].map(cap), [5000, 20000, 20000, Infinity])
{ const k = await reg(); await shop.ready(k, (y - 14) + '-01'); await st.q("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,price,purchased_at) values($1,'apple','Sandbox',$2,'x','other',4600,to_timestamp($3/1000.0))", ['cap' + n, k.id, now]); assert(/上限/.test((await shop.ready(k)).error)) }

// 15段階まで進めて、有料の物も着ける
for (const m of MISSIONS.slice(0, 15)) if (m.opts) { book.season().start; await st.q('insert into season_clears(season_id,player_id,mission,source) values($1,$2,$3,$4) on conflict do nothing', [month, u.id, m.id, 'answer']) }
await st.q("insert into season_clears(season_id,player_id,mission,source) values($1,$2,'M16','answer') on conflict do nothing", [month, u.id]); await book.view(u.id); const chips = (await st.wallet(u.id)).chips
// 同じ記録が同時に20回来ても1件。有料の物は1つずつ。チップは増えない
const t1 = buy(u); assert(verifyJws(t1, { ...O, now }).productId); const rs = await Promise.all([...Array(20)].map(() => shop.record(u, t1))); assert(rs.every(r => r.ok)); assert.equal(rs.filter(r => r.fresh).length, 1)
let v = await book.view(u.id); assert.equal(v.me.premium, true); assert.deepEqual(v.me.owned.filter(i => ['cards.s1-gold', 'titles.s1-moon-guest'].includes(i)).length, 2); assert.equal((await st.wallet(u.id)).chips, chips); assert(/もう買/.test((await shop.ready(u)).error))
await st.equip(u, { cards: 'cards.s1-gold', title: 'titles.s1-moon-guest' })
// 断る物: 別の人の記録、別のアプリ、別の商品、返金済み、試験用(本番の設定)、偽の署名
const w = await reg(); assert(/別のアカウント/.test((await shop.record(w, t1)).error)); for (const o of [{ bundleId: 'x' }, { productId: 'x' }, { revocationDate: now }]) assert((await shop.record(w, buy(w, o))).error)
assert(/試験用/.test((await new Shop({ ...shopOpts, sandbox: false }).record(w, buy(w))).error)); assert((await new Shop({ ...shopOpts, root: undefined }).record(w, buy(w))).error); assert((await shop.record(w, B.sign({ bundleId: BUNDLE }))).error); assert.equal((await book.view(w.id)).me.premium, false)
// 返金: 有料の物だけ外れ、着けていた物は元へ。無料の物・古参・チップはそのまま。2回来ても、古い知らせが後から来ても同じ
const free0 = v.me.owned.filter(i => REWARDS.find(r => r.item === i).track === 'free'), at = now + 1000; now += 5000
assert.equal((await shop.notice(note('REFUND', t1, at))).status, 'refunded'); assert((await shop.notice(note('REFUND', t1, at))).old)
v = await book.view(u.id); assert.equal(v.me.premium, false); assert.deepEqual(v.me.owned, free0); const me = await st.me(u); assert.equal(me.equipment.cards, 'cards.classic-2'); assert.notEqual(me.equipment.title, 'titles.s1-moon-guest'); assert(me.inventory.includes('cards.founder')); assert.equal((await st.wallet(u.id)).chips, chips); assert((await shop.record(u, t1)).error)
// 返金の取り消し: 物が戻る。古い REFUND が後から来ても外れない
assert.equal((await shop.notice(note('REFUND_REVERSED', t1, at + 2000))).status, 'active'); v = await book.view(u.id); assert.equal(v.me.premium, true); assert(v.me.owned.includes('cards.s1-gold')); assert((await shop.notice(note('REFUND', t1, at + 1000))).old); assert.equal((await book.view(u.id)).me.premium, true)
await assert.rejects(shop.notice(B.sign({ notificationType: 'REFUND' }))); assert((await shop.notice(note('REFUND', buy(w)))).unknown)

// ── Apple でサインイン(作った鍵で) ──
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' }; let loads = 0
const tok = (o = {}, kid = 'k1', key = privateKey) => { const e = x => Buffer.from(JSON.stringify(x)).toString('base64url'), d = e({ alg: 'RS256', kid }) + '.' + e({ iss: 'https://appleid.apple.com', aud: BUNDLE, sub: 'apple-user-1', iat: now / 1000 | 0, exp: (now / 1000 | 0) + 600, nonce: createHash('sha256').update('n'.repeat(32)).digest('hex'), ...o }); return d + '.' + sign('sha256', Buffer.from(d), key).toString('base64url') }, N = 'n'.repeat(32)
const s2 = new Shop({ ...shopOpts, apple: new AppleId({ aud: BUNDLE, load: async () => { loads++; return { keys: [jwk] } } }) })
assert((await s2.login(tok(), N)).error); assert.equal((await s2.link(u, tok(), N)).linked, true); assert.equal((await s2.link(u, tok(), N)).linked, true); assert.equal((await s2.link(w, tok(), N)).other, true)
for (const [o, k, key] of [[{ aud: 'x' }], [{ iss: 'x' }], [{ exp: 1 }], [{ nonce: 'x' }], [{}, 'k9'], [{}, 'k1', generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey]]) assert((await s2.link(w, tok(o, k, key), N)).error)
assert(loads < 3); assert(/別の Apple/.test((await s2.link(u, tok({ sub: 'apple-user-2' }), N)).error))
const back = await st.auth((await s2.login(tok(), N)).token); assert.equal(back.id, u.id); assert.equal((await book.founder(back.id)).no, (await book.founder(u.id)).no)

// ── 退会 ── 消えて、番号は欠番。買った物は、同じ Apple の購入の復元で新しいアカウントへ
const no = (await book.founder(u.id)).no; assert((await s2.leave(u)).ok); assert.equal(await st.auth((await s2.login(tok(), N)).token || 'x.y'), null); assert((await s2.leave(u)).error)
const nu = await reg(); assert((await book.founder(nu.id)).no > no); for (const t of ['user_inventory', 'wallets', 'season_clears', 'player_devices', 'player_identities', 'buyer_births']) assert.equal((await st.q(`select 1 from ${t} where player_id=$1`, [u.id])).rowCount, 0, t)
assert((await shop.record(nu, t1)).ok); assert.equal((await book.view(nu.id)).me.premium, true); assert(/別のアカウント/.test((await shop.record(w, t1)).error))
await st.close(); console.log('shoptest PASS(偽の署名・二重の購入・返金と取り消し・年齢の上限・サインイン・退会と復元)')
