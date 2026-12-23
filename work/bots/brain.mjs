// BOT の判断(ルールベース。外部のAIサービスは使わない)。
// 公平性: 判断に使えるのは publicView() が作る「その BOT 自身の手札と、全員に見えている情報」だけ。
// 相手の伏せ札、山札、これから配られるカードは publicView に入らないので、判断から参照できない。
import { percentile, equity } from '../ai.mjs'

// 卓(multi.mjs の Hand)から、BOT 本人に見えてよい情報だけを取り出す
export function publicView(h, me) {
  const i = h.p.indexOf(me), n = h.p.length, lim = h.limits(me)
  const live = h.p.filter(p => !p.fold && p !== me)
  // ボタンから何番目か(0=ボタン)。後ろの席ほど有利
  const fromButton = (i - h.dealer + n) % n
  return Object.freeze({
    cards: [...me.cards], board: [...h.board],
    pot: h.p.reduce((s, p) => s + p.paid, 0) + h.dead,
    call: lim.call, min: lim.min, max: lim.max, can: lim.can,
    bet: me.bet, stack: me.cash, bb: h.bb, unit: h.unit,
    opps: live.map(p => ({ stack: p.cash, bet: p.bet, allin: !p.cash })),
    players: n, late: n <= 2 ? 1 : fromButton === 0 ? 1 : fromButton >= n - 2 ? 0 : fromButton <= 2 ? .3 : .6,
    raised: h.high > h.bb || h.board.length > 0 && h.high > 0,
  })
}

// v: publicView、s: BOT の性格(roster.mjs の style)、mood: 直近の負けで荒れている度合い(0〜1)
// 戻り値 {cmd:'fold'|'call'|'raise', n?}
export function decide(v, s, rand = Math.random, mood = 0) {
  const n = Math.max(1, v.opps.length), pre = v.board.length === 0
  const loose = s.vpip + mood * s.tilt * .25 + (v.late - .5) * s.pos * .16
  const raiseTo = t => { if (!v.can) return { cmd: 'call' }; return { cmd: 'raise', n: Math.max(v.min, Math.min(v.max, Math.ceil(t / v.unit) * v.unit)) } }
  const check = () => ({ cmd: 'call' })
  const foldOrCheck = () => (v.call ? { cmd: 'fold' } : check())
  const bbs = (v.stack + v.bet) / v.bb

  if (pre) {
    const pct = percentile(...v.cards) + (rand() * 2 - 1) * s.noise * .5 // 読み違い
    // 浅い持ち点: 押すか降りるか
    if (bbs <= 10) {
      const push = Math.min(.6, .08 + 1.4 / Math.max(1, bbs)) * (0.7 + s.aggr * .6)
      if (pct <= push) return v.can ? { cmd: 'raise', n: v.max } : check()
      return foldOrCheck()
    }
    if (!v.raised) {
      if (pct <= loose * (0.35 + s.raise * .6)) return raiseTo(v.bb * (2 + s.size * 1.6))
      if (pct <= loose) return v.call <= v.bb ? check() : foldOrCheck()
      if (rand() < s.bluff * .25 * v.late && v.can) return raiseTo(v.bb * (2 + s.size))
      return foldOrCheck()
    }
    // レイズを受けた: 強い手は再レイズ、中くらいはコール、弱い手は降りる
    const facing = v.call / v.bb, keep = loose * (1 - s.fold * .55) / Math.sqrt(Math.max(1, facing / 3))
    if (pct <= keep * .25 + s.aggr * .03 && v.can) return raiseTo((v.call + v.bet) * (2.6 + s.size))
    if (pct <= keep) return v.call >= v.stack ? (pct <= keep * .5 ? check() : { cmd: 'fold' }) : check()
    return foldOrCheck()
  }

  // フロップ以降: 自分の手札と場札から勝率を見積もる(相手の手札は全組み合わせから引く)
  const range = v.raised ? Math.max(.3, 1 - s.pos * .45) : 1
  const sims = s.noise < .04 ? 140 : 70
  let eq = equity(v.cards, v.board, n, range, sims, rand) + (rand() * 2 - 1) * s.noise
  eq = Math.max(0, Math.min(1, eq))
  const size = v.pot * (.35 + s.size * .55)
  if (!v.call) {
    if (eq > .62 - s.aggr * .12 && rand() < .45 + s.raise * .5) return raiseTo(size)
    if (eq < .32 && n <= 2 && rand() < s.bluff) return raiseTo(size * .8)
    return check()
  }
  const need = v.call / (v.pot + v.call)
  if (eq > .7 && rand() < s.aggr * .7 && v.can) return raiseTo((v.call + v.bet) * 2.4 + v.pot * .4)
  if (eq < .3 && n === 1 && rand() < s.bluff * .35 && v.can) return raiseTo((v.call + v.bet) * 2.5)
  if (eq + (.5 - s.fold) * .12 >= need) return check()
  return { cmd: 'fold' }
}

// 考えている時間(ミリ秒)。難しい場面ほど長め
export function thinkMs(v, s, rand = Math.random) {
  const [lo, hi] = s.think
  const hard = v.call > v.pot * .5 ? 1.3 : v.board.length ? 1.1 : 1
  return Math.round((lo + rand() * (hi - lo)) * hard)
}
