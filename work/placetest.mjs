// 置いたチップがどの賭けになるかの試験。サーバーの規則(multi.mjs)に、決めた通りの命令を送って必ず通ることも確かめる。node work/placetest.mjs
import {Hand} from './multi.mjs'
import {decide} from './place.mjs'
import {breakdown, columns, columnsOf, DENOMS} from './chips.mjs'
let bad = 0, n = 0; const ok = (v, m) => { n++; if (!v && bad++ < 9) console.log('不合格', m) }
const L = (call, min, max, can = true) => ({call, min, max, can})
for (const [l, posted, total, want] of [
  [L(0, 20, 2000), 0, 10, 'raise 20'], [L(0, 20, 2000), 0, 150, 'raise 150'], [L(0, 20, 2000), 0, 9999, 'raise 2000'],
  [L(60, 120, 2000), 0, 40, 'call 60'], [L(60, 120, 2000), 0, 60, 'call 60'], [L(60, 120, 2000), 0, 80, 'call 60'], [L(60, 120, 2000), 0, 100, 'raise 120'], [L(60, 120, 2000), 0, 130, 'raise 130'],
  [L(40, 100, 2000), 20, 20, null], [L(40, 100, 2000), 20, 30, 'call 60'], [L(300, 300, 300, false), 0, 10, 'call 300'], [L(60, 120, 2000, false), 0, 500, 'call 60'], [L(0, 20, 2000, false), 0, 500, null], [null, 0, 50, null]]) {
  const d = decide(l, posted, total); ok((d && d.cmd + ' ' + d.amount) === want, `${JSON.stringify(l)} ${posted} ${total} → ${JSON.stringify(d)} / ${want}`) }
// 本物の規則で、いろいろな場面の、いろいろな置き方
let r = 7; const rnd = m => (r = r * 48271 % 2147483647) % m
let sent = 0; for (let g = 0; g < 4000; g++) {
  const ps = Array.from({length: 2 + rnd(8)}, (_, i) => ({seat: i, name: 'P' + i, cash: 10 * (1 + rnd(300))})), h = new Hand(ps, 0)
  for (let k = 0; k < 80 && !h.end; k++) { const p = h.p[h.turn], l = h.limits(p), total = p.bet + 10 * (1 + rnd(1 + Math.floor(p.cash / 10))), d = decide(l, p.bet, total), cash = p.cash, bet = p.bet
    if (!d) { ok(!l.can && !l.call, '賭けられるのに断った'); h.move(p, 'call'); continue }
    const label = h.high; ok(h.move(p, d.cmd, d.cmd === 'raise' ? d.amount : undefined), `サーバーが断った ${JSON.stringify(l)} ${bet} ${total} ${JSON.stringify(d)}`); sent++
    // 出ていくのは、見せた金額ちょうど
    const now = p.paid; ok(cash - p.cash === d.amount - bet || h.end && p.won, `見せた額と違う ${cash - p.cash} / ${d.amount - bet}`) } }
// チップの内訳: 引いた残りの組と、置いた組で、合計が変わらない
for (let a = 10; a < 60000; a += 170) { const c = breakdown(a).counts; ok(JSON.stringify(columnsOf(c, 8)) === JSON.stringify(columns(a, 8)), 'columnsOf'); ok(c.reduce((t, x, i) => t + x * DENOMS[i], 0) === a, '合計') }
console.log(bad ? `不合格 ${bad}/${n}` : `合格 ${n} 件(サーバーの規則に ${sent} 回送って全部通った)`); process.exit(bad ? 1 : 0)
