// シーズンの帳面: 段階・課題・報酬・古参の特典を、サーバーで数えて確定する。
// 保存先(store)があればアカウントごとに PostgreSQL へ。無いお試し用では、端末ごとの合言葉でサーバーの中だけに覚える(再起動で消える)。
import { createHash } from 'node:crypto'
import { MISSIONS, byId } from './missions.mjs'
import { REWARDS, CHIPS } from './rewards.mjs'
import { LEVELS, HANDS_PER_LEVEL, seasonAt, mayAnswer, addHand, spend, due, dueChips, question, correct, validMonth, monthRange } from './pass.mjs'
import { starterEquipment, applyEquip } from '../cosmetics/catalog.mjs'

export const PRICE = 480
export const FOUNDER = ['cards.founder', 'titles.founder']
const TRIAL = /^trial\.[A-Za-z0-9_-]{24,64}$/, MEM_MAX = 5000
const ITEMS = REWARDS.map(r => r.item), GEAR = ['cards', 'chips', 'table', 'gloves', 'cuffs', 'winfx', 'frame', 'watch', 'pin']
export const trialKey = token => typeof token === 'string' && TRIAL.test(token) ? 'm:' + createHash('sha256').update(token).digest('base64url').slice(0, 24) : null
// 自分の画面で使う装備(卓が読む)。枠・腕時計・ピンは、ほかの席にも見える
export const gearOf = eq => Object.fromEntries(GEAR.map(s => [s, eq?.[s] || null]))

export class Book {
  // first: シーズン1の月 'YYYY-MM'(未定なら null)/ rolling: お試し用。毎月、同じ中身で始まる / sale: 売ってよいか(運営の設定)
  constructor({ store = null, catalog, first = null, rolling = false, sale = false, now = Date.now }) {
    Object.assign(this, { store, catalog, conf: { first, rolling }, saleOn: sale, now }); this.mem = new Map(); this.trial = !store && rolling
  }
  season(t = this.now()) { return seasonAt(t, this.conf) }
  // 売るのは、設定で許し、期間中で、有料の10個が全部できている時だけ
  sale() { const s = this.season(); return { on: !!(this.saleOn && s?.state === 'open' && REWARDS.every(r => r.track === 'free' || r.ready)), price: PRICE } }
  // 古参: シーズン1が終わるまでに始めた人(月が決まるまでは全員)
  founderUntil() { return validMonth(this.conf.first) ? monthRange(this.conf.first).end : Infinity }

  // 1人の記録を読み、fn で進め、受け取れる物を配って書く。途中で落ちたら全部なかったことになる
  async run(key, season, fn) {
    if (!this.store) {
      const k = season.id + ' ' + key, m = this.mem.get(k) || { carry: 0, seen: [], clears: new Map(), owned: new Set(), paid: new Set(), hands: new Set(), eq: starterEquipment(this.catalog, key), no: null }
      this.mem.delete(k); this.mem.set(k, m); if (this.mem.size > MEM_MAX) this.mem.delete(this.mem.keys().next().value)
      const st = { ...m, premium: false }; this.advance(st, season); const out = fn(st); this.advance(st, season); const got = this.reach(st), chips = this.reachChips(st, season)
      for (const r of got) st.owned.add(r.item); for (const r of chips) st.paid.add(r.key)
      Object.assign(m, { carry: st.carry, seen: st.seen }); return this.result(st, out, [...chips, ...got], season)
    }
    return this.store.tx(async c => {
      const a = [season.id, key], q = (t, x = a) => c.query(t, x)
      await q('insert into season_players(season_id,player_id) values($1,$2) on conflict do nothing')
      const row = (await q('select carry,seen from season_players where season_id=$1 and player_id=$2 for update')).rows[0]
      const clears = new Map((await q('select mission,source from season_clears where season_id=$1 and player_id=$2')).rows.map(r => [r.mission, r.source]))
      const premium = (await q("select 1 from purchases where season_id=$1 and player_id=$2 and status='active' limit 1")).rowCount > 0
      const owned = new Set((await q('select item_id from user_inventory where player_id=$1 and item_id=any($2)', [key, ITEMS])).rows.map(r => r.item_id))
      const eq = (await q('select equipment from user_equipment where player_id=$1', [key])).rows[0]?.equipment
      const ref = `season:${season.id}:`, paid = new Set((await q('select ref from wallet_transactions where player_id=$1 and ref like $2', [key, ref + 'chips-%'])).rows.map(r => r.ref.slice(ref.length)))
      const st = { carry: row.carry, seen: row.seen, clears, premium, owned, paid, eq, hands: null }, before = new Set(clears.keys())
      st.hand = async id => (await q('insert into season_hands(season_id,player_id,hand) values($1,$2,$3) on conflict do nothing', [...a, id])).rowCount > 0
      this.advance(st, season); const out = await fn(st); this.advance(st, season); const got = this.reach(st), chips = this.reachChips(st, season)
      for (const [m, src] of clears) if (!before.has(m)) await q('insert into season_clears(season_id,player_id,mission,source) values($1,$2,$3,$4)', [...a, m, src])
      for (const r of got) { await this.store.grant(key, r.item, `season:${season.id}:${r.track}:${r.level}`, 'reward', c); owned.add(r.item) }
      for (const r of chips) { await this.store.credit(key, r.chips, ref + r.key, 'season', null, c); paid.add(r.key) }
      if (st.carry !== row.carry || st.seen !== row.seen) await q('update season_players set carry=$3,seen=$4 where season_id=$1 and player_id=$2', [...a, st.carry, st.seen])
      return this.result(st, out, [...chips, ...got], season)
    })
  }
  // たまった回数で進む。月が終わったら、遊んだ回数では進まない
  advance(st, season) { if (season.state === 'open') st.carry = spend(st.clears, st.carry) }
  reachChips(st, season) { return dueChips(st.clears.size, season).filter(r => !st.paid.has(r.key)) }
  reach(st) { return due(st.clears.size, st.premium).filter(r => !st.owned.has(r.item)) }
  result(st, out, got, season) {
    const seen = new Set(st.seen)
    return { out, got: got.map(r => r.key), me: { level: st.clears.size, open: season.state === 'soon' ? 0 : LEVELS, paid: CHIPS.filter(r => st.paid.has(r.key)).map(r => r.key), carry: st.carry, premium: st.premium, clears: Object.fromEntries(st.clears), owned: ITEMS.filter(i => st.owned.has(i)), fresh: [...CHIPS.filter(r => st.paid.has(r.key)), ...REWARDS.filter(r => st.owned.has(r.item))].filter(r => !seen.has(r.key)).sort((a, b) => a.level - b.level).map(r => r.key), gear: gearOf(st.eq), title: st.eq?.title || null } }
  }
  see(st, keys) { const n = [...new Set([...st.seen, ...keys])]; if (n.length !== st.seen.length) st.seen = n }

  // 画面に出すもの全部。正解と解説は入れない
  async view(key) {
    const now = this.now(), season = this.season(now)
    const body = { now, season, rewards: REWARDS, chips: CHIPS, missions: MISSIONS.map(({ id, ch, title }) => ({ id, ch, title })), sale: this.sale(), trial: this.trial, me: null, founder: null }
    if (!season) return { now, season: null }
    if (key) { body.me = (await this.run(key, season, () => { })).me; body.founder = await this.founder(key); if(this.store && body.me.premium)body.entries=await this.store.extraEntries(key) }
    return body
  }
  ask(id, key) { const m = byId.get(id); return m && question(m, String(key || '')) }

  async answer(key, id, choice) {
    const m = byId.get(id), season = this.season(); if (!m || !season) return { error: '課題が見つかりません' }
    const r = await this.run(key, season, st => {
      if (!mayAnswer(season, st.premium)) return { error: season.state === 'soon' ? 'シーズンはまだ始まっていません' : 'シーズンは終わりました' }
      const ok = m.opts ? correct(m, String(key), choice) : st.eq?.cards === m.pic.wear
      // 卓で遊んで埋まった課題も、あとから解いてよい(段階は増えない)
      if (ok && !st.clears.has(id)) st.clears.set(id, 'answer')
      if (ok) this.see(st, [...this.reachChips(st, season), ...this.reach(st)].map(r => r.key))
      return { ok }
    })
    return r.out.error ? r.out : r.out.ok ? { ok: true, why: m.why, me: r.me, got: r.got } : { ok: false }
  }
  // 卓で1回遊んだ。at = 配った時刻(月をまたいだら、配った時の月に数える)
  async hand(key, id, at) {
    const season = this.season(at); if (season?.state !== 'open') return null
    return this.run(key, season, async st => {
      if (st.clears.size >= LEVELS) return
      if (st.hands ? st.hands.has(id) : !await st.hand(id)) return
      st.hands?.add(id)
      st.carry = addHand(st.clears, st.carry)
    })
  }
  async seen(key) { const s = this.season(); return s ? (await this.run(key, s, st => this.see(st, [...CHIPS.filter(r => st.paid.has(r.key)), ...REWARDS.filter(r => st.owned.has(r.item))].map(r => r.key)))).me : null }

  // 古参の特典: 会員番号・称号・カード裏。買うことも、あとから配り直すこともしない
  async founder(key) {
    if (!this.store) { let n = this.memNo?.get(key); if (!n) { this.memNo ||= new Map(); if (this.memNo.size < MEM_MAX) this.memNo.set(key, n = this.memNo.size + 1) } return { no: n || null, items: FOUNDER } }
    const no = await this.store.memberNo(key), p = (await this.store.q('select created_at from players where id=$1', [key])).rows[0]
    if (+p.created_at >= this.founderUntil()) return { no, items: [] }
    for (const id of FOUNDER) await this.store.grant(key, id, 'founder:v1', 'reward')
    return { no, items: FOUNDER }
  }

  // 着ける・元に戻す。持ち物かどうかはサーバーで確かめる
  async wear(user, item, off = false) {
    const it = this.catalog.byId.get(item); if (!it) return { error: '不明なアイテム' }
    const back = ['cards', 'chips', 'table', 'frame'].includes(it.slot) ? { cards: 'cards.classic-2' }[it.slot] || this.catalog.starters[it.slot]?.[0] : null
    const change = { [it.slot]: off ? back ?? null : item }
    if (this.store) { const r = await this.store.equip(user, change); return r.ok ? { gear: gearOf(r.equipment), title: r.equipment.title || null } : { error: r.error } }
    const m = this.mem.get(this.season()?.id + ' ' + user.id); if (!m) return { error: 'もう一度開いてください' }
    const r = applyEquip(this.catalog, new Set([...Object.values(this.catalog.starters).flat(), ...m.owned, ...FOUNDER]), m.eq, change); if (!r.ok) return { error: r.error }
    m.eq = r.equipment; return { gear: gearOf(m.eq), title: m.eq.title || null }
  }
  // ほかの席に見せる称号・枠・腕時計・ピン(お試し用だけ。アカウントのある所では store.publicLook が出す)
  look(key) {
    const eq = this.mem.get(this.season()?.id + ' ' + key)?.eq, own = eq && Object.fromEntries(['title', 'frame', 'watch', 'pin'].filter(s => eq[s]).map(s => [s, eq[s]]))
    return own && Object.keys(own).length ? own : null
  }
}
