// BOT の成長: 打ったハンド数と結果が積み重なるほど、読み違い(noise)が減り、位置を使い、参加する手が締まる。
// 伸びしろは性格ごとに違い、元の打ち方(攻撃的・ブラフ好きなど)は残る。戦績は DB の bot_profiles.growth に保存する。
// 成長は BOT 自身の打ち方だけを変える。配る札・相手の手札の見え方は人と同じ(brain.mjs の publicView のまま)。
import { TYPES } from './roster.mjs'

// 性格ごとの伸びしろ(0〜1)と、伸びきるまでのハンド数の目安
const POTENTIAL = { beginner: .65, solid: .45, aggressive: .4, bluffer: .4, balanced: .45, expert: .15 }
const HALF_LIFE = 600

export function newGrowth() { return { hands: 0, wins: 0, net: 0, showdowns: 0, best: 0, recent: [] } }

// 1ハンドの結果を記録する。net は持ち点の増減(チップ)、bb はそのときの BB
export function record(bot, { net, won, showdown, bb }) {
  const g = bot.growth ||= newGrowth()
  g.hands++; if (won) g.wins++; if (showdown) g.showdowns++
  g.net += net; g.best = Math.max(g.best, net)
  g.recent.push(Math.round(net / Math.max(1, bb))); if (g.recent.length > 50) g.recent.shift()
  bot.dirty = true
  bot.eff = null
}

// 育った度合い(0〜1)
export function level(bot) { const h = bot.growth?.hands || 0; return 1 - Math.pow(.5, h / HALF_LIFE) }

// 実際に打つときの打ち方。元の打ち方から、上級者の打ち方へ伸びしろの分だけ近づける
export function effectiveStyle(bot) {
  if (bot.eff) return bot.eff
  const s = bot.style, k = level(bot) * (POTENTIAL[bot.type] ?? .4), x = TYPES.expert
  const toward = (a, b) => +(a + (b - a) * k).toFixed(3)
  // 最近の調子: 大きく負け越していると少し慎重に、勝ち越していると少し強気に(性格の範囲で)
  const r = bot.growth?.recent || [], trend = r.length >= 20 ? Math.max(-1, Math.min(1, r.reduce((a, b) => a + b, 0) / (r.length * 3))) : 0
  bot.eff = {
    ...s,
    vpip: toward(s.vpip, x.vpip), fold: toward(s.fold, x.fold), pos: toward(s.pos, x.pos),
    limp: toward(s.limp, x.limp), read: toward(s.read, x.read), tell: toward(s.tell, x.tell), sticky: +(s.sticky * (1 - .8 * k)).toFixed(3),
    noise: +(s.noise * (1 - .6 * k)).toFixed(3), tilt: +(s.tilt * (1 - .7 * k)).toFixed(3),
    aggr: +Math.max(.05, Math.min(.95, s.aggr + trend * .04)).toFixed(3),
  }
  return bot.eff
}

// 見せる戦績(ラウンジや席の詳細で使う)。勝率は参加したハンドに対する勝ったハンドの割合
export function profile(bot) {
  const g = bot.growth || newGrowth(), lv = level(bot)
  return { hands: g.hands, wins: g.wins, winRate: g.hands ? Math.round(g.wins / g.hands * 1000) / 10 : 0, level: Math.round(lv * 100), style: TYPES[bot.type]?.label || '' }
}
