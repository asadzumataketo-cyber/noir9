// 登録の方法(Apple・Google・メール)の試験。どれも作り物: Apple と Google の鍵はその場で作り、メールは送らずに中身だけ見る。
// NOIR_TEST_DB=postgres://…(試験用の空の PostgreSQL)が要る。本番のデータには向けない
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApi } from './api.mjs'
import { loadCatalog } from './cosmetics/load.mjs'
import { Store } from './store/store.mjs'
import { Stops } from './stops.mjs'
import { Shop } from './shop/shop.mjs'
import { address, MAIL } from './account/identity.mjs'
import { fakes, N, WEB, IOS } from './account/fakes.mjs'
import { authenticate, settle } from './account/session.mjs'

const sha = s => createHash('sha256').update(s).digest('hex')
// 住所の形
for (const [v, w] of [[' Taro@Example.COM ', 'taro@example.com'], ['a+b@x.co.jp', 'a+b@x.co.jp'], ['a@b', null], ['a b@x.com', null], ['a@x.com\nb@x.com', null], ['a@x.com,b@x.com', null], ['<a@x.com>', null], ['', null], [null, null], [{}, null], ['a'.repeat(65) + '@x.com', null]]) assert.equal(address(v), w)
// 画面側: どの方法でも、途中でアカウントが替わっていたら切り替えない
{ const box = new Map([['noirToken', 'old']]), ls = { getItem: k => box.get(k), setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) }, ss = { removeItem() {} }, o = { ls, ss, provider: 'google' }
  assert((await settle({ ...o, mode: 'enter', current: 'x', body: {}, post: async () => ({ token: 'new' }) })).error); assert.equal(box.get('noirToken'), 'old')
  const r = await authenticate({ ...o, mode: 'enter', extra: { picks: { a: 1 }, token: 'x' }, plugin: { signIn: async () => ({ idToken: 't' }) }, post: async (p, b) => { assert.equal(p, 'google/enter'); assert.equal(b.token, 't'); assert.deepEqual(b.picks, { a: 1 }); return { token: 'new', fresh: true } } }); assert(r.fresh); assert.equal(box.get('noirToken'), 'new')
  assert((await authenticate({ ...o, mode: 'link', plugin: { signIn: async () => { throw { code: 'SIGN_IN_CANCELED' } } } })).cancel) }

const db = process.env.NOIR_TEST_DB; if (!db) { console.log('NOIR_TEST_DB がないので保存の試験は省略'); process.exit(0) }
const cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))), st = new Store(db, cat); await st.init(); await st.init()

const { ids, token, trades, box, down, bad, web: code } = fakes(st)
const shop = new Shop({ store: st, book: null, ids }), stops = new Stops({ store: st })

// ── サーバー ── 送り元の番号を毎回変えて、1分の回数制限に当たらないようにする(制限そのものは下で確かめる)
process.env.RENDER = '1'
let host = '', ip = 0
const serve = async o => { const api = createApi({ store: st, shop, catalog: cat, stops, allowOrigin: x => x === host, ...o }), s = createServer((q, r) => api(q, r, q.url.split('?')[0])); await new Promise(r => s.listen(0, '127.0.0.1', r)); return s }
const server = await serve({}); host = 'http://127.0.0.1:' + server.address().port
const call = async (path, body, tok, from) => { const r = await fetch(host + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { Origin: host, 'Content-Type': 'application/json', 'cf-connecting-ip': from || '10.1.' + (++ip >> 8) + '.' + (ip & 255), ...(tok && { Authorization: 'Bearer ' + tok }) }, body: body && JSON.stringify(body) }); return { status: r.status, ...await r.json() } }
const rows = async (q, a) => (await st.q(q, a)).rows, count = async (t, w = 'true', a = []) => (await rows(`select count(*)::int n from ${t} where ${w}`, a))[0].n
const uid = async tok => (await st.auth(tok, { suspended: true }))?.id, state = async tok => ({ me: await call('me', null, tok), chips: (await call('wallet', null, tok)).chips })
// 住所ごとの「1分に1回」を待たずに進める
const pass = () => st.q("update email_codes set created_at=created_at-interval '61 seconds'")
const mailed = async (to, tok) => { await st.q("update email_codes set created_at=created_at-interval '61 minutes'"); const r = await call('email/start', { email: to, ...(tok && { link: true }) }, tok); assert(r.flow, r.error); return { flow: r.flow, code: box.at(-1).code } }
const wrong = c => c === '000000' ? '000001' : '000000'
// 方法ごとの、本人の証明の作り方
const web = (sub, o) => code(sub, host + '/lounge', o)
const proof = { apple: async s => ({ token: token('apple', s), nonce: N }), google: async s => web(s), email: (s, tok) => mailed(s + '@example.com', tok) }

assert.deepEqual(await call('signin'), { status: 200, apple: true, google: WEB, email: true })

for (const p of ['apple', 'google', 'email']) {
  // 初めて: 選んだ見た目で新しく作り、登録まで1回で終わる
  const outfit = cat.items.filter(i => i.slot === 'outfit' && i.starter).at(-1).id, a = await call(p + '/enter', { ...await proof[p]('a-' + p), picks: { outfit } })
  assert(a.token && a.fresh, p + ' ' + a.error); assert.equal((await call('me', null, a.token)).equipment.outfit, outfit); assert.deepEqual((await call('profile/status', null, a.token)).methods, [p])
  // 別の端末: 同じ方法で、同じアカウントに戻る(チップも持ち物も同じ)。前の端末もそのまま使える
  const b = await call(p + '/enter', { ...await proof[p]('a-' + p), picks: {} }), c = await call(p + '/login', await proof[p]('a-' + p)); assert(b.token && !b.fresh && c.token); assert.notEqual(b.token, a.token)
  const [x, y] = [await state(a.token), await state(c.token)]; assert.equal(x.me.id, y.me.id); assert.deepEqual(x.me.inventory, y.me.inventory); assert.equal(x.chips, y.chips)
  // ゲストで遊んだあとに登録: チップと持ち物はそのまま残る
  const g = (await call('register', { picks: {} })).token; await call('wallet', null, g); await st.credit(await uid(g), 777, 'test:' + p, 'mission'); await st.grant(await uid(g), 'cards.founder', 'test'); const before = await state(g)
  assert.deepEqual((await call('profile/status', null, g)).methods, []); assert.equal((await call('profile/logout', { confirm: 'logout' }, g)).status, 400)
  assert.equal((await call(p + '/link', await proof[p]('g-' + p, g), g)).linked, true); assert.equal((await call(p + '/link', await proof[p]('g-' + p, g), g)).linked, true)
  assert.deepEqual(await state(g), before); const back = (await call(p + '/login', await proof[p]('g-' + p))).token; assert.deepEqual((await state(back)).me.inventory, before.me.inventory); assert.equal((await state(back)).chips, before.chips); assert(before.me.inventory.includes('cards.founder'))
  // もう別のデータに付いている物は、奪わない。1つのアカウントに同じ方法は1つだけ
  assert.equal((await call(p + '/link', await proof[p]('a-' + p, g), g)).other, true); assert.equal(await uid((await call(p + '/login', await proof[p]('a-' + p))).token), await uid(a.token)); assert(/別の/.test((await call(p + '/link', await proof[p]('z-' + p, g), g)).error))
  assert(/まだありません/.test((await call(p + '/login', await proof[p]('none-' + p))).error)); assert((await call(p + '/link', await proof[p]('q-' + p))).error)
  // ログアウト: この端末だけ。ほかの端末と登録は残る
  assert((await call('profile/logout', { confirm: 'logout' }, back)).ok); assert.equal((await call('me', null, back)).status, 401); assert.equal((await call('me', null, g)).status, 200)
  // 停止: どの方法で入っても使えない。新しいアカウントにもならない。退会はできる
  const n0 = await count('players'); await st.q("update players set status='suspended' where id=$1", [await uid(g)])
  for (const m of ['enter', 'login']) { const r = await call(p + '/' + m, await proof[p]('g-' + p)); assert(r.token && !r.fresh); assert.equal((await call('me', null, r.token)).status, 403); assert.equal(await st.auth(r.token), null) }
  assert.equal((await call(p + '/link', { ...await proof[p]('new-' + p) }, g)).status, 403); if (p === 'email') assert.equal((await call('email/start', { email: 'new2@example.com', link: true }, g)).status, 403); assert.equal(await count('players'), n0)
  // 退会: 登録の記録も、頼んだままの番号も消える。同じ方法で、また新しく始められる
  const gid = await uid(g); if (p === 'email') await mailed('g-email@example.com')
  assert((await call('account/delete', { confirm: '退会する' }, g)).ok); assert.equal(await count('player_identities', 'player_id=$1', [gid]), 0); assert.equal(await count('email_codes', 'player_id=$1 or subject=$2', [gid, sha('email:g-email@example.com')]), 0)
  assert(/まだありません/.test((await call(p + '/login', await proof[p]('g-' + p))).error)); const again = await call(p + '/enter', await proof[p]('g-' + p)); assert(again.fresh); assert.notEqual(await uid(again.token), gid)
}
// 同時に押しても、アカウントは1つ
for (const p of ['apple', 'google', 'email']) { await pass(); const n = await count('players'), ds = p === 'email' ? [] : await Promise.all([...Array(6)].map(() => proof[p]('race-' + p))); if (p === 'email') for (let i = 0; i < 3; i++) ds.push(await mailed('race@example.com')); const r = await Promise.all(ds.map(d => call(p + '/enter', d))); assert(r.every(x => x.token), JSON.stringify(r)); assert.equal(r.filter(x => x.fresh).length, 1); assert.equal(await count('players'), n + 1) }
// 1つのアカウントに3つとも付けられる。どれでも戻れる
{ const g = (await call('register', {})).token; for (const p of ['apple', 'google', 'email']) assert((await call(p + '/link', await proof[p]('all', g), g)).linked); assert.deepEqual((await call('profile/status', null, g)).methods, ['apple', 'email', 'google']); for (const p of ['apple', 'google', 'email']) assert.equal(await uid((await call(p + '/login', await proof[p]('all'))).token), await uid(g)) }
// Google の住所と同じメールで登録しても、勝手に合わせない
{ const a = await call('google/enter', web('same', { email: 'same@example.com', email_verified: true })), b = await call('email/enter', await mailed('same@example.com')); assert(b.fresh); assert.notEqual(await uid(a.token), await uid(b.token)) }

// ── 偽の証明 ──
for (const p of ['apple', 'google']) for (const [o, key, alg] of [[{ aud: 'x' }], [{ iss: 'https://evil.example' }], [{ exp: 1 }], [{ iat: Date.now() / 1000 + 9999 | 0 }], [{ nonce: 'x' }], [{ nonce: undefined }], [{ sub: '' }], [{}, bad], [{}, undefined, 'none'], [{}, undefined, 'HS256']]) assert.equal((await call(p + '/enter', { token: token(p, 'f', o, key, alg), nonce: N })).status, 400, p + JSON.stringify(o))
for (const b of [{}, { token: null, nonce: N }, { token: 'a.b.c', nonce: N }, { token: {}, nonce: N }, { token: token('google', 'f'), nonce: sha(N) }, { token: token('google', 'f') }, { token: token('apple', 'f'), nonce: N }]) assert.equal((await call('google/enter', b)).status, 400)   // 合言葉のハッシュだけを知っている人(証明をのぞいた人)も通さない
assert((await call('google/enter', { token: token('google', 'ios', { aud: IOS }), nonce: N })).fresh)   // アプリの証明
{ const w = web('w'); assert.equal((await call('google/enter', { ...w, verifier: 'x'.repeat(43) })).status, 400); assert.equal((await call('google/enter', w)).status, 400); const v = web('w'); assert((await call('google/enter', v)).token); assert.equal((await call('google/enter', v)).status, 400); assert.equal((await call('google/enter', { ...web('w'), nonce: 'm'.repeat(48) })).status, 400) }   // コードは1回だけ、頼んだ画面だけ
{ const n = trades.n; for (const o of [{ code: '' }, { code: 1 }, { code: 'x', verifier: null }]) assert.equal((await call('google/enter', { ...web('w'), ...o })).status, 400); assert.equal(trades.n, n) }

// ── メールの番号 ──
{ const m = await mailed('t@example.com'), row = (await rows('select * from email_codes where flow_hash=$1', [sha(m.flow)]))[0], raw = JSON.stringify(row)
  assert(!raw.includes(m.code) && !raw.includes('t@example') && !raw.includes(m.flow), '番号も住所も、そのままは残さない'); assert(!box.at(-1).text.includes('http')); assert(Math.abs(row.expires_at - row.created_at - MAIL.minutes * 60e3) < 2000)
  // 間違い: 5回まで。そのあとは正しい番号でも通らない
  for (let i = MAIL.tries - 1; i >= 0; i--) assert(new RegExp(i ? 'あと' + i + '回' : '新しい番号').test((await call('email/enter', { flow: m.flow, code: wrong(m.code) })).error)); assert(/もう使えません/.test((await call('email/enter', m)).error)) }
{ const m = await mailed('u@example.com'), r = await Promise.all([...Array(12)].map((_, i) => call('email/enter', { flow: m.flow, code: String((Number(m.code) + 1 + i) % 1e6).padStart(6, '0') }))); assert(r.every(x => x.error)); assert.equal((await rows('select tries from email_codes where flow_hash=$1', [sha(m.flow)]))[0].tries, MAIL.tries) }   // 同時に試しても5回まで
{ const m = await mailed('v@example.com'); await st.q("update email_codes set expires_at=now()-interval '1 second' where flow_hash=$1", [sha(m.flow)]); assert(/もう使えません/.test((await call('email/enter', m)).error)) }   // 期限切れ
{ const m = await mailed('w@example.com'), r = await Promise.all([1, 2, 3].map(() => call('email/enter', m))); assert.equal(r.filter(x => x.token).length, 1); assert((await call('email/login', m)).error) }   // 1回だけ
{ const m = await mailed('x@example.com'), n = await mailed('y@example.com'); assert((await call('email/enter', { flow: m.flow, code: n.code === m.code ? wrong(n.code) : n.code })).error); for (const b of [{}, { flow: m.flow }, { flow: 1, code: m.code }, { flow: m.flow, code: Number(m.code) }, { flow: m.flow, code: '１２３４５６' }, { code: m.code }]) assert.equal((await call('email/enter', b)).status, 400); assert((await call('email/enter', m)).fresh) }
{ const g = (await call('register', {})).token, h = (await call('register', {})).token, m = await mailed('link@example.com', g); assert((await call('email/link', m, h)).error); assert((await call('email/enter', m)).error); assert((await call('email/link', m, g)).linked); const f = await mailed('link2@example.com'); assert((await call('email/link', f, h)).error); assert.equal((await call('email/start', { email: 'l@example.com', link: true })).status, 401) }   // 付けるための番号は、頼んだ本人だけ
// 登録のあるなしは、番号を頼んだ所では分からない
{ await pass(); const shape = r => ({ ...r, flow: typeof r.flow }), a = await call('email/start', { email: 'x@example.com' }), b = await call('email/start', { email: 'nobody@example.com' }); assert.deepEqual(shape(a), shape(b)); const [i, j] = box.slice(-2); assert.equal(i.text.replace(i.code, ''), j.text.replace(j.code, '')) }
// 送りすぎ: 同じ住所は1分に1回、1時間に5通、1日に10通。大文字で変えても同じ
{ const t = 'lim@example.com', go = v => call('email/start', { email: v || t }); assert((await go()).flow); assert(/1分に1回/.test((await go('LIM@Example.com')).error)); for (let i = 1; i < MAIL.hour; i++) { await pass(); assert((await go()).flow) } await pass(); assert(/しばらく/.test((await go()).error))
  await st.q("update email_codes set created_at=created_at-interval '1 hour'"); for (let i = MAIL.hour; i < MAIL.day; i++) { await pass(); assert((await go()).flow, i) } await st.q("update email_codes set created_at=created_at-interval '1 hour'"); assert(/しばらく/.test((await go()).error)); await st.q("update email_codes set created_at=created_at-interval '1 day'"); assert((await go()).flow); assert.equal(await count('email_codes', "created_at<now()-interval '1 day'"), 0)
  const n = box.length, r = await Promise.all([...Array(5)].map(() => call('email/start', { email: 'burst@example.com' }))); assert.equal(r.filter(x => x.flow).length, 1); assert.equal(box.length, n + 1) }
// 送り元ごとの制限: 1分に5回、1時間に20通
{ let ok = 0, r; for (let i = 0; i < 7; i++) { r = await call('email/start', { email: 'ip' + i + '@example.com' }, null, '10.9.9.9'); if (r.flow) ok++ } assert.equal(ok, 5); assert.equal(r.status, 429) }
// 送れなかった時は、数えずに、すぐやり直せる
{ down.on = true; assert(/送れませんでした/.test((await call('email/start', { email: 'down@example.com' })).error)); down.on = false; assert((await call('email/start', { email: 'down@example.com' })).flow) }
for (const v of ['x', 'a@b', '', null, 5, ['a@x.com']]) assert.equal((await call('email/start', { email: v })).status, 400)
// よその画面からは受けない
assert.equal((await fetch(host + '/api/email/start', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{"email":"a@x.com"}' })).status, 403)

// ── 鍵がない所 ── ボタンの元になる一覧に出ず、呼んでも断る。ゲストは今まで通り
{ const s = await serve({ shop: new Shop({ store: st, book: null }) }), h = host; host = 'http://127.0.0.1:' + s.address().port; assert.deepEqual(await call('signin'), { status: 200, apple: false, google: null, email: false }); for (const p of ['apple/enter', 'google/login', 'email/enter', 'email/start']) assert(/まだ使えません/.test((await call(p, { email: 'a@x.com' })).error)); assert((await call('register', {})).token); host = h; s.close() }
{ const s = await serve({ store: null, shop: null }), h = host; host = 'http://127.0.0.1:' + s.address().port; assert.equal((await call('signin')).status, 503); host = h; s.close() }
server.close(); await st.close(); console.log('signintest PASS(3つの方法の登録・復帰・引き継ぎ・停止・退会、偽の証明、メールの番号の期限・間違い・送りすぎ)')
