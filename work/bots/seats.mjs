// BOT の着席・退席の管理(指示書 14節)。room.mjs から呼ぶ。
// - 空席だけを BOT で埋め、人間を優先する(人が来たら次のハンドの前に BOT が席を譲る)
// - 入れ替えはハンドとハンドの間だけ(ハンド中に BOT を抜かない)
// - 卓ごとの BOT 上限、サーバー全体で動かす BOT 数の上限、同じ BOT は同時に1卓だけ
// - 人のいない卓では BOT を動かさない(卓ごと片付ける)
import { record, effectiveStyle } from './growth.mjs'
import { buildRoster } from './roster.mjs'
import { publicView, decide, thinkMs } from './brain.mjs'
import { randomInt } from 'node:crypto'

// 試験用: NOIR_PACE を小さくすると考える時間も縮む(room.mjs と同じ値)
const PACE = Number(process.env.NOIR_PACE) || 1
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d)
export const BOT_CONFIG = {
  // 人を含めて何席まで BOT で埋めるか(9席のうち残りは人のために空けておく)
  fillTo: num(process.env.NOIR_BOT_FILL, 6),
  // 1卓に座れる BOT の上限
  perTable: num(process.env.NOIR_BOT_PER_TABLE, 5),
  // サーバー全体で同時に座っている BOT の上限(無料サーバーの処理能力に合わせて小さめ)
  maxActive: num(process.env.NOIR_BOT_MAX, 40),
  // 全体の停止スイッチ(NOIR_BOTS=0 で BOT を出さない)
  enabled: process.env.NOIR_BOTS !== '0',
}

export class BotPool {
  constructor(pool = null, roster = buildRoster(pool)) {
    this.roster = roster; this.busy = new Set(); this.disabled = new Set()
  }
  active() { return this.busy.size }
  // 次に座らせる BOT を選ぶ(座っていない・止めていない BOT から乱数で)
  take(exclude = new Set()) {
    const free = this.roster.filter(b => !this.busy.has(b.id) && !this.disabled.has(b.id) && !exclude.has(b.id))
    if (!free.length) return null
    const b = free[randomInt(free.length)]; this.busy.add(b.id); return b
  }
  release(id) { this.busy.delete(id) }
}

// 卓に座らせるときの1人分(プレイヤーと同じ形に、bot の情報を足す)
export function botPlayer(b, seat, cash) {
  return { seat, name: b.name, cash, token: null, host: false, bot: b, hands: 0, mood: 0, actAt: 0, cc: b.cc }
}

// ハンドの間に呼ぶ: 退席させる BOT と、補充する人数を決める
// mode: 'mixed'(空席を BOT で埋める)/ 'human'(人だけ)/ 'bot'(BOT 戦専用: 人1人+BOT)
// allowLeave=false のときは補充だけ(前のハンドの結果を表示している間に席を消さない)
export function plan(players, mode, cfg = BOT_CONFIG, poolActive = 0, bb = 20, allowLeave = true) {
  const humans = players.filter(p => !p.bot && !p.left), bots = players.filter(p => p.bot)
  const leave = []
  if (!cfg.enabled || mode === 'human' || !humans.length) leave.push(...bots)
  else for (const p of bots) {
    const s = p.bot.style.session
    if (p.cash < s.leaveBelowBB * bb || p.hands >= s.maxHands || p.leaveNext) leave.push(p)
  }
  let stay = bots.length - leave.length
  // 座らせたい BOT の数。BOT 戦は上限まで、ふつうの卓は「人を含めて fillTo 席」になるまで
  const want = mode === 'bot' ? cfg.perTable : Math.min(cfg.perTable, Math.max(0, Math.min(cfg.fillTo, 9) - humans.length))
  // 人が増えて目標を超えたら、BOT が席を譲る(人を優先)
  const keep = bots.filter(p => !leave.includes(p))
  while (stay > want && keep.length) { leave.push(keep.pop()); stay-- }
  if (!allowLeave) leave.length = 0, stay = bots.length
  let add = Math.max(0, want - stay)
  add = Math.min(add, Math.max(0, cfg.maxActive - (poolActive - leave.length)), 9 - (players.length - leave.length))
  if (!cfg.enabled || mode === 'human' || !humans.length) add = 0
  return { leave, add }
}

// 手番の BOT を動かす。h は multi.mjs の Hand。判断には publicView だけを渡す。
// 先に決めてから、迷った分だけ間を置いて動く(手番の間は卓の状態が変わらないので、結果は後で決めても同じ)。
// p.bot は100体の1人、p.mind は大会の練習相手の打ち方。risk は大会のときだけ(持ち点の並びと仮の価値)、pace は間の取り方の倍率
export function botTurn(h, p, now, { risk = null, pace = 1 } = {}) {
  if (p.plan?.h !== h || p.plan.seq !== h.seq) {
    const style = p.bot ? effectiveStyle(p.bot) : p.mind
    let v = publicView(h, p), d
    if (risk) v = { ...v, ...risk, opps: v.opps.map((o, i) => ({ ...o, index: risk.index[i] })) }
    try { d = decide(v, style, Math.random, p.mood || 0) } catch (e) { console.warn('BOT', e.message); d = { cmd: v.call ? 'fold' : 'call' } }
    p.plan = { h, seq: h.seq, d }
    p.actAt = now + thinkMs(v, style, d, Math.random, p.mood || 0) * PACE * pace; return false
  }
  if (now < p.actAt) return false
  const { d } = p.plan; p.actAt = 0; p.plan = null
  if (!h.move(p, d.cmd, d.n)) h.move(p, h.limits(p).call ? 'fold' : 'call')
  return true
}

// 大会の練習相手に、100体の中の誰かと同じ打ち方を持たせる(名前や戦績は使わない)
export const someStyle = roster => roster[randomInt(roster.length)].style

// ハンドが終わったら: 何ハンド座ったかと、負けた直後の荒れ具合を更新する
export function afterHand(h) {
  for (const p of h.p) if (p.bot || p.mind) {
    const start = h.start?.get(p) ?? p.cash
    // 大きく負けると尾を引き、数ハンドかけて落ち着く(熱くなるか縮こまるかは style.temper)
    const lost = start - p.cash
    p.mood = Math.min(1, (p.mood || 0) * .8 + (lost > h.bb * 20 || lost > start * .5 ? Math.min(1, .4 + lost / h.bb / 100) : 0))
    if (!p.bot) continue
    p.hands++
    // 大きく勝ったら、ときどき自分のエモートを出す(表示はサーバーの catalog で名前に変える)
    const won = p.cash - start
    // 戦績を積み、打ち方を少しずつ育てる(growth.mjs)
    record(p.bot, { net: won, won: won > 0, showdown: !p.fold && h.p.filter(x => !x.fold).length > 1, bb: h.bb })
    if (won > h.bb * 10 && p.bot.equipment?.emotes?.length && randomInt(100) < 25) p.emoteNext = p.bot.equipment.emotes[randomInt(p.bot.equipment.emotes.length)]
    // 決めた最低ハンド数を過ぎたら、ときどき自然に席を立つ
    if (p.hands >= p.bot.style.session.minHands && randomInt(100) < 5) p.leaveNext = true
  }
}
