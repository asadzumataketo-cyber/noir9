// 「激アツ」版の演出。director.mjs の EFFECTS と同じ形(t 秒のときの値だけを返す計算)で、描くのは hotstage.mjs と three/hotfx.mjs。
//
// 守ること:
//   ・色は「開いている札だけから計算した勝つ見込み」で決める。次の札も結果も、演出に渡す前には使わない(reach の win は札が開いたあとにだけ使う)
//   ・強い光(flash)と暗転は、合わせて1秒に3回以内(試験で確かめる)
//   ・どこで飛ばしてもよい。配る札・勝敗・金額には触らない
import {clamp, lerp, smooth} from './core/math.mjs'
const bell = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))
const hit = (t, at, fall) => t < at ? 0 : t < at + 0.03 ? (t - at) / 0.03 : Math.exp(-(t - at - 0.03) / fall)
const out3 = u => 1 - (1 - clamp(u)) ** 3
// 見込みの色: 青 → 緑 → 赤 → 金 → 虹。eq は % 。引き分けは半分に数えた値
export const HOPE = [15, 35, 65, 90]
export const hope = eq => HOPE.filter(k => eq >= k).length
export const COLORS = ['#2f8bff', '#22d07a', '#ff2f3f', '#ffc23d', 'rainbow'], NAMES = ['青', '緑', '赤', '金', '虹']
// 役の強さ 0〜4。今のゲームの段階(fx.mjs の config)と同じ分け方
export const TIER = {ハイカード: 0, ワンペア: 0, ツーペア: 0, スリーカード: 1, ストレート: 1, フラッシュ: 1, フルハウス: 2, フォーカード: 3, ストレートフラッシュ: 4, ロイヤルフラッシュ: 4}
export const WIN = [
  {dur: 1.0, name: null, flash: 0, count: [0.08, 0.65], paper: 0, rain: 0, take: 0.0},
  {dur: 1.8, name: 0.14, flash: 0, count: [0.45, 1.2], paper: 0.35, rain: 0, take: 0.2},
  {dur: 2.6, name: 0.34, flash: 0.45, count: [0.75, 1.75], paper: 0.7, rain: 0.35, take: 0.7, cards: 0.05},
  {dur: 3.4, name: 0.62, flash: 0.75, count: [1.1, 2.4], paper: 1, rain: 0.8, take: 1.3, cards: 0.1},
  {dur: 5.0, name: 1.42, flash: 0.95, count: [2.0, 3.6], paper: 1, rain: 1, take: 2.6, cards: 0.3},
]
export const REACH = {cut: [0.18, 1.16], step: 1.18, gap: 0.35, peel: 1.4, stop: 3.02, open: 3.3, win: 3.72, lose: 0.9}
const none = {dolly: 0, shake: 0, dim: 0, spot: 0, bloom: 0, dust: 0, glow: 0, speed: 1, trail: 0, ring: 0, flash: 0, black: 0, aura: 0, level: 3, paper: 0, rain: 0}
function win(t, {tier = 0}, after = false) {
  const w = WIN[tier], n = w.name ?? 0.1, D = w.dur, big = tier > 2, end = bell(t, 0, 0.12, D - 0.45, D)
  return {...none,
    dim: (tier ? 0.62 : 0.3) * end, spot: 0.45 * end, black: tier === 4 && !after ? 0.82 * bell(t, 0.02, 0.1, 0.22, 0.5) : 0,
    flash: w.flash * hit(t, n, 0.11), shake: tier ? [0, 0.35, 0.7, 1, 1.25][tier] * Math.exp(-Math.max(0, t - n) * 7) * (t >= n) : 0,
    dolly: 0.05 * tier / 4 * bell(t, 0, n + 0.1, D - 0.7, D) + (tier > 1 ? 0.035 * hit(t, n, 0.16) : 0),
    glow: w.cards === undefined ? 0 : bell(t, w.cards + 0.2, w.cards + 0.7, D - 0.9, D - 0.3), bloom: (0.35 + 0.16 * tier) * end * (tier ? 1 : 0.6) + 0.5 * w.flash * hit(t, n, 0.2),
    aura: [0.3, 0.55, 0.75, 0.9, 1][tier] * bell(t, n - 0.1, n + 0.05, D - 0.7, D) * (0.82 + 0.18 * Math.sin(t * 5)), level: tier === 4 ? 4 : 3, dust: tier ? end : 0.4 * end, ring: tier ? (t - n) / 0.6 : (t - 0.02) / 0.5,
    speed: big && t < 0.24 ? 0.08 : 1, paper: w.paper, rain: w.rain, since: t - n, until: D - n - 0.9,
    name: w.name === null ? null : {u: t - n, left: D - t}, count: {k: clamp((t - w.count[0]) / (w.count[1] - w.count[0])), pop: t - w.count[1], left: D - t, on: t >= w.count[0] - 0.05},
    cut: tier === 4 ? {text: '奇跡', u: (t - 0.36) / 0.98, tone: 'rainbow'} : null}
}
// 音の名前は synth.mjs の MADE(自作の音)と VOICES。開く前の音は見込みの色だけで決める
const winCues = ({tier = 0}, at = 0) => {
  const w = WIN[tier], n = (w.name ?? 0.05) + at, out = [], [a, b] = w.count
  if (!tier) out.push({t: at + 0.1, clip: 'win', v: 0.6})
  if (tier === 1) out.push({t: n, name: 'jingle', v: 1})
  if (tier > 1) out.push({t: n, name: 'don', v: 0.6 + 0.1 * tier}, {t: n + 0.03, name: `fan${tier}x`, v: 1})
  if (tier === 4) out.push({t: at + 0.02, name: 'roll', v: 1}, {t: at + 0.36, name: 'zing', v: 0.7})
  // 数字が増える音: だんだん細かく、だんだん高く。大きい役では玉の流れる音も
  for (let i = 0, N = 8 + tier * 6; i < N; i++) { const k = (i + 1) / N; out.push({t: at + a + (b - a) * (1 - (1 - k) ** 1.35), name: 'coin', v: 0.3 + 0.25 * k, rate: 0.85 + 0.6 * k}) }
  if (tier > 1) out.push({t: at + a, name: 'jara', v: 0.8})
  out.push({t: at + b, name: 'step', v: 0.8, rate: 2}); return out
}
// 音の2組目(kit: 2)。同じ場面の音を差しかえ、暗転の「プチュン」と、開いたあとの「キュイン」を足す。
// プチュンは勝ち負けに関係なく鳴る。キュインは札が開いてから(結果を先に知らせない)
const KIT2 = {don: 'don2', rumble: 'rumble2', jara: 'jara2', fan2x: 'fan2b', fan3x: 'fan3b', fan4x: 'fan4b'}
// 3組目(kit: 3): 曲のような土台(bed)が途切れずに上がっていき、プチュン → 短い無音 → いちばん大きいドン → 連打と長い曲
const kit3 = {
  allin: ({impact = 0.52}) => [{t: 0, name: 'charge', v: 1}, {t: impact, name: 'don3', v: 0.8}, {t: impact + 0.05, name: 'bed0', v: 1}, {t: 0.7, name: 'zing', v: 0.8}, {t: 0.9, name: 'up3', v: 0.6}],
  reach: a => { const R = REACH, out = [{t: 0, name: 'bed1', v: 1}, {t: 0.16, name: 'zing', v: 0.8}]
    for (let i = 0; i <= hope(a.eq); i++) out.push({t: R.step + i * R.gap, name: 'up' + i, v: 0.9})
    out.push({t: R.stop - 0.02, name: 'puchun3', v: 1}, {t: R.open, name: 'don3', v: 1})
    return out.concat(a.win ? big(a.tier, R.win, R.open + 0.24) : [{t: R.win + 0.1, name: 'fall', v: 0.9}]) },
  win: ({tier = 0}) => tier === 4 ? [{t: 0, name: 'puchun3', v: 0.9}, {t: 0.14, name: 'roll', v: 0.9}, {t: 0.36, name: 'zing', v: 0.7}, ...big(4, 0, WIN[4].name)] : big(tier, 0, 0.02),
}
// 勝ったあと: キュインの連打から曲へ。数字の増える音は控えめに重ねる
const big = (tier, at, first) => { const w = WIN[tier], [a, b] = w.count, out = [{t: first, name: 'kyuins', v: tier ? 1 : 0.7}, {t: at + (w.name ?? 0.3), name: `fan${tier}c`, v: 1}]
  if (tier === 4 && at) out.push({t: at + 0.36, name: 'zing', v: 0.6}, {t: at + 0.3, name: 'roll', v: 0.7}, {t: at + w.name, name: 'don3', v: 0.7})
  for (let i = 0, N = 8 + tier * 5; i < N; i++) { const k = (i + 1) / N; out.push({t: at + a + (b - a) * (1 - (1 - k) ** 1.35), name: 'coin', v: 0.2 + 0.18 * k, rate: 0.85 + 0.6 * k}) }
  return out }
const kit = (a, list, extra = []) => a.kit === 2 ? list.map(c => KIT2[c.name] ? {...c, name: KIT2[c.name]} : c).concat(extra) : list
export const HOT = {
  hotAllin: {dur: () => 2.3, at: (t, {impact = 0.52}) => ({...none,
    dim: bell(t, 0, 0.2, 1.7, 2.3), spot: 1.5 * bell(t, 0.05, 0.35, 1.7, 2.3), dolly: 0.24 * out3((t - 0.04) / 0.46) * (1 - smooth((t - 1.7) / 0.6)), shake: t < impact ? 0 : 1.5 * Math.exp(-(t - impact) * 6.5),
    flash: 0.7 * hit(t, impact, 0.1), bloom: 0.2 * bell(t, 0.1, 0.4, 1.7, 2.3) + 0.6 * hit(t, impact, 0.3), dust: bell(t, impact, impact + 0.12, 1.6, 2.2), ring: (t - impact) / 0.6, trail: 1.6 * bell(t, 0.03, 0.12, 0.34, 0.8),
    aura: 0.85 * bell(t, impact, impact + 0.1, 1.6, 2.2), level: 2, cut: {text: '勝負', u: (t - 0.74) / 1.2, tone: 'red'}}),
    cues: a => { if (a.kit === 3) return kit3.allin(a); const impact = a.impact ?? 0.52; return kit(a, [{t: 0, name: 'charge', v: 1}, {t: impact, name: 'don', v: 1}, {t: 0.7, name: 'zing', v: 1}, {t: 0.9, name: 'up3', v: 0.8}]) }},
  // 最後の1枚。args: {eq 開いている札だけで計算した見込み %, win, tier}
  hotReach: {dur: a => REACH.win + (a.win ? WIN[a.tier].dur : REACH.lose), at: (t, a) => {
    const R = REACH, top = hope(a.eq), n = Math.min(top, Math.max(0, Math.floor((t - R.step) / R.gap))), since = t - R.step - n * R.gap, wait = bell(t, 0, 0.35, R.stop - 0.04, R.stop)
    const v = {...none, dim: 0.8 * smooth(t / 0.35), spot: 0.8 * smooth(t / 0.5), level: n, eq: a.eq, lit: t < R.step ? -1 : n,
      dolly: 0.08 * smooth(t / 0.6) + 0.15 * smooth((t - R.step) / (R.stop - R.step)), aura: t < R.step ? 0 : (0.45 + 0.4 * Math.exp(-since * 6) + 0.12 * n / 4 + 0.08 * Math.sin(t * 9)) * wait, bloom: 0.3 * wait,
      black: 0.94 * bell(t, R.stop - 0.05, R.stop + 0.03, R.open - 0.05, R.open + 0.02), flash: 0.8 * hit(t, R.open + 0.03, 0.12), shake: t > R.open ? 0.9 * Math.exp(-(t - R.open) * 7) : 0.05 * wait,
      cut: {text: '最後の一枚', u: (t - R.cut[0]) / (R.cut[1] - R.cut[0]), tone: 'gold'}, gauge: bell(t, R.step - 0.15, R.step, R.stop - 0.06, R.stop)}
    if (t < R.win) { v.dolly *= 1 - 0.5 * smooth((t - R.open) / 0.25); return v }
    if (!a.win) { const k = 1 - smooth((t - R.win) / R.lose); return {...none, dim: 0.8 * k, spot: 0.8 * k, dolly: 0.115 * k, flash: v.flash, shake: v.shake * k} }
    const w = win(t - R.win, a, true), k = 1 - smooth((t - R.win) / 0.3); w.dolly += 0.115 * k; w.dim = Math.max(w.dim, 0.8 * k); w.flash = Math.max(w.flash, v.flash); return w
  }, cues: a => { if (a.kit === 3) return kit3.reach(a); const R = REACH, top = hope(a.eq), out = [{t: 0.02, name: 'rumble', v: 1}, {t: 0.16, name: 'zing', v: 0.9}]
    for (let i = 0; i <= top; i++) out.push({t: R.step + i * R.gap, name: 'up' + i, v: 1})
    for (let t = R.step + 0.3, d = 0.62; t < R.stop - 0.25; t += d, d *= 0.8) out.push({t, name: 'heart2', v: 0.9})
    out.push({t: R.open, name: 'snap', v: 0.8}, {t: R.open + 0.02, name: 'don', v: 1.15}); return kit(a, out.concat(a.win ? winCues(a, R.win) : [{t: R.win - 0.05, name: 'fall', v: 0.8}]), [{t: R.stop, name: 'puchun', v: 1}, ...(a.win ? [{t: R.open + 0.2, name: 'kyuin', v: 1}] : [])]) }},
  hotWin: {dur: a => WIN[a.tier].dur, at: win, cues: a => a.kit === 3 ? kit3.win(a) : kit(a, winCues(a), a.tier ? [{t: a.tier === 4 ? WIN[4].name : 0.02, name: 'kyuin', v: 0.9}, ...(a.tier === 4 ? [{t: 0, name: 'puchun', v: 0.9}] : [])] : [])},
}
// めくる札の時刻: reach の t から planSqueeze の時刻へ。数字が見える手前で止めてじらし、開くときに一気に見せる
const TEASE = 0.34
export const reachCard = (t, m) => t < REACH.open ? m.peel * TEASE * smooth((t - REACH.peel) / (REACH.stop - REACH.peel - 0.25)) * (1 + 0.05 * Math.sin(t * 15) * smooth((t - REACH.peel - 0.8) / 0.4))
  : t < REACH.open + 0.12 ? lerp(m.peel * TEASE, m.snap, (t - REACH.open) / 0.12) : m.snap + (t - REACH.open - 0.12) * 1.3
