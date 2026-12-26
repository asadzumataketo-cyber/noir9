// 1枚を引く(サーバーだけで使う)。画面には結果だけを送る。
import { randomInt } from 'node:crypto'
import { TICKETS, TOTAL, VERSION, gradeOf } from './table.mjs'
export function draw(rarity, rnd = randomInt) {
  if (!Object.hasOwn(TICKETS, rarity)) throw new Error('そのチケットはありません')
  const n = rnd(TOTAL), g = gradeOf(rarity, n)
  return { rarity, n, grade: g.g, chips: g.chips, table: VERSION }
}
