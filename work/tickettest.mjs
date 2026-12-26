// くじの試験: 表の合計、平均、番号と等級の対応(全部)、実際に大量に引いた割合
import { TICKETS, GRADES, TOTAL, average, gradeOf, percent } from './ticket/table.mjs'
import { draw } from './ticket/draw.mjs'
let ng = 0; const ok = (c, m) => { if (!c) { ng++; console.log('NG', m) } }
const N = +process.argv[2] || 2_000_000
for (const [k, t] of Object.entries(TICKETS)) {
  ok(t.w.length === 7 && t.w.every(n => Number.isInteger(n) && n > 0) && t.w.reduce((a, b) => a + b) === TOTAL, k + ' 合計')
  ok(average(t) === t.avg, k + ' 平均 ' + average(t)); ok(t.avg / t.price === 200, k + ' 1円あたり')
  const all = Array(7).fill(0); for (let n = 0; n < TOTAL; n++) all[gradeOf(k, n).g - 1]++
  ok(all.every((n, i) => n === t.w[i]), k + ' 全部の番号')
  const hit = Array(7).fill(0); let sum = 0; for (let i = 0; i < N; i++) { const d = draw(k); hit[d.grade - 1]++; sum += d.chips }
  const chi = hit.reduce((s, h, i) => { const e = N * t.w[i] / TOTAL; return s + (h - e) ** 2 / e }, 0)
  ok(chi < 27.9, k + ' カイ二乗 ' + chi.toFixed(1))   // 自由度6、偶然で超えるのは1万回に1回
  console.log(k.padEnd(10), '平均', average(t), '/ 引いた平均', Math.round(sum / N), '/ ずれの大きさ', chi.toFixed(1), '\n   表  ', t.w.map(percent).join(' '), '\n   実際', hit.map(h => (h / N * 100).toFixed(3) + '%').join(' '))
}
const K = Object.keys(TICKETS); for (let i = 1; i < K.length; i++) ok(TICKETS[K[i]].w[0] > TICKETS[K[i - 1]].w[0], '一等はレアリティ順')
for (const bad of ['', '__proto__', 'toString', null]) { let e = 0; try { draw(bad) } catch { e = 1 } ok(e, '無いチケット ' + bad) }
for (const n of [-1, TOTAL, .5, NaN]) { let e = 0; try { gradeOf('COMMON', n) } catch { e = 1 } ok(e, '範囲の外 ' + n) }
console.log(ng ? ng + '件 NG' : '全部 OK'); process.exit(ng ? 1 : 0)
