// 操作2(チップをはじく)の決まりの試験。本物の規則(multi.mjs)に送って、見せた額ちょうどが出ることも確かめる。node work/flicktest.mjs
import {Hand} from './multi.mjs'
import {FLICK, Swipe, flicked, foldPlan, landing, markSpot, plan, TOWER, undoTime} from './flick.mjs'
import {seatView} from './seat-view.mjs'
import {columnsAt, A, B} from './spots.mjs'
let bad = 0, n = 0; const R0 = 0.255; const ok = (v, m) => { n++; if (!v && bad++ < 12) console.log('不合格', m) }
const L = (call, min, max, can = true) => ({call, min, max, can}), show = p => p && (p.need ? 'need ' + p.need : p.cmd + ' ' + p.amount + (p.all ? ' all' : ''))
for (const [l, posted, cash, sum, o, want] of [
  [L(60, 120, 3000), 0, 3000, 1000, {}, 'call 60'],                       // 大きいチップ1枚をはじいても、コール
  [L(60, 120, 3000), 0, 3000, 500, {picked: true}, 'raise 500'], [L(60, 120, 3000), 0, 3000, 50, {picked: true}, 'call 60'], [L(60, 120, 3000), 0, 3000, 100, {picked: true}, 'raise 120'],
  [L(0, 20, 3000), 0, 3000, 50, {}, 'raise 50'], [L(0, 20, 3000), 0, 3000, 10, {}, 'raise 20'],
  [L(40, 100, 3020), 20, 3000, 1000, {}, 'call 60'], [L(40, 100, 3020), 20, 3000, 500, {picked: true}, 'raise 520'],
  [L(60, 120, 3000), 0, 3000, 3000, {all: true}, 'raise 3000 all'], [L(60, 120, 3000), 0, 3000, 3000, {picked: true}, 'need all'],   // 全部タップしても、長押しでなければ賭けない
  [L(200, 200, 200, false), 0, 200, 50, {}, 'need all'], [L(200, 200, 200, false), 0, 200, 50, {all: true}, 'call 200 all'], [L(60, 60, 60, false), 0, 2000, 50, {all: true}, 'call 60'],
  [L(0, 20, 20), 0, 20, 10, {}, 'need all'], [L(0, 0, 0, false), 0, 500, 50, {}, null], [L(0, 0, 0, false), 0, 500, 50, {all: true}, null], [null, 0, 500, 50, {}, null]])
  ok(show(plan(l, posted, cash, sum, o)) === (want ?? null), `${JSON.stringify(l)} ${posted} ${sum} ${JSON.stringify(o)} → ${show(plan(l, posted, cash, sum, o))} / ${want}`)
// 指の動き。pts: [x, y, 時刻]
const go = (pts, end = pts.at(-1)[2], kind, h) => { const s = new Swipe(...pts[0]); for (const p of pts.slice(1)) s.add(...p); return flicked(s, end, kind, h) }
const line = (dx, dy, ms, hz = 60) => { const k = Math.max(2, Math.round(ms * hz / 1000)); return Array.from({length: k + 1}, (_, i) => [200 + dx * i / k, 300 + dy * i / k, ms * i / k]) }
for (const hz of [30, 60, 120]) {
  ok(go(line(0, -90, 110, hz)), 'ふつうにはじく ' + hz); ok(go(line(40, -90, 130, hz)), '少しななめ ' + hz)
  ok(!go(line(0, -90, 900, hz)), 'ゆっくり運ぶ ' + hz); ok(!go(line(120, -60, 110, hz)), '横へ払う ' + hz); ok(!go(line(0, 90, 110, hz)), '手前へ引く ' + hz); ok(!go(line(0, -20, 30, hz)), '短すぎる ' + hz)
  const l = line(0, -90, 110, hz); ok(!go(l, 110 + 140), '止めてから離す ' + hz); ok(go(l, 122), 'すぐ離す ' + hz)
  ok(!go([...line(0, -120, 120, hz), [200, 190, 150], [200, 215, 180], [200, 240, 210]]), '前へ出して引き戻す ' + hz)
}
ok(!go(line(0, -45, 80), 80, 'fold'), 'フォールドは短いと効かない'); ok(go(line(0, -110, 110), 110, 'fold'), 'フォールド'); ok(!go(line(0, -60, 90), 90, 'bet', 1000), '大きい画面では長く')
ok(new Swipe(0, 0, 0).add(3, 4, 10).still && !new Swipe(0, 0, 0).add(0, -9, 10).add(0, 0, 20).still, '動いて戻ったらタップでない')
ok(foldPlan(null, true) === null && foldPlan(L(0, 20, 99), true) === 'check' && foldPlan(L(60, 120, 999), false) === 'look' && foldPlan(L(60, 120, 999), true) === 'fold', 'フォールドの決まり')
ok(undoTime('call', 20000) === FLICK.undo.call && undoTime('all', 900) === 400 && undoTime('fold', 200) === 0, '取り消せる時間')
// 本物の規則で: 見せた cmd と額が必ず通り、出ていくのは見せた分ちょうど。丸ごと選ばない限り、持ち点が0にならない
let r = 11; const rnd = m => (r = r * 48271 % 2147483647) % m; let sent = 0, alls = 0
for (let g = 0; g < 5000; g++) { const h = new Hand(Array.from({length: 2 + rnd(8)}, (_, i) => ({seat: i, name: 'P' + i, cash: 10 * (1 + rnd(300))})), 0)
  for (let k = 0; k < 80 && !h.end; k++) { const p = h.p[h.turn], l = h.limits(p), cash = p.cash, bet = p.bet, all = rnd(9) === 0, picked = rnd(2) === 1, d = plan(l, bet, cash, 10 * (1 + rnd(Math.max(1, cash / 10))), {picked, all})
    if (!d || d.need) { if (!d) ok(!l.can && !l.call, '賭けられるのに断った ' + JSON.stringify(l)); h.move(p, 'call'); continue }
    ok(all || !d.all && d.more < cash, '丸ごと選んでいないのに全額'); ok(h.move(p, d.cmd, d.cmd === 'raise' ? d.amount : undefined), 'サーバーが断った ' + JSON.stringify([l, bet, cash, d])); sent++; if (d.all) alls++
    ok(cash - p.cash === d.more || h.end && p.won, `見せた額と違う ${cash - p.cash} / ${d.more}`) } }
// 積む: 山に乗るか、ほかの物と重ならない所に置く
for (let g = 0; g < 3000; g++) { const box = {x0: -4, x1: -0.9, z0: 3.1, z1: 5.2}, R = 0.255, piles = Array.from({length: rnd(8)}, (_, i) => ({x: -1.06 - (i % 3) * 0.54, z: 4.36 + Math.floor(i / 3) * 0.475, n: 1 + rnd(20)})), avoid = [{x: -1.24, z: 3.09, r: 0.4}], n = 1 + rnd(8), at = {x: -5 + rnd(600) / 100, z: 2 + rnd(400) / 100}, q = landing(() => at, n, piles, avoid, box, R)
  ok(q, '置き場がない'); if (!q) continue; if (q.on >= 0) ok(piles[q.on].n + n <= TOWER, '高すぎる'); else { ok(q.x >= box.x0 && q.x <= box.x1 && q.z >= box.z0 && q.z <= box.z1, '範囲の外'); for (const c of piles) ok(Math.hypot(c.x - q.x, c.z - q.z) >= 2 * R, '重なる'); ok(Math.hypot(q.x + 1.24, q.z - 3.09) >= 0.65, 'ボタンに重なる') } }
// 投げた ALL IN の印: 9つの席のどこから見ても、場の札・ほかの人の札とチップ・自分の賭けに重ならない
for (let me = 0; me < 9; me++) { const v = seatView(me), sp = v.spots, t = [...v.board.map(p => ({x: p.x, z: p.z, r: 0.5})), {...sp[0].button, r: 0.4}, {x: sp[0].bet.x, z: sp[0].bet.z, r: 0.55}]; for (let k = 1; k < 9; k++) { t.push({x: sp[k].hand.x, z: sp[k].hand.z, r: 0.72}); for (const c of columnsAt('B', sp[k].bet, 4)) t.push({...c, r: R0}) }
  const q = markSpot(t, 0.5, p => { const w = v.inverse(p); return Math.hypot(w.x / A, w.z / B) < 0.97 }); ok(q && q.gap > -0.01, '印が重なる 席' + (me + 1) + ' ' + JSON.stringify(q)) }
console.log(bad ? `不合格 ${bad}/${n}` : `合格 ${n} 件(本物の規則に ${sent} 回送って全部通った。うち全額 ${alls} 回)`); process.exit(bad ? 1 : 0)
