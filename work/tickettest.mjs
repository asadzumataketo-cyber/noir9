// くじの試験: 表の合計と平均、表示と抽選の一致、閉じていること、配る理由、二重に付かないこと。
// node work/tickettest.mjs [1種類あたりの枚数]。NOIR_TEST_DB(試験用の空の PostgreSQL)があれば、保存・同時・買い物の試験もする
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { OPEN, ODDS, GIVE, NAMES, GRADES } from './ticket/table.mjs'
import { build, draw, gradeOf, giveRule, percent, shown, TOTAL, MAX } from './ticket/draw.mjs'
import { PLANS, GIVE18 } from './ticket/plans.mjs'
import { Box } from './ticket/box.mjs'
import { createApi } from './api.mjs'
import { loadCatalog } from './cosmetics/load.mjs'
const K = Object.keys(NAMES), N = +process.argv[2] || 1_000_000, here = p => fileURLToPath(new URL(p, import.meta.url)), src = p => readFileSync(here(p), 'utf8'), clone = x => structuredClone(x)

// ── 今の設定 ── 開いているなら、中身と配り方が決まっていて、表が正しいこと
assert.equal(GRADES.length, 7); if (OPEN) { assert(ODDS && GIVE, 'OPEN にするのは、中身と配り方が決まってから'); build(ODDS); giveRule(GIVE) }

// ── 表 ── 比べる案と、決まった表
const sets = { ...Object.fromEntries(Object.entries(PLANS).map(([k, p]) => ['案' + k, p])), ...(ODDS && { 今の表: { odds: ODDS, avg: { COMMON: 5, RARE: 15, EPIC: 40, LEGENDARY: 90, MYTHIC: 250 } } }) }
for (const [name, p] of Object.entries(sets)) {
  const t = build(p.odds), view = shown(t)
  for (const k of K) {
    const { w, chips, avg } = t.kinds[k]
    assert.equal(w.reduce((a, b) => a + b), TOTAL); if (p.avg) assert.equal(avg, p.avg[k] * 10000, name + k + ' 平均'); assert(chips[0] <= MAX)
    // 表示と抽選: 番号を全部(10万個)等級にして数え、画面に出る % と同じか
    const all = Array(7).fill(0); for (let n = 0; n < TOTAL; n++) { const g = gradeOf(t, k, n); assert.equal(g.chips, chips[g.grade - 1]); all[g.grade - 1]++ }
    view[k].rows.forEach(([c, pct], i) => { assert.equal(c, chips[i]); assert.equal(pct, percent(all[i])); assert.equal(pct, p.odds[k][i][1] + '%') })
    // 本物の乱数で大量に引く
    const hit = Array(7).fill(0); let sum = 0; for (let i = 0; i < N; i++) { const d = draw(t, k); hit[d.grade - 1]++; sum += d.chips }
    const chi = hit.reduce((s, h, i) => { const e = N * w[i] / TOTAL; return s + (h - e) ** 2 / e }, 0); assert(chi < 35.9, `${name} ${k} カイ二乗 ${chi}`)   // 自由度6、偶然で超えるのは約35万回に1回
    if (process.env.SHOW) console.log(name, k.padEnd(10), '平均', avg, '引いた平均', Math.round(sum / N), 'ずれ', chi.toFixed(1), hit.map(h => +(h / N * 100).toFixed(3) + '%').join(' '))
  }
}
// まちがった表では開かない
const bad = f => { const o = clone(PLANS.A.odds); f(o); return o }, warn = console.warn; console.warn = () => { }
for (const f of [o => { o.COMMON[6][1] = 33.8 }, o => { o.COMMON[6][1] = 33.6 }, o => { delete o.RARE }, o => { o.EPIC.pop() }, o => { o.MYTHIC[0][0] = 2e8 }, o => { o.RARE[1][0] = 1e8 }, o => { o.COMMON[0][1] = .0101 }, o => { o.COMMON[0][0] = -5 }, o => { o.COMMON[1][1] = 0 }, o => { o.OTHER = o.RARE }]) { assert.throws(() => build(bad(f))); assert.equal(new Box({ trial: true, open: true, odds: bad(f), give: GIVE18 }).on, false) }
for (const g of [null, { from: '2027-13', login: { 1: 'COMMON' } }, { from: '2027-02' }, { from: '2027-02', login: { 29: 'COMMON' } }, { from: '2027-02', login: { 1: 'GOLD' } }]) assert.throws(() => giveRule(g))
const T0 = build(PLANS.A.odds); for (const k of ['', '__proto__', 'toString', null]) assert.throws(() => draw(T0, k)); for (const n of [-1, TOTAL, .5, NaN]) assert.throws(() => gradeOf(T0, 'COMMON', n))
assert.notEqual(build(PLANS.A.odds).v, build(PLANS.B.odds).v)

// ── 閉じていること ── スイッチ・中身・配り方の1つでも欠ければ閉じ、API は「無いページ」と同じ答え
const full = { trial: true, open: true, odds: PLANS.A.odds, give: GIVE18 }; assert(new Box(full).on)
for (const x of [{ open: false }, { odds: null }, { give: null }, { trial: false }]) assert.equal(new Box({ ...full, ...x }).on, false); console.warn = warn
const catalog = loadCatalog(here('./assets/cosmetics/manifests'))
const call = async (tickets, method, path, token, body, store = null) => {
  const { Readable } = await import('node:stream'), req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []); Object.assign(req, { method, url: path, headers: { ...(token && { authorization: 'Bearer ' + token }) }, socket: { remoteAddress: 'x' + Math.random() } })
  let out; await new Promise(ok => createApi({ store, catalog, allowOrigin: () => true, tickets })(req, { writeHead(c) { out = { code: c } }, end(b) { out.body = b ? JSON.parse(b) : null; ok() } }, path)); return out
}
for (const b of [null, new Box({ ...full, open: false })]) { assert.equal((await call(b, 'GET', '/api/ticket')).code, 404); assert.equal((await call(b, 'POST', '/api/ticket/open', 'trial.' + 'a'.repeat(30), { rarity: 'COMMON', key: 'k'.repeat(20) })).code, 404) }
// ゲームの中に、値段も売る仕組みも無い。券を作る所は box.mjs だけ
for (const f of ['ticket/table.mjs', 'ticket/draw.mjs', 'ticket/box.mjs', 'ticket/main.js', 'ticket.html']) assert(!/[0-9]円|price|purchase|jws/i.test(src('./' + f)), f + ' に値段か購入')
const files = readdirSync(here('.'), { recursive: true }).filter(f => /\.(mjs|js)$/.test(f) && !/test\.mjs$|^art/.test(f))
assert.deepEqual(files.filter(f => /into tickets\b/.test(src('./' + f))), ['ticket/box.mjs']); assert.deepEqual(files.filter(f => /ticket\/plans/.test(src('./' + f)) || /from '\.\/plans/.test(src('./' + f))), [])
for (const f of files.filter(f => /^(shop|season)\//.test(f))) assert(!/ticket\/(box|draw|table)/.test(src('./' + f)), f + ' からくじにつながっている')

// ── お試し用(保存先なし)── 同じ合言葉は1回だけ
{ const b = new Box(full), t = 'trial.' + 'b'.repeat(30), v = (await call(b, 'GET', '/api/ticket', t)).body, open = (rarity, key, x = {}) => call(b, 'POST', '/api/ticket/open', t, { rarity, key, v: v.v, ...x })
  assert.deepEqual(v.odds, shown(T0)); assert.equal(v.me.left.COMMON, 3); assert.equal((await call(b, 'GET', '/api/ticket')).body.me, null); assert.equal((await call(b, 'POST', '/api/ticket/open', null, {})).code, 401)
  const a = await open('COMMON', 'k'.repeat(20)), c = await open('COMMON', 'k'.repeat(20)); assert.equal(a.code, 200); assert.deepEqual({ ...c.body, again: undefined }, { ...a.body, again: undefined }); assert.equal(c.body.left.COMMON, 2)
  assert.equal((await open('COMMON', 'z'.repeat(20), { v: 'old' })).code, 409); for (const [r, k] of [['GOLD', 'z'.repeat(20)], ['__proto__', 'z'.repeat(20)], ['COMMON', 'short'], ['COMMON', { a: 1 }]]) assert.equal((await open(r, k)).code, 400)
  for (const k of ['2', '3']) assert.equal((await open('COMMON', k.repeat(20))).code, 200); assert.equal((await open('COMMON', '4'.repeat(20))).code, 400) }
console.log('くじ: 表', Object.keys(sets).join('・'), '各5種類、1種類', N, '枚ずつ引いて PASS')

// ── 保存先あり ──
if (process.env.NOIR_TEST_DB) {
  const { Store } = await import('./store/store.mjs'), { Book } = await import('./season/book.mjs'), { Shop } = await import('./shop/shop.mjs'), { REWARDS } = await import('./season/rewards.mjs'), { Daily, TASKS } = await import('./daily.mjs')
  const st = new Store(process.env.NOIR_TEST_DB, catalog, { max: 12 }); await st.init(); await st.init()   // 2回起動しても同じ
  const give = { from: dayMonth(0), login: { 1: 'COMMON', 2: 'RARE' }, clear: { 1: 'EPIC', 2: 'LEGENDARY' } }; let clock = Date.now(); const now = () => clock
  function dayMonth(d) { return new Date(Date.now() + 9 * 3600e3 + d * 864e5).toISOString().slice(0, 7) }
  const box = new Box({ store: st, open: true, odds: PLANS.A.odds, give, now }); assert(box.on); await box.init(); assert.deepEqual(await st.setting('ticket-table:' + box.table.v), shown(T0))
  const reg = async () => { const r = await st.register(); return { ...await st.auth(r.token), token: r.token } }, one = async (t, a) => (await st.q(t, a)).rows[0], chips = async u => Number((await one('select chips from wallets where player_id=$1', [u.id])).chips), V = box.table.v, key = () => Math.random().toString(36).slice(2).padEnd(12, 'x') + Date.now()
  // 配る: 同時に20回読んでも、理由ごとに1枚
  const u = await reg(); await st.wallet(u.id); const vs = await Promise.all(Array.from({ length: 20 }, () => box.view(u.id))); assert.deepEqual(vs.at(-1).me.left, { COMMON: 1 }); assert.equal((await one('select count(*)::int n from tickets where player_id=$1', [u.id])).n, 1); assert.deepEqual(vs[0].me.days, { login: 1, clear: 0 })
  // 課題を3つとも終えた日だけを数える
  const d = new Daily({ store: st, now }), day = async (id, at, x) => { for (let i = 0; i < 5; i++) await d.hand(id, { id: 'h' + at + i, at, ...x }) }
  await day(u.id, clock, { won: true }); assert.equal((await box.view(u.id)).me.days.clear, 0); await d.hand(u.id, { id: 'hx', at: clock, mode: true }); assert.deepEqual((await box.view(u.id)).me.left, { COMMON: 1, EPIC: 1 })
  // 引く: 同じ合言葉を同時に15回送っても、1枚・1回だけ入る
  let b0 = await chips(u); const k1 = key(), rs = await Promise.all(Array.from({ length: 15 }, () => box.open(u.id, { rarity: 'COMMON', key: k1, v: V }))); assert.equal(rs.filter(r => !r.again).length, 1); assert.equal(new Set(rs.map(r => r.grade + ':' + r.chips)).size, 1); assert.equal(await chips(u), b0 + rs[0].chips)
  // つなぎ直してから、もう一度同じ合言葉(サーバーを立て直した後も)
  const again = await new Box({ store: st, open: true, odds: PLANS.A.odds, give, now }).open(u.id, { rarity: 'COMMON', key: k1, v: V }); assert(again.again); assert.equal(again.chips, rs[0].chips); assert.equal(await chips(u), b0 + rs[0].chips)
  // 1枚しか無い時に、違う合言葉を同時に10回送っても1枚だけ
  b0 = await chips(u); const es = await Promise.all(Array.from({ length: 10 }, () => box.open(u.id, { rarity: 'EPIC', key: key(), v: V }))), okE = es.filter(r => r.grade); assert.equal(okE.length, 1); assert(es.filter(r => r.error).length === 9); assert.equal(await chips(u), b0 + okE[0].chips); assert.deepEqual((await box.view(u.id)).me.left, {})
  // 記録: 引いた番号と表から、同じ結果をあとで確かめられる
  for (const r of (await st.q('select * from tickets where player_id=$1', [u.id])).rows) { assert.equal(r.table_version, V); assert.deepEqual(gradeOf(T0, r.rarity, r.n), { grade: r.grade, chips: Number(r.chips) }) }
  assert.equal(Number((await one('select coalesce(sum(amount),0) n from wallet_transactions where player_id=$1', [u.id])).n), await chips(u), '残高と出入りの記録')
  // 途中で落ちたら、券も残高も元のまま
  const u2 = await reg(); await box.view(u2.id); b0 = await chips(u2); const cr = st.credit; st.credit = async function (...a) { await cr.apply(this, a); throw Error('落ちた') }; await assert.rejects(box.open(u2.id, { rarity: 'COMMON', key: key(), v: V })); st.credit = cr; assert.equal(await chips(u2), b0); assert.deepEqual((await box.view(u2.id)).me.left, { COMMON: 1 })
  assert((await box.open(u2.id, { rarity: 'COMMON', key: key(), v: 'old' })).stale); assert.equal((await one('select count(*)::int n from tickets where player_id=$1 and opened_at is null', [u2.id])).n, 1)
  // 人の券は使えない。HTTP の入り口から
  const u3 = await reg(), h = (await call(box, 'GET', '/api/ticket', u3.token, null, st)).body; assert.equal(h.me.left.COMMON, 1); assert.equal((await call(box, 'POST', '/api/ticket/open', u3.token, { rarity: 'EPIC', key: key(), v: V }, st)).code, 400); assert.equal((await call(box, 'POST', '/api/ticket/open', u3.token, { rarity: 'COMMON', key: key(), v: V }, st)).code, 200); assert.equal((await call(box, 'POST', '/api/ticket/open', 'x.y', { rarity: 'COMMON', key: key(), v: V }, st)).code, 401)
  // 配り始める前の月の分は配らない。月末の分は、次の月に開いても届く
  const late = new Box({ store: st, open: true, odds: PLANS.A.odds, give: { ...give, from: '2099-01' }, now }), u4 = await reg(); assert.deepEqual((await late.view(u4.id)).me.left, {})
  const next = new Box({ store: st, open: true, odds: PLANS.A.odds, give, now: () => Date.UTC(+give.from.slice(0, 4), +give.from.slice(5), 3) }); assert.equal((await next.view(u4.id)).me.left.COMMON, 1); assert.equal((await next.view(u4.id)).me.days.login, 0)
  // 表そのものが、ほかの理由の券を断る(買い物・有料のパス・無料の列・おわび・運営の手入れ)
  for (const s of ['purchase:123', 'season:2027-02:plus:10', 'season:2027-02:free:4', 'dup:cards.s1-ink', 'refund:1', 'paid', '', 'login:2027-02:5:purchase', 'x login:2027-02:5']) await assert.rejects(st.q("insert into tickets(player_id,rarity,source) values($1,'COMMON',$2)", [u.id, s]), /tickets_source_check/)
  for (const k of ['purchase', 'shop', 'pass', 'dup', 'gift']) await assert.rejects(st.credit(u.id, 1, 'x', k))
  // 購入だけでは増えない。到達レベルで券が増え、返金で未使用分は失効
  const book = new Book({ store: st, catalog, first: give.from, sale: true, now }), a = await reg(), c = await reg(), sid = book.season().id
  await st.q("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,price,purchased_at) values($1,'apple','Sandbox',$2,'p',$3,480,now())", ['T' + key(), a.id, sid]); const all = async x => ({ t: (await box.view(x.id)).me.left, c: await chips(x) }), same = async m => assert.deepEqual(await all(a), await all(c), m)
  assert((await book.view(a.id)).me.premium); assert(!(await book.view(c.id)).me.premium); await same('買った直後')
  for (const x of [a, c]) { for (let i = 0; i < 150; i++) await book.hand(x.id, 'g' + i, clock); await book.view(x.id) } const free=await all(c)
  assert.deepEqual(await all(a),{c:free.c,t:{...free.t,COMMON:free.t.COMMON+3}})
  assert.equal(await st.extraEntries(a.id),2);assert.equal(await st.extraEntries(c.id),0)
  const inv = async x => (await st.owned(x.id)).size; assert(await inv(a) > await inv(c), '有料の列の見た目は届いている')
  // もう持っている物に当たっても(重複)、チップにも券にも変わらない
  const e = await reg(); for (const r of REWARDS.filter(r => r.ready)) await st.grant(e.id, r.item, 'test'); await st.q("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,price,purchased_at) values($1,'apple','Sandbox',$2,'p',$3,480,now())", ['T' + key(), e.id, sid]); for (let i = 0; i < 150; i++) await book.hand(e.id, 'g' + i, clock); await book.view(e.id); assert.deepEqual(await all(e), await all(a), '重複')
  for(let i=0;i<free.t.COMMON;i++)await box.open(e.id,{rarity:'COMMON',key:key(),v:V})
  const req={rarity:'COMMON',key:key(),v:V}
  const both=await Promise.all([box.open(e.id,req),box.open(e.id,req)])
  assert.equal(both.filter(x=>x.again).length,1);assert.equal((await all(e)).t.COMMON,2)
  for(const run of ['base','extra','extra'])await st.startRun(run,'k1',[e.id],{state:'started'},1)
  assert.equal(await st.extraEntries(e.id),1)
  await st.q("update purchases set status='refunded' where player_id=$1",[a.id])
  const shop = new Shop({ store: st, book, now }); await st.tx(q => shop.takeBack(q, a.id, sid, 'r1')); await same('返金のあと');assert.equal(await st.extraEntries(a.id),0)
  // 退会すると、券の記録も消える
  assert((await shop.leave(u)).ok); assert.equal((await one('select count(*)::int n from tickets where player_id=$1', [u.id])).n, 0)
  await st.close(); console.log('くじ: 保存先あり PASS(同時・送り直し・途中で落ちる・買い物・返金・重複・退会)')
}
