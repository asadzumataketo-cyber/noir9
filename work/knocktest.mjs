// チェックで机を2回叩く動きの試験(描画なし)。node work/knocktest.mjs
import {CheckMotionController, checked, KNOCK} from './geki/knock.mjs'
let bad = 0, n = 0; const ok = (v, m) => { n++; if (!v) { bad++; console.log('不合格', m) } }
// コマの速さを変えても、叩くのは必ず2回、順番どおり、終わったら元の形
for (const hz of [15, 24, 30, 60, 90, 120, 'むら']) for (let s = 0; s < 40; s++) {
  const taps = []; let end = 0, t = 0; const c = new CheckMotionController({isThirdPerson: s % 2 > 0, wristSign: s % 3 ? 1 : -1, onTap: (i, k) => taps.push([i, k, t]), onComplete: () => end++}); c.play(); let top = 0
  for (let i = 0; i < 400 && c.on; i++) { const dt = hz === 'むら' ? Math.random() * (i % 7 ? 0.03 : 0.4) : 1 / hz; t += Math.min(dt, 0.05); const o = c.update(dt); top = Math.max(top, o.lift); ok(o.reach >= 0 && o.reach <= 1 && Math.abs(o.wrist) <= 15.01 && o.lift >= 0 && o.lift <= 0.0596, '量 ' + JSON.stringify(o)) }
  ok(taps.length === 2 && taps[0][0] === 1 && taps[0][1] === 'light' && taps[1][0] === 2 && taps[1][1] === 'medium', hz + ' 叩いた回数 ' + JSON.stringify(taps)); ok(end === 1, '終わりの知らせ ' + end); ok(Object.values(c.out).every(x => x === 0), '元の形')
  ok(taps[0][2] >= KNOCK.tap1 - 1e-9 && taps[0][2] < KNOCK.tap1 + 0.051 && taps[1][2] >= KNOCK.tap2 - 1e-9 && taps[1][2] < KNOCK.tap2 + 0.051, '時刻 ' + JSON.stringify(taps)); if (hz === 120) ok(Math.abs(top - (s % 2 ? 0.0595 : 0.035)) < 0.002, '高さ ' + top)
}
// 途中でやり直しても、置いてある形から2回
{ let k = 0; const c = new CheckMotionController({onTap: () => k++}); c.play(); for (let i = 0; i < 12; i++) c.update(1 / 60); ok(k === 1, '途中'); c.play(); ok(c.out.lift === 0 && c.t === 0, 'やり直し'); for (let i = 0; i < 60; i++) c.update(1 / 60); ok(k === 3 && !c.on && c.out.wrist === 0, 'やり直しの回数 ' + k); c.update(1); ok(k === 3, '終わったあと') }
// 誰がチェックしたか
const seat = (seat, label = '', o = {}) => ({seat, label, cash: 1000, fold: false, ...o}), st = o => ({no: 3, id: 'a', phase: 'play', pot: 90, turn: 1, board: [1, 2, 3], ...o}), eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' ' + JSON.stringify(a))
const S = [seat(0, 'CHECK'), seat(1), seat(2)]
eq(checked(st({seats: S}), st({seats: [S[0], seat(1, 'CHECK'), S[2]], turn: 2})), [1], 'ふつうのチェック')
eq(checked(st({seats: S}), st({seats: S})), [], '同じ知らせ')
eq(checked(st({seats: S, turn: 2}), st({seats: [seat(0), seat(1), seat(2)], board: [1, 2, 3, 4], turn: 0})), [2], '最後の人のチェック')
eq(checked(st({seats: S, turn: 2}), st({seats: [seat(0), seat(1), seat(2, '', {cash: 940})], pot: 150, board: [1, 2, 3, 4], turn: 0})), [], '最後の人のコール')
eq(checked(st({seats: S, turn: 2}), st({seats: [seat(0), seat(1), seat(2, 'FOLD', {fold: true})], board: [1, 2, 3, 4], turn: 0})), [], '最後の人が降りた')
eq(checked(st({seats: S, turn: 2, board: [1, 2, 3, 4, 5]}), st({seats: [seat(0, 'CHECK'), seat(1, 'CHECK', {cash: 1090}), seat(2, 'CHECK')], phase: 'end', turn: -1, board: [1, 2, 3, 4, 5]})), [1, 2], '決着')
eq(checked(st({seats: S}), st({seats: [seat(0, 'CHECK'), seat(1, 'CHECK'), seat(2)], no: 4})), [], '次のハンド')
console.log(bad ? '不合格 ' + bad : '合格 ' + n + ' 件'); process.exit(bad ? 1 : 0)
