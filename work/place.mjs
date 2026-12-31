// チップを指で前に置いた時に、それがどの賭けになるか。決まりはサーバーの limits だけを見る(描画なし、placetest.mjs で確かめる)。
// 受け付けるかを決めるのは今まで通りサーバー。ここは「決定」の前に見せる金額をそろえるだけ。
//   limits {call 足りない分, min 上乗せの最低(合計), max 全部(合計), can 上乗せできるか}、posted もう出している分、total 置いたあとの合計
// 返り値 {cmd: 'call' | 'raise', amount: 合計額, why: そろえた理由 | ''}。賭けにならない時は null
export function decide(limits, posted, total) {
  if (!limits || !(total > posted)) return null
  const {call, min, max, can} = limits, high = posted + call
  if (can && total >= min) return {cmd: 'raise', amount: Math.min(Math.round(total), max), why: ''}
  // 上乗せの最低に足りない: 半分より上なら最低の上乗せに、それより下はコールに(大会の決まりと同じ考え)
  if (can && (!call || total - high > (min - high) / 2)) return {cmd: 'raise', amount: min, why: min === max ? '' : call ? 'レイズの最低額' : 'ベットの最低額'}
  if (call) return {cmd: 'call', amount: high, why: total === high ? '' : 'コールの額'}
  return null
}
