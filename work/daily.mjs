// 今日のチップ: 毎日の課題3つ(1日6万、保有チップ)。卓で遊ぶと自然に終わる物だけにする。
// 負けを取り返す・大きく賭ける・長く続けて遊ぶことを求める課題は足さない。来なかった日があっても減らず、連続の日数も数えない。
// パスの課題50問(season/)とは別の物。日が変わるのは日本時間の0時。
import { WALLET } from './store/store.mjs'
export const TASKS = [
  { key: 'play5', title: '5回遊ぶ', note: 'どの卓でも。途中で降りた回も数えます', need: 5, chips: 20000, of: r => r.hands },
  { key: 'win1', title: '1回勝つ', note: 'POTを1回受け取る。大きさは関係ありません', need: 1, chips: 20000, of: r => +r.won },
  { key: 'mode1', title: '大会かBOT卓で遊ぶ', note: 'どちらかで1回。BOT卓は待たずに始まります', need: 1, chips: 20000, of: r => +r.mode },
]
const DAY = 864e5, JST = 9 * 3600e3, MAX = 5000
// 毎日のボーナスの画面に並べる日数。左に終わった日を2つまで、今日、あした、その先
const SHOW = 7, PAST = 2
export const dayOf = t => new Date(t + JST).toISOString().slice(0, 10)
export const nextDay = t => (Math.floor((t + JST) / DAY) + 1) * DAY - JST
const EMPTY = { hands: 0, won: false, mode: false }, done = r => TASKS.filter(t => t.of(r) >= t.need)

export class Daily {
  // store がなければ、trial の時だけサーバーの中に覚える(お試し用。チップは動かない)
  // gift(月, その月のログイン何日目) = その日にもらえるくじの種類(ticket/box.mjs)。くじが閉じていれば無し
  constructor({ store = null, trial = false, now = Date.now, gift = () => null }) { Object.assign(this, { store, trial: !store && trial, now, gift, mem: new Map(), full: new Map(), logins: new Map() }) }
  get on() { return !!this.store || this.trial }
  // 1回遊び終わった。at=配った時刻(0時をまたいだら配った日に数える)、id=対戦の番号(同じ対戦は1回だけ)。今回終わった課題を返す
  async hand(key, { id, at, won = false, mode = false }) {
    let day = dayOf(at); if (!this.on || this.full.get(key) === day) return []
    if (!this.store) {
      let r = this.mem.get(key); if (r && (r.day > day || r.day === day && r.last === id)) return []
      let was = r?.day === day ? r : EMPTY, had = new Set(done(was)), n = { day, last: id, hands: was.hands + 1, won: was.won || won, mode: was.mode || mode }
      this.keep(this.mem, key, n); return done(n).filter(t => !had.has(t))
    }
    return this.store.tx(async c => {
      let r = (await c.query(`insert into daily_progress as d (player_id,day,hands,won,mode,last) values($1,$2,1,$3,$4,$5) on conflict (player_id) do update set
        hands=case when d.day=excluded.day then d.hands+1 else 1 end, won=excluded.won or d.day=excluded.day and d.won, mode=excluded.mode or d.day=excluded.day and d.mode, day=excluded.day, last=excluded.last
        where d.day<excluded.day or d.day=excluded.day and d.last<>excluded.last returning *`, [key, day, won, mode, id])).rows[0]
      if (!r) return []
      let got = []
      for (let t of done(r)) if (!(await this.store.credit(key, t.chips, 'mission:' + day + ':' + t.key, 'mission', null, c)).dup) got.push(t)
      if (done(r).length === TASKS.length) this.keep(this.full, key, day)
      return got
    })
  }
  keep(map, key, v) { map.delete(key); map.set(key, v); if (map.size > MAX) map.delete(map.keys().next().value) }
  // ── 毎日のボーナス(ログインの分) ── チップとくじは、開いた時にサーバーが自動で入れる(store.wallet と ticket/box.mjs)。量も、入れ方も、ここでは変えない。
  // 画面の「受け取る」は、今日の分を見たという印だけ。だから、押し忘れても、途中で通信が切れても、何度押しても、もらえる量は変わらない
  async login(key, day) {
    const m = day.slice(0, 7); let n = 0, opened = false
    if (key && this.store) { const r = (await this.store.q(`select (select count(*) from wallet_transactions where player_id=$1 and kind='login' and ref like 'login:'||$2||'-%')::int as n, exists(select 1 from daily_opened where player_id=$1 and day=$3) as opened`, [key, m, day])).rows[0]; n = r.n; opened = r.opened }
    else if (key) { let r = this.logins.get(key); if (r?.day !== day) { r = { day, n: r?.day.slice(0, 7) === m ? r.n + 1 : 1, opened: false }; this.keep(this.logins, key, r) } n = r.n; opened = r.opened }
    // 日数は月ごとに1から。月をまたぐ先の日は、次の月の1日目から数え直す
    const today = Date.parse(day), out = []
    const at = i => { const d = new Date(today + i * DAY).toISOString().slice(0, 10), same = d.slice(0, 7) === m, k = same ? n + i : +d.slice(8); return { n: k, chips: WALLET.login, ticket: this.gift(d.slice(0, 7), k), ...(!same && { month: +d.slice(5, 7) }) } }
    const past = n ? Math.min(PAST, n - 1) : 0
    for (let i = 1; i <= past; i++) { const k = n - past - 1 + i; out.push({ n: k, chips: WALLET.login, ticket: this.gift(m, k), state: 'done' }) }
    for (let i = n ? 0 : 1; out.length < SHOW; i++) out.push({ ...at(i), state: !n ? '' : i === 0 ? opened ? 'done' : 'now' : i === 1 ? 'next' : '' })
    return { day, n, opened, chips: WALLET.login, days: out.map((x, i) => ({ ...x, ...(n && i === past && { today: true }) })) }
  }
  // 今日の分を見た印を付ける。day は画面が見ていた日。0時をまたいで古い日が来たら何もせず、新しい日の画面を返す
  async open(key, day) {
    const cur = dayOf(this.now()); if (day === cur) {
      if (this.store) await this.store.q('insert into daily_opened(player_id,day) values($1,$2) on conflict(player_id) do update set day=excluded.day where daily_opened.day<excluded.day', [key, cur])
      else { await this.login(key, cur); this.logins.get(key).opened = true }
    }
    return { ...await this.view(key), ...(day !== cur && { stale: true }) }
  }
  // 画面に出すもの。key がなければ(アカウントがない人)課題だけ
  async view(key) {
    let now = this.now(), day = dayOf(now), r = EMPTY
    if (key && this.on) { let x = this.store ? (await this.store.q('select * from daily_progress where player_id=$1', [key])).rows[0] : this.mem.get(key); if (x?.day === day) r = x }
    return { on: this.on, me: !!key && this.on, trial: this.trial, next: nextDay(now), login: WALLET.login, bonus: await this.login(this.on ? key : null, day), tasks: TASKS.map(({ key, title, note, need, chips, of }) => ({ key, title, note, need, chips, have: Math.min(need, of(r)) })) }
  }
}
