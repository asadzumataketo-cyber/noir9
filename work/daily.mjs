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
export const dayOf = t => new Date(t + JST).toISOString().slice(0, 10)
export const nextDay = t => (Math.floor((t + JST) / DAY) + 1) * DAY - JST
const EMPTY = { hands: 0, won: false, mode: false }, done = r => TASKS.filter(t => t.of(r) >= t.need)

export class Daily {
  // store がなければ、trial の時だけサーバーの中に覚える(お試し用。チップは動かない)
  constructor({ store = null, trial = false, now = Date.now }) { Object.assign(this, { store, trial: !store && trial, now, mem: new Map(), full: new Map() }) }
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
  // 画面に出すもの。key がなければ(アカウントがない人)課題だけ
  async view(key) {
    let now = this.now(), day = dayOf(now), r = EMPTY
    if (key && this.on) { let x = this.store ? (await this.store.q('select * from daily_progress where player_id=$1', [key])).rows[0] : this.mem.get(key); if (x?.day === day) r = x }
    return { on: this.on, me: !!key && this.on, trial: this.trial, next: nextDay(now), login: WALLET.login, tasks: TASKS.map(({ key, title, note, need, chips, of }) => ({ key, title, note, need, chips, have: Math.min(need, of(r)) })) }
  }
}
