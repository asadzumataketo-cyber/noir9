import {available,spendBonus} from '../season/bonus.mjs'
// くじのチケットの箱: 配る・引く・記録する。すべてサーバーで決める。
// 無料の券を先に使用し、通常くじだけはプレミアムの到達特典も使える。
import { randomInt } from 'node:crypto'
import { OPEN, ODDS, GIVE, NAMES } from './table.mjs'
import { build, draw, giveRule, shown } from './draw.mjs'
import { TASKS, dayOf } from '../daily.mjs'
import { WALLET } from '../store/store.mjs'
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k), KEY = /^[A-Za-z0-9_-]{16,64}$/, MEM_MAX = 5000, TRIAL_EACH = 3
const before = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 2, 1)).toISOString().slice(0, 7)

export class Box {
  // 開くのは、スイッチが入り、中身と配り方が決まっていて、表に1つもまちがいが無い時だけ。まちがいがあれば、くじだけを閉じてほかは動かす
  constructor({ store = null, trial = false, open = OPEN, odds = ODDS, give = GIVE, now = Date.now, rnd = randomInt } = {}) {
    Object.assign(this, { store, trial: !store && trial, now, rnd, table: null, give: null, mem: new Map() })
    if (open && odds && give) try { this.table = build(odds); this.give = giveRule(give); this.odds = shown(this.table) } catch (e) { this.table = null; console.warn('NOIR くじを閉じました', e.message) }
  }
  // その月のログイン何日目にもらえるか(画面に先の日を出すため。配るのは sync だけ)
  loginGift(month, n) { return this.on && (this.trial || month >= this.give.from) ? this.give.rows.find(g => g.kind === 'login' && g.day === n)?.k || null : null }
  get on() { return !!this.table && (!!this.store || this.trial) }
  // 引いた時の確率をあとから確かめられるように、使う表を番号つきで残す
  async init() { if (this.on && this.store) await this.store.saveSetting('ticket-table:' + this.table.v, this.odds) }

  // もらえる分を配る。日数は、もう残っている記録(ログインの分・課題の分)から数える。(本人, 理由) で一意なので、何度呼んでも同時に呼んでも1枚だけ
  async sync(c, player) {
    const cur = dayOf(this.now()).slice(0, 7)
    for (const m of [before(cur), cur]) {   // 月末にもらって、開くのが次の月になっても届く
      if (m < this.give.from) continue
      const r = (await c.query(`select (select count(*) from wallet_transactions where player_id=$1 and kind='login' and ref like 'login:'||$2||'-%')::int as login,
        (select count(*) from (select 1 from wallet_transactions where player_id=$1 and kind='mission' and ref like 'mission:'||$2||'-%' group by substr(ref,9,10) having count(*)>=$3) d)::int as clear`, [player, m, TASKS.length])).rows[0]
      for (const g of this.give.rows) if (r[g.kind] >= g.day) await c.query('insert into tickets(player_id,rarity,source) values($1,$2,$3) on conflict do nothing', [player, g.k, `${g.kind}:${m}:${g.day}`])
      if (m === cur) var days = r
    }
    return days || { login: 0, clear: 0 }
  }
  async left(c, player) { const left=Object.fromEntries((await c.query('select rarity,count(*)::int n from tickets where player_id=$1 and opened_at is null group by rarity', [player])).rows.map(r => [r.rarity, r.n]))
    const extra=(await available(c,player,'draw')).length
    if(extra)left.COMMON=(left.COMMON||0)+extra
    return left
  }

  // 画面に出すもの。確率は、抽選に使う表そのものから作った物を送る
  async view(player) {
    const body = { trial: this.trial, v: this.table.v, odds: this.odds, give: this.give, me: null }; if (!player) return body
    if (!this.store) { const m = this.mine(player); body.me = { chips: m.chips, left: m.left, days: null }; return body }
    const w = await this.store.wallet(player)   // 今日のログインの分もここで付く
    return this.store.tx(async c => { const days = await this.sync(c, player); return { ...body, me: { chips: w.chips, left: await this.left(c, player), days } } })
  }

  // 1枚削る。key は画面が作る合言葉。通信が切れて同じ key でもう一度来たら、前と同じ結果を返す(2枚減らず、2回入らない)
  async open(player, { rarity, key, v } = {}) {
    if (!own(NAMES, rarity) || typeof key !== 'string' || !KEY.test(key)) return { error: 'もう一度開いてください' }
    if (!this.store) return this.openTrial(player, rarity, key, v)
    await this.store.wallet(player)
    return this.store.tx(async c => {
      const chips = Number((await c.query('select chips from wallets where player_id=$1 for update', [player])).rows[0].chips)   // 同じ人の削る操作を1つずつにする
      const done = (await c.query('select rarity,grade,chips from tickets where player_id=$1 and draw_key=$2', [player, key])).rows[0]
      if (done) return { rarity: done.rarity, grade: done.grade, chips: Number(done.chips), balance: chips, left: await this.left(c, player), again: true }
      const prior=(await c.query("select result from pass_spent where player_id=$1 and kind='draw' and ref=$2",[player,key])).rows[0]
      if(prior)return {...prior.result,balance:chips,left:await this.left(c,player),again:true}
      if (v !== this.table.v) return { stale: true, error: '確率の表が新しくなりました。表を確かめてから削ってください' }   // 見ていた確率と違う確率では引かない
      const t = (await c.query('select id from tickets where player_id=$1 and rarity=$2 and opened_at is null order by id limit 1 for update', [player, rarity])).rows[0]
      if(!t && rarity==='COMMON'){
        const d=draw(this.table,rarity,this.rnd),result={rarity,grade:d.grade,chips:d.chips,n:d.n,v}
        if(await spendBonus(c,player,'draw',key,result)){
          const r=await this.store.credit(player,d.chips,'pass-draw:'+key,'ticket',null,c)
          if(r.dup)throw Error('duplicate pass draw')
          return {rarity,grade:d.grade,chips:d.chips,balance:r.chips,left:await this.left(c,player)}
        }
      }
      if (!t) return { error: 'このチケットは持っていません' }
      const d = draw(this.table, rarity, this.rnd)
      await c.query('update tickets set opened_at=now(),grade=$2,chips=$3,n=$4,table_version=$5,draw_key=$6 where id=$1', [t.id, d.grade, d.chips, d.n, this.table.v, key])
      const r = await this.store.credit(player, d.chips, 'ticket:' + t.id, 'ticket', null, c); if (r.dup) throw new Error('同じチケットのチップがもう入っています')
      return { rarity, grade: d.grade, chips: d.chips, balance: r.chips, left: await this.left(c, player) }
    })
  }

  // ── 保存先のないお試し用 ── 1日に各3枚。チップは表示だけで、ほかの画面の残高には入らない
  mine(player) {
    const day = dayOf(this.now()); let m = this.mem.get(player)
    if (!m) m = { chips: WALLET.start, keys: new Map() }; this.mem.delete(player); this.mem.set(player, m); if (this.mem.size > MEM_MAX) this.mem.delete(this.mem.keys().next().value)
    if (m.day !== day) { m.day = day; m.left = Object.fromEntries(Object.keys(NAMES).map(k => [k, TRIAL_EACH])); m.keys.clear() } return m
  }
  openTrial(player, rarity, key, v) {
    const m = this.mine(player), done = m.keys.get(key); if (done) return { ...done, balance: m.chips, left: { ...m.left }, again: true }
    if (v !== this.table.v) return { stale: true, error: '確率の表が新しくなりました。表を確かめてから削ってください' }
    if (!m.left[rarity]) return { error: '今日のお試しの分は終わりました' }
    const d = draw(this.table, rarity, this.rnd), r = { rarity, grade: d.grade, chips: d.chips }; m.left[rarity]--; m.chips += d.chips; m.keys.set(key, r); return { ...r, balance: m.chips, left: { ...m.left } }
  }
}
