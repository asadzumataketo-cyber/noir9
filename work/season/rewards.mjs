// シーズン1の報酬20点(本人と決めた設計、noir9/season1/報酬一覧_S1.csv)。item は着せ替えの台帳の id。
// ready:false は、まだ絵や形がない物。到達しても渡さず「準備中」と出し、完成して true にしたら、次に開いたときに自動で届く。
// see: 着けたときに誰に見えるか(all みんな / me 自分だけ)
export const REWARDS = [
  [5, 'free', 'cards.s1-ink', 'カード裏・墨色のN', 'me', true],
  [5, 'plus', 'cards.s1-gold', 'カード裏・金箔のN', 'me', true],
  [10, 'free', 'frames.s1-brass', '枠・真鍮', 'all', false],
  [10, 'plus', 'frames.s1-obsidian', '枠・黒曜石', 'all', false],
  [15, 'free', 'titles.s1-night-guest', '称号・夜の来客', 'all', true],
  [15, 'plus', 'titles.s1-moon-guest', '称号・月下の客人', 'all', true],
  [20, 'free', 'chips.s1-line', 'チップの縁・白線', 'me', true],
  [20, 'plus', 'chips.s1-seal', 'チップの縁・刻印', 'me', true],
  [25, 'free', 'cuffs.s1-ivory', '袖口・アイボリー', 'me', true],
  [25, 'plus', 'watches.s1-rect', '四角い腕時計', 'me', false],
  [30, 'free', 'tables.s1-moss', '卓の布・モスグリーン', 'me', true],
  [30, 'plus', 'tables.s1-midnight', '卓の布・ミッドナイト', 'me', true],
  [35, 'free', 'pins.s1-spade', 'ピン・スペード', 'all', false],
  [35, 'plus', 'pins.s1-laurel', 'ピン・月桂樹', 'all', false],
  [40, 'free', 'gloves.s1-half', '手袋・片手ブラック', 'me', true],
  [40, 'plus', 'gloves.s1-wine', '手袋・ワインレッド', 'me', true],
  [45, 'free', 'winfx.s1-line', '勝った時の光・細い光', 'me', true],
  [45, 'plus', 'winfx.s1-crown', '勝った時の光・王冠', 'me', true],
  [50, 'free', 'cards.s1-crown', 'カード裏・S1王冠', 'me', true],
  [50, 'plus', 'tables.s1-royal', '卓一式・Royal Noir', 'me', true],
].map(([level, track, item, name, see, ready]) => ({ key: track + '-' + level, level, track, item, name, see, ready }))
// 保有チップ: 4段階ごとに12回(本人の希望 2026-12-26)。量を変えるのはこの1行だけ。
// だれでも同じ量で、パスを買っても増えない(買った物で大会に出られる額を増やさないため)。
export const CHIPS = [5e4, 5e4, 10e4, 10e4, 15e4, 15e4, 20e4, 20e4, 25e4, 30e4, 35e4, 50e4].map((chips, i) => ({ key: 'chips-' + (i + 1) * 4, level: (i + 1) * 4, chips }))
