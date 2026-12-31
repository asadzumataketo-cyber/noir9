// BOT の判断(ルールベース。外部のAIサービスは使わない)。
// 公平性: 判断に使えるのは publicView() が作る「その BOT 自身の手札と、全員に見えている情報」だけ。
// 相手の伏せ札、山札、これから配られるカードは publicView に入らないので、判断から参照できない。
// 相手が人か BOT かも入れない(打ち方を変えられないように)。
//
// 考え方: 1) 席と性格から参加する範囲を決める 2) フロップ以降は、相手の賭け方から相手の手を狭めて勝率を見積もる
// 3) きっぱり線を引かず、際どいほど迷う(同じ場面でも毎回同じにはならない) 4) 迷った度合いを考える時間に使う
import { percentile, equity, strength, pushRange, riskOf } from '../ai.mjs'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t
const CAT = 16 ** 5 // game.mjs の score は「役の種類 × 16^5 + 数字」

// 卓(multi.mjs の Hand)から、BOT 本人に見えてよい情報だけを取り出す
export function publicView(h, me) {
  const i = h.p.indexOf(me), n = h.p.length, lim = h.limits(me), street = h.board.length
  const live = h.p.filter(p => !p.fold && p !== me)
  // プリフロップで動く順(0=最初)。後ろに残る人数 = n-1-順番
  const order = k => (k - h.dealer - (n > 2 ? 3 : 0) + 2 * n) % n, after = k => (k - h.dealer - 1 + n) % n
  const pre = h.acts.filter(a => !a.s), now = h.acts.filter(a => a.s === street), lead = h.acts.findLast(a => a.k === 'raise')
  const first = pre.findIndex(a => a.k === 'raise'), last = pre.findLast(a => a.k === 'raise')
  return Object.freeze({
    cards: [...me.cards], board: [...h.board],
    pot: h.p.reduce((s, p) => s + p.paid, 0) + h.dead,
    call: lim.call, min: lim.min, max: lim.max, can: lim.can,
    bet: me.bet, stack: me.cash, bb: h.bb, unit: h.unit, players: n,
    opps: live.map(p => { const k = h.p.indexOf(p); return { stack: p.cash, bet: p.bet, allin: !p.cash, ...story(h.acts, k), blind: k === h.bbSeat } }),
    raised: h.high > h.bb || street > 0 && h.high > 0,
    raises: now.filter(a => a.k === 'raise').length,          // このラウンドで上げた回数
    limpers: pre.slice(0, first < 0 ? pre.length : first).filter(a => a.k === 'call').length,
    behind: live.filter(p => p.cash && p.acted === null).length, // 自分のあとに、まだ動いていない人
    from: last ? n - 1 - order(last.i) : 0,                   // 最後に上げた人の後ろに残っていた人数(多いほど早い席)
    blind: i === h.bbSeat ? 2 : i === h.sbSeat ? 1 : 0,
    last: live.every(p => after(h.p.indexOf(p)) < after(i)),  // フロップ以降、最後に動ける席か
    mine: lead?.i === i,                                      // 最後に上げたのは自分か
    opened: pre.some(a => a.i === i && a.k === 'raise'),
    leadNext: !!lead && lead.i !== i && !h.p[lead.i].fold && h.p[lead.i].cash > 0 && h.p[lead.i].acted === null, // 上げていた人がこのあと動く
    fresh: !now.length,                                       // このラウンドで最初に動く(札が開いたばかり)
  })
}

// 相手1人の、ここまでの賭け方。pre: 参加の仕方、heat: フロップ以降どれだけ強く出ているか
function story(acts, k) {
  let pre = 'blind', heat = 0, n = 0
  for (const a of acts) {
    if (!a.s) { if (a.k === 'raise') { n++; if (a.i === k) pre = n >= 3 ? '4bet' : n === 2 ? '3bet' : 'raise' } else if (a.i === k && a.k === 'call') pre = n >= 2 ? 'call3' : n ? 'call' : 'limp'; continue }
    if (a.i !== k) continue
    const size = (a.to - a.over) / Math.max(1, a.pot - (a.to - a.over))
    if (a.k === 'raise') heat += a.over ? 1.9 : (a.s === 3 ? .55 : a.s === 4 ? .9 : 1.2) + clamp(size - .5, -.25, 1) * .7
    else if (a.k === 'call') heat += a.s === 3 ? .4 : .5
    else if (a.k === 'check') heat = Math.max(0, heat - .25)
  }
  return { pre, heat: +Math.min(3.2, heat).toFixed(2) }
}

// 相手が参加してきた範囲の見当(上位何%の手札か)
const RANGE = { blind: 1, limp: .55, raise: .26, call: .36, '3bet': .11, call3: .16, '4bet': .05 }
// 後ろに残る人数ごとの、参加する広さの倍率(0人は使わない)。後ろが少ないほど広い
const SEAT = [1, 1.42, 1.75, 1.15, .88, .72, .62, .54, .48]
// 持ち点が10BBのとき、後ろの人数ごとに押し込む範囲。1人はナッシュ均衡の公開値、2人以上は設計値(推測)
const PUSH = [.58, .58, .38, .28, .22, .18, .155, .135, .12]

// 自分の手の手ざわり: 場札だけでは付かない役があるか(made)、あと1枚で大きな役になるか(draw)
function feel(cards, board) {
  const all = [...cards, ...board], made = Math.floor(strength5(all) / CAT) - Math.floor(strength5(board) / CAT)
  let draw = 0
  if (board.length < 5) {
    for (const s of '♠♥♦♣') if (all.filter(c => c[1] === s).length === 4 && cards.some(c => c[1] === s)) draw = 1
    let m = 0, b = 0; const bit = c => 1 << '23456789TJQKA'.indexOf(c[0])
    for (const c of all) m |= bit(c); for (const c of board) b |= bit(c)
    let w = 0; for (let k = 0; k <= 8; k++) { const cnt = x => { let q = 0; for (x = x >> k & 31; x; x &= x - 1) q++; return q }; if (cnt(m) === 4 && cnt(b) < 4) w++ }
    if (w >= 2) draw = 1; else if (w && !draw) draw = .4
  }
  return { made, draw, cat: Math.floor(strength5(all) / CAT) }
}
// strength は5〜7枚用。3・4枚の場札は、関係のない札を足さずに数字の重なりだけを見る
function strength5(cards) {
  if (cards.length >= 5) return strength(cards)
  const c = {}; for (const x of cards) c[x[0]] = (c[x[0]] || 0) + 1
  const v = Object.values(c).sort((a, b) => b - a)
  return (v[0] === 4 ? 7 : v[0] === 3 ? 3 : v[0] === 2 && v[1] === 2 ? 2 : v[0] === 2 ? 1 : 0) * CAT
}

// v: publicView(大会では riskOf に使う stacks・pay・hero・opps[].index が足される)、s: 打ち方(roster.mjs の style)、mood: 直近の大負けの尾の引き方(0〜1)
// 戻り値 {cmd:'fold'|'call'|'raise', n?, hard} hard は迷った度合い(0〜1、考える時間に使う)
export function decide(v, s, rand = Math.random, mood = 0) {
  const n = Math.max(1, v.opps.length), pre = v.board.length === 0, bbs = (v.stack + v.bet) / v.bb
  // 大きく負けたあと: 熱くなる人は広く・強気に、縮こまる人は狭く・弱気に
  const heat = mood * s.tilt * s.temper, vpip = clamp(s.vpip * (1 + heat * 1.1), .06, .85), aggr = clamp(s.aggr + heat * .5, .03, .97), fold = clamp(s.fold - heat * .35, .1, .85)
  const tau = .025 + s.noise * .35
  // 迷い方: 差 d が0に近いほど五分五分
  const lean = d => 1 / (1 + Math.exp(-d / tau)), yes = p => rand() < p, close = p => 1 - Math.abs(2 * p - 1)
  const villain = v.opps.reduce((a, o) => o.bet > (a?.bet ?? -1) ? o : a, null)
  // 大会のリスク(入賞の手前ほど重い)。慣れた人ほど正しく感じ取る
  const risk = lerp(1, Math.min(6, riskOf(v, villain)), lerp(.35, 1, s.read))
  const out = (cmd, hard = 0, k) => ({ cmd, ...(k !== undefined && { n: k }), hard: +clamp(hard, 0, 1).toFixed(2) })
  const passive = hard => out(v.call ? 'fold' : 'call', hard), flat = hard => out('call', hard)
  // 合計 t まで上げる。押しやすい額にそろえ、残りがわずかになるなら全部出す
  const raiseTo = (t, hard) => {
    if (!v.can) return flat(hard)
    let x = Math.round(t / v.unit) * v.unit
    if (x >= v.bb * 12 && yes(.45)) { const step = Math.max(v.unit, x >= v.bb * 40 ? v.bb * 5 : v.bb); x = Math.round(x / step) * step } // きりのよい額に丸める人もいる
    x = clamp(x, v.min, v.max)
    if (v.max - x < (v.pot + v.call + x - v.bet) * .3) x = v.max
    return out('raise', hard, x)
  }
  const jam = hard => (v.can ? out('raise', hard, v.max) : flat(hard))

  if (pre) return preflop()
  return postflop()

  function preflop() {
    const p0 = percentile(...v.cards), pct = clamp(p0 + (rand() + rand() - 1) * s.noise * .5, 0, 1), soft = Math.sqrt(risk)
    const at = Math.min(8, v.behind), seat = k => lerp(1, SEAT[Math.min(8, k)] * (v.players === 2 ? 1.6 : 1), s.pos)
    // 浅い持ち点: 押すか降りるか
    if (bbs <= 12 && !v.raised) {
      const nash = at <= 1 ? .52 + .75 / bbs : PUSH[at] + (1 / bbs - .1) * .9, push = clamp(lerp(.08 + 1.4 / bbs, nash, s.read) * lerp(.8, 1.2, aggr), .03, .92) / soft
      if (pct <= push) return jam(close(lean(push - pct)) * .6)
      return passive(close(lean(push - pct)) * .5)
    }
    if (!v.raised) {
      const open = clamp(vpip * seat(at) * (v.limpers ? .9 : 1), .02, .92) / soft
      // 上げずに入る人は、上位の手だけを上げる
      const lift = open * (1 - s.limp) * (v.limpers ? lerp(.45, .85, s.read) : v.call ? 1 : .45)
      const size = openSize()
      if (pct <= lift && !(p0 < .025 && yes(s.trap * .35))) return raiseTo(size, close(lean(lift - pct)) * .4)
      if (pct <= open * (v.limpers ? lerp(1.25, .95, s.read) : 1)) return flat(.25)
      if (!v.call) return flat(0)
      if (at <= 2 && !v.limpers && pct < open * 1.35 && yes(s.bluff * .5)) return raiseTo(size, .5)
      // 小さいブラインドは半額で見られるので、少し広く付いていく
      if (v.blind === 1 && v.limpers && pct <= open * 1.5) return flat(.3)
      return passive(close(lean((open - pct) * .6)) * .6)
    }
    // レイズを受けた
    const size = (v.call + v.bet) / v.bb, big = v.call > v.bb * 13 || v.call > v.stack * .33
    if (big) return showdown(p0)
    let keep, wide = 1
    if (v.raises <= 1) {
      wide = lerp(1, clamp(SEAT[Math.min(8, v.from)], .7, 1.35), s.pos) // 早い席のレイズには狭く、遅い席には広く
      keep = vpip * lerp(.86, .56, s.read) * wide * (v.players === 2 ? 1.45 : 1) * (v.blind === 2 ? lerp(1.15, 1.75, s.pos) : v.blind === 1 ? .9 : 1) / Math.pow(Math.max(1, size / 2.6), .8)
    } else if (v.raises === 2) keep = v.opened ? clamp(vpip * seat(Math.min(8, at + 1)) * (1 - s.limp), .05, .6) * ((v.players < 4 ? .45 : .3) + (.42 - fold) * .8 + (1 - s.read) * .25) / Math.pow(Math.max(1, size / 9), .8) : vpip * .2
    else keep = .028 + vpip * .05
    keep = clamp(keep * (1 + (.42 - fold) * .5), .03, .8) / soft
    const top = v.raises <= 1 ? (.005 + s.read * .022 + vpip * aggr * .25) * wide : v.raises === 2 ? .018 + aggr * .025 : .008
    if (pct <= top && v.can && !yes(s.trap * .5)) return raiseTo((v.call + v.bet) * (v.raises > 1 ? 2.3 : v.last ? 3 : 3.6) + v.bb * v.limpers, .35 + close(lean(top - pct)) * .3)
    if (pct <= keep || p0 < .012) return flat(.2 + close(lean(keep - pct)) * .5)
    if (v.raises <= 1 && v.can && pct < keep * 1.35 && yes(s.bluff * .45 * s.pos)) return raiseTo((v.call + v.bet) * (v.last ? 3 : 3.6), .7)
    return passive(close(lean((keep - pct) * .7)) * .6)
  }

  // 最初に上げる額(BB の何倍か)。人が押すボタンと同じ 2・2.5・3 倍が基本で、初心者は大きめや、強い手ほど大きい癖が出る
  function openSize() {
    const deep = bbs < 25 ? 2 : 2.1 + s.size * 1.1, x = deep + (rand() - .5) * .7 + (percentile(...v.cards) < .05 ? s.tell * .9 : 0)
    return v.bb * ((x < 2.25 ? 2 : x < 2.75 ? 2.5 : x < 3.5 ? 3 : 4) + v.limpers)
  }

  // 持ち点の大きな部分がかかるコール: 相手の範囲を見積もって、勝率と必要な勝率を比べる
  function showdown(p0) {
    const o = villain, vb = (o.stack + o.bet) / v.bb, guess = Math.max(RANGE[o.pre === 'blind' ? 'raise' : o.pre] * (v.raises > 1 ? .8 : 1), o.allin ? Math.min(.7, pushRange(vb) * 1.15) : 0)
    const eq = equity(v.cards, v.board, v.opps.filter(x => x.bet > v.bb || x === o).map(x => ({ range: x === o ? guess : RANGE[x.pre] })), 1, 160, rand) + (rand() + rand() - 1) * s.noise * .6
    const need = risk * v.call / (v.pot + risk * v.call) + .015 + (fold - .42) * .2
    const p = p0 < .01 ? 1 : lean(eq - need), hard = .5 + close(p) * .5
    if (!yes(p)) return passive(hard)
    return eq > .6 && v.can && v.call < v.stack ? jam(hard) : flat(hard)
  }

  function postflop() {
    const street = v.board.length, river = street === 5, me = feel(v.cards, v.board)
    // 相手ごとに、入り方と賭け方から手を狭める。読む力がない人は「相手は何でもあり」と見てしまう
    const foes = v.opps.map(o => ({ range: lerp(1, RANGE[o.pre], s.read), heat: o.heat * lerp(.2, .7, s.read) }))
    const seen = equity(v.cards, v.board, foes, 1, s.noise < .04 ? 220 : 120, rand)
    let eq = clamp(seen + (rand() + rand() - 1) * s.noise * 1.1, 0, 1)
    const fair = 1 / (n + 1), pw = clamp((v.pot - v.call) / v.bb / 20, 0, 1)
    if (!v.call) return bet()
    // 粘る人は小さな役や引きを捨てられず、当てにいく人は外すとすぐ降りる
    const hope = me.made > 0 || me.draw === 1
    if (s.sticky > 0 && hope) eq += s.sticky * .16; else if (s.sticky < 0 && !hope) eq += s.sticky * .14
    // 引きは、当たったときにもっと取れる分を足す
    if (me.draw && !river && v.stack > v.call * 3) eq += me.draw * .05
    const need = risk * v.call / (v.pot + risk * v.call)
    // これから先も賭けられる分と、後から動ける有利さ。慣れた人ほど、続きが苦しい手を早めに手放す
    const cost = river ? .07 : (v.last ? .2 : .235) * lerp(.72, .55, s.read) * (street === 3 ? 1 : .9)
    const p = me.made >= 2 && (me.cat >= 6 || me.cat >= 3 && seen > need) ? 1 : lean(eq - need - cost - (fold - .42) * .3), hard = clamp(close(p) * .7 + pw * (street > 3 ? .45 : .25), 0, 1)
    // 上げ返す: 強い手(わざと静かに打つ人もいる)と、たまに引きのある手でのはったり
    const strong = clamp((eq - .72) / .2, 0, 1), quiet = river ? 0 : s.trap * 1.6
    if (v.can && eq > .72 && yes(strong * lerp(.25, .85, aggr) * (1 - quiet) / (v.raises > 1 ? 1.6 : 1))) return raiseTo((v.call + v.bet) * lerp(2.4, 3, s.size) + v.pot * .15, .45 + pw * .4)
    if (v.can && !river && n === 1 && v.raises <= 1 && me.draw === 1 && yes(s.bluff * .55 * aggr * 1.6)) return raiseTo((v.call + v.bet) * 2.7, .7)
    if (v.can && river && n === 1 && v.raises <= 1 && p < .25 && yes(s.bluff * .1 * s.read)) return raiseTo((v.call + v.bet) * 2.8, .9)
    return yes(p) ? flat(hard) : passive(hard)

    function bet() {
      const edge = (eq - fair) / (1 - fair), crowd = Math.pow(.62, n - 1)
      // 上げてきた人がこのあと動くなら、ふつうは任せる(初心者は構わず打つ)
      const wait = v.leadNext ? lerp(.55, .2, s.read) : 1
      let p, bluff = false
      if (edge > .45) p = lerp(.5, .95, aggr) * (1 - (edge > .7 && !river ? Math.min(.75, s.trap * 2.2) : 0))
      else if (edge > .12) p = lerp(.25, .85, aggr) * (river ? .8 : 1) * (v.mine ? 1.2 : v.last ? 1.15 : .85)
      else {
        bluff = true
        // 最初に上げた流れのままの賭けは多く、後の街ほど減る。リバーのはったりは、慣れていない人ほど足りない
        p = v.mine ? (street === 3 ? .12 + aggr * .55 : street === 4 ? .04 + aggr * .42 : .04 + aggr * .34) + s.bluff * .4 : s.bluff * (river ? .75 : .5) * (v.last ? 1.5 : .8) + (v.last && !v.fresh ? aggr * .28 : 0) // 全員がチェックで回ってきたら、取りにいく
        if (me.draw && !river) p += me.draw * .22 * aggr * 1.6
        p *= crowd * (river ? lerp(.35, 1, s.read) : 1)
      }
      p = clamp(p * wait / Math.sqrt(risk), 0, .97)
      if (!v.can || !yes(p)) return flat(bluff ? pw * .15 : .15 + pw * .35 + (river ? .1 : 0))
      return raiseTo(v.pot * betSize(edge, bluff) + v.bet, .25 + pw * .45 + (bluff ? .15 : 0))
    }
    // 賭ける額(ポットの割合)。画面のボタンと同じ 33・50・75・100% が中心。慣れた人は場の濡れ具合で変え、初心者は手の強さがそのまま額に出る
    function betSize(edge, bluff) {
      const wet = wetness(v.board), plain = lerp(.38, .78, s.size), smart = (wet ? .7 : .4) + (street - 3) * .14 + (n > 1 ? .08 : 0), honest = clamp(.3 + edge * .8, .25, 1)
      let x = lerp(plain, smart, s.read * .7); x = lerp(x, honest, s.tell) + (rand() + rand() - 1) * .22
      if (street > 3 && (bluff || edge > .75) && s.read > .4 && yes(aggr * .1)) return yes(.6) ? 1.25 : 1.5 // 大きくはみ出す賭けは、攻める人の終盤だけ
      return x < .42 ? .33 : x < .6 ? .5 : x < .7 ? .66 : x < .88 ? .75 : 1
    }
  }
}

// 場が濡れているか(同じ色が3枚、または数字が続いている)
function wetness(board) {
  const suit = {}, r = board.map(c => '23456789TJQKA'.indexOf(c[0])).sort((a, b) => a - b); for (const c of board) suit[c[1]] = (suit[c[1]] || 0) + 1
  const run = r.some((x, i) => i + 2 < r.length && r[i + 2] - x <= 4 && r[i + 2] !== x), flush = Math.max(...Object.values(suit)) >= (board.length === 3 ? 2 : 3)
  return flush && run || Math.max(...Object.values(suit)) >= 3
}

// 考えている時間(ミリ秒)。人の反応と同じで、ふだんは早く、ときどき長い(対数正規分布)。真ん中の値は設計値(推測)。
// 手の強さではなく、迷った度合いと、かかっている額で決まる。1回25秒の持ち時間に対して最長13秒
export function thinkMs(v, s, d = { cmd: 'call', hard: .3 }, rand = Math.random, mood = 0) {
  const street = v.board.length, hard = d.hard || 0, tempo = (s.think[0] + s.think[1]) / 2 / 2500
  const base = !street ? (d.cmd === 'fold' ? 900 : v.raises > 1 ? 2300 : d.cmd === 'raise' ? 1500 : 1250) : !v.call ? (d.cmd === 'raise' ? 1900 : 1150) : d.cmd === 'fold' ? 1500 : 1800
  const g = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
  let ms = base * tempo * (1 + hard * (street ? 1.7 : .9)) * Math.exp(g * lerp(.3, .55, hard))
  if (v.call > v.stack * .4 && v.call > v.bb * 8) ms *= 1.5
  if (mood > .3) ms *= s.temper > 0 ? .72 : 1.12 // 負けた直後は早打ちになりやすい
  if (rand() < .025) ms += 1500 + rand() * 3000  // よそ見
  // 札が配られる・開く動きが終わる前には動かない
  return Math.round(clamp(ms, v.fresh ? 1500 + rand() * 1100 : 600 + rand() * 250, 12000 + rand() * 1000))
}
