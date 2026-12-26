// 表の確かめと、1枚の抽選(サーバーだけで使う)。画面には結果だけを送る。
import { createHash, randomInt } from 'node:crypto'
import { NAMES, GRADES } from './table.mjs'
export const TOTAL = 100_000        // 0.001% きざみ
export const MAX = 100_000_000      // 1枚で出る額の上限(1億)
const need = (ok, m) => { if (!ok) throw new Error('くじの表: ' + m) }

// 確率の表を確かめて、抽選と画面の両方が使う形にする。少しでも合わなければ止める(まちがった確率では開かない)
export function build(odds) {
  const K = Object.keys(NAMES); need(odds && Object.keys(odds).length === K.length && K.every(k => Object.hasOwn(odds, k)), '5種類そろっていません')
  const kinds = {}
  for (const k of K) {
    const r = odds[k]; need(Array.isArray(r) && r.length === GRADES.length, k + ' は一等から七等まで要ります')
    const w = r.map(([chips, pct], i) => {
      need(Number.isInteger(chips) && chips > 0 && chips <= MAX, `${k} ${GRADES[i]} の額`); need(!i || chips < r[i - 1][0], `${k} ${GRADES[i]} の額は、上の等より少なくします`)
      const n = Math.round(pct * TOTAL / 100); need(typeof pct === 'number' && n > 0 && Math.abs(n - pct * TOTAL / 100) < 1e-6, `${k} ${GRADES[i]} の確率は 0.001% きざみです`); return n
    })
    need(w.reduce((a, b) => a + b) === TOTAL, k + ' の確率の合計が 100% ではありません')
    kinds[k] = { w, chips: r.map(x => x[0]), avg: w.reduce((s, n, i) => s + n * r[i][0], 0) / TOTAL }
  }
  // 表の番号。中身から作るので、変えれば必ず変わる。引いた記録に残し、あとから「その時の確率」を確かめられる
  return { v: createHash('sha256').update(JSON.stringify(K.map(k => [k, kinds[k].chips, kinds[k].w]))).digest('hex').slice(0, 10), kinds }
}
export const percent = n => String(n / 1000) + '%'
// 画面に出す確率。抽選に使う数(w)そのものから作る
export const shown = t => Object.fromEntries(Object.entries(t.kinds).map(([k, { w, chips, avg }]) => [k, { avg, rows: chips.map((c, i) => [c, percent(w[i])]) }]))

// 配り方を確かめる
export function giveRule(g) {
  need(g && /^20\d\d-(0[1-9]|1[0-2])$/.test(g.from), '配り始める月'); const out = []
  for (const kind of ['login', 'clear']) for (const [day, k] of Object.entries(g[kind] || {})) { need(/^[1-9]\d?$/.test(day) && +day <= 28, '配る日数は1から28です'); need(Object.hasOwn(NAMES, k), 'その種類はありません ' + k); out.push({ kind, day: +day, k }) }
  need(out.length, '配る枚数が0です'); return { from: g.from, rows: out.sort((a, b) => a.day - b.day) }
}

// 0〜99999 の番号を等級にする
export function gradeOf(t, k, n) {
  need(Object.hasOwn(t.kinds, k), 'その種類はありません'); need(Number.isInteger(n) && n >= 0 && n < TOTAL, '番号が範囲の外です')
  const { w, chips } = t.kinds[k]; for (let i = 0; i < w.length; i++) { if (n < w[i]) return { grade: i + 1, chips: chips[i] }; n -= w[i] }
  throw new Error('くじの表: 合計が合っていません')
}
export function draw(t, k, rnd = randomInt) { const n = rnd(TOTAL); return { n, ...gradeOf(t, k, n) } }
