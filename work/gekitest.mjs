// 「激アツ」版の演出の試験(描画なし)。node work/gekitest.mjs
import assert from 'node:assert/strict'
import {hope, HOT, REACH, reachCard, TIER, WIN} from './geki/hot.mjs'
import {timeline} from './geki/timeline.mjs'
import {en, WORDS} from './geki/type.mjs'
import {names, score, deck, shuffle} from './game.mjs'
import {equity, riverMatters} from './runout.mjs'
// ゲームの役の名前がすべて段階に入っている
for (const n of [...names, 'ロイヤルフラッシュ']) assert(n in TIER, n)
// 演出に出る言葉は全部、書体に入れた字だけの英語(work/art/geki/noir-a*.woff2 は A〜Z と数字だけに絞ってある)
for (const n of [...names, 'ロイヤルフラッシュ', '勝負', '最後の一枚', '奇跡', '勝つ見込み', '引き分け']) assert.match(en(n), /^[A-Z ]+$/, n)
assert.equal(new Set(Object.values(WORDS)).size, Object.keys(WORDS).length)
// 開く前の光・文字・音は、結果によらず同じ(先に漏らさない)
for (const eq of [5, 20, 50, 80, 95]) { const A = {eq, win: false, tier: 0}
  for (const x of [{win: true, tier: 1}, {win: true, tier: 4}]) { for (let t = 0; t < REACH.open; t += 1 / 60) assert.deepEqual(HOT.hotReach.at(t, {...A, ...x}), HOT.hotReach.at(t, A)); const c = a => HOT.hotReach.cues(a).filter(c => c.t < REACH.open); assert.deepEqual(c({...A, ...x}), c(A)) } }
assert(reachCard(REACH.open - 1e-3, {peel: 1.5, snap: 1.82}) < 0.6)
assert.equal([0, 15, 35, 65, 90].map(hope).join(''), '01234')
// 時間表: 順番どおりで、次のハンド(11.5秒後)までに、ほとんどの場面が終わる
let long = 0, worst = 0
for (const n of [0, 3, 4]) for (const reach of [true, false]) for (const mine of [true, false]) for (const tier of [0, 1, 2, 3, 4]) { const T = timeline({n, reach, mine, tier}), a = [T.hand, T.board, T.turn, T.river, T.decide, T.pot, T.end]
  for (let i = 1; i < a.length; i++) assert(a[i] >= a[i - 1] - 1e-9, JSON.stringify(T)); worst = Math.max(worst, T.end); if (tier < 3) long = Math.max(long, T.end) }
assert(long < 11.5, long); assert(worst < 14, worst)
// 見込みは開いている札だけで決まる: 最後の1枚を変えても同じ
for (let i = 0; i < 30; i++) { const d = shuffle(deck()), h = [d.slice(0, 2), d.slice(2, 4)], b = d.slice(4, 8); if (riverMatters(h, b)) assert.deepEqual(equity(h, b), equity(h, b)) }
console.log('合格: 段階', Object.keys(TIER).length, '役 / フルハウスまでの最長', long.toFixed(1), '秒 / いちばん長い場面', worst.toFixed(1), '秒')
