// くじのチケットの表(1か所だけ)。画面の確率の一覧も、サーバーの抽選も、ここから作る。
// 一等から七等のチップの量は、どのチケットでも同じ。レアリティが上がるほど、上の等級が当たりやすい。はずれはない。
// w = 10万枚あたりの枚数(0.001%きざみ)。合計は必ず 100000。
export const GRADES = [
  { g: 1, ja: '一等', chips: 2_000_000 },
  { g: 2, ja: '二等', chips: 500_000 },
  { g: 3, ja: '三等', chips: 200_000 },
  { g: 4, ja: '四等', chips: 100_000 },
  { g: 5, ja: '五等', chips: 50_000 },
  { g: 6, ja: '六等', chips: 20_000 },
  { g: 7, ja: '七等', chips: 10_000 },
]
export const TOTAL = 100_000
// from = 無料やパスでもらえる所(画面に出す)。price = 円(税込)。1円あたりの平均は、どれも200チップでそろえてある(高い物ほど得、にはしない)
export const TICKETS = {
  COMMON:    { ja: 'コモン',         price: 100,  avg: 20_000,  w: [10, 100, 500, 1_500, 8_000, 38_110, 51_780], from: 'ログイン7日ごとと、シーズンパスの無料の列でもらえます' },
  RARE:      { ja: 'レア',           price: 250,  avg: 50_000,  w: [50, 700, 3_500, 12_000, 40_000, 21_250, 22_500], from: 'シーズンパスの無料の列でもらえます' },
  EPIC:      { ja: 'エピック',       price: 500,  avg: 100_000, w: [200, 2_400, 14_000, 36_000, 36_000, 8_600, 2_800], from: '480円のシーズンパスでもらえます' },
  LEGENDARY: { ja: 'レジェンダリー', price: 1000, avg: 200_000, w: [1_000, 12_000, 40_000, 35_000, 9_000, 2_000, 1_000], from: '' },
  MYTHIC:    { ja: 'ミシック',       price: 1500, avg: 300_000, w: [3_000, 25_000, 48_000, 17_000, 2_500, 3_000, 1_500], from: '' },
}
export const VERSION = 'v1'   // 表を変えたら上げる。引いた記録に残し、あとから「その時の確率」を確かめられるようにする
export const average = t => t.w.reduce((s, n, i) => s + n * GRADES[i].chips, 0) / TOTAL
export const percent = n => (n / TOTAL * 100).toFixed(2).replace(/0$/, '').replace(/\.0$/, '') + '%'
// 0〜99999 の番号を等級にする。番号はサーバーの crypto.randomInt(TOTAL) だけが作る
export function gradeOf(rarity, n) {
  const w = TICKETS[rarity].w; if (!Number.isInteger(n) || n < 0 || n >= TOTAL) throw new Error('番号が範囲の外です')
  for (let i = 0; i < w.length; i++) { if (n < w[i]) return GRADES[i]; n -= w[i] }
  throw new Error('表の合計が合っていません')
}
