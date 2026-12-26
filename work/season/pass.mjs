// シーズンの計算(保存先に触らない純粋な部分)。1課題 = 1段階 = 100 XP、50段階。3回遊ぶと、まだの課題が小さい番号から1つ埋まる。
import { MISSIONS } from './missions.mjs'
import { REWARDS, CHIPS } from './rewards.mjs'
export const LEVELS = MISSIONS.length, HANDS_PER_LEVEL = 3
// 進める段階の上限(案。本人の返事待ち): 初日に4段階、そのあと1日に2段階ずつ開く。来なかった日の分はたまるので、毎日来なくてよい。24日目に50段階まで開く。
// 上限をなくす時は OPEN を [LEVELS, 0] にする
export const OPEN = [4, 2]
export const openLevels = (season, now) => !season || season.state === 'soon' ? 0 : Math.min(LEVELS, OPEN[0] + OPEN[1] * Math.max(0, Math.floor((now - season.start) / 864e5)))
const JST = 9 * 3600e3

// 月の区切り(日本時間)。id は 'YYYY-MM'。始まりを含み、終わりを含まない
export const monthId = t => new Date(t + JST).toISOString().slice(0, 7)
export const validMonth = id => /^20\d\d-(0[1-9]|1[0-2])$/.test(id || '')
export function monthRange(id) { const [y, m] = id.split('-').map(Number); return { start: Date.UTC(y, m - 1, 1) - JST, end: Date.UTC(y, m, 1) - JST } }
// 設定から今のシーズンを決める。first = シーズン1を始める月(まだ決めていなければ null)。rolling = お試し用(毎月、同じ中身で新しく始まる)
export function seasonAt(now, { first = null, rolling = false } = {}) {
  const id = rolling ? monthId(now) : validMonth(first) ? first : null
  if (!id) return null
  const { start, end } = monthRange(id)
  return { id, no: 1, name: 'ROYAL NOIR', start, end, state: now < start ? 'soon' : now < end ? 'open' : 'ended' }
}
// 課題の進みを動かせるか。月末で終わり。買った人だけは、終わったあとも課題で続けられる(遊んだ回は数えない)
export const mayAnswer = (season, premium) => !!season && (season.state === 'open' || season.state === 'ended' && !!premium)

// 遊んだ1回を足す。clears は済んだ課題(id → 済ませ方)
export const addHand = (clears, carry) => clears.size + Math.floor(carry / HANDS_PER_LEVEL) >= LEVELS ? carry : carry + 1
// たまった回数を、開いている段階まで使う。上限で止まっている間も、遊んだ分はなくならない。clears に書き足し、残りの回数を返す
export function spend(clears, carry, open) {
  while (carry >= HANDS_PER_LEVEL && clears.size < Math.min(open, LEVELS)) { carry -= HANDS_PER_LEVEL; clears.set(MISSIONS.find(m => !clears.has(m.id)).id, 'hands') }
  return clears.size >= LEVELS ? 0 : carry
}
// その段階までに受け取れる報酬(完成している物だけ)
export const due = (level, premium) => REWARDS.filter(r => r.ready && r.level <= level && (r.track === 'free' || premium))
// 受け取れる保有チップ。期間中に届いた段階の分だけ(月が終わったあと、パスを買った人だけが続けられる段階では配らない)
export const dueChips = (level, season) => season?.state === 'open' ? CHIPS.filter(c => c.level <= level) : []

// 選択肢の並び: 人と課題で決まる(開き直しても同じ)。戻り値は opts の番号の並び
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ h >>> 13) >>> 0 }
export function order(m, seed) { return (m.opts || []).map((_, i) => i).sort((a, b) => hash(seed + m.id + a) - hash(seed + m.id + b)) }
// 画面へ送る出題。正解の番号と解説は入れない
export function question(m, seed) {
  const o = order(m, seed), pic = m.pic && { ...m.pic }
  if (pic?.hands) pic.hands = o.map(i => m.pic.hands[i])
  if (pic?.peek) pic.peek = ['As', 'Kh', 'Td', '7c'][0]
  return { id: m.id, ch: m.ch, title: m.title, q: m.q, pic, opts: m.opts && o.map(i => pic?.hands ? '' : m.opts[i]) }
}
// 答え合わせ。choice は画面での並びの番号
export const correct = (m, seed, choice) => Number.isInteger(choice) && order(m, seed)[choice] === 0
