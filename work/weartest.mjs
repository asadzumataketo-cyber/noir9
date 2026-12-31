// 枠・ピン・腕時計を、本当のサーバーと PostgreSQL で「届く → 着ける → 止めて起動し直す → ほかの席から見える」まで通す試験。
// node work/pack.cjs のあとに: NOIR_TEST_DB=postgres://…(試験用の空のDB) node work/weartest.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const need = createRequire(import.meta.url), { serve } = need('./testserver.cjs'), pg = need('pg')
const url = process.env.NOIR_TEST_DB; if (!url) { console.log('NOIR_TEST_DB がないので省略'); process.exit(0) }
const { MISSIONS } = await import('./season/missions.mjs')
const month = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7), env = { DATABASE_URL: url, NOIR_S1: month }, db = new pg.Pool({ connectionString: url })
// 起動の直後は、表を用意している間があるので少し待つ
const up = async () => { const s = await serve({ env }); for (let i = 0; i < 100 && !/NOIR DB ready/.test(s.log.join('')); i++) await new Promise(ok => setTimeout(ok, 100)); return s }
let sv = await up()
const join = async () => { const r = await sv.api('/api/register', null, { picks: {} }); assert.equal(r.status, 200); return { token: r.token, pub: r.me.id } }
const a = await join(), b = await join(), pid = async x => (await db.query('select id from players where public_id=$1', [x.pub])).rows[0].id, A = await pid(a)
const season = t => sv.api('/api/season', t), chips = async () => Number((await db.query('select coalesce(sum(amount),0) n from wallet_transactions where player_id=$1', [A])).rows[0].n)
const put = async (from, to) => { for (const m of MISSIONS.slice(from, to)) await db.query("insert into season_clears(season_id,player_id,mission,source) values($1,$2,$3,'answer') on conflict do nothing", [month, A, m.id]) }
const five = ['frames.s1-brass', 'frames.s1-obsidian', 'pins.s1-spade', 'pins.s1-laurel', 'watches.s1-rect']
await season(a.token)

// 届くのは、その段階に着いた時だけ。買っていない人に有料の列は届かない
await put(0, 9); let me = (await season(a.token)).me; assert.equal(me.level, 9); assert(!me.owned.some(i => five.includes(i)))
await put(9, 10); me = (await season(a.token)).me; assert(me.owned.includes('frames.s1-brass')); assert(!me.owned.includes('frames.s1-obsidian'))
await put(10, 35); me = (await season(a.token)).me; assert.deepEqual(five.filter(i => me.owned.includes(i)), ['frames.s1-brass', 'pins.s1-spade'])
for (const i of ['frames.s1-obsidian', 'pins.s1-laurel', 'watches.s1-rect']) assert(!(await sv.api('/api/season/wear', a.token, { item: i })).gear, i + ' は持っていないので着けられない')
// パスを買うと、着いた段階までの有料の列が届く。保有チップは1枚も増えない
// くじ券の表がある版でも、同じ試験で「1枚も増えない」を確かめる
const slips = async () => (await db.query("select to_regclass('tickets') t")).rows[0].t ? (await db.query('select count(*)::int n from tickets where player_id=$1', [A])).rows[0].n : 0
const before = await chips(), slip0 = await slips()
await db.query("insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,purchased_at) values($1,'apple','Sandbox',$2,'test',$3,now())", ['wear-' + a.pub, A, month])
me = (await season(a.token)).me; assert.deepEqual(five.filter(i => !me.owned.includes(i)), []); assert.equal(await chips(), before); assert.equal(await slips(), slip0)
// 何度開いても、持ち物は1つずつ
await Promise.all([...Array(6)].map(() => season(a.token))); assert.equal(await chips(), before); assert.equal(await slips(), slip0)
assert.equal((await db.query('select count(*)::int n from user_inventory where player_id=$1 and item_id=any($2)', [A, five])).rows[0].n, 5)

// 着ける(シーズンの画面とラウンジの両方から)
let r = await sv.api('/api/season/wear', a.token, { item: 'frames.s1-obsidian' }); assert.equal(r.gear.frame, 'frames.s1-obsidian')
r = await sv.api('/api/equip', a.token, { change: { watch: 'watches.s1-rect', pin: 'pins.s1-laurel' } }); assert.equal(r.status, 200)
// 止めて、起動し直しても残る
await sv.kill(); sv = await up()
const eq = (await sv.api('/api/me', a.token)).equipment; assert.equal(eq.frame, 'frames.s1-obsidian'); assert.equal(eq.watch, 'watches.s1-rect'); assert.equal(eq.pin, 'pins.s1-laurel')
me = (await season(a.token)).me; assert.deepEqual([me.gear.frame, me.gear.watch, me.gear.pin], ['frames.s1-obsidian', 'watches.s1-rect', 'pins.s1-laurel']); assert.equal(me.level, 35)

// ほかの席から見える
const w = n => new Promise(ok => setTimeout(ok, n)), state = async (c, f) => { for (let i = 0; i < 100; i++) { const s = c.log.filter(x => x.seats).pop(); if (s && f(s)) return s; await w(100) } throw Error('届かない') }
const ca = await sv.client({ cmd: 'create', mode: 'human', auth: a.token }), sa = await state(ca, () => true), cb = await sv.client({ cmd: 'join', id: sa.id, auth: b.token })
const sb = await state(cb, s => s.seats.length === 2), seen = sb.seats.find(p => p.seat !== sb.me), mine = sb.seats.find(p => p.seat === sb.me)
assert.equal(seen.deco.ring, 'frame-s1-obsidian'); assert.equal(seen.rig.watch, 'watch-s1'); assert.equal(seen.rig.pin, 'pin-s1-laurel')
assert.equal(mine.deco?.ring ?? null, null); assert.equal(mine.rig.watch, null); assert.equal(mine.rig.pin, null)
// 外すと元に戻る
r = await sv.api('/api/season/wear', a.token, { item: 'frames.s1-obsidian', off: true }); assert(r.gear.frame && !five.includes(r.gear.frame))
r = await sv.api('/api/season/wear', a.token, { item: 'watches.s1-rect', off: true }); assert.equal(r.gear.watch, null)
// 絵と形を、サーバーが配る
for (const f of ['/avatars/watch-s1.glb', '/avatars/watch-s1_lod.glb', ...['frame-s1-brass', 'frame-s1-obsidian', 'pin-s1-spade', 'pin-s1-laurel', 'free-10', 'plus-10', 'plus-25', 'free-35', 'plus-35'].map(n => '/art/season/' + n + '.webp')]) assert.equal((await fetch('http://' + sv.host + f)).status, 200, f)
await sv.kill(); await db.end(); console.log('合格: 枠・ピン・腕時計(届く・着ける・再起動・ほかの席・配信)'); process.exit(0)
