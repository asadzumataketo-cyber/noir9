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
let d = new Daily({ trial: true }); assert(d.on); await flow(d, 'm:a'); let v = await d.view(null); assert.equal(v.me, false); assert.equal(v.trial, true)
assert.equal(new Daily({}).on, false); assert.deepEqual(await new Daily({}).hand('x', { id: '1', at: T }), [])
if (process.env.NOIR_TEST_DB) {
  const store = new Store(process.env.NOIR_TEST_DB, loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url))))
  await store.init(); let id = (await store.q("insert into players(public_id,display_name) values('daily'||floor(random()*1e12)::text,'x') returning id")).rows[0].id, chips = async () => (await store.wallet(id)).chips
  d = new Daily({ store }); await flow(d, id, chips)
  // 同時に何度届いても、1つの課題は1日1回だけ
  let before = await chips(), at = T + 20 * 864e5; let r = await Promise.all(Array.from({ length: 12 }, (_, i) => d.hand(id, { id: 'p' + i, at, won: true, mode: true }))); assert.equal(r.flat().length, 3); assert.equal(await chips(), before + 60000)
  await store.close(); console.log('  保存先あり PASS')
}
console.log('dailytest PASS')
