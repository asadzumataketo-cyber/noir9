// BOT どうしで多くのハンドを打たせて、打ち方の数字と判断の時間を集める(前と後を比べる道具)。
//   node work/botsim.mjs ハンド数 [席数=6] [work の場所(比べたい版)] [種]
// 判断は本番と同じ入口(seats.mjs の botTurn)を通す。配札は本番と同じ Hand(暗号の乱数)。
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const [, , N = '20000', SEATS = '6', DIR = new URL('.', import.meta.url).pathname, SEED = '1'] = process.argv
const at = f => import(pathToFileURL(resolve(DIR, f)).href)
const { Hand, nextButton } = await at('multi.mjs'), { buildRoster, TYPES, rng } = await at('bots/roster.mjs')
const { botPlayer, botTurn, afterHand } = await at('bots/seats.mjs'), { score } = await at('game.mjs')
Math.random = rng(+SEED * 7919)
const roster = buildRoster(), BB = 20, seats = +SEATS
const S = {}, st = t => (S[t] ||= { type: t, h: 0, net: 0 }), inc = (b, k, n = 1) => { for (const t of [b.type, '全体']) { const s = st(t); s[k] = (s[k] || 0) + n } }
const times = { pre: [], post: [] }, think = {}, sizes = {}, rfi = {}, odd = { fullFold: 0, fullFace: 0, trashJam: 0 }, chip = {}
const T = (k, v) => (think[k] ||= []).push(v)
let table = [], button = -1, lastBB = -1, played = 0, acts = 0, flops = 0, shows = 0, potSum = 0, bad = 0
const sit = () => { const free = roster.filter(b => !table.some(p => p.bot === b)), b = free[Math.floor(Math.random() * free.length)]; delete b.growth; b.eff = null
  const seat = [...Array(seats).keys()].find(x => !table.some(p => p.seat === x)); table.push(botPlayer(b, seat, 2000)) }
while (played < +N) {
  table = table.filter(p => p.cash >= p.bot.style.session.leaveBelowBB * BB && p.hands < p.bot.style.session.maxHands && !p.leaveNext)
  while (table.length < seats) sit()
  table.sort((a, b) => a.seat - b.seat); button = nextButton(table.map(p => p.seat), button, lastBB)
  const start = new Map(table.map(p => [p, p.cash])), total = table.reduce((s, p) => s + p.cash, 0)
  const h = new Hand(table, table.findIndex(p => p.seat === button), BB, { unit: 10 }); h.start = start; lastBB = table[h.bbSeat].seat; played++
  const m = new Map(table.map(p => [p, { vpip: 0, pfr: 0, raisedPre: 0, saw: 0 }]))
  let raises = 0, opener = null, lastAgg = null, cb = null, cbOpen = false, street = 0, betStreet = 0, limps = 0
  for (const p of table) inc(p.bot, 'h')
  for (let guard = 0; !h.end && guard < 300; guard++) {
    const p = h.p[h.turn], L = h.limits(p), pot = h.p.reduce((s, q) => s + q.paid, 0), len = h.board.length, seq = h.seq, me = m.get(p), prevHigh = h.high, prevBet = p.bet, stack = p.cash
    if (len !== street) { street = len; betStreet = 0; if (len === 3) { flops++; cb = null; cbOpen = true; for (const q of h.p) if (!q.fold) { m.get(q).saw = 1; inc(q.bot, 'saw') } } else cbOpen = false }
    p.actAt = 0; const t0 = performance.now(); botTurn(h, p, 1e12); const ms = p.actAt - 1e12; botTurn(h, p, 1e15); const dt = performance.now() - t0; times[len ? 'post' : 'pre'].push(dt)
    if (h.seq === seq && !h.end && p.fold === false && h.p[h.turn] === p) { bad++; break }
    acts++
    const raised = p.bet > prevHigh && p.paid > 0 && (p.label === 'RAISE' || p.label === 'BET' || p.label === 'ALL IN') && (h.board.length !== len || h.high > prevHigh || h.end)
    // 額で判定: このアクションで場の最高額を超えたか(ラウンドが変わると bet は 0 に戻るので拠出から出す)
    const put = stack - (h.end ? stack - Math.min(stack, p.cash === 0 ? stack : stack - p.cash + p.won) : p.cash), to = prevBet + put
    const kind = p.fold ? 'fold' : to > prevHigh && put > 0 ? 'raise' : L.call ? 'call' : 'check'
    const cls = !len ? (kind === 'fold' && raises <= 1 ? 'プリ・降りる' : 'プリ・参加') : kind === 'check' ? 'チェック' : kind === 'raise' && L.call ? 'レイズ' : L.call > pot * .4 && len === 5 ? 'リバーの大きな額' : L.call ? 'ベットへの返事' : 'ベット'
    T(cls, ms); T('全部', ms); if (p.mood > .5) T('負けた直後', ms); else T('ふだん', ms)
    if (!len) {
      const pos = table.length <= 2 ? (h.p.indexOf(p) === h.dealer ? 'BTN' : 'BB') : ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO', 'x', 'y', 'z'][(h.p.indexOf(p) - h.dealer + table.length) % table.length]
      if (!raises) { if (!(pos === 'BB' && !L.call)) { inc(p.bot, 'fi'); if (kind === 'raise') inc(p.bot, 'fiR'); if (kind === 'call') { inc(p.bot, 'limp'); limps++ }
          const r = ((rfi[p.bot.type] ||= {})[pos] ||= { n: 0, r: 0, v: 0 }), r2 = ((rfi['全体'] ||= {})[pos] ||= { n: 0, r: 0, v: 0 }); for (const x of [r, r2]) { x.n++; if (kind === 'raise') x.r++; if (kind === 'raise' || kind === 'call') x.v++ } } }
      else if (raises === 1 && opener !== p) { inc(p.bot, 'f1'); if (kind === 'raise') inc(p.bot, 'b3'); if (kind === 'call') inc(p.bot, 'cc') }
      else if (raises === 2 && opener === p) { inc(p.bot, 'f3'); if (kind === 'fold') inc(p.bot, 'f3f'); if (kind === 'raise') inc(p.bot, 'b4') }
      if (kind === 'raise') { raises++; if (raises === 1) opener = p; lastAgg = p; me.pfr = 1 }
      if (kind === 'raise' || kind === 'call') me.vpip = 1
      if (kind === 'raise' && p.cash === 0 && stack > 50 * BB) { inc(p.bot, 'jam100'); const x = p.cards.map(c => '23456789TJQKA'.indexOf(c[0])); if (Math.max(...x) < 8 && x[0] !== x[1]) odd.trashJam++ }
      if (kind === 'raise' && raises === 1) { const k = (to / BB).toFixed(1); (chip.open ||= {})[k] = (chip.open[k] || 0) + 1 }
    } else {
      if (kind === 'raise') inc(p.bot, 'agg'); if (kind === 'call') inc(p.bot, 'pcall'); if (kind === 'fold') inc(p.bot, 'pfold')
      if (kind === 'raise' && !L.call) { const r = put / pot; const k = p.cash === 0 && r > 1.05 ? 'オールイン' : r < .29 ? '〜28%' : r < .42 ? '33%' : r < .58 ? '50%' : r < .71 ? '66%' : r < .88 ? '75%' : r < 1.12 ? '100%' : '100%超'; for (const t of [p.bot.type, '全体']) { sizes[t] ||= {}; sizes[t][k] = (sizes[t][k] || 0) + 1 } }
      if (len === 3) {
        if (cbOpen && !betStreet && p === lastAgg && !L.call) { inc(p.bot, 'cbO'); if (kind === 'raise') { inc(p.bot, 'cb'); cb = p } }
        else if (cb && cb !== p && betStreet === 1) { inc(p.bot, 'fcO'); if (kind === 'fold') inc(p.bot, 'fc') }
        if (kind === 'raise') betStreet++
      }
      const n = score([...p.cards, ...h.board.slice(0, len)]).n, cat = Math.floor(n / 16 ** 5)
      if (L.call && cat >= 6 && score(h.board.slice(0, len)).n < 6 * 16 ** 5) { odd.fullFace++; if (kind === 'fold') odd.fullFold++ }
      if (len === 5) { if (kind === 'raise') { inc(p.bot, 'rb'); if (cat === 0 || cat === 1 && Math.floor(score(h.board.slice(0, 5)).n / 16 ** 5) >= 1) inc(p.bot, 'rbl') } if (L.call) { inc(p.bot, 'rf'); if (kind === 'fold') inc(p.bot, 'rff') } }
    }
    if (kind !== 'fold' && kind !== 'check' && p.cash === 0 || (h.end && p.label === 'ALL IN')) inc(p.bot, 'allin')
  }
  if (!h.end) { bad++; table = []; continue }
  if (table.reduce((s, p) => s + p.cash, 0) !== total) throw new Error('チップの合計が変わった')
  potSum += h.p.reduce((s, p) => s + p.paid, 0) / BB
  const live = h.p.filter(p => !p.fold); if (live.length > 1) { shows++; for (const p of live) if (m.get(p).saw) { inc(p.bot, 'sd'); if (p.won) inc(p.bot, 'sdw') } }
  for (const p of table) { const x = m.get(p); if (x.vpip) inc(p.bot, 'vpip'); if (x.pfr) inc(p.bot, 'pfr'); inc(p.bot, 'net', p.cash - start.get(p)) }
  afterHand(h)
}
const pc = (a, b) => b ? +(100 * (a || 0) / b).toFixed(1) : null, q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3) }, avg = a => +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(3)
const rows = Object.fromEntries(['全体', ...Object.keys(TYPES)].filter(t => S[t]).map(t => { const s = S[t]; return [TYPES[t]?.label || t, { 参加: pc(s.vpip, s.h), 上げて参加: pc(s.pfr, s.h), リンプ: pc(s.limp, s.fi), 再レイズ: pc(s.b3, s.f1), 再レイズに降り: pc(s.f3f, s.f3), CB: pc(s.cb, s.cbO), CBに降り: pc(s.fc, s.fcO), AF: s.pcall ? +((s.agg || 0) / s.pcall).toFixed(2) : null, 見せ合い: pc(s.sd, s.saw), 見せ合い勝ち: pc(s.sdw, s.sd), リバーのベットのブラフ: pc(s.rbl, s.rb), リバー降り: pc(s.rff, s.rf), 百BB押し: pc(s.jam100, s.h), 全額: pc(s.allin, s.h), 'bb/100': +(s.net / BB / s.h * 100).toFixed(0) }] }))
console.log('版', DIR, 'ハンド', played, '席', seats, '止まった', bad)
console.table(rows)
console.log('最初に参加する割合(席ごと 参加%/上げる%)'); console.table(Object.fromEntries(Object.entries(rfi).map(([t, r]) => [TYPES[t]?.label || t, Object.fromEntries(['UTG', 'MP', 'CO', 'BTN', 'SB'].filter(k => r[k]).map(k => [k, pc(r[k].v, r[k].n) + ' / ' + pc(r[k].r, r[k].n)]))])))
console.log('賭ける額(ポットの割合)'); console.table(Object.fromEntries(Object.entries(sizes).map(([t, r]) => { const n = Object.values(r).reduce((a, b) => a + b, 0); return [TYPES[t]?.label || t, Object.fromEntries(['〜28%', '33%', '50%', '66%', '75%', '100%', '100%超', 'オールイン'].map(k => [k, pc(r[k], n)]))] })))
console.log('最初のレイズの額(BB)', Object.entries(chip.open || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + ':' + pc(v, Object.values(chip.open).reduce((a, b) => a + b, 0)) + '%').join('  '))
console.log('考える時間(ミリ秒)'); console.table(Object.fromEntries(Object.entries(think).map(([k, a]) => [k, { 件数: a.length, 早い1割: q(a, .1), 中央: q(a, .5), 遅い1割: q(a, .9), 遅い1分: q(a, .99) }])))
console.log('判断にかかった時間(ミリ秒)'); console.table(Object.fromEntries(Object.entries(times).map(([k, a]) => [k, { 回数: a.length, 平均: avg(a), 中央: q(a, .5), p95: q(a, .95), p99: q(a, .99) }])))
console.log('フロップまで', pc(flops, played), '% 見せ合い', pc(shows, played), '% 平均ポット', (potSum / played).toFixed(1), 'BB 1ハンドの手数', (acts / played).toFixed(1), ' 1ハンドの待ち', (think['全部'].reduce((a, b) => a + b, 0) / played / 1000).toFixed(1), '秒')
console.log('おかしな動き: フルハウス以上で降りた', odd.fullFold + '/' + odd.fullFace, ' 弱い札で50BB以上の全額', odd.trashJam)
