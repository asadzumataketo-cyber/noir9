// シーズンの試験。node work/passtest.mjs(NOIR_TEST_DB があれば、試験用の空の PostgreSQL でも確かめる)
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { MISSIONS, CHAPTERS } from './season/missions.mjs'
import { REWARDS, CHIPS } from './season/rewards.mjs'
import * as P from './season/pass.mjs'
import { Book, trialKey, FOUNDER } from './season/book.mjs'
import { score } from './game.mjs'
const compare = (a, b) => a.n - b.n
import { loadCatalog } from './cosmetics/load.mjs'
const cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url)))
assert.equal(cat.errors.length, 0)

// ── 課題50問: 正解はゲームの役判定と同じか ──
assert.equal(MISSIONS.length, 50); assert.equal(CHAPTERS.length, 10)
assert.equal(new Set(MISSIONS.map(m => m.id)).size, 50)
const SU = { s: '♠', h: '♥', d: '♦', c: '♣' }, card = c => c[0] + SU[c[1]], hand = l => l.map(card)
const m = id => MISSIONS.find(x => x.id === id)
let checked = 0
for (const q of MISSIONS) {
  if (q.pic?.hands) { const [a, b] = q.pic.hands.map(h => score(hand(h))); assert(compare(a, b) > 0, q.id); assert.equal(a.name, q.opts[0], q.id); assert.equal(b.name, q.opts[1], q.id); checked++ }
  const all = [...(q.pic?.hands || []), ...(q.pic?.hands2 || []), ...(q.pic?.cards ? [q.pic.cards] : [])]
  for (const h of all) assert.equal(new Set(h).size, h.length, q.id + ' 同じ札')
  if (q.pic?.hands2 || q.pic?.hands) assert.equal(new Set(all.flat()).size, all.flat().length, q.id + ' 2人が同じ札')
  if (q.opts) assert.equal(new Set(q.opts).size, q.opts.length)
}
for (const [id, name] of [['M24', 'フォーカード'], ['M25', 'フルハウス']]) { assert.equal(score(hand(m(id).pic.cards)).name, name); assert.equal(m(id).opts[0], name); checked++ }
assert.equal(score(hand(m('M21').pic.cards)).name, 'ストレート'); assert.equal(score(hand(m('M22').pic.cards)).name, 'ストレート'); assert.notEqual(score(hand(m('M23').pic.cards)).name, 'ストレート')
assert(compare(score(hand(m('M22').pic.cards)), score(hand(m('M21').pic.cards))) > 0)
assert.equal(compare(...m('M32').pic.hands2.map(h => score(hand(h)))), 0)
for (const id of ['M33', 'M34']) assert(compare(...m(id).pic.hands2.map(h => score(hand(h)))) > 0, id)
{ const s = m('M05').pic.steps.at(-1), [you, other] = [s[1].you, s[1].other].map(h => score(hand([...h, ...s[2]]))); assert(compare(you, other) > 0) }

// ── 出題に正解や解説が混ざらない。並びは人ごとに変わり、開き直しても同じ ──
for (const q of MISSIONS) { const a = P.question(q, 'u1'); assert(!JSON.stringify(a).includes(q.why)); assert(!('why' in a)); assert.deepEqual(a, P.question(q, 'u1')); if (q.opts) { const i = P.order(q, 'u1').indexOf(0); assert(P.correct(q, 'u1', i)); for (let j = 0; j < q.opts.length; j++) if (j !== i) assert(!P.correct(q, 'u1', j)); assert(!P.correct(q, 'u1', '0')); assert(!P.correct(q, 'u1', -1)) } }
const spread = [0, 0, 0]; for (let i = 0; i < 300; i++) spread[P.order(m('M06'), 'p' + i).indexOf(0)]++; assert(Math.min(...spread) > 60, '正解の位置がかたよる ' + spread)

// ── 月の区切りは日本時間 ──
const J = s => Date.parse(s + '+09:00')
assert.equal(P.monthId(J('2027-01-31T23:59:59')), '2027-01'); assert.equal(P.monthId(J('2027-02-01T00:00:00')), '2027-02')
assert.deepEqual(P.monthRange('2027-12'), { start: J('2027-12-01T00:00:00'), end: J('2028-01-01T00:00:00') })
assert.equal(P.seasonAt(J('2027-01-15T00:00:00'), {}), null)
const S1 = { first: '2027-01' }; for (const [t, st] of [['2026-12-31T23:59:59', 'soon'], ['2027-01-01T00:00:00', 'open'], ['2027-01-31T23:59:59', 'open'], ['2027-02-01T00:00:00', 'ended']]) assert.equal(P.seasonAt(J(t), S1).state, st)
// 有料の列は見た目の物だけ。チップもくじ券も混ざらない。20点とも素材ができていて、台帳にある
{ const { CATEGORIES } = await import('./cosmetics/defs.mjs'), plus = REWARDS.filter(r => r.track === 'plus'); assert.equal(plus.length, 10); assert(CHIPS.every(c => !c.track))
  for (const r of plus) { const it = cat.byId.get(r.item); assert(CATEGORIES[it.category], r.item); assert.equal(it.obtain.type, 'pass_premium'); assert.deepEqual(Object.keys(r).sort(), ['item', 'key', 'level', 'name', 'ready', 'see', 'track']); assert(!/ticket|くじ|chips-\d|枚/.test(r.item + r.name)) }
  assert(REWARDS.every(r => r.ready)); assert.equal(plus.at(-1).item, 'tables.s1-royal') }
assert.equal(REWARDS.length, 20); for (const r of REWARDS) if (r.ready) assert(cat.byId.get(r.item)?.published, r.item)

// ── 帳面(保存先あり・なしの両方で同じことを確かめる) ──
async function suite(name, mk) {
  let now = J('2027-01-10T12:00:00'); const { book, user, buy } = await mk(() => now), k = user.id
  const right = id => P.order(m(id), String(k)).indexOf(0), solve = id => book.answer(k, id, right(id))
  let v = await book.view(k); assert.equal(v.me.level, 0); assert.equal(v.sale.on, false); assert(!JSON.stringify(v).includes(m('M02').why))
  // 間違いは進まない。正解は1段階。2回目は増えない
  assert.deepEqual(await book.answer(k, 'M02', right('M02') ? 0 : 1), { ok: false })
  assert.deepEqual(await book.answer(k, 'M02', 99), { ok: false })
  assert.equal((await solve('M02')).me.level, 1); assert.equal((await solve('M02')).me.level, 1)
  assert((await book.answer(k, 'M99', 0)).error)
  // M04 は実際に着けないと済まない
  await book.wear(user, 'chips.noir-clay'); const eq0 = (await book.view(k)).me.gear.cards
  if (eq0 !== 'cards.classic-2') assert.equal((await book.answer(k, 'M04', null)).ok, false)
  assert.equal((await book.wear(user, 'cards.classic-2')).gear.cards, 'cards.classic-2'); assert.equal((await book.answer(k, 'M04', null)).me.level, 2)
  // 3回遊ぶと、まだの課題が小さい番号から埋まる。同じ対戦は1回だけ
  for (const h of ['r:1', 'r:1', 'r:2']) await book.hand(k, h, now); assert.equal((await book.view(k)).me.level, 2); assert.equal((await book.view(k)).me.carry, 2)
  let r = await book.hand(k, 'r:3', now); assert.equal(r.me.level, 3); assert.equal(r.me.carry, 0); assert.equal(r.me.clears.M01, 'hands')
  // 卓で埋まった課題を解いても段階は増えない
  assert.equal((await solve('M01')).me.level, 3)
  assert.deepEqual((await solve('M03')).got, ['chips-4']); r = await solve('M05'); assert.equal(r.me.level, 5); assert.deepEqual(r.got, ['free-5']); assert.deepEqual(r.me.fresh, [])
  // 持っていない物は着けられない。もらった物は着けられ、元に戻せる
  assert((await book.wear(user, 'cards.s1-gold')).error); assert((await book.wear(user, 'cards.s1-crown')).error)
  assert.equal((await book.wear(user, 'cards.s1-ink')).gear.cards, 'cards.s1-ink'); assert.equal((await book.wear(user, 'cards.s1-ink', true)).gear.cards, 'cards.classic-2')
  // 同時に同じ答えと対戦が届いても、二重に数えない
  await Promise.all([...Array(6)].map(() => solve('M06'))); await Promise.all([...Array(6)].map(() => book.hand(k, 'r:4', now)))
  v = await book.view(k); assert.equal(v.me.level, 6); assert.equal(v.me.carry, 1)
  // 10段階で枠が届く
  for (let i = 7; i <= 10; i++) r = await solve('M' + String(i).padStart(2, '0')); assert.equal(r.me.level, 10); assert.deepEqual(r.got, ['free-10']); assert(!r.me.owned.includes('frames.s1-obsidian')); assert.deepEqual(r.me.paid, ['chips-4', 'chips-8'])
  // 卓で届いた報酬は、次に開いた時に1回だけ見せる
  for (let i = 0; i < 14; i++) await book.hand(k, 'q:' + i, now); v = await book.view(k); assert.equal(v.me.level, 15); assert.deepEqual(v.me.fresh, ['chips-12', 'free-15']); await book.seen(k); assert.deepEqual((await book.view(k)).me.fresh, [])
  // 1日の上限はない(本人の決定)。遊んだ分だけ、その日のうちに進む
  for (let i = 0; i < 30; i++) await book.hand(k, 'c:' + i, now); v = await book.view(k); assert.equal(v.me.open, 50); assert.equal(v.me.level, 25); assert.equal(v.me.carry, 0); assert(v.me.paid.includes('chips-24'))
  // 月末で止まる(前の月に配られた対戦は、前の月に数える)
  now = J('2027-02-01T00:00:05'); assert.equal((await book.hand(k, 'z:1', J('2027-01-31T23:59:58')))?.me.level, 25); r = await book.hand(k, 'z:2', now)
  if (book.conf.rolling) { assert.equal(r.me.level, 0); assert.equal(r.me.carry, 1) } else { assert.equal(r, null); assert((await solve('M20')).error) } // お試し用は次の月が新しく始まる
  if (buy) { // 買うと、届いた段階までの物がすぐ全部届き、月が変わっても課題で続けられる。二重の付与はない
    await buy(); v = await book.view(k); assert.equal(v.me.premium, true); assert.deepEqual(v.me.owned.filter(x => /gold|moon/.test(x)), ['cards.s1-gold', 'titles.s1-moon-guest'])
    r = await solve('M20'); assert(r.ok); assert.equal(r.me.level, 25); r = await solve('M40'); assert.equal(r.me.level, 26); assert.equal(await book.hand(k, 'z:9', now), null)
    for (const q of MISSIONS) if (q.opts) r = await solve(q.id); assert.equal(r.me.level, 50); assert.equal(r.me.owned.length, REWARDS.filter(x => x.ready).length); for (let i = 0; i < 3; i++) assert.equal((await solve('M50')).me.level, 50)
    assert.deepEqual(r.me.paid, ['chips-4', 'chips-8', 'chips-12', 'chips-16', 'chips-20', 'chips-24']) // 月が終わったあと、買った人だけが進める段階では、チップは配らない
  }
  const f = (await book.view(k)).founder; assert.equal(typeof f.no, 'number'); assert.deepEqual(f.items, FOUNDER); assert.equal((await book.wear(user, 'cards.founder')).gear.cards, 'cards.founder')
  assert.equal((await book.wear(user, 'titles.founder')).title, 'titles.founder')
  console.log('  ' + name + ' PASS')
}
// 始まった日の最初の1分から、50段階すべてに挑戦できる。何もしなければ進まない。途中の進みは、そのまま引き継ぐ
async function firstDay(name, mk) {
  const t = J('2027-01-01T00:00:05'), { book, user, again, load } = await mk(() => t), k = user.id, ids = MISSIONS.filter(q => q.opts).map(q => q.id), go = id => book.answer(k, id, P.order(m(id), String(k)).indexOf(0))
  let v = await book.view(k); assert.equal(v.me.level, 0); assert.deepEqual(v.me.owned, []); assert.equal(v.me.open, 50); for (let i = 0; i < 5; i++) v = await book.view(k); assert.equal(v.me.level, 0); assert.deepEqual(v.me.owned, [])
  let r; for (let i = 0; i < 4; i++) r = await go(ids[i]); assert.equal(r.me.level, 4); assert.deepEqual(r.me.owned, []); r = await go(ids[4]); assert.equal(r.me.level, 5); assert.deepEqual(r.got, ['free-5'])   // 4→5
  for (let i = 5; i < 49; i++) r = await go(ids[i]); assert.equal(r.me.level, 49); assert(!r.me.owned.includes('cards.s1-crown')); assert(!r.error)
  const b2 = again ? again() : book; v = await b2.view(k); assert.equal(v.me.level, 49); assert.equal(v.me.owned.length, 9)   // 開き直しても、サインインし直しても同じ
  await book.wear(user, 'cards.classic-2'); r = await book.answer(k, 'M04', null); assert.equal(r.me.level, 50); assert.deepEqual(r.got, ['free-50'])   // 49→50
  for (let i = 0; i < 3; i++) await book.hand(k, 'after:' + i, t); v = await book.view(k); assert.equal(v.me.level, 50); assert.equal(v.me.carry, 0); assert.equal(v.me.owned.length, 10); assert(v.me.owned.every(i => REWARDS.find(x => x.item === i).track === 'free'))
  if (load) { // 上限があった版で40段階まで進み、対戦2回分がたまっていた人(枠・ピンが無かったころ)。段階も持ち物もそのまま、足りない物だけが届く
    const u = await load(); v = await book.view(u); assert.equal(v.me.level, 40); assert.equal(v.me.carry, 2); assert.deepEqual(['frames.s1-brass', 'pins.s1-spade'].filter(i => v.me.owned.includes(i)), ['frames.s1-brass', 'pins.s1-spade']); assert(!v.me.owned.includes('watches.s1-rect'))
    r = await book.hand(u, 'one', t); assert.equal(r.me.level, 41); assert.equal(r.me.carry, 0) }
  console.log('  ' + name + ' PASS')
}
await firstDay('始まった日(お試し用)', async now => ({ book: new Book({ catalog: cat, rolling: true, now }), user: { id: trialKey('trial.' + 'b'.repeat(32)) } }))
await suite('お試し用(サーバーの中だけ)', async now => { const book = new Book({ catalog: cat, rolling: true, now }); return { book, user: { id: trialKey('trial.' + 'a'.repeat(32)) } } })
assert.equal(trialKey('trial.x'), null); assert.equal(trialKey('abc.def'), null)
if (process.env.NOIR_TEST_DB) {
  const { Store } = await import('./store/store.mjs'), st = new Store(process.env.NOIR_TEST_DB, cat); await st.init()
  const reg = async () => st.auth((await st.register()).token)
  await suite('保存先あり', async now => { const user = await reg(); await st.q("update players set created_at='2027-01-05' where id=$1", [user.id]); return { book: new Book({ store: st, catalog: cat, first: '2027-01', now }), user, buy: () => st.q("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,purchased_at) values('t'||$1::text,'apple','Sandbox',$1::bigint,'p','2027-01',now())", [user.id]) } })
  await firstDay('始まった日(保存先あり)', async now => {
    const user = await reg(), mk = () => new Book({ store: st, catalog: cat, first: '2027-01', now })
    return { book: mk(), user, again: mk, load: async () => { const u = await reg(); await st.q("insert into season_players(season_id,player_id,carry) values('2027-01',$1,2)", [u.id]); for (const q of MISSIONS.slice(0, 40)) await st.q("insert into season_clears(season_id,player_id,mission,source) values('2027-01',$1,$2,'hands')", [u.id, q.id]); return u.id } }
  })
  // 会員番号: 始めた順、重ならない、読み直しても同じ
  const list = await Promise.all([...Array(8)].map(reg)), no = await Promise.all(list.map(u => st.memberNo(u.id))); assert.equal(new Set(no).size, 8); assert.deepEqual(await Promise.all(list.map(u => st.memberNo(u.id))), no)
  // シーズン1が終わったあとに始めた人には、番号だけで特典はない
  const late = await reg(); await st.q("update players set created_at='2027-02-01T00:00:00+09' where id=$1", [late.id]); const b = new Book({ store: st, catalog: cat, first: '2027-01' }); assert.deepEqual((await b.founder(late.id)).items, [])
  // シーズンの報酬やパスで保有チップは増えない
  const buy = await reg(); let bad = false; try { await st.credit(buy.id, 100, 'x', 'purchase') } catch { bad = true } assert(bad, '購入で保有チップは増えない')
  // 無料だけで50段階: 合計240万がちょうど1回ずつ。同時に何度開いても増えない
  { const b2 = new Book({ store: st, catalog: cat, first: '2027-01', now: () => J('2027-01-30T12:00:00') }), k = buy.id, w0 = (await st.wallet(k)).chips
    for (const q of MISSIONS) if (q.opts) await b2.answer(k, q.id, P.order(q, String(k)).indexOf(0)); await b2.wear(buy, 'cards.classic-2'); assert.equal((await b2.answer(k, 'M04', null)).me.level, 50)
    await Promise.all([...Array(5)].map(() => b2.view(k))); assert.equal((await st.wallet(k)).chips - w0, 2400000); assert.equal(CHIPS.reduce((s, c) => s + c.chips, 0), 2400000)
    await st.q("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,purchased_at) values('b'||$1::text,'apple','Sandbox',$1::bigint,'p','2027-01',now())", [k]); const v = await b2.view(k); assert.equal(v.me.premium, true); assert.equal((await st.wallet(k)).chips - w0, 2400000) }
  await st.close()
}
console.log('passtest PASS(課題50問、役の答え合わせ', checked, '問)')
