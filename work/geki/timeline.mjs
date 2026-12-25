// オールインの決着の時間表。描画に依存しない(gekitest.mjs で確かめる)
// n: オールインが決まった時の場の枚数。reach: 最後の1枚で勝ち負けが変わるか。mine: 自分が勝つか(引き分けを含む)。tier: 自分の役の強さ
import {REACH, WIN} from './hot.mjs'
export function timeline({n, reach, mine, tier = 0}) {
  const hand = 1.75, board = 2.45, turn = n < 3 ? board + 0.8 : board, four = n < 4 ? turn + 0.65 : board + 0.1, w = WIN[tier]
  const river = reach ? four + REACH.win - 0.08 : four, decide = reach ? four + REACH.win : river + 0.85, pot = decide + (mine ? w.take : 0.55), end = decide + (mine ? w.dur : 2.2) + 0.15
  return {hand, board, turn, reach: reach ? four : null, river, decide, pot: Math.max(pot, decide + 0.05), end}
}
