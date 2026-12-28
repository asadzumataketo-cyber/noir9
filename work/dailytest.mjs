// 毎日の課題(daily.mjs)の試験。NOIR_TEST_DB があれば PostgreSQL でも同じ事を確かめる: node work/dailytest.mjs
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadCatalog } from './cosmetics/load.mjs'
import { Daily, TASKS, dayOf, nextDay } from './daily.mjs'
import { Store, FREE_KINDS } from './store/store.mjs'
assert.equal(TASKS.length, 3); assert.equal(TASKS.reduce((a, t) => a + t.chips, 0), 60000); assert(FREE_KINDS.includes('mission'))
const T = Date.parse('2027-01-10T23:59:00+09:00'); assert.equal(dayOf(T), '2027-01-10'); assert.equal(dayOf(T + 60000), '2027-01-11'); assert.equal(nextDay(T), T + 60000)
async function flow(d, key, chips) {
  let n = 0, set = t => { d.now = () => t }, keys = got => got.map(t => t.key).sort(), play = (at, x = {}) => d.hand(key, { id: 'h' + ++n, at, ...x }), have = async () => (await d.view(key)).tasks.map(t => t.have); set(T)
  assert.deepEqual(await have(), [0, 0, 0]); let base = await chips?.()
  assert.deepEqual(await play(T), []); assert.deepEqual(keys(await play(T, { mode: true })), ['mode1'])
  assert.deepEqual(await d.hand(key, { id: 'h2', at: T, won: true }), [], '同じ対戦は1回だけ')
  assert.deepEqual(keys(await play(T, { won: true })), ['win1']); assert.deepEqual(await play(T, { won: true, mode: true }), []); assert.deepEqual(await have(), [4, 1, 1])
  assert.deepEqual(keys(await play(T)), ['play5']); assert.deepEqual(await play(T, { won: true }), []); if (chips) assert.equal(await chips(), base + 60000)
  // 0時を過ぎると新しくなる。前の日に配った対戦があとから届いても、次の日の分を消さない
  let N = T + 120000; set(N); assert.deepEqual(await have(), [0, 0, 0]); assert.deepEqual(keys(await play(N, { won: true, mode: true })), ['mode1', 'win1']); assert.deepEqual(await play(T, { won: true }), []); assert.deepEqual(await have(), [1, 1, 1])
  // 何日か来なくても、また同じように始まる
  let L = N + 5 * 864e5; set(L); assert.deepEqual(await have(), [0, 0, 0]); assert.deepEqual(keys(await play(L, { won: true })), ['win1']); if (chips) assert.equal(await chips(), base + 60000 + 40000 + 20000)
}
// 毎日のボーナス: 7日分の並び、月またぎ、「受け取る」は何度押しても印だけ
const GIFT = { '2027-01': { 1: 'COMMON', 3: 'COMMON', 6: 'RARE', 25: 'LEGENDARY' }, '2027-02': { 1: 'COMMON', 3: 'COMMON' } }, gift = (m, n) => GIFT[m]?.[n] || null, line = b => b.days.map(x => (x.month ? x.month + '/' : '') + x.n + (x.state ? ':' + x.state : '') + (x.ticket ? '+' + x.ticket[0] : '')).join(' ')
async function bonus(d, key, visit, chips) {
  const go = async s => { const t = Date.parse(s + 'T12:00:00+09:00'); d.now = () => t; await visit(s); return (await d.view(key)).bonus }
  let b = await go('2027-01-05'); assert.equal(line(b), '1:now+C 2:next 3+C 4 5 6+R 7'); assert.equal(b.opened, false); assert(b.days[0].today)
  let base = await chips?.(), r = await d.open(key, '2027-01-04'); assert(r.stale, '前の日の画面から押しても、今日の分は開けない'); assert.equal(r.bonus.opened, false)
  let l = await Promise.all(Array.from({ length: 6 }, () => d.open(key, '2027-01-05'))); assert(l.every(x => x.bonus.opened && !x.stale)); if (chips) assert.equal(await chips(), base, '受け取るを何度押しても、チップは増えない')
  assert.equal(line((await d.view(key)).bonus), '1:done+C 2:next 3+C 4 5 6+R 7')
  b = await go('2027-01-09'); assert.equal(line(b), '1:done+C 2:now 3:next+C 4 5 6+R 7', '休んだ日は数えず、続きから'); assert.equal(b.opened, false)
  b = await go('2027-01-30'); assert.equal(line(b), '1:done+C 2:done 3:now+C 4:next 2/1+C 2/2 2/3+C', '月が替わる先の日は1日目から')
  b = await go('2027-01-31'); assert.equal(line(b), '2:done 3:done+C 4:now 2/1:next+C 2/2 2/3+C 2/4'); await d.open(key, '2027-01-31')
  b = await go('2027-02-01'); assert.equal(line(b), '1:now+C 2:next 3+C 4 5 6 7'); assert.equal(b.opened, false)
  b = (await d.view(null)).bonus; assert.equal(line(b), '1+C 2 3+C 4 5 6 7'); assert.equal(b.n, 0)
}
await bonus(new Daily({ trial: true, gift }), 'm:b', async () => {})
let d = new Daily({ trial: true }); assert(d.on); await flow(d, 'm:a'); let v = await d.view(null); assert.equal(v.me, false); assert.equal(v.trial, true)
assert.equal(new Daily({}).on, false); assert.deepEqual(await new Daily({}).hand('x', { id: '1', at: T }), [])
if (process.env.NOIR_TEST_DB) {
  const store = new Store(process.env.NOIR_TEST_DB, loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))))
  await store.init(); let id = (await store.q("insert into players(public_id,display_name) values('daily'||floor(random()*1e12)::text,'x') returning id")).rows[0].id, chips = async () => (await store.wallet(id)).chips
  d = new Daily({ store }); await flow(d, id, chips)
  // 同時に何度届いても、1つの課題は1日1回だけ
  let before = await chips(), at = T + 20 * 864e5; let r = await Promise.all(Array.from({ length: 12 }, (_, i) => d.hand(id, { id: 'p' + i, at, won: true, mode: true }))); assert.equal(r.flat().length, 3); assert.equal(await chips(), before + 60000)
  { const id = (await store.q("insert into players(public_id,display_name) values('bonus'||floor(random()*1e12)::text,'x') returning id")).rows[0].id; await store.q('insert into wallets(player_id,chips) values($1,0)', [id])
    await bonus(new Daily({ store, gift }), id, day => store.credit(id, 50000, 'login:' + day, 'login'), async () => Number((await store.q('select chips from wallets where player_id=$1', [id])).rows[0].chips)) }
  await store.close(); console.log('  保存先あり PASS')
}
// ホームに座る自分の絵: 仮面×衣装がすべてそろっているか(1枚でも欠けると、その衣装の人だけホームで姿が消える)
{ const { MASK, SUITS } = await import('./mine.mjs'), fs = await import('node:fs')
  assert.deepEqual(fs.readdirSync(new URL('./art/home/me/', import.meta.url)).sort(), MASK.flatMap(m => SUITS.map(s => m + '-' + s + '.webp')).sort())
  const all = [...loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))).items.values()].filter(i => i.id.startsWith('outfits.') && i.art !== 'placeholder').map(i => i.id.split('.')[1])
  assert.deepEqual(all.filter(s => !SUITS.includes(s)), [], '絵のない衣装(仮の物はラウンジで隠している)') }
console.log('dailytest PASS')
