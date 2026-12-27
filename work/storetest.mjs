// 保存(PostgreSQL)の試験。試験用の空のDBで実行する: NOIR_TEST_DB=postgres://... node work/storetest.mjs
// 本番のDBには向けないこと(試験用のアカウントを作るため)。
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadCatalog } from './cosmetics/load.mjs'
import { botPool } from './cosmetics/catalog.mjs'
import { buildRoster } from './bots/roster.mjs'
import { Store } from './store/store.mjs'

const url = process.env.NOIR_TEST_DB
if (!url) { console.log('NOIR_TEST_DB がないので省略'); process.exit(0) }
const cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url)))
const roster = buildRoster(botPool(cat))
const st = new Store(url, cat)
await st.init(roster)
await st.init(roster) // 2回目でも壊れない(移行は1回だけ)
assert.equal((await st.q('select count(*)::int n from cosmetic_items')).rows[0].n, cat.items.length)
assert.equal((await st.q('select count(*)::int n from bot_profiles')).rows[0].n, 100)

// 新規登録: 初期アイテムが入り、選んだアバターになる
const { token } = await st.register({ avatar: 'avatars.amara', outfit: 'outfits.brown-tweed' })
const u = await st.auth(token)
assert(u)
assert.equal((await st.wallet(u.id)).diamonds,0)
await st.q("update wallets set diamonds=17 where player_id=$1",[u.id])
assert.equal((await st.wallet(u.id)).diamonds,17)
let me = await st.me(u)
assert.equal(me.equipment.avatar, 'avatars.amara')
assert.equal(me.equipment.outfit, 'outfits.brown-tweed')
const starters = me.inventory.length
assert(starters >= 20)
// 冪等: 何度配っても増えない
await st.grantStarters(u.id); await st.grantStarters(u.id)
await Promise.all([st.grantStarters(u.id), st.grantStarters(u.id)])
me = await st.me(u)
assert.equal(me.inventory.length, starters)
assert.equal((await st.q("select count(*)::int n from inventory_transactions where player_id=$1 and source_key='starter:v1'", [u.id])).rows[0].n, starters)
// 持っていないものは装備できない
assert(!(await st.equip(u, { outfit: 'outfits.royal-noir' })).ok)
assert(!(await st.equip(u, { hat: 'hats.top-hat' })).ok)
// 付与すると装備でき、再ログイン(別の接続)でも残る
assert(await st.grant(u.id, 'hats.top-hat', 'test:1'))
assert(!(await st.grant(u.id, 'hats.top-hat', 'test:1')))
assert((await st.equip(u, { hat: 'hats.top-hat', outfit: 'outfits.charcoal-suit' })).ok)
const st2 = new Store(url, cat)
const u2 = await st2.auth(token)
assert.equal((await st2.me(u2)).equipment.hat, 'hats.top-hat')
// 間違った合言葉は通らない
assert.equal(await st.auth(token.slice(0, -2) + 'xx'), null)
assert.equal(await st.auth('nope'), null)
// 別の端末への引き継ぎ: コードは1回だけ
const { code } = await st.transferCode(u)
const other = await st.redeem(code)
assert(other?.token && other.token !== token)
assert.equal(await st.redeem(code), null)
const u3 = await st2.auth(other.token)
assert.equal(u3.id, u.id)
// 2つの端末から同時に装備を変えても壊れない
await Promise.all([st.equip(u, { outfit: 'outfits.black-suit' }), st2.equip(u3, { hair: 'hairstyles.bob' })])
me = await st.me(u)
assert.equal(me.equipment.outfit, 'outfits.black-suit'); assert.equal(me.equipment.hair, 'hairstyles.bob')
// アバター設定の範囲
assert((await st.setAvatar(u, { face: 2, skin: 5, hairColor: 1, build: 1, mood: 0, beard: 2 })).ok)
assert(!(await st.setAvatar(u, { face: 99 })).ok)
// 公開する装備にカード・チップ・テーブルは入らない
const look = await st.publicLook(u)
assert(look.avatar && !look.cards && !look.chips && !look.table)
// 保有チップは無料の理由でしか増えない(買える通貨と分ける)
{ let bad = false; try { await st.credit(u.id, 100, 'test:buy', 'purchase') } catch { bad = true }; assert(bad, '購入では保有チップを増やせない') }
await st.close(); await st2.close()
console.log('保存の試験 PASS(初期アイテム', starters, '件、重複なし、引き継ぎ・同時変更・再ログイン)')
