// BOT 100体と着せ替え台帳の試験。node work/bottest.mjs
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadCatalog } from './cosmetics/load.mjs'
import { botPool, starterKit, starterEquipment, applyEquip, publicEquipment, counts } from './cosmetics/catalog.mjs'
import { OBTAIN, CATEGORIES } from './cosmetics/defs.mjs'
import { buildRoster, COUNTRIES, TYPES, rng } from './bots/roster.mjs'
import { publicView, decide, thinkMs } from './bots/brain.mjs'
import { plan } from './bots/seats.mjs'
import { Hand } from './multi.mjs'

const cat = loadCatalog(fileURLToPath(new URL('./assets/cosmetics/manifests', import.meta.url)))
// 台帳: 235種、カテゴリーごとの目標数、不正なし
assert.equal(cat.errors.length, 0)
assert.equal(cat.items.length, 237 + 17) // 17 = シーズン1の報酬15と古参の特典2(season1.json)
for (const [k, c] of Object.entries(counts(cat))) assert.equal(c.total, CATEGORIES[k].target, k)
const placeholders = cat.items.filter(i => i.art === 'placeholder').length
// 初期配布: 全部位に1つ以上、アバター・衣装・髪型は複数の候補
const kit = starterKit(cat)
for (const slot of ['avatar', 'outfit', 'hair', 'frame', 'chips', 'cards', 'table', 'nameplate', 'title', 'emote']) assert(cat.starters[slot]?.length >= 1, slot)
assert(kit.choose.avatar.length >= 6 && kit.choose.outfit.length >= 3 && kit.choose.hair.length >= 4)
// 初期装備: 選んだものが入る、選ばない部位も人によって変わる
const e1 = starterEquipment(cat, 'p1', { avatar: 'avatars.mei' })
assert.equal(e1.avatar, 'avatars.mei')
const looks = new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(starterEquipment(cat, 'u' + i))))
assert(looks.size > 10, '初期装備がばらつかない')
// 装備: 持っていない・部位違い・非公開は拒否
const owned = new Set(kit.grant)
assert(applyEquip(cat, owned, e1, { outfit: 'outfits.black-suit' }).ok)
assert(!applyEquip(cat, owned, e1, { outfit: 'outfits.royal-noir' }).ok, '持っていない衣装を着られた')
assert(!applyEquip(cat, owned, e1, { hat: 'outfits.black-suit' }).ok, '部位違いを付けられた')
assert(!applyEquip(cat, owned, e1, { avatar: null }).ok, 'アバターを外せた')
assert(!applyEquip(cat, owned, e1, { emotes: ['emotes.nod', 'emotes.wave', 'emotes.thumbs-up', 'emotes.nod', 'emotes.wave'] }).ok)
// 他の人に送る装備にカード・チップ・テーブルは入らない
const pub = publicEquipment(e1)
assert(!('cards' in pub) && !('chips' in pub) && !('table' in pub) && pub.avatar)

// BOT 100体
const pool = botPool(cat), roster = buildRoster(pool)
assert.equal(roster.length, 100)
assert.equal(new Set(roster.map(b => b.name)).size, 100)
for (const [cc, [, names]] of Object.entries(COUNTRIES)) assert.equal(roster.filter(b => b.cc === cc).length, names.length, cc)
for (const [t, d] of Object.entries(TYPES)) assert.equal(roster.filter(b => b.type === t).length, d.count, t)
// BOT の装備は実績・順位・シーズン報酬を含まない
for (const b of roster) for (const [slot, id] of Object.entries(b.equipment)) {
  for (const x of [id].flat()) if (x) assert(OBTAIN[cat.byId.get(x).obtain.type].bot, b.name + ' が ' + x)
}
const botLooks = new Set(roster.map(b => JSON.stringify(b.equipment)))
assert.equal(botLooks.size, 100, 'BOT の装備に重複')
// 国とタイプが結び付いていない(どの国も1タイプだけ、にはならない)
assert(Object.keys(COUNTRIES).filter(cc => COUNTRIES[cc][1].length >= 5).every(cc => new Set(roster.filter(b => b.cc === cc).map(b => b.type)).size >= 2))

// 公平性: BOT の判断に渡る情報は自分の手札と公開情報だけ。相手の手札と山札を入れ替えても判断は変わらない
let same = 0
for (let t = 0; t < 300; t++) {
  const ps = Array.from({ length: 6 }, (_, i) => ({ name: 'p' + i, cash: 2000 }))
  const h = new Hand(ps, 0, 20, { unit: 10 })
  // 数手進める
  for (let k = 0; k < (t % 9) && !h.end; k++) h.move(h.p[h.turn], 'call')
  if (h.end) continue
  const me = h.p[h.turn], v = publicView(h, me)
  assert.deepEqual(Object.keys(v).sort(), ['bb', 'behind', 'bet', 'blind', 'board', 'call', 'can', 'cards', 'fresh', 'from', 'last', 'leadNext', 'limpers', 'max', 'min', 'mine', 'opened', 'opps', 'players', 'pot', 'raised', 'raises', 'stack', 'unit'])
  // 相手について渡すのは、見えている数字と賭け方だけ。手札も、人か BOT かも入らない
  for (const o of v.opps) assert.deepEqual(Object.keys(o).sort(), ['allin', 'bet', 'blind', 'heat', 'pre', 'stack'])
  const s = roster[t % 100].style, a = decide(v, s, rng(t + 1))
  // 相手の手札と残りの山札を入れ替える
  for (const p of h.p) if (p !== me) p.cards = h.d.splice(0, 2, ...p.cards)
  h.d.reverse()
  const b = decide(publicView(h, me), s, rng(t + 1))
  assert.deepEqual(a, b); same++
  // 相手が人でも BOT でも、判断は同じ
  for (const p of h.p) if (p !== me) p.bot = roster[(t + 7) % 100]
  assert.deepEqual(decide(publicView(h, me), s, rng(t + 1)), a)
}
assert(same > 200)

// BOT だけで多数のハンドを進める: チップの合計が保たれ、不正な操作で止まらない
let hands = 0, fallback = 0, raises = 0, folds = 0
const t0 = Date.now()
for (let g = 0; g < 60; g++) {
  const seated = roster.slice(g, g + 6).map(b => ({ name: b.name, cash: 2000, bot: b }))
  let dealer = 0
  for (let n = 0; n < 25; n++) {
    const live = seated.filter(p => p.cash > 0); if (live.length < 2) break
    const total = live.reduce((s, p) => s + p.cash, 0)
    const h = new Hand(live, dealer++ % live.length, 20, { unit: 10 })
    let steps = 0
    while (!h.end && steps++ < 200) {
      const p = h.p[h.turn], d = decide(publicView(h, p), p.bot.style)
      if (d.cmd === 'raise') raises++; if (d.cmd === 'fold') folds++
      if (!h.move(p, d.cmd, d.n)) { fallback++; assert(h.move(p, h.limits(p).call ? 'fold' : 'call')) }
    }
    assert(h.end, 'ハンドが終わらない')
    assert.equal(live.reduce((s, p) => s + p.cash, 0), total)
    hands++
  }
}
const ms = (Date.now() - t0) / hands
assert.equal(fallback, 0, '不正な操作 ' + fallback)
assert(raises > 0 && folds > 0)

// 着席の計画: 人がいない卓では BOT を出さない、人だけの卓は出さない、人が増えたら BOT が譲る
const fake = (k, bot) => Array.from({ length: k }, (_, i) => ({ seat: i, cash: 2000, bot: bot ? roster[i] : null, hands: 0 }))
assert.equal(plan(fake(1), 'mixed').add, 5)
assert.equal(plan(fake(1), 'human').add, 0)
assert.equal(plan([], 'mixed').add, 0)
assert.equal(plan([...fake(4), ...fake(4, true).map((p, i) => ({ ...p, seat: 4 + i }))], 'mixed').leave.length, 2)
assert.equal(plan(fake(1), 'mixed', { fillTo: 6, perTable: 5, maxActive: 3, enabled: true }, 0).add, 3)
assert.equal(plan(fake(1), 'mixed', { fillTo: 6, perTable: 5, maxActive: 40, enabled: false }, 0).add, 0)

console.log('台帳', cat.items.length, '種(仮素材', placeholders, ')・BOT', roster.length, '体・BOTだけで', hands, 'ハンド(1ハンド平均', ms.toFixed(1), 'ミリ秒)・公平性', same, '場面 PASS')

// 成長: たくさん打った BOT は読み違いが減り、性格は残る
{
  const { record, effectiveStyle, level, profile } = await import('./bots/growth.mjs')
  const { buildRoster } = await import('./bots/roster.mjs')
  const b = buildRoster()[0], s0 = effectiveStyle(b)
  for (let i = 0; i < 2000; i++) record(b, { net: (i % 3 ? -20 : 45), won: i % 3 === 0, showdown: i % 5 === 0, bb: 20 })
  const s1 = effectiveStyle(b), p = profile(b)
  if (!(s1.noise < s0.noise) || !(level(b) > .8) || p.hands !== 2000) { console.log('成長 FAIL', s0, s1, p); process.exit(1) }
  console.log('成長 PASS', b.type, 'noise', s0.noise, '→', s1.noise, 'vpip', s0.vpip, '→', s1.vpip, '戦績', JSON.stringify(p))
}

// 打ち方: 人らしい幅に収まっているか(1つの場面を何度も判断させて割合を見る)
{
  const st = (t, o = {}) => ({ ...roster.find(b => b.type === t).style, ...o }), D = '23456789TJQKA'.split('').flatMap(r => '♠♥♦♣'.split('').map(s => r + s))
  const r = rng(4242), pick2 = () => { const a = Math.floor(r() * 52); let b = Math.floor(r() * 51); if (b >= a) b++; return [D[a], D[b]] }
  const hand = (n, dealer = 0) => new Hand(Array.from({ length: n }, (_, i) => ({ name: 'p' + i, cash: 2000 })), dealer, 20, { unit: 10 })
  const rate = (f, n = 3000) => { let c = 0; for (let i = 0; i < n; i++) if (f(i)) c++; return c / n }
  // 席: 上級者は、最初の席では狭く、ボタンでは広く参加する。初心者は席をあまり気にしない
  const join = (type, folds) => rate(() => { const h = hand(6); for (let k = 0; k < folds; k++) h.move(h.p[h.turn], 'fold'); h.p[h.turn].cards = pick2(); return decide(publicView(h, h.p[h.turn]), st(type), r).cmd !== 'fold' })
  const eU = join('expert', 0), eB = join('expert', 3), bU = join('beginner', 0), bB = join('beginner', 3)
  assert(eB > eU * 1.7, '上級者の席の使い分け ' + eU + ' → ' + eB); assert(bB < bU * 1.45, '初心者は席を気にしない ' + bU + ' → ' + bB); assert(bU > eU * 1.8)
  // ポットの3分の2の賭けを受けたとき: いつも付いていくことも、いつも降りることもない。フルハウスは降りない
  const face = (type, cards, board, o) => rate(() => { const h = hand(2); h.move(h.p[h.turn], 'raise', 60); h.move(h.p[h.turn], 'call'); h.board = [...board]; h.move(h.p[h.turn], 'raise', 80); const me = h.p[h.turn]; me.cards = cards || pick2().map(c => c); if (board.some(c => me.cards.includes(c))) return false; return decide(publicView(h, me), st(type, o), r).cmd === 'fold' }, 1500)
  for (const t of Object.keys(TYPES)) { const f = face(t, null, ['K♠', '8♦', '3♥']); assert(f > .2 && f < .75, t + ' の降りる割合 ' + f) }
  assert.equal(face('solid', ['K♥', 'K♦'], ['K♠', '8♦', '8♥']), 0)
  const stick = face('beginner', ['8♥', '7♥'], ['K♠', '8♦', '3♥'], { sticky: .8 }), quit = face('beginner', ['J♥', 'T♣'], ['K♠', '8♦', '3♥'], { sticky: -.8 })
  assert(stick < .3 && quit > .6, '粘る人と、当たらなければ降りる人 ' + stick + ' / ' + quit)
  // 負けた後: 熱くなる人は広がり、縮こまる人は狭まる
  const tilt = (temper, mood) => rate(() => { const h = hand(6); h.p[h.turn].cards = pick2(); return decide(publicView(h, h.p[h.turn]), st('beginner', { temper }), r, mood).cmd !== 'fold' })
  const calm = tilt(1, 0), hot = tilt(1, 1), cold = tilt(-1, 1); assert(hot > calm * 1.2 && cold < calm * .8, '負けた後 ' + calm + ' 熱 ' + hot + ' 冷 ' + cold)
  // 考える時間: 迷うほど長い、必ず0.6〜13秒、毎回同じにならない
  const h = hand(6); h.move(h.p[h.turn], 'fold'); const v = publicView(h, h.p[h.turn]), ms = hard => Array.from({ length: 2000 }, () => thinkMs({ ...v, board: ['K♠', '8♦', '3♥'], call: 100 }, st('balanced'), { cmd: 'call', hard }, r)).sort((a, b) => a - b)
  const easy = ms(0), tough = ms(1); assert(tough[1000] > easy[1000] * 1.8 && easy[0] >= 600 && tough[1999] <= 13000 && new Set(easy).size > 800)
  // 大会: 入賞の1人手前では、同じ手でも大きなコールが減る
  const big = pay => rate(() => {
    const v = { cards: ['A♠', 'J♦'], board: [], pot: 18300, call: 17700, min: 18000, max: 18000, can: false, bet: 300, stack: 17700, bb: 600, unit: 100, players: 4, opps: [{ index: 0, stack: 7000, bet: 18000, allin: false, pre: 'raise', heat: 0, blind: false }],
      raised: true, raises: 1, limpers: 0, behind: 0, from: 2, blind: 2, last: true, mine: false, opened: false, leadNext: false, fresh: false, ...(pay && { stacks: [25000, 18000, 11000, 6000], pay, hero: 1 }) }
    return decide(v, st('expert'), r).cmd !== 'fold' }, 400)
  const chips = big(null), prize = big([5000, 3000, 2000]); assert(prize < chips - .3, '入賞の手前で慎重になる ' + chips + ' → ' + prize)
  console.log('打ち方 PASS', '上級者 早い席', eU.toFixed(2), 'ボタン', eB.toFixed(2), '/ 初心者', bU.toFixed(2), bB.toFixed(2), '/ 粘る', stick.toFixed(2), 'すぐ降りる', quit.toFixed(2), '/ 負けた後', calm.toFixed(2), hot.toFixed(2), cold.toFixed(2), '/ 考える 中央', easy[1000], '→', tough[1000], 'ms / 入賞の手前の大きなコール', chips.toFixed(2), '→', prize.toFixed(2))
}
